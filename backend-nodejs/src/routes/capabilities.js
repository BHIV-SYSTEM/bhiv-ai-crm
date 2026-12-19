import express from 'express';
import { body } from 'express-validator';
import crypto from 'node:crypto';
import MarketingCampaign from '../models/MarketingCampaign.js';
import AiAgentAccount from '../models/AiAgentAccount.js';
import { Project, Milestone } from '../models/Project.js';
import ControlTask from '../models/ControlTask.js';
import FieldAgentTask from '../models/FieldAgentTask.js';
import Product from '../models/Product.js';
import Dealer from '../models/Dealer.js';
import Opportunity from '../models/Opportunity.js';
import Company from '../models/Company.js';
import { protect } from '../middleware/auth.js';
import {
  denyPortalRoles,
  isAdminOrManager,
  isTeamLeadOrAbove,
  requireCapability,
  requireModule,
} from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { HTTP_STATUS, USER_ROLES } from '../config/constants.js';
import { canAccessTenantDoc, resolveRequestTenantId } from '../utils/tenantScope.js';
import { getRoleRank } from '../services/rbacService.js';
import { buildDepartmentalAndInfraRegistry } from '../services/bhivRegistryService.js';
import {
  computePmcHistoricalAndForecast,
  newTraceId,
  resolveFreshnessStatus,
  validateEvidenceForTransition,
  validateIndependentReviewDecision,
  validateLifecycleTransition,
} from '../services/pmcService.js';

const router = express.Router();
router.use(protect, denyPortalRoles);

/**
 * GET /api/capabilities/registry
 * Unified Departmental Capabilities + Shared BHIV Infrastructure Registry.
 */
router.get('/registry', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const liveProbe = req.query.probe === 'true';

    const [company, campaignsCount, projectsCount, agentsCount, pendingQaCount] =
      await Promise.all([
        req.company
          ? Promise.resolve(req.company)
          : Company.findOne({ tenant_id: tenantId }).lean(),
        MarketingCampaign.countDocuments({ tenant_id: tenantId }),
        Project.countDocuments({ tenant_id: tenantId }),
        AiAgentAccount.countDocuments({ tenant_id: tenantId }),
        ControlTask.countDocuments({ tenant_id: tenantId, status: 'SUBMITTED' }),
      ]);

    const registry = await buildDepartmentalAndInfraRegistry({ company, liveProbe });

    return res.json({
      success: true,
      data: {
        ...registry,
        counts: {
          campaignsCount,
          projectsCount,
          agentsCount,
          pendingQaCount,
        },
      },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to load departmental registry',
    });
  }
});

/**
 * MARKETING CAPABILITY (/api/capabilities/marketing/*)
 */
router.get(
  '/marketing/campaigns',
  requireModule('marketing'),
  requireCapability('marketing', 'view'),
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const [campaigns, wonOpportunities] = await Promise.all([
        MarketingCampaign.find({ tenant_id: tenantId })
          .populate('departmentId', 'name code')
          .populate('ownerId', 'name email')
          .sort({ createdAt: -1 })
          .lean(),
        Opportunity.countDocuments({ tenant_id: tenantId, stage: 'WON' }),
      ]);
      return res.json({
        success: true,
        data: { campaigns, wonOpportunities },
      });
    } catch (error) {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: error.message,
      });
    }
  }
);

router.post(
  '/marketing/campaigns',
  requireModule('marketing'),
  requireCapability('marketing', 'create'),
  [body('name').trim().notEmpty().withMessage('Campaign name is required')],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const {
        name,
        channel = 'DEALER_SCHEME',
        targetArea = '',
        budget = 0,
        spent = 0,
        outreachCount = 0,
        leadsGenerated = 0,
        notes = '',
      } = req.body;

      const campaign = await MarketingCampaign.create({
        tenant_id: tenantId,
        name: name.trim(),
        channel,
        targetArea,
        budget: Number(budget || 0),
        spent: Number(spent || 0),
        outreachCount: Number(outreachCount || 0),
        leadsGenerated: Number(leadsGenerated || 0),
        ownerId: req.user._id,
        departmentId: req.user.departmentId || null,
        notes,
      });

      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: `Campaign "${campaign.name}" created`,
        data: { campaign },
      });
    } catch (error) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: error.message,
      });
    }
  }
);

router.put(
  '/marketing/campaigns/:id',
  requireModule('marketing'),
  requireCapability('marketing', 'edit'),
  async (req, res) => {
    try {
      const campaign = await MarketingCampaign.findById(req.params.id);
      if (!campaign) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Campaign not found' });
      }
      if (!canAccessTenantDoc(req, campaign)) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
      }
      for (const field of ['status', 'spent', 'outreachCount', 'leadsGenerated', 'notes']) {
        if (req.body[field] !== undefined) campaign[field] = req.body[field];
      }
      await campaign.save();
      return res.json({ success: true, message: 'Campaign updated', data: { campaign } });
    } catch (error) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
    }
  }
);

/**
 * SETU PMC CAPABILITY (/api/capabilities/pmc/*)
 */
router.get(
  '/pmc/projects',
  requireModule('pmc'),
  requireCapability('pmc', 'view'),
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const [projects, milestones, tasks] = await Promise.all([
        Project.find({ tenant_id: tenantId })
          .populate('departmentId', 'name code')
          .populate('ownerId', 'name email')
          .populate('reviewerId', 'name email')
          .sort({ createdAt: -1 })
          .lean(),
        Milestone.find({ tenant_id: tenantId }).sort({ createdAt: 1 }).lean(),
        ControlTask.find({ tenant_id: tenantId }).lean(),
      ]);

      const milestoneMap = new Map();
      for (const m of milestones) {
        const list = milestoneMap.get(m.project_id) || [];
        list.push(m);
        milestoneMap.set(m.project_id, list);
      }

      const taskMap = new Map();
      for (const t of tasks) {
        if (!t.projectId) continue;
        const list = taskMap.get(t.projectId) || [];
        list.push(t);
        taskMap.set(t.projectId, list);
      }

      const enriched = projects.map((p) => {
        const pMilestones = milestoneMap.get(p.id) || [];
        const pTasks = taskMap.get(p.id) || [];
        const blockedCount = pTasks.filter((t) => ['BLOCKED', 'ESCALATED'].includes(t.status)).length;
        const submittedCount = pTasks.filter((t) => t.status === 'SUBMITTED').length;
        const completedCount = pTasks.filter((t) => ['APPROVED', 'COMPLETED'].includes(t.status)).length;
        const withEvidenceCount = pTasks.filter((t) => Boolean(t.evidenceRef && String(t.evidenceRef).trim())).length;

        const freshness = resolveFreshnessStatus({
          lastSyncedAt: p.lastSyncedAt || p.updatedAt,
          isBlocked: p.status === 'BLOCKED' || blockedCount > 0,
          hasMissingSource: !p.ownerId || !p.sourceId,
        });
        return {
          ...p,
          freshness,
          milestones: pMilestones,
          taskSummary: {
            total: pTasks.length,
            blocked: blockedCount,
            submitted: submittedCount,
            completed: completedCount,
            evidenceCompletenessPct:
              pTasks.length > 0 ? Math.round((withEvidenceCount / pTasks.length) * 100) : 0,
          },
        };
      });

      const intelligence = computePmcHistoricalAndForecast({ projects, milestones, tasks });

      return res.json({
        success: true,
        data: {
          projects: enriched,
          intelligence,
        },
      });
    } catch (error) {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
    }
  }
);

router.post(
  '/pmc/projects',
  requireModule('pmc'),
  requireCapability('pmc', 'create'),
  [body('name').trim().notEmpty().withMessage('Project name is required')],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const {
        name,
        portfolioName = 'Core Delivery',
        description = '',
        dueDate = null,
        departmentId = null,
        reviewerId = null,
        evidenceRef = '',
      } = req.body;
      const projectId = `prj_${crypto.randomBytes(4).toString('hex')}`;
      const traceId = newTraceId('pmc');
      const project = await Project.create({
        id: projectId,
        tenant_id: tenantId,
        portfolioName: String(portfolioName || 'Core Delivery').trim(),
        name: name.trim(),
        description,
        status: 'ACTIVE',
        freshnessState: 'LIVE',
        sourceSystem: 'setu_pmc',
        sourceId: projectId,
        traceId,
        evidenceRef: String(evidenceRef || '').trim(),
        departmentId: departmentId || req.user.departmentId || null,
        ownerId: req.user._id,
        reviewerId: reviewerId || null,
        dueDate: dueDate ? new Date(dueDate) : null,
        lastSyncedAt: new Date(),
      });

      const freshness = resolveFreshnessStatus({
        lastSyncedAt: project.lastSyncedAt,
        hasMissingSource: false,
      });

      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: `Project "${project.name}" created`,
        data: { project: { ...project.toObject(), freshness, milestones: [] } },
      });
    } catch (error) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
    }
  }
);

router.post(
  '/pmc/projects/:projectId/milestones',
  requireModule('pmc'),
  requireCapability('pmc', 'create'),
  [body('name').trim().notEmpty().withMessage('Milestone name is required')],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const project = await Project.findOne({ id: req.params.projectId, tenant_id: tenantId });
      if (!project) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Project not found' });
      }
      const milestone = await Milestone.create({
        id: `ms_${crypto.randomBytes(4).toString('hex')}`,
        tenant_id: tenantId,
        project_id: project.id,
        name: req.body.name.trim(),
        description: String(req.body.description || '').trim(),
        status: 'IN_PROGRESS',
        traceId: newTraceId('ms'),
        evidenceRef: String(req.body.evidenceRef || '').trim(),
        dueDate: req.body.dueDate ? new Date(req.body.dueDate) : null,
      });
      project.lastSyncedAt = new Date();
      await project.save();
      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: `Milestone "${milestone.name}" added`,
        data: { milestone },
      });
    } catch (error) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
    }
  }
);

router.put(
  '/pmc/milestones/:milestoneId',
  requireModule('pmc'),
  requireCapability('pmc', 'edit'),
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const milestone = await Milestone.findOne({ id: req.params.milestoneId, tenant_id: tenantId });
      if (!milestone) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Milestone not found' });
      }
      if (req.body.status) {
        milestone.status = req.body.status;
        milestone.completedAt = req.body.status === 'COMPLETED' ? new Date() : null;
      }
      if (req.body.evidenceRef !== undefined) {
        milestone.evidenceRef = String(req.body.evidenceRef || '').trim();
      }
      await milestone.save();
      await Project.updateOne({ id: milestone.project_id, tenant_id: tenantId }, { $set: { lastSyncedAt: new Date() } });
      return res.json({ success: true, message: 'Milestone updated', data: { milestone } });
    } catch (error) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
    }
  }
);

/**
 * ROLE-SCOPED AI AGENT ACCOUNTS (/api/capabilities/ai-agents/*)
 */
router.get('/ai-agents', requireModule('ai_agents'), async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const actorRank = getRoleRank(req.user.role);
    const agents = await AiAgentAccount.find({ tenant_id: tenantId })
      .populate('departmentId', 'name code')
      .sort({ createdAt: -1 })
      .lean();

    const scoped =
      req.user.role === USER_ROLES.SUPER_ADMIN
        ? agents
        : agents.filter((a) => actorRank >= getRoleRank(a.roleScope));

    return res.json({ success: true, data: { agents: scoped } });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
  }
});

router.post(
  '/ai-agents',
  requireModule('ai_agents'),
  isAdminOrManager,
  [body('name').trim().notEmpty().withMessage('Agent name is required')],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const {
        name,
        agentType = 'INVENTORY_PLANNER',
        roleScope = USER_ROLES.DEPT_MANAGER,
        departmentId = null,
        allowedCapabilities = ['inventory', 'orders', 'reports'],
        executionMode = 'ADVISORY_ONLY',
      } = req.body;

      const agent = await AiAgentAccount.create({
        tenant_id: tenantId,
        name: name.trim(),
        agentType,
        roleScope,
        departmentId: departmentId || null,
        allowedCapabilities,
        executionMode,
        createdBy: req.user._id,
      });

      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: `AI Agent "${agent.name}" provisioned`,
        data: { agent },
      });
    } catch (error) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
    }
  }
);

router.post('/ai-agents/:id/analyze', requireModule('ai_agents'), async (req, res) => {
  try {
    const agent = await AiAgentAccount.findById(req.params.id);
    if (!agent) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'AI Agent not found' });
    }
    if (!canAccessTenantDoc(req, agent)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
    }
    if (
      req.user.role !== USER_ROLES.SUPER_ADMIN &&
      getRoleRank(req.user.role) < getRoleRank(agent.roleScope)
    ) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: `Insufficient role rank to run AI Agent scoped to '${agent.roleScope}'.`,
      });
    }

    const tenantId = agent.tenant_id;
    const recommendations = [];
    let summary = '';

    if (agent.agentType === 'INVENTORY_PLANNER') {
      const lowStock = await Product.find({
        tenant_id: tenantId,
        isActive: true,
        $expr: { $lte: [{ $subtract: ['$stockQuantity', '$reservedQuantity'] }, '$minThreshold'] },
      })
        .select('name sku stockQuantity reservedQuantity minThreshold')
        .limit(8)
        .lean();
      summary = `Found ${lowStock.length} SKU(s) at or below safety threshold after live reservations.`;
      for (const p of lowStock) {
        const available = Number(p.stockQuantity || 0) - Number(p.reservedQuantity || 0);
        recommendations.push(
          `Restock ${p.name} (${p.sku}): available ${available} vs threshold ${p.minThreshold}.`
        );
      }
    } else if (agent.agentType === 'FINANCE_ANALYST') {
      const [unlinked, conflicts] = await Promise.all([
        Dealer.countDocuments({ tenant_id: tenantId, linkStatus: 'UNLINKED_LEDGER' }),
        Dealer.countDocuments({ tenant_id: tenantId, mappingStatus: 'CONFLICT' }),
      ]);
      summary = `${unlinked} unlinked Tally ledger dealer(s) and ${conflicts} mapping conflict(s) detected.`;
      if (unlinked > 0) recommendations.push(`Review & link ${unlinked} unlinked Tally dealers in CRM.`);
      if (conflicts > 0) recommendations.push(`Resolve ${conflicts} dealer identity conflict(s) cleanly.`);
    } else if (agent.agentType === 'SALES_COACH' || agent.agentType === 'MARKETING_OPTIMIZER') {
      const [openOpps, campaigns] = await Promise.all([
        Opportunity.countDocuments({ tenant_id: tenantId, stage: { $nin: ['WON', 'LOST'] } }),
        MarketingCampaign.countDocuments({ tenant_id: tenantId, status: 'ACTIVE' }),
      ]);
      summary = `${openOpps} open opportunities across ${campaigns} active marketing campaign(s).`;
      recommendations.push(
        openOpps > 0
          ? `Follow up on ${openOpps} open pipeline deals via Salesman Continuity Thread.`
          : 'Launch a targeted dealer outreach campaign to build pipeline.'
      );
    } else {
      const blocked = await ControlTask.countDocuments({
        tenant_id: tenantId,
        status: { $in: ['BLOCKED', 'ESCALATED'] },
      });
      summary = `${blocked} blocked/escalated operational task(s) require manager attention.`;
      if (blocked > 0) recommendations.push(`Resolve ${blocked} blocked task(s) in Control Centre.`);
    }

    if (recommendations.length === 0) {
      recommendations.push('No immediate exceptions found in current tenant operational data.');
    }

    agent.lastRunAt = new Date();
    agent.lastSummary = summary;
    await agent.save();

    return res.json({
      success: true,
      data: {
        agent,
        summary,
        recommendations,
        executedAt: agent.lastRunAt,
      },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
  }
});

/**
 * PARIKSHAK QA ASSESSMENT (/api/capabilities/parikshak/*)
 */
router.get('/parikshak/queue', requireModule('parikshak'), async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const [submittedTasks, fieldProofTasks] = await Promise.all([
      ControlTask.find({ tenant_id: tenantId, status: 'SUBMITTED' })
        .populate('assignedTo', 'name email role')
        .populate('departmentId', 'name code')
        .sort({ submittedAt: -1 })
        .lean(),
      FieldAgentTask.find({
        tenant_id: tenantId,
        'proofs.reviewState': 'REVIEW_REQUIRED',
      })
        .select('title status area dealerName proofs updatedAt')
        .limit(25)
        .lean(),
    ]);

    return res.json({
      success: true,
      data: { submittedTasks, fieldProofTasks },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
  }
});

router.post(
  '/parikshak/verify/:taskId',
  requireModule('parikshak'),
  isTeamLeadOrAbove,
  async (req, res) => {
    try {
      const task = await ControlTask.findById(req.params.taskId);
      if (!task) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Task not found' });
      }
      if (!canAccessTenantDoc(req, task)) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
      }

      const { decision = 'VERIFIED', note = '', evidenceRef } = req.body;
      const nextStatus = decision === 'VERIFIED' ? 'APPROVED' : 'BLOCKED';
      const effectiveEvidence =
        evidenceRef !== undefined ? String(evidenceRef || '').trim() : task.evidenceRef;

      const transitionCheck = validateLifecycleTransition({
        currentStatus: task.status,
        nextStatus,
      });
      if (!transitionCheck.allowed) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          code: transitionCheck.code,
          message: transitionCheck.reason,
        });
      }

      const evidenceCheck = validateEvidenceForTransition({
        nextStatus,
        evidenceRef: effectiveEvidence,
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
        nextStatus,
        actorType: 'HUMAN',
      });
      if (!reviewCheck.allowed) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          code: 'independent_review_required',
          message: reviewCheck.reason,
        });
      }

      const prevStatus = task.status;
      const traceId = task.traceId || newTraceId('qa');
      task.traceId = traceId;
      if (evidenceRef !== undefined) task.evidenceRef = String(evidenceRef || '').trim();

      if (decision === 'VERIFIED') {
        task.status = 'APPROVED';
        task.approvedBy = req.user._id;
        task.approvedAt = new Date();
        task.blockedSince = null;
        task.approvalNote = note || `Verified by PARIKSHAK QA (${req.user.name})`;
      } else {
        task.status = 'BLOCKED';
        task.reopenedCount = Number(task.reopenedCount || 0) + 1;
        task.blockedSince = new Date();
        task.blockerReason = note || `Rejected in PARIKSHAK QA review by ${req.user.name}`;
      }
      task.transitionLog = [
        ...(Array.isArray(task.transitionLog) ? task.transitionLog : []),
        {
          fromState: prevStatus,
          toState: task.status,
          actorId: req.user._id,
          actorName: req.user.name || req.user.email || 'Reviewer',
          source: 'parikshak_qa',
          traceId,
          evidenceRef: task.evidenceRef || '',
          note: note || `PARIKSHAK ${decision}`,
          timestamp: new Date(),
        },
      ];
      await task.save();

      return res.json({
        success: true,
        message: `Task ${decision === 'VERIFIED' ? 'verified & accepted' : 'returned for rework'}`,
        data: { task },
      });
    } catch (error) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
    }
  }
);

export default router;

