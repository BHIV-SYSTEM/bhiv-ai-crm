import crypto from 'node:crypto';

export function newTraceId(prefix = 'trc') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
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

