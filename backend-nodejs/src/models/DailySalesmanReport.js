import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

const dailySalesmanReportSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    salesmanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    dateKey: {
      type: String,
      required: true,
      trim: true, // YYYY-MM-DD
      index: true,
    },
    visitsCount: { type: Number, default: 0 },
    validCheckIns: { type: Number, default: 0 },
    completedVisits: { type: Number, default: 0 },
    paymentsCollectedCount: { type: Number, default: 0 },
    paymentsTotal: { type: Number, default: 0 },
    paymentModeBreakdown: {
      CASH: { type: Number, default: 0 },
      UPI: { type: Number, default: 0 },
      BANK_TRANSFER: { type: Number, default: 0 },
      CHEQUE: { type: Number, default: 0 },
    },
    ordersCount: { type: Number, default: 0 },
    ordersValue: { type: Number, default: 0 },
    orderNotesCount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['LIVE', 'FINALIZED'],
      default: 'LIVE',
    },
    lastUpdatedAt: { type: Date, default: Date.now },
    finalizedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

dailySalesmanReportSchema.index({ tenant_id: 1, salesmanId: 1, dateKey: 1 }, { unique: true });

const DailySalesmanReport =
  mongoose.models.DailySalesmanReport ||
  mongoose.model('DailySalesmanReport', dailySalesmanReportSchema);

export default DailySalesmanReport;

