import express from 'express';
import { body } from 'express-validator';
import ControlTask from '../models/ControlTask.js';
import { Project } from '../models/Project.js';
import WorkSession from '../models/WorkSession.js';
import RestockRequest from '../models/RestockRequest.js';
import Dealer from '../models/Dealer.js';
import { protect } from '../middleware/auth.js';
import { isAdminOrManager, isTeamLeadOrAbove, denyCustomer } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { HTTP_STATUS, RESTOCK_STATUS, USER_ROLES } from '../config/constants.js';
import { canAccessTenantDoc, resolveRequestTenantId } from '../utils/tenantScope.js';
import { getRoleRank } from '../services/rbacService.js';
import { approveDealerMapping } from '../services/dealerSyncService.js';
import {
  buildControlCentreOverview,
  CONTROL_CENTRE_META,
  resolveControlCentreAccess,
  resolveUserOrgScope,
} from '../services/controlCentreService.js';
import {
  isIdempotentTransitionReplay,
  newTraceId,
  validateAssignmentAndDependencies,
  validateEvidenceForTransition,
  validateIndependentReviewDecision,
  validateLifecycleTransition,
} from '../services/pmcService.js';

const router = express.Router();
router.use(protect, denyCustomer);

/**
 * GET /api/control-centre/overview
 * Returns the authenticated user's level-scoped Control Centre payload.
 * Rejects 403 if a caller requests a level above their authority rank.
 */
router.get('/overview', async (req, res) => {
  try {
    const requestedLevel = req.query.level ? String(req.query.level).toUpperCase().trim() : null;
    const access = resolveControlCentreAccess({
      actorRole: req.user.role,
      requestedLevel,
    });

    if (!access.allowed) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        code: 'control_centre_denied',
        message: access.reason,
      });
    }

    const tenantId = resolveRequestTenantId(req);
    const payload = await buildControlCentreOverview({
      reqUser: req.user,
      tenantId,
      level: access.effectiveLevel,
    });

    return res.json({
      success: true,
      data: {
        ...payload,
        actorDefaultLevel: access.actorDefaultLevel,
        allowedLevels: access.allowedLevels.map((id) => ({
          id,
          shortLabel: CONTROL_CENTRE_META[id].shortLabel,
          title: CONTROL_CENTRE_META[id].title,
        })),
      },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to load Control Centre',
    });
  }
});

/**
 * POST /api/control-centre/tasks
 * Create and allocate a task within the caller's authorised tenant/department/team scope.
 */
router.post(
  '/tasks',
  isTeamLeadOrAbove,
  [
    body('title').trim().notEmpty().withMessage('Task title is required'),
    body('assignedTo').notEmpty().withMessage('Assignee userId is required'),
  ],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const {
        title,
        description = '',
        assignedTo,
        priority = 'MEDIUM',
        dueDate = null,
        dependencies = [],
        dependsOnTaskIds = [],
        departmentId: requestedDeptId = null,
        teamId: requestedTeamId = null,
        reviewerId = null,
        projectId = '',
        milestoneId = '',
        sourceSystem = 'setu_control_centre',
        sourceId = '',
        correlationId = '',
        traceId: incomingTraceId = '',
        evidenceRef = '',
        capabilityRef = null,
      } = req.body;

      const idempotencyKey = String(req.get('Idempotency-Key') || req.body.idempotencyKey || '').trim();
      const normalizedSourceSystem = String(sourceSystem || 'setu_control_centre').trim();
      const normalizedSourceId = String(sourceId || '').trim();

      if (idempotencyKey || normalizedSourceId) {
        const orClauses = [];
        if (idempotencyKey) orClauses.push({ idempotencyKey });
        if (normalizedSourceId) {
          orClauses.push({ sourceSystem: normalizedSourceSystem, sourceId: normalizedSourceId });
        }
        const existing = await ControlTask.findOne({
          tenant_id: tenantId,
          $or: orClauses,
        })
          .populate('assignedTo', 'name email role jobTitle')
          .populate('assignedBy', 'name email role')
          .populate('departmentId', 'name code')
          .populate('teamId', 'name code')
          .lean();

        if (existing) {
          return res.status(HTTP_STATUS.OK).json({
            success: true,
            idempotentReplay: true,
            message: 'Task intake already recorded (idempotent replay)',
            data: { task: existing },
          });
        }
      }

      const { department, team } = await resolveUserOrgScope({ user: req.user, tenantId });
      const rank = getRoleRank(req.user.role);

      // Strict scope checks: Team Leads assign within their team; Dept Managers within their department
      let departmentId = requestedDeptId || department?._id || null;
      let teamId = requestedTeamId || team?._id || null;

      if (rank < 80 && rank >= 60) {
        if (department?._id) {
          departmentId = department._id;
        }
      } else if (rank < 60 && rank >= 40) {
        if (team?._id) {
          teamId = team._id;
          departmentId = team.departmentId?._id || team.departmentId || departmentId;
          const allowedMembers = new Set([
            ...(team.memberIds || []).map(String),
            String(req.user._id),
          ]);
          if (!allowedMembers.has(String(assignedTo))) {
            return res.status(HTTP_STATUS.FORBIDDEN).json({
              success: false,
              message: 'Team Leads can only allocate tasks to members of their own team.',
            });
          }
        }
      }

      const traceId = String(incomingTraceId || '').trim() || newTraceId('tsk');
      const resolvedReviewerId =
        reviewerId || (String(req.user._id) !== String(assignedTo) ? req.user._id : null);
      const task = await ControlTask.create({
        tenant_id: tenantId,
        departmentId,
        teamId,
        projectId: String(projectId || '').trim(),
        milestoneId: String(milestoneId || '').trim(),
        assignedTo,
        assignedBy: req.user._id,
        reviewerId: resolvedReviewerId,
        ownerConfirmedAt: assignedTo ? new Date() : null,
        reviewerConfirmedAt: resolvedReviewerId ? new Date() : null,
        traceId,
        correlationId: String(correlationId || '').trim(),
        idempotencyKey,
        sourceSystem: normalizedSourceSystem,
        sourceId: normalizedSourceId,
        evidenceRef: String(evidenceRef || '').trim(),
        capabilityRef:
          capabilityRef && typeof capabilityRef === 'object'
            ? {
                actorType: capabilityRef.actorType === 'AI_AGENT' ? 'AI_AGENT' : 'HUMAN',
                agentAccountId: capabilityRef.agentAccountId || null,
                capabilityKey: String(capabilityRef.capabilityKey || 'control_centre').trim(),
              }
            : { actorType: 'HUMAN', agentAccountId: null, capabilityKey: 'control_centre' },
        dependsOnTaskIds: Array.isArray(dependsOnTaskIds) ? dependsOnTaskIds.filter(Boolean) : [],
        title: title.trim(),
        description: String(description || '').trim(),
        priority: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(priority) ? priority : 'MEDIUM',
        status: 'PENDING',
        dueDate: dueDate ? new Date(dueDate) : null,
        dependencies: Array.isArray(dependencies)
          ? dependencies.map((d) => String(d).trim()).filter(Boolean)
          : [],
        transitionLog: [
          {
            fromState: '',
            toState: 'PENDING',
            actorId: req.user._id,
            actorName: req.user.name || req.user.email || 'Staff',
            source: normalizedSourceSystem,
            traceId,
            evidenceRef: String(evidenceRef || '').trim(),
            note: 'Task allocated',
            timestamp: new Date(),
          },
        ],
      });

      const populated = await ControlTask.findById(task._id)
        .populate('assignedTo', 'name email role jobTitle')
        .populate('assignedBy', 'name email role')
        .populate('departmentId', 'name code')
        .populate('teamId', 'name code')
        .lean();

      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Task allocated successfully',
        data: { task: populated },
      });
    } catch (error) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: error.message || 'Failed to create task',
      });
    }
  }
);

/**
 * PUT /api/control-centre/tasks/:id
 * Update progress, submit completion, flag a blocker, escalate, or approve/reject a task.
 */
router.put('/tasks/:id', async (req, res) => {
  try {
    const task = await ControlTask.findById(req.params.id);
    if (!task) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Task not found' });
    }
    if (!canAccessTenantDoc(req, task)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden: cross-tenant task' });
    }

    const rank = getRoleRank(req.user.role);
    const isAssignee = String(task.assignedTo) === String(req.user._id);
    if (rank < 40 && !isAssignee) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'You can only update your own assigned tasks.',
      });
    }

    const { status, submissionNote, blockerReason, escalatedToLevel, approvalNote, evidenceRef } = req.body;
    const transitionKey = String(req.get('Idempotency-Key') || req.body.transitionKey || '').trim();
    if (isIdempotentTransitionReplay({ task, transitionKey })) {
      const replayTask = await ControlTask.findById(task._id)
        .populate('assignedTo', 'name email role jobTitle')
        .populate('assignedBy', 'name email role')
        .populate('departmentId', 'name code')
        .populate('teamId', 'name code')
        .lean();
      return res.json({
        success: true,
        idempotentReplay: true,
        message: 'Task transition already applied (idempotent replay)',
        data: { task: replayTask },
      });
    }

    const prevStatus = task.status;
    const transitionTrace = task.traceId || newTraceId('tsk');
    task.traceId = transitionTrace;

    if (evidenceRef !== undefined) {
      task.evidenceRef = String(evidenceRef || '').trim();
    }

    const transitionCheck = validateLifecycleTransition({
      currentStatus: prevStatus,
      nextStatus: status,
    });
    if (!transitionCheck.allowed) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        code: transitionCheck.code,
        message: transitionCheck.reason,
      });
    }

    if (status === 'IN_PROGRESS') {
      const depCheck = await validateAssignmentAndDependencies({
        task,
        tenantId: task.tenant_id,
      });
      if (!depCheck.allowed) {
        const httpCode =
          depCheck.code === 'DEPENDENCY_BLOCKED'
            ? HTTP_STATUS.CONFLICT
            : HTTP_STATUS.BAD_REQUEST;
        return res.status(httpCode).json({
          success: false,
          code: depCheck.code,
          message: depCheck.reason,
          blockingTaskIds: depCheck.blockingTaskIds || [],
        });
      }
    }

    const evidenceCheck = validateEvidenceForTransition({
      nextStatus: status,
      evidenceRef: task.evidenceRef,
    });
    if (!evidenceCheck.allowed) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        code: evidenceCheck.code,
        message: evidenceCheck.reason,
      });
    }

    const reviewCheck = validateIndependentReviewDecision({
      task,
      actorUser: req.user,
      nextStatus: status,
      actorType: 'HUMAN',
    });
    if (!reviewCheck.allowed) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        code: 'independent_review_required',
        message: reviewCheck.reason,
      });
    }

    if (['APPROVED', 'COMPLETED'].includes(status)) {
      if (rank < 40 && status === 'APPROVED') {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'Team Lead or higher authority required to approve tasks.',
        });
      }
      task.status = status;
      if (status === 'APPROVED') {
        task.approvedBy = req.user._id;
        task.approvedAt = new Date();
      }
      if (status === 'COMPLETED') {
        task.closedAt = new Date();
      }
      task.blockedSince = null;
      if (approvalNote !== undefined) task.approvalNote = String(approvalNote).trim();
    } else if (status === 'BLOCKED' || status === 'ESCALATED') {
      if (prevStatus === 'SUBMITTED' || prevStatus === 'APPROVED') {
        task.reopenedCount = Number(task.reopenedCount || 0) + 1;
      }
      task.status = status;
      if (!task.blockedSince) task.blockedSince = new Date();
      if (blockerReason !== undefined) task.blockerReason = String(blockerReason).trim();
      task.escalatedToLevel =
        escalatedToLevel && ['TEAM_LEAD', 'DEPT_MANAGER', 'CXO', 'TENANT_OWNER'].includes(escalatedToLevel)
          ? escalatedToLevel
          : rank >= 60
            ? 'CXO'
            : rank >= 40
              ? 'DEPT_MANAGER'
              : 'TEAM_LEAD';
    } else if (status === 'SUBMITTED') {
      task.status = 'SUBMITTED';
      task.submittedAt = new Date();
      task.blockedSince = null;
      if (submissionNote !== undefined) task.submissionNote = String(submissionNote).trim();
    } else if (status === 'IN_PROGRESS' || status === 'PENDING') {
      if (prevStatus === 'BLOCKED' || prevStatus === 'SUBMITTED') {
        task.reopenedCount = Number(task.reopenedCount || 0) + 1;
      }
      task.status = status;
      task.blockedSince = null;
    }

    task.transitionLog = [
      ...(Array.isArray(task.transitionLog) ? task.transitionLog : []),
      {
        fromState: prevStatus,
        toState: task.status,
        actorId: req.user._id,
        actorName: req.user.name || req.user.email || 'Staff',
        source: 'setu_control_centre',
        traceId: transitionTrace,
        evidenceRef: task.evidenceRef || '',
        note: approvalNote || submissionNote || blockerReason || '',
        timestamp: new Date(),
      },
    ];

    if (transitionKey) {
      task.lastTransitionKey = transitionKey;
    }

    await task.save();
    if (task.projectId) {
      await Project.updateOne(
        { id: task.projectId, tenant_id: task.tenant_id },
        { $set: { lastSyncedAt: new Date() } }
      );
    }
    const populated = await ControlTask.findById(task._id)
      .populate('assignedTo', 'name email role jobTitle')
      .populate('assignedBy', 'name email role')
      .populate('departmentId', 'name code')
      .populate('teamId', 'name code')
      .lean();

    return res.json({
      success: true,
      message: `Task updated to ${task.status}`,
      data: { task: populated },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message || 'Failed to update task',
    });
  }
});

/**
 * POST /api/control-centre/approvals/restock/:id/decision
 * Approve or reject a restock request directly from Executive/CXO/Manager Control Centres.
 */
router.post('/approvals/restock/:id/decision', isAdminOrManager, async (req, res) => {
  try {
    const restock = await RestockRequest.findById(req.params.id);
    if (!restock) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Restock request not found' });
    }
    if (!canAccessTenantDoc(req, restock)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
    }

    const { decision = 'APPROVE', note = '' } = req.body;
    if (decision === 'APPROVE') {
      restock.status = RESTOCK_STATUS.RESTOCK_REQUESTED;
      restock.notes = note || `Approved via Control Centre by ${req.user.name}`;
    } else {
      restock.status = RESTOCK_STATUS.CANCELLED;
      restock.notes = note || `Rejected via Control Centre by ${req.user.name}`;
    }
    await restock.save();

    return res.json({
      success: true,
      message: `Restock request ${decision === 'APPROVE' ? 'approved' : 'cancelled'}`,
      data: { restock },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message,
    });
  }
});

/**
 * POST /api/control-centre/approvals/dealer/:id/decision
 * Approve or reject a dealer mapping from Control Centre.
 */
router.post('/approvals/dealer/:id/decision', isAdminOrManager, async (req, res) => {
  try {
    const dealer = await Dealer.findById(req.params.id);
    if (!dealer) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Dealer not found' });
    }
    if (!canAccessTenantDoc(req, dealer)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
    }

    const { approve = true, note = '' } = req.body;
    const updated = await approveDealerMapping({
      dealerId: dealer._id,
      tenantId: dealer.tenant_id,
      approve: Boolean(approve),
      actorUserId: req.user._id,
      note: note || `Decision from Control Centre by ${req.user.name}`,
    });

    return res.json({
      success: true,
      message: `Dealer mapping ${approve ? 'approved' : 'rejected'}`,
      data: { dealer: updated },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message,
    });
  }
});

/**
 * POST /api/control-centre/work-session/start
 * Clock-in for an authorised work session (Employee / Agent Workspace & Staff).
 */
router.post('/work-session/start', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const existing = await WorkSession.findOne({
      tenant_id: tenantId,
      userId: req.user._id,
      status: 'ACTIVE',
    });
    if (existing) {
      return res.json({
        success: true,
        message: 'Work session already active',
        data: { session: existing },
      });
    }

    const { workMode = 'OFFICE', notes = '', location = null } = req.body;
    const { department, team } = await resolveUserOrgScope({ user: req.user, tenantId });

    const session = await WorkSession.create({
      tenant_id: tenantId,
      userId: req.user._id,
      departmentId: department?._id || req.user.departmentId || null,
      teamId: team?._id || req.user.teamId || null,
      status: 'ACTIVE',
      workMode: ['OFFICE', 'FIELD', 'REMOTE'].includes(workMode) ? workMode : 'OFFICE',
      startedAt: new Date(),
      notes: String(notes || '').trim(),
      location:
        location && Number.isFinite(Number(location.lat)) && Number.isFinite(Number(location.lng))
          ? {
              lat: Number(location.lat),
              lng: Number(location.lng),
              accuracyMeters: Number(location.accuracyMeters || 0) || null,
            }
          : {},
    });

    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: 'Authorised work session started',
      data: { session },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message || 'Failed to start work session',
    });
  }
});

/**
 * POST /api/control-centre/work-session/end
 * End the active work session and compute durationMinutes.
 */
router.post('/work-session/end', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const session = await WorkSession.findOne({
      tenant_id: tenantId,
      userId: req.user._id,
      status: 'ACTIVE',
    }).sort({ startedAt: -1 });

    if (!session) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'No active work session found',
      });
    }

    const endedAt = new Date();
    const durationMinutes = Math.max(1, Math.round((endedAt - new Date(session.startedAt)) / 60000));
    session.status = 'ENDED';
    session.endedAt = endedAt;
    session.durationMinutes = durationMinutes;
    if (req.body.notes) {
      session.notes = String(req.body.notes).trim();
    }
    await session.save();

    return res.json({
      success: true,
      message: `Work session ended (${durationMinutes} min logged)`,
      data: { session },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message || 'Failed to end work session',
    });
  }
});

export default router;

