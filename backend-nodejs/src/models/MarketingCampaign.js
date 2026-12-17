import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

const marketingCampaignSchema = new mongoose.Schema(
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
      required: [true, 'Campaign name is required'],
      trim: true,
    },
    channel: {
      type: String,
      enum: ['FIELD_OUTREACH', 'WHATSAPP', 'EMAIL', 'TRADE_SHOW', 'DEALER_SCHEME', 'DIGITAL'],
      default: 'DEALER_SCHEME',
    },
    status: {
      type: String,
      enum: ['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED'],
      default: 'ACTIVE',
      index: true,
    },
    targetArea: {
      type: String,
      trim: true,
      default: '',
    },
    budget: {
      type: Number,
      default: 0,
      min: 0,
    },
    spent: {
      type: Number,
      default: 0,
      min: 0,
    },
    outreachCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    leadsGenerated: {
      type: Number,
      default: 0,
      min: 0,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      default: null,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    startDate: {
      type: Date,
      default: Date.now,
    },
    endDate: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true }
);

marketingCampaignSchema.index({ tenant_id: 1, status: 1, createdAt: -1 });

const MarketingCampaign =
  mongoose.models.MarketingCampaign ||
  mongoose.model('MarketingCampaign', marketingCampaignSchema);

export default MarketingCampaign;

