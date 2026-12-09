import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

/**
 * Notification — SETU-side, per-user inbox entries.
 *
 * Distinct from ARTHA's financial notifications (those are proxied from the
 * accounting system through /api/financial/notifications). This collection
 * carries the operational events of the SETU flow: order placed, dispatched,
 * dealer pickup, out for delivery, delivered, invoice generated.
 *
 * Writes are fan-out helpers so route code stays one-liners. Nothing here is
 * security-sensitive: readers can only ever see their own rows.
 */
const notificationSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: [
        'order',
        'shipment',
        'invoice',
        'payment',
        'system',
        'salesman_checkin',
        'salesman_photo',
        'salesman_payment',
        'salesman_order',
      ],
      default: 'system',
    },
    level: {
      type: String,
      enum: ['info', 'success', 'warning', 'error'],
      default: 'info',
    },
    title: { type: String, required: true, trim: true },
    body: { type: String, default: '', trim: true },
    data: {
      orderId: { type: String, default: null },
      orderNumber: { type: String, default: null },
      shipmentId: { type: String, default: null },
      trackingNumber: { type: String, default: null },
      status: { type: String, default: null },
      visitId: { type: String, default: null },
      shopId: { type: String, default: null },
      shopName: { type: String, default: null },
      salesmanId: { type: String, default: null },
      salesmanName: { type: String, default: null },
      url: { type: String, default: null },
    },
    read: { type: Boolean, default: false, index: true },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, createdAt: -1 });

/** Create the same notification for several users (fan-out). Never throws. */
notificationSchema.statics.notifyUsers = async function notifyUsers(userIds, payload) {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean))];
  if (ids.length === 0) return null;
  try {
    const docs = ids.map((userId) => ({ ...payload, userId }));
    return await this.create(docs);
  } catch (err) {
    console.warn('Notification fan-out failed:', err.message);
    return null;
  }
};

const Notification = mongoose.models.Notification
  || mongoose.model('Notification', notificationSchema);

export default Notification;
