import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

const departmentSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    name: {
      type: String,
      required: [true, 'Department name is required'],
      trim: true,
    },
    code: {
      type: String,
      required: [true, 'Department code is required'],
      uppercase: true,
      trim: true,
    },
    description: { type: String, default: '', trim: true },
    moduleKey: { type: String, default: '', trim: true },
    managerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    budgetLimit: { type: Number, default: 0, min: 0 },
    targetSummary: { type: String, default: '', trim: true },
    isActive: { type: Boolean, default: true, index: true },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

departmentSchema.index({ tenant_id: 1, code: 1 }, { unique: true });

const Department =
  mongoose.models.Department || mongoose.model('Department', departmentSchema);

export default Department;

