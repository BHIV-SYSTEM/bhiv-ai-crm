import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

const controlTaskSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      required: true,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
      index: true,
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Team',
      default: null,
      index: true,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    reviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    sourceSystem: {
      type: String,
      trim: true,
      default: 'setu_control_centre',
    },
    sourceId: {
      type: String,
      trim: true,
      default: '',
    },
    traceId: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    evidenceRef: {
      type: String,
      trim: true,
      default: '',
    },
    reopenedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    blockedSince: {
      type: Date,
      default: null,
    },
    transitionLog: [
      {
        fromState: { type: String, default: '' },
        toState: { type: String, required: true },
        actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        actorName: { type: String, default: '' },
        source: { type: String, default: 'setu_ui' },
        traceId: { type: String, default: '' },
        evidenceRef: { type: String, default: '' },
        note: { type: String, default: '' },
        timestamp: { type: Date, default: Date.now },
      },
    ],
    title: {
      type: String,
      required: [true, 'Task title is required'],
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    priority: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
      default: 'MEDIUM',
    },
    status: {
      type: String,
      enum: ['PENDING', 'IN_PROGRESS', 'SUBMITTED', 'BLOCKED', 'APPROVED', 'COMPLETED', 'ESCALATED'],
      default: 'PENDING',
      index: true,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    dependencies: {
      type: [String],
      default: [],
    },
    submissionNote: {
      type: String,
      trim: true,
      default: '',
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    blockerReason: {
      type: String,
      trim: true,
      default: '',
    },
    escalatedToLevel: {
      type: String,
      enum: ['NONE', 'TEAM_LEAD', 'DEPT_MANAGER', 'CXO', 'TENANT_OWNER'],
      default: 'NONE',
      index: true,
    },
    approvalNote: {
      type: String,
      trim: true,
      default: '',
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

controlTaskSchema.index({ tenant_id: 1, departmentId: 1, status: 1 });
controlTaskSchema.index({ tenant_id: 1, teamId: 1, status: 1 });
controlTaskSchema.index({ tenant_id: 1, assignedTo: 1, status: 1 });

const ControlTask = mongoose.models.ControlTask || mongoose.model('ControlTask', controlTaskSchema);

export default ControlTask;

