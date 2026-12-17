import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

// Project Schema
const projectSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  tenant_id: { type: String, default: DEFAULT_TENANT_ID, index: true, trim: true },
  portfolioName: { type: String, default: 'Core Delivery', trim: true },
  name: { type: String, required: true },
  description: { type: String, default: '' },
  status: { type: String, default: 'ACTIVE' },
  freshnessState: {
    type: String,
    enum: ['LIVE', 'STALE', 'MISSING', 'BLOCKED', 'UNKNOWN'],
    default: 'LIVE',
  },
  sourceSystem: { type: String, default: 'setu_pmc', trim: true },
  sourceId: { type: String, default: '', trim: true },
  traceId: { type: String, default: '', trim: true },
  evidenceRef: { type: String, default: '', trim: true },
  departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  dueDate: { type: Date, default: null },
  lastSyncedAt: { type: Date, default: Date.now },
  created_at: { type: String, default: () => new Date().toISOString() }
}, { timestamps: true });

// Milestone Schema
const milestoneSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  tenant_id: { type: String, default: DEFAULT_TENANT_ID, index: true, trim: true },
  name: { type: String, required: true },
  project_id: { type: String, required: true, index: true },
  description: { type: String, default: '' },
  status: { type: String, default: 'IN_PROGRESS' },
  evidenceRef: { type: String, default: '', trim: true },
  traceId: { type: String, default: '', trim: true },
  dueDate: { type: Date, default: null },
  completedAt: { type: Date, default: null },
}, { timestamps: true });

// Task Schema
const taskSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  tenant_id: { type: String, default: DEFAULT_TENANT_ID, index: true, trim: true },
  name: { type: String, required: true },
  project_id: { type: String, required: true, index: true },
  milestone_id: { type: String, default: null },
  description: { type: String, default: '' },
  dependencies: { type: [String], default: [] },
  state: { type: String, default: 'PENDING' },
  created_at: { type: String, default: () => new Date().toISOString() },
  updated_at: { type: String, default: () => new Date().toISOString() }
}, { timestamps: true });

// Assignment Schema
const assignmentSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  tenant_id: { type: String, default: DEFAULT_TENANT_ID, index: true, trim: true },
  task_id: { type: String, required: true, index: true },
  resource_id: { type: String, required: true },
  assigned_at: { type: String, default: () => new Date().toISOString() }
}, { timestamps: true });

export const Project = mongoose.models.Project || mongoose.model('Project', projectSchema);
export const Milestone = mongoose.models.Milestone || mongoose.model('Milestone', milestoneSchema);
export const Task = mongoose.models.Task || mongoose.model('Task', taskSchema);
export const Assignment = mongoose.models.Assignment || mongoose.model('Assignment', assignmentSchema);
