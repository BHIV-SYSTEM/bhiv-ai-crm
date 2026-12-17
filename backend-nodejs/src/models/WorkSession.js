import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

const workSessionSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      required: true,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Team',
      default: null,
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'ENDED'],
      default: 'ACTIVE',
      index: true,
    },
    workMode: {
      type: String,
      enum: ['OFFICE', 'FIELD', 'REMOTE'],
      default: 'OFFICE',
    },
    startedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    endedAt: {
      type: Date,
      default: null,
    },
    durationMinutes: {
      type: Number,
      default: 0,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    location: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      accuracyMeters: { type: Number, default: null },
    },
  },
  { timestamps: true }
);

workSessionSchema.index({ tenant_id: 1, userId: 1, status: 1, startedAt: -1 });

const WorkSession = mongoose.models.WorkSession || mongoose.model('WorkSession', workSessionSchema);

export default WorkSession;

