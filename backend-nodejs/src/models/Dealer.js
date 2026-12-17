import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID, DEALER_TIER } from '../config/constants.js';

const dealerSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    customerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    tallyShopId: {
      type: String,
      default: null,
      trim: true,
    },
    tallyShopCode: {
      type: String,
      default: null,
      uppercase: true,
      trim: true,
    },
    ledgerCustomerName: {
      type: String,
      default: '',
      trim: true,
    },
    name: {
      type: String,
      required: [true, 'Dealer name is required'],
      trim: true,
    },
    shopName: {
      type: String,
      default: '',
      trim: true,
    },
    ownerName: {
      type: String,
      default: '',
      trim: true,
    },
    email: {
      type: String,
      default: '',
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
    },
    gstin: {
      type: String,
      default: '',
      uppercase: true,
      trim: true,
    },
    address: {
      type: String,
      default: '',
      trim: true,
    },
    area: {
      type: String,
      default: '',
      trim: true,
    },
    city: {
      type: String,
      default: '',
      trim: true,
    },
    geofence: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
    },
    tier: {
      type: String,
      enum: Object.values(DEALER_TIER),
      default: DEALER_TIER.STANDARD,
    },
    creditLimit: {
      type: Number,
      default: 500000,
      min: 0,
    },
    initialOutstanding: {
      type: Number,
      default: 0,
    },
    initialOverdue: {
      type: Number,
      default: 0,
    },
    checkInRadiusMeters: {
      type: Number,
      default: null,
      min: 10,
      max: 50000,
    },
    assignedSalesmanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    linkStatus: {
      type: String,
      enum: ['AUTO_LINKED', 'MANUAL_LINKED', 'UNLINKED_LEDGER', 'PORTAL_ONLY'],
      default: 'PORTAL_ONLY',
      index: true,
    },
    matchConfidence: {
      type: String,
      enum: ['EXACT_GSTIN', 'EXACT_PHONE', 'NAME_MATCH', 'MANUAL', 'NONE'],
      default: 'NONE',
    },
    linkedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    linkedAt: {
      type: Date,
      default: null,
    },
    mappingStatus: {
      type: String,
      enum: ['AUTO_APPROVED', 'PENDING_APPROVAL', 'APPROVED', 'CONFLICT', 'REJECTED'],
      default: 'AUTO_APPROVED',
      index: true,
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
    sourceIds: {
      tallyLedgerId: { type: String, default: null, trim: true },
      tallyShopCode: { type: String, default: null, trim: true },
      portalUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      mergedTallyShopIds: { type: [String], default: [] },
      mergedPortalUserIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    },
    provenance: {
      sourceSystem: { type: String, default: 'setu', trim: true },
      reportId: { type: String, default: null, trim: true },
      tallyAuthority: { type: Boolean, default: false },
      lastSyncedAt: { type: Date, default: null },
    },
    duplicateCandidates: [
      {
        candidateDealerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Dealer', default: null },
        candidateUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        matchReason: { type: String, default: '' },
        detectedAt: { type: Date, default: Date.now },
      },
    ],
    conflictDetails: {
      hasConflict: { type: Boolean, default: false },
      reason: { type: String, default: '' },
      conflictingUserIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
      conflictingShopIds: { type: [String], default: [] },
      resolvedAt: { type: Date, default: null },
      resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      resolutionNote: { type: String, default: '' },
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  { timestamps: true }
);

dealerSchema.index(
  { tenant_id: 1, tallyShopId: 1 },
  { unique: true, partialFilterExpression: { tallyShopId: { $type: 'string' } } }
);
dealerSchema.index(
  { tenant_id: 1, customerUserId: 1 },
  { unique: true, partialFilterExpression: { customerUserId: { $type: 'objectId' } } }
);
dealerSchema.index({ tenant_id: 1, gstin: 1 });
dealerSchema.index({ tenant_id: 1, phone: 1 });

const Dealer = mongoose.models.Dealer || mongoose.model('Dealer', dealerSchema);

export default Dealer;

