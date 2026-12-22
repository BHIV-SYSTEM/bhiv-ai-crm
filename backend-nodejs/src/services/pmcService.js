import crypto from 'node:crypto';
import ControlTask from '../models/ControlTask.js';
import AiAgentAccount from '../models/AiAgentAccount.js';

export const CONTROL_TASK_TRANSITIONS = {
  PENDING: ['IN_PROGRESS', 'BLOCKED', 'ESCALATED'],
  IN_PROGRESS: ['SUBMITTED', 'BLOCKED', 'ESCALATED', 'PENDING'],
  BLOCKED: ['IN_PROGRESS', 'ESCALATED', 'PENDING'],
  ESCALATED: ['IN_PROGRESS', 'BLOCKED', 'APPROVED'],
  SUBMITTED: ['APPROVED', 'BLOCKED', 'ESCALATED'],
  APPROVED: ['COMPLETED', 'BLOCKED'],
  COMPLETED: [],
};

export function newTraceId(prefix = 'trc') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

/**
 * Validates allowed state transitions in the canonical SETU PMC lifecycle.
 */
export function validateLifecycleTransition({ currentStatus, nextStatus }) {
  if (!nextStatus) {
    return { allowed: false, code: 'INVALID_STATE_TRANSITION', reason: 'Target status is required.' };
  }
  if (currentStatus === nextStatus) {
    return { allowed: true, noOp: true };
  }
  const allowedTargets = CONTROL_TASK_TRANSITIONS[currentStatus];
  if (!Array.isArray(allowedTargets)) {
    return {
      allowed: false,
      code: 'INVALID_STATE_TRANSITION',
      reason: `Unknown current task status '${currentStatus}'.`,
    };
  }
  if (!allowedTargets.includes(nextStatus)) {
    return {
      allowed: false,
      code: 'INVALID_STATE_TRANSITION',
      reason: `Cannot transition task from ${currentStatus} to ${nextStatus}. Allowed: ${allowedTargets.join(', ') || 'none'}.`,
    };
  }
  return { allowed: true };
}

/**
 * Enforces evidenceRef presence when submitting for verification or closing a task.
 */
export function validateEvidenceForTransition({ nextStatus, evidenceRef }) {
  if (!['SUBMITTED', 'APPROVED', 'COMPLETED'].includes(nextStatus)) {
    return { allowed: true };
  }
  if (!evidenceRef || !String(evidenceRef).trim()) {
    return {
      allowed: false,
      code: 'EVIDENCE_REQUIRED',
      reason: `Transitioning to ${nextStatus} requires a non-empty evidenceRef.`,
    };
  }
  return { allowed: true };
}

/**
 * Checks whether a transition with the same transitionKey was already applied.
 */
export function isIdempotentTransitionReplay({ task, transitionKey }) {
  const key = String(transitionKey || '').trim();
  if (!key || !task) return false;
  return task.lastTransitionKey === key;
}

/**
 * Validates owner/reviewer confirmation, internal task dependencies, and capability readiness
 * before authorising execution (transition to IN_PROGRESS).
 */
export async function validateAssignmentAndDependencies({
  task,
  tenantId,
  findTasksByIds = null,
  findAgentById = null,
}) {
  if (!task?.assignedTo) {
    return {
      allowed: false,
      code: 'OWNER_CONFIRMATION_REQUIRED',
      reason: 'Task must have a confirmed owner (assignedTo) before execution.',
    };
  }
  if (!task?.reviewerId) {
    return {
      allowed: false,
      code: 'REVIEWER_CONFIRMATION_REQUIRED',
      reason: 'Task must have a designated independent reviewer (reviewerId) before execution.',
    };
  }

  const depIds = Array.isArray(task.dependsOnTaskIds) ? task.dependsOnTaskIds.filter(Boolean) : [];
  if (depIds.length > 0) {
    const deps = findTasksByIds
      ? await findTasksByIds(depIds, tenantId)
      : await ControlTask.find({ _id: { $in: depIds }, tenant_id: tenantId })
          .select('_id title status')
          .lean();

    const incomplete = deps.filter((d) => !['APPROVED', 'COMPLETED'].includes(d.status));
    if (deps.length < depIds.length || incomplete.length > 0) {
      return {
        allowed: false,
        code: 'DEPENDENCY_BLOCKED',
        reason: 'One or more prerequisite dependency tasks are not yet approved/completed.',
        blockingTaskIds: incomplete.map((d) => String(d._id)),
      };
    }
  }

  const cap = task.capabilityRef || {};
  if (cap.actorType === 'AI_AGENT') {
    if (!cap.agentAccountId) {
      return {
        allowed: false,
        code: 'CAPABILITY_NOT_APPROVED',
        reason: 'AI_AGENT execution requires a valid agentAccountId.',
      };
    }
    const agent = findAgentById
      ? await findAgentById(cap.agentAccountId, tenantId)
      : await AiAgentAccount.findOne({ _id: cap.agentAccountId, tenant_id: tenantId })
          .select('_id isActive executionMode')
          .lean();

    if (!agent || !agent.isActive) {
      return {
        allowed: false,
        code: 'CAPABILITY_NOT_APPROVED',
        reason: 'Assigned AI Agent account is missing or inactive.',
      };
    }
  }

  return { allowed: true };
}

/**
 * Deterministic status semantics required by SETU PMC acceptance criteria:
 * LIVE, STALE, MISSING, BLOCKED, UNKNOWN remain distinct, timestamped, and reasoned.
 * Missing or stale data must NEVER appear healthy/LIVE.
 */
export function resolveFreshnessStatus({
  lastSyncedAt = null,
  isBlocked = false,
  hasMissingSource = false,
  staleThresholdMinutes = 120,
  now = new Date(),
} = {}) {
  if (isBlocked) {
    return {
      state: 'BLOCKED',
      reason: 'One or more dependencies or tasks are currently blocked/escalated.',
      lastSyncedAt,
    };
  }
  if (hasMissingSource) {
    return {
      state: 'MISSING',
      reason: 'Required external source link or reviewer/owner provenance is missing.',
      lastSyncedAt,
    };
  }
  if (!lastSyncedAt) {
    return {
      state: 'UNKNOWN',
      reason: 'No sync timestamp recorded yet; freshness cannot be verified.',
      lastSyncedAt: null,
    };
  }
  const syncDate = new Date(lastSyncedAt);
  if (Number.isNaN(syncDate.getTime())) {
    return {
      state: 'UNKNOWN',
      reason: 'Invalid sync timestamp.',
      lastSyncedAt: null,
    };
  }
  const ageMinutes = Math.max(0, (now.getTime() - syncDate.getTime()) / 60000);
  if (ageMinutes > staleThresholdMinutes) {
    return {
      state: 'STALE',
      reason: `Last updated ${Math.round(ageMinutes)} min ago (threshold ${staleThresholdMinutes} min).`,
      lastSyncedAt: syncDate.toISOString(),
    };
  }
  return {
    state: 'LIVE',
    reason: `Verified within last ${Math.round(ageMinutes)} min.`,
    lastSyncedAt: syncDate.toISOString(),
  };
}

/**
 * Prevents self-approval by assignee or AI-agent actor when closing/accepting work.
 */
export function validateIndependentReviewDecision({
  task,
  actorUser,
  nextStatus,
  actorType = 'HUMAN',
}) {
  if (nextStatus !== 'APPROVED') {
    return { allowed: true };
  }
  if (actorType === 'AI_AGENT') {
    return {
      allowed: false,
      reason: 'AI Agent accounts cannot self-approve or bypass human/independent verification.',
    };
  }
  if (
    task?.assignedTo &&
    actorUser?._id &&
    String(task.assignedTo) === String(actorUser._id) &&
    actorUser.role !== 'super_admin' &&
    actorUser.role !== 'tenant_owner'
  ) {
    return {
      allowed: false,
      reason: 'Independent review required: assignee cannot self-approve their own submitted task.',
    };
  }
  return { allowed: true };
}

/**
 * Computes actual/historical PMC metrics and honest INSUFFICIENT_DATA-aware forecasting.
 */
export function computePmcHistoricalAndForecast({ projects = [], milestones = [], tasks = [] } = {}) {
  const now = new Date();
  const assignedCount = tasks.length;
  const closedTasks = tasks.filter((t) => ['APPROVED', 'COMPLETED'].includes(t.status));
  const deliveredCount = closedTasks.length;

  let onTimeCount = 0;
  let lateCount = 0;
  for (const t of closedTasks) {
    if (!t.dueDate) {
      onTimeCount += 1;
      continue;
    }
    const doneAt = new Date(t.approvedAt || t.submittedAt || t.updatedAt || now);
    if (doneAt <= new Date(t.dueDate)) {
      onTimeCount += 1;
    } else {
      lateCount += 1;
    }
  }

  const reopenedCount = tasks.reduce((s, t) => s + Number(t.reopenedCount || 0), 0);
  const blockedTasks = tasks.filter((t) => ['BLOCKED', 'ESCALATED'].includes(t.status));
  const blockerHoursTotal = blockedTasks.reduce((s, t) => {
    const start = t.blockedSince ? new Date(t.blockedSince) : new Date(t.updatedAt || now);
    return s + Math.max(0, (now.getTime() - start.getTime()) / 3600000);
  }, 0);

  const submittedOrClosed = tasks.filter((t) =>
    ['SUBMITTED', 'APPROVED', 'COMPLETED'].includes(t.status)
  );
  const withEvidence = submittedOrClosed.filter((t) => Boolean(t.evidenceRef && String(t.evidenceRef).trim()));
  const evidenceCompletenessPct =
    submittedOrClosed.length > 0
      ? Math.round((withEvidence.length / submittedOrClosed.length) * 100)
      : 0;

  const actualHistorical = {
    projectsCount: projects.length,
    milestonesTotal: milestones.length,
    milestonesCompleted: milestones.filter((m) => m.status === 'COMPLETED').length,
    assignedCount,
    deliveredCount,
    deliveryRatePct: assignedCount > 0 ? Math.round((deliveredCount / assignedCount) * 100) : 0,
    onTimeCount,
    lateCount,
    reopenedCount,
    blockedCount: blockedTasks.length,
    avgBlockerHours: blockedTasks.length > 0 ? Number((blockerHoursTotal / blockedTasks.length).toFixed(1)) : 0,
    evidenceCompletenessPct,
    sourceFreshness: now.toISOString(),
    definitions: {
      deliveryRatePct: 'closed_or_approved_tasks / total_assigned_tasks * 100',
      evidenceCompletenessPct: 'tasks_with_evidenceRef / submitted_or_closed_tasks * 100',
    },
  };

  // Predictive intelligence: only forecast when historical sample is sufficient (>= 5 tasks & >= 3 delivered)
  if (assignedCount < 5 || deliveredCount < 3) {
    return {
      actualHistorical,
      predictiveForecast: {
        status: 'INSUFFICIENT_DATA',
        reason: `Need at least 5 assigned tasks and 3 completed deliveries for calibrated forecasting (current: ${assignedCount} assigned, ${deliveredCount} delivered).`,
        estimatedRemainingDays: null,
        confidence: null,
        dataWindow: 'Current tenant history',
        assumptions: ['Minimum evidence threshold: 5 tasks, 3 closed deliveries'],
        freshness: now.toISOString(),
      },
    };
  }

  const remaining = Math.max(0, assignedCount - deliveredCount);
  const onTimeRatio = deliveredCount > 0 ? onTimeCount / deliveredCount : 0;
  const riskPenalty = blockedTasks.length * 1.5 + reopenedCount * 0.5;
  const estimatedRemainingDays = remaining === 0 ? 0 : Number((remaining * 1.2 + riskPenalty).toFixed(1));
  const confidence = onTimeRatio >= 0.8 && blockedTasks.length === 0 ? 'HIGH' : onTimeRatio >= 0.5 ? 'MEDIUM' : 'LOW';

  return {
    actualHistorical,
    predictiveForecast: {
      status: 'PROTOTYPE_ESTIMATE',
      reason: 'Estimated from observed tenant closure ratio and active blocker count.',
      estimatedRemainingDays,
      confidence,
      horizon: `${Math.max(1, Math.ceil(estimatedRemainingDays || 1))} days`,
      dataWindow: `Last ${assignedCount} tasks (${deliveredCount} delivered)`,
      assumptions: [
        'Assumes current team throughput remains steady',
        'Each active blocker adds +1.5 days risk buffer',
      ],
      freshness: now.toISOString(),
    },
  };
}

