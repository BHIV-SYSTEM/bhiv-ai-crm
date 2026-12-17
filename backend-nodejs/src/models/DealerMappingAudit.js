import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

const dealerMappingAuditSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    dealerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Dealer',
      required: true,
      index: true,
    },
    action: {
      type: String,
      enum: [
        'CREATED',
        'AUTO_LINKED',
        'PENDING_APPROVAL',
        'MAPPING_APPROVED',
        'MAPPING_REJECTED',
        'MANUAL_LINKED',
        'CONFLICT_DETECTED',
        'CONFLICT_RESOLVED',
        'DUPLICATE_MERGED',
        'PROVENANCE_UPDATED',
      ],
      required: true,
    },
    previousCustomerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    newCustomerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    previousTallyShopId: { type: String, default: null },
    newTallyShopId: { type: String, default: null },
    confidence: { type: String, default: 'NONE' },
    sourceSystem: { type: String, default: 'setu' },
    note: { type: String, default: '', trim: true },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

dealerMappingAuditSchema.index({ tenant_id: 1, dealerId: 1, createdAt: -1 });

const DealerMappingAudit =
  mongoose.models.DealerMappingAudit ||
  mongoose.model('DealerMappingAudit', dealerMappingAuditSchema);

export default DealerMappingAudit;

