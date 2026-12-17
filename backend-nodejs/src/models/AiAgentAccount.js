import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID, USER_ROLES } from '../config/constants.js';

const aiAgentAccountSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      required: true,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    name: {
      type: String,
      required: [true, 'Agent account name is required'],
      trim: true,
    },
    agentType: {
      type: String,
      enum: [
        'SALES_COACH',
        'INVENTORY_PLANNER',
        'FINANCE_ANALYST',
        'OPS_VERIFIER',
        'MARKETING_OPTIMIZER',
      ],
      default: 'INVENTORY_PLANNER',
    },
    roleScope: {
      type: String,
      enum: Object.values(USER_ROLES),
      default: USER_ROLES.DEPT_MANAGER,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
    },
    allowedCapabilities: {
      type: [String],
      default: ['inventory', 'orders', 'reports'],
    },
    executionMode: {
      type: String,
      enum: ['ADVISORY_ONLY', 'SUGGEST_AND_QUEUE_APPROVAL'],
      default: 'ADVISORY_ONLY',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastRunAt: {
      type: Date,
      default: null,
    },
    lastSummary: {
      type: String,
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

aiAgentAccountSchema.index({ tenant_id: 1, agentType: 1 });

const AiAgentAccount =
  mongoose.models.AiAgentAccount || mongoose.model('AiAgentAccount', aiAgentAccountSchema);

export default AiAgentAccount;

