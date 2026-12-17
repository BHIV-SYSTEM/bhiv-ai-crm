import mongoose from 'mongoose';

const companySchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
    },
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    gstNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    industry: {
      type: String,
      trim: true,
      default: 'Logistics & Distribution',
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    defaultCheckInRadiusMeters: {
      type: Number,
      default: 500,
      min: 10,
      max: 50000,
    },
    maxCheckInRadiusMeters: {
      type: Number,
      default: null,
      min: 10,
      max: 50000,
    },
    minCheckInRadiusMeters: {
      type: Number,
      default: null,
      min: 10,
      max: 50000,
    },
    geofenceConfigVersion: {
      type: Number,
      default: 1,
      min: 1,
    },
    allocationPolicy: {
      mode: {
        type: String,
        enum: ['FCFS', 'PRIORITY'],
        default: 'FCFS',
      },
      priorityOrder: {
        type: [String],
        default: ['dealerTier', 'orderValue', 'outstandingStatus'],
      },
      allowPartialFulfillment: {
        type: Boolean,
        default: true,
      },
      maxOverdueRatioForPriority: {
        type: Number,
        default: 0.5,
        min: 0,
        max: 1,
      },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    ownerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    enabledModules: {
      crm: { type: Boolean, default: true },
      sales: { type: Boolean, default: true },
      logistics: { type: Boolean, default: true },
      inventory: { type: Boolean, default: true },
      bos: { type: Boolean, default: true },
      artha: { type: Boolean, default: true },
      sampada: { type: Boolean, default: true },
      niyantran: { type: Boolean, default: true },
      parikshak: { type: Boolean, default: true },
      marketing: { type: Boolean, default: true },
      pmc: { type: Boolean, default: true },
      ai_agents: { type: Boolean, default: true },
    },
    tenantPolicies: {
      maxUsers: { type: Number, default: 500, min: 1 },
      allowAuthorityDelegation: { type: Boolean, default: true },
      requireMappingApproval: { type: Boolean, default: true },
      enforceDepartmentIsolation: { type: Boolean, default: false },
    },
    rolePermissionMatrix: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

const Company = mongoose.models.Company || mongoose.model('Company', companySchema);

export default Company;

