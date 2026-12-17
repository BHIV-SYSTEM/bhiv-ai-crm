import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

const teamSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: [true, 'Department is required'],
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Team name is required'],
      trim: true,
    },
    code: {
      type: String,
      required: [true, 'Team code is required'],
      uppercase: true,
      trim: true,
    },
    leadUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    memberIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    isActive: { type: Boolean, default: true, index: true },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

teamSchema.index({ tenant_id: 1, code: 1 }, { unique: true });

const Team = mongoose.models.Team || mongoose.model('Team', teamSchema);

export default Team;

