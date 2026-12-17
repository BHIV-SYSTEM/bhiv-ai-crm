import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID, OPPORTUNITY_STAGE } from '../config/constants.js';

const opportunityItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true },
    sku: { type: String, default: '', trim: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const opportunitySchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    title: {
      type: String,
      required: [true, 'Opportunity title is required'],
      trim: true,
    },
    dealerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Dealer',
      default: null,
      index: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner (salesman) is required'],
      index: true,
    },
    stage: {
      type: String,
      enum: Object.values(OPPORTUNITY_STAGE),
      default: OPPORTUNITY_STAGE.LEAD,
      index: true,
    },
    expectedValue: {
      type: Number,
      default: 0,
      min: 0,
    },
    probability: {
      type: Number,
      default: 20,
      min: 0,
      max: 100,
    },
    followUpDate: {
      type: Date,
      default: null,
      index: true,
    },
    nextAction: {
      type: String,
      default: '',
      trim: true,
    },
    items: {
      type: [opportunityItemSchema],
      default: [],
    },
    convertedOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    lostReason: {
      type: String,
      default: '',
      trim: true,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
    closedAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

opportunitySchema.index({ tenant_id: 1, stage: 1, followUpDate: 1 });
opportunitySchema.index({ tenant_id: 1, ownerId: 1, stage: 1 });

const Opportunity =
  mongoose.models.Opportunity || mongoose.model('Opportunity', opportunitySchema);

export default Opportunity;

