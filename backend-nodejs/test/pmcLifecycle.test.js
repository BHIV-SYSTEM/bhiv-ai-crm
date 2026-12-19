import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import ControlTask from '../src/models/ControlTask.js';
import {
  CONTROL_TASK_TRANSITIONS,
  isIdempotentTransitionReplay,
  validateAssignmentAndDependencies,
  validateEvidenceForTransition,
  validateIndependentReviewDecision,
  validateLifecycleTransition,
} from '../src/services/pmcService.js';

test('CONTROL_TASK_TRANSITIONS enforces canonical PMC lifecycle and blocks invalid jumps', () => {
  assert.ok(CONTROL_TASK_TRANSITIONS.PENDING.includes('IN_PROGRESS'));
  assert.deepEqual(CONTROL_TASK_TRANSITIONS.COMPLETED, []);

  // Valid progression
  assert.equal(validateLifecycleTransition({ currentStatus: 'PENDING', nextStatus: 'IN_PROGRESS' }).allowed, true);
  assert.equal(validateLifecycleTransition({ currentStatus: 'IN_PROGRESS', nextStatus: 'SUBMITTED' }).allowed, true);
  assert.equal(validateLifecycleTransition({ currentStatus: 'SUBMITTED', nextStatus: 'APPROVED' }).allowed, true);
  assert.equal(validateLifecycleTransition({ currentStatus: 'APPROVED', nextStatus: 'COMPLETED' }).allowed, true);

  // Invalid jumps
  const jump = validateLifecycleTransition({ currentStatus: 'PENDING', nextStatus: 'APPROVED' });
  assert.equal(jump.allowed, false);
  assert.equal(jump.code, 'INVALID_STATE_TRANSITION');

  const reopenClosed = validateLifecycleTransition({ currentStatus: 'COMPLETED', nextStatus: 'IN_PROGRESS' });
  assert.equal(reopenClosed.allowed, false);
  assert.equal(reopenClosed.code, 'INVALID_STATE_TRANSITION');
});

test('validateEvidenceForTransition requires evidenceRef on submission, approval, and closure', () => {
  for (const status of ['SUBMITTED', 'APPROVED', 'COMPLETED']) {
    const missing = validateEvidenceForTransition({ nextStatus: status, evidenceRef: '   ' });
    assert.equal(missing.allowed, false);
    assert.equal(missing.code, 'EVIDENCE_REQUIRED');

    const present = validateEvidenceForTransition({ nextStatus: status, evidenceRef: 'bucket://proof/trc_123' });
    assert.equal(present.allowed, true);
  }

  assert.equal(validateEvidenceForTransition({ nextStatus: 'IN_PROGRESS', evidenceRef: '' }).allowed, true);
  assert.equal(validateEvidenceForTransition({ nextStatus: 'BLOCKED', evidenceRef: '' }).allowed, true);
});

test('isIdempotentTransitionReplay detects duplicate transitionKey retries cleanly', () => {
  const task = { lastTransitionKey: 'retry-key-001' };
  assert.equal(isIdempotentTransitionReplay({ task, transitionKey: 'retry-key-001' }), true);
  assert.equal(isIdempotentTransitionReplay({ task, transitionKey: 'retry-key-002' }), false);
  assert.equal(isIdempotentTransitionReplay({ task, transitionKey: '' }), false);
});

test('validateAssignmentAndDependencies enforces owner, reviewer, dependency completion, and capability readiness', async () => {
  const noOwner = await validateAssignmentAndDependencies({
    task: { reviewerId: 'rev-1' },
    tenantId: 't1',
  });
  assert.equal(noOwner.allowed, false);
  assert.equal(noOwner.code, 'OWNER_CONFIRMATION_REQUIRED');

  const noReviewer = await validateAssignmentAndDependencies({
    task: { assignedTo: 'u-1' },
    tenantId: 't1',
  });
  assert.equal(noReviewer.allowed, false);
  assert.equal(noReviewer.code, 'REVIEWER_CONFIRMATION_REQUIRED');

  // Blocking dependency
  const blocked = await validateAssignmentAndDependencies({
    task: {
      assignedTo: 'u-1',
      reviewerId: 'rev-1',
      dependsOnTaskIds: ['dep-1', 'dep-2'],
    },
    tenantId: 't1',
    findTasksByIds: async () => [
      { _id: 'dep-1', status: 'COMPLETED' },
      { _id: 'dep-2', status: 'IN_PROGRESS' },
    ],
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.code, 'DEPENDENCY_BLOCKED');
  assert.deepEqual(blocked.blockingTaskIds, ['dep-2']);

  // Resolved dependencies
  const unblocked = await validateAssignmentAndDependencies({
    task: {
      assignedTo: 'u-1',
      reviewerId: 'rev-1',
      dependsOnTaskIds: ['dep-1', 'dep-2'],
    },
    tenantId: 't1',
    findTasksByIds: async () => [
      { _id: 'dep-1', status: 'COMPLETED' },
      { _id: 'dep-2', status: 'APPROVED' },
    ],
  });
  assert.equal(unblocked.allowed, true);

  // Inactive AI agent rejected
  const inactiveAgent = await validateAssignmentAndDependencies({
    task: {
      assignedTo: 'u-1',
      reviewerId: 'rev-1',
      capabilityRef: { actorType: 'AI_AGENT', agentAccountId: 'ag-1' },
    },
    tenantId: 't1',
    findAgentById: async () => ({ _id: 'ag-1', isActive: false }),
  });
  assert.equal(inactiveAgent.allowed, false);
  assert.equal(inactiveAgent.code, 'CAPABILITY_NOT_APPROVED');

  // Active AI agent allowed
  const activeAgent = await validateAssignmentAndDependencies({
    task: {
      assignedTo: 'u-1',
      reviewerId: 'rev-1',
      capabilityRef: { actorType: 'AI_AGENT', agentAccountId: 'ag-1' },
    },
    tenantId: 't1',
    findAgentById: async () => ({ _id: 'ag-1', isActive: true }),
  });
  assert.equal(activeAgent.allowed, true);
});

test('ControlTask schema validates PMC linkage, idempotencyKey, sourceId, and capabilityRef fields', () => {
  const doc = new ControlTask({
    tenant_id: 'comp_test',
    projectId: 'prj_abc123',
    milestoneId: 'ms_xyz789',
    assignedTo: new mongoose.Types.ObjectId(),
    assignedBy: new mongoose.Types.ObjectId(),
    reviewerId: new mongoose.Types.ObjectId(),
    sourceSystem: 'agent_builder',
    sourceId: 'ext-task-42',
    idempotencyKey: 'idem-42',
    correlationId: 'corr-42',
    traceId: 'trc_42',
    capabilityRef: {
      actorType: 'AI_AGENT',
      agentAccountId: new mongoose.Types.ObjectId(),
      capabilityKey: 'coding_agent',
    },
    dependsOnTaskIds: [new mongoose.Types.ObjectId()],
    title: 'Verify PMC lifecycle contract',
  });
  assert.equal(doc.validateSync(), undefined);
});

test('Independent review still blocks assignee and AI_AGENT self-approval', () => {
  assert.equal(
    validateIndependentReviewDecision({
      task: { assignedTo: 'u-1' },
      actorUser: { _id: 'u-1', role: 'team_lead' },
      nextStatus: 'APPROVED',
      actorType: 'HUMAN',
    }).allowed,
    false
  );
  assert.equal(
    validateIndependentReviewDecision({
      task: { assignedTo: 'u-1' },
      actorUser: { _id: 'u-2', role: 'dept_manager' },
      nextStatus: 'APPROVED',
      actorType: 'AI_AGENT',
    }).allowed,
    false
  );
});
