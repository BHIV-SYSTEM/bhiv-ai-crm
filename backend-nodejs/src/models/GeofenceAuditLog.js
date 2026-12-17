import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

const geofenceAuditLogSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    eventType: {
      type: String,
      enum: ['CONFIG_CHANGE', 'CHECKIN_EVALUATION'],
      required: true,
      index: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    configVersion: {
      type: Number,
      default: 1,
    },
    appliedLevel: {
      type: String,
      enum: ['SALESMAN', 'DEALER', 'COMPANY', 'DEFAULT', 'SECURITY_CAP'],
      default: 'DEFAULT',
    },
    requestedRadiusMeters: { type: Number, default: null },
    effectiveRadiusMeters: { type: Number, default: null },
    companyMaxRadiusMeters: { type: Number, default: null },
    companyMinRadiusMeters: { type: Number, default: null },
    cappedByCompanyRestriction: { type: Boolean, default: false },
    previousValue: { type: mongoose.Schema.Types.Mixed, default: null },
    newValue: { type: mongoose.Schema.Types.Mixed, default: null },
    salesmanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    dealerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Dealer',
      default: null,
    },
    shopId: { type: String, default: '' },
    shopName: { type: String, default: '' },
    visitId: { type: String, default: '' },
    distanceMeters: { type: Number, default: null },
    accuracyMeters: { type: Number, default: null },
    outcome: { type: String, default: '' },
    allowed: { type: Boolean, default: null },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    note: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

geofenceAuditLogSchema.index({ tenant_id: 1, createdAt: -1 });
geofenceAuditLogSchema.index({ tenant_id: 1, eventType: 1, createdAt: -1 });

const GeofenceAuditLog =
  mongoose.models.GeofenceAuditLog ||
  mongoose.model('GeofenceAuditLog', geofenceAuditLogSchema);

export default GeofenceAuditLog;

