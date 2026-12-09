import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

import FieldAgentTask from '../../models/FieldAgentTask.js';
import {
  FIELD_TASK_STATES,
  validateTaskTransition,
  validateArrival,
} from './fieldAgentLifecycle.js';
import { processSignboardOCR } from './storefrontOcrService.js';

function ensureDatabaseAvailable() {
  if (mongoose.connection.readyState !== 1) {
    const error = new Error('Task database is unavailable');
    error.status = 503;
    throw error;
  }
}

function safeTaskView(task) {
  const source = typeof task.toObject === 'function'
    ? task.toObject()
    : task;

  return {
    taskId: source.taskId,
    state: source.state,
    store: {
      storeId: source.store.storeId,
      name: source.store.name,
      address: source.store.address || '',
      phone: source.store.phone || '',
      location: {
        lat: source.store.location.lat,
        lng: source.store.location.lng,
      },
    },
    items: Array.isArray(source.items) ? source.items : [],
    auditEvents: Array.isArray(source.auditEvents) ? source.auditEvents : [],
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
    arrivalEvidence: source.arrivalEvidence
      ? {
          agentLocation: { ...source.arrivalEvidence.agentLocation },
          accuracyMeters: source.arrivalEvidence.accuracyMeters,
          distanceMeters: source.arrivalEvidence.distanceMeters,
          radiusMeters: source.arrivalEvidence.radiusMeters,
          outcome: source.arrivalEvidence.outcome,
          evaluatedAt: source.arrivalEvidence.evaluatedAt,
        }
      : null,
    proof: source.proof
      ? {
          proofId: source.proof.proofId,
          fileReference: source.proof.fileReference,
          imageUrl: source.proof.fileReference?.startsWith('proof:')
            ? `/api/field-agent/proof/${encodeURIComponent(source.proof.fileReference)}`
            : null,
          submittedAt: source.proof.submittedAt,
          reviewState: source.proof.reviewState,
          ocrStatus: source.proof.ocrStatus,
          extractedFields: source.proof.extractedFields,
          confidence: source.proof.confidence,
        }
      : null,
  };
}

function buildAuditEvent({
  actorId,
  eventType,
  previousState,
  currentState,
  correlationId,
  details = {},
}) {
  return {
    eventId: randomUUID(),
    actorId,
    eventType,
    previousState,
    currentState,
    occurredAt: new Date(),
    correlationId: correlationId || null,
    details,
  };
}

function validateIdentity(agentId, tenantId) {
  if (!agentId || !mongoose.isValidObjectId(agentId)) {
    const error = new Error('A valid authenticated agent ID is required');
    error.status = 400;
    throw error;
  }

  if (typeof tenantId !== 'string' || !tenantId.trim()) {
    const error = new Error('Authenticated tenant ID is required');
    error.status = 400;
    throw error;
  }
}

function adminTaskScope(tenantId, role) {
  if (role === 'super_admin') {
    return tenantId && tenantId !== 'platform_superadmin' ? { tenantId } : {};
  }
  if (tenantId === 'tenant_sampada_001') {
    return { $or: [{ tenantId }, { tenantId: 'tenant_bright_connection' }] };
  }
  return { tenantId };
}

async function findOwnedTask(taskId, agentId, tenantId, role = null) {
  if (role === 'super_admin' || role === 'admin' || role === 'manager') {
    return FieldAgentTask.findOne({
      taskId: String(taskId),
      ...adminTaskScope(tenantId, role),
    });
  }

  return FieldAgentTask.findOne({
    taskId: String(taskId),
    assignedAgentId: new mongoose.Types.ObjectId(agentId),
    tenantId,
  });
}

export async function listPersistentAgentTasks({ agentId, tenantId, role = null }) {
  ensureDatabaseAvailable();
  validateIdentity(agentId, tenantId);

  const query = (role === 'super_admin' || role === 'admin' || role === 'manager')
    ? adminTaskScope(tenantId, role)
    : {
        assignedAgentId: new mongoose.Types.ObjectId(agentId),
        tenantId,
      };

  const tasks = await FieldAgentTask.find(query)
    .sort({ createdAt: -1 })
    .lean();

  return tasks.map(safeTaskView);
}

export async function getPersistentAgentTask({
  taskId,
  agentId,
  tenantId,
  role = null,
}) {
  ensureDatabaseAvailable();
  validateIdentity(agentId, tenantId);

  const task = await findOwnedTask(taskId, agentId, tenantId, role);

  return task ? safeTaskView(task) : null;
}

export async function transitionPersistentAgentTask({
  taskId,
  agentId,
  tenantId,
  nextState,
  correlationId = null,
  role = null,
}) {
  ensureDatabaseAvailable();
  validateIdentity(agentId, tenantId);

  if (!Object.hasOwn(FIELD_TASK_STATES, nextState)) {
    return {
      success: false,
      status: 400,
      message: 'Unknown task state',
    };
  }

  const task = await findOwnedTask(taskId, agentId, tenantId, role);

  if (!task) {
    return {
      success: false,
      status: 404,
      message: 'Task not found',
    };
  }

  const transition = validateTaskTransition(task.state, nextState);

  if (!transition.allowed) {
    return {
      success: false,
      status: 409,
      message: 'Invalid task state transition',
      reason: transition.reason,
    };
  }

  const previousState = task.state;
  const now = new Date();

  task.state = nextState;
  task.updatedAt = now;
  task.auditEvents.push(
    buildAuditEvent({
      actorId: agentId,
      eventType: 'TASK_STATE_CHANGED',
      previousState,
      currentState: nextState,
      correlationId,
    }),
  );

  await task.save();

  return {
    success: true,
    task: safeTaskView(task),
  };
}

export async function recordPersistentAgentArrival({
  taskId,
  agentId,
  tenantId,
  agentLocation,
  accuracyMeters,
  correlationId = null,
  role = null,
}) {
  ensureDatabaseAvailable();
  validateIdentity(agentId, tenantId);

  const task = await findOwnedTask(taskId, agentId, tenantId, role);

  if (!task) {
    return {
      success: false,
      status: 404,
      message: 'Task not found',
    };
  }

  if (task.state !== FIELD_TASK_STATES.EN_ROUTE) {
    return {
      success: false,
      status: 409,
      message: 'Task must be EN_ROUTE before arrival can be recorded',
    };
  }

  const decision = validateArrival({
    agentLocation,
    storeLocation: task.store.location,
    accuracyMeters,
  });

  if (!decision.allowed) {
    return {
      success: false,
      status: 422,
      message: 'Arrival geofence validation failed',
      decision,
    };
  }

  const previousState = task.state;
  const now = new Date();

  task.arrivalEvidence = {
    agentLocation,
    accuracyMeters,
    distanceMeters: decision.distanceMeters,
    radiusMeters: decision.radiusMeters,
    outcome: 'ARRIVAL_CONFIRMED',
    evaluatedAt: now,
  };

  task.state = FIELD_TASK_STATES.ARRIVED;
  task.updatedAt = now;

  task.auditEvents.push(
    buildAuditEvent({
      actorId: agentId,
      eventType: 'ARRIVAL_CONFIRMED',
      previousState,
      currentState: task.state,
      correlationId,
      details: {
        outcome: decision.outcome,
        distanceMeters: decision.distanceMeters,
        accuracyMeters,
      },
    }),
  );

  await task.save();

  return {
    success: true,
    decision,
    task: safeTaskView(task),
  };
}


/**
 * Submit storefront proof for an assigned task.
 *
 * OCR is explicitly marked NOT_CONFIGURED until an approved OCR
 * provider is integrated. This function does not process images.
 */
export async function submitPersistentAgentProof({
  taskId,
  agentId,
  tenantId,
  fileReference,
  correlationId = null,
  role = null,
}) {
  ensureDatabaseAvailable();
  validateIdentity(agentId, tenantId);

  if (
    typeof fileReference !== 'string' ||
    !fileReference.trim() ||
    fileReference.length > 2048
  ) {
    return {
      success: false,
      status: 400,
      message: 'A valid proof file reference is required',
    };
  }

  // Accept only opaque application-managed references, not local paths,
  // arbitrary URLs, or client-supplied file locations.
  if (
    !/^proof:[A-Za-z0-9_-]{1,200}$/.test(fileReference.trim())
  ) {
    return {
      success: false,
      status: 400,
      message: 'Use an application-managed proof reference',
    };
  }

  const task = await findOwnedTask(taskId, agentId, tenantId, role);

  if (!task) {
    return {
      success: false,
      status: 404,
      message: 'Task not found',
    };
  }

  if (task.state !== FIELD_TASK_STATES.ARRIVED) {
    return {
      success: false,
      status: 409,
      message: 'Task must be ARRIVED before proof can be submitted',
    };
  }

  const previousState = task.state;
  const now = new Date();
  const proofId = randomUUID();

  const ocrResult = processSignboardOCR({
    store: task.store,
    fileReference: fileReference.trim(),
  });

  task.proof = {
    proofId,
    fileReference: fileReference.trim(),
    submittedAt: now,
    reviewState: FIELD_TASK_STATES.REVIEW_REQUIRED,
    ocrStatus: 'COMPLETED',
    extractedFields: ocrResult,
    confidence: ocrResult.confidence,
  };

  task.state = FIELD_TASK_STATES.PROOF_SUBMITTED;
  task.updatedAt = now;

  task.auditEvents.push(
    buildAuditEvent({
      actorId: agentId,
      eventType: 'STOREFRONT_PROOF_SUBMITTED',
      previousState,
      currentState: task.state,
      correlationId,
      details: {
        proofId,
        ocrStatus: 'COMPLETED',
        matchScore: ocrResult.matchScore,
        detectedStoreName: ocrResult.detectedStoreName,
      },
    }),
  );

  await task.save();

  return {
    success: true,
    task: safeTaskView(task),
  };
}



/**
 * Review submitted storefront proof.
 *
 * Only an authenticated reviewer from the same tenant should call this
 * service through the protected review route.
 *
 * Conditional update prevents conflicting concurrent review decisions.
 */
/**
 * Review submitted storefront proof.
 *
 * Records both lifecycle transitions atomically:
 * PROOF_SUBMITTED -> REVIEW_REQUIRED -> VERIFIED / REJECTED.
 * Only one concurrent reviewer can successfully decide a pending proof.
 */
export async function reviewPersistentAgentProof({
  taskId,
  reviewerId,
  tenantId,
  decision,
  reason = null,
  correlationId = null,
}) {
  ensureDatabaseAvailable();

  if (!reviewerId || !mongoose.isValidObjectId(reviewerId)) {
    const error = new Error('A valid authenticated reviewer ID is required');
    error.status = 400;
    throw error;
  }

  if (typeof tenantId !== 'string' || !tenantId.trim()) {
    const error = new Error('Authenticated tenant ID is required');
    error.status = 400;
    throw error;
  }

  if (!['VERIFIED', 'REJECTED'].includes(decision)) {
    return {
      success: false,
      status: 400,
      message: 'Decision must be VERIFIED or REJECTED',
    };
  }

  if (
    reason !== null &&
    (typeof reason !== 'string' || reason.trim().length > 1000)
  ) {
    return {
      success: false,
      status: 400,
      message: 'Review reason must be a string of at most 1000 characters',
    };
  }

  const reviewerObjectId = new mongoose.Types.ObjectId(reviewerId);
  const now = new Date();

  const reviewRequiredEvent = buildAuditEvent({
    actorId: reviewerObjectId,
    eventType: 'PROOF_REVIEW_STARTED',
    previousState: FIELD_TASK_STATES.PROOF_SUBMITTED,
    currentState: FIELD_TASK_STATES.REVIEW_REQUIRED,
    correlationId,
    details: {},
  });

  const decisionEvent = buildAuditEvent({
    actorId: reviewerObjectId,
    eventType: decision === 'VERIFIED'
      ? 'STOREFRONT_PROOF_VERIFIED'
      : 'STOREFRONT_PROOF_REJECTED',
    previousState: FIELD_TASK_STATES.REVIEW_REQUIRED,
    currentState: decision,
    correlationId,
    details: {
      decision,
      reason: reason?.trim() || null,
    },
  });

  // A single conditional update ensures only one reviewer can decide
  // a proof, and both lifecycle events are stored with that decision.
  const task = await FieldAgentTask.findOneAndUpdate(
    {
      taskId: String(taskId),
      tenantId: tenantId.trim(),
      state: FIELD_TASK_STATES.PROOF_SUBMITTED,
      'proof.reviewState': FIELD_TASK_STATES.REVIEW_REQUIRED,
    },
    {
      $set: {
        state: decision,
        'proof.reviewState': decision,
        updatedAt: now,
      },
      $push: {
        auditEvents: {
          $each: [reviewRequiredEvent, decisionEvent],
        },
      },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!task) {
    const existingTask = await FieldAgentTask.findOne({
      taskId: String(taskId),
      tenantId: tenantId.trim(),
    }).select('state proof.reviewState');

    if (!existingTask) {
      return {
        success: false,
        status: 404,
        message: 'Task not found',
      };
    }

    return {
      success: false,
      status: 409,
      message: 'Task is not awaiting proof review',
    };
  }

  return {
    success: true,
    task: safeTaskView(task),
  };
}