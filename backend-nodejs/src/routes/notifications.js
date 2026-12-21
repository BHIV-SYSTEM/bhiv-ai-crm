import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { isAdminOrManager } from '../middleware/authorize.js';
import Notification from '../models/Notification.js';
import {
  getPublicVapidKey,
  saveUserPushSubscription,
  removeUserPushSubscription,
  notifyAdminsAndManagers,
} from '../services/pushNotificationService.js';
import { resolveRequestTenantId, tenantFilter } from '../utils/tenantScope.js';

/**
 * /api/notifications — SETU operational inbox (orders, shipping, invoices).
 *
 * Read-mostly: every endpoint is scoped to the authenticated user, so one
 * customer can never enumerate another user's notifications. Staff users read
 * the fan-out rows they were addressed at creation time.
 */

const router = Router();
router.use(protect);

/** GET /api/notifications?page=&limit=&unreadOnly= */
router.get('/', async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const tFilter = tenantFilter(req, { allowAllForSuperAdmin: true });
    const query = { ...tFilter, userId: req.user._id };
    if (req.query.unreadOnly === 'true') query.read = false;

    const [items, total, unread] = await Promise.all([
      Notification.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Notification.countDocuments(query),
      Notification.countDocuments({ ...tFilter, userId: req.user._id, read: false }),
    ]);

    res.json({
      success: true,
      data: items,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 },
      unread_count: unread,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load notifications' });
  }
});

/** GET /api/notifications/unread-count */
router.get('/unread-count', async (req, res) => {
  try {
    const tFilter = tenantFilter(req, { allowAllForSuperAdmin: true });
    const count = await Notification.countDocuments({ ...tFilter, userId: req.user._id, read: false });
    res.json({ success: true, data: { count } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to count notifications' });
  }
});

/** PUT /api/notifications/:id/read — only ever flips the caller's own row. */
router.put('/:id/read', async (req, res) => {
  try {
    const tFilter = tenantFilter(req, { allowAllForSuperAdmin: true });
    const updated = await Notification.findOneAndUpdate(
      { _id: req.params.id, ...tFilter, userId: req.user._id },
      { $set: { read: true, readAt: new Date() } },
      { new: true }
    ).lean();
    if (!updated) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to update notification' });
  }
});

/** PUT /api/notifications/read-all */
router.put('/read-all', async (req, res) => {
  try {
    const tFilter = tenantFilter(req, { allowAllForSuperAdmin: true });
    const result = await Notification.updateMany(
      { ...tFilter, userId: req.user._id, read: false },
      { $set: { read: true, readAt: new Date() } }
    );
    res.json({ success: true, data: { modified: result.modifiedCount || 0 } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to update notifications' });
  }
});

/** GET /api/notifications/vapid-public-key */
router.get('/vapid-public-key', async (req, res) => {
  try {
    const publicKey = await getPublicVapidKey();
    res.json({ success: true, data: { publicKey } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to resolve VAPID key' });
  }
});

/** POST /api/notifications/push-subscribe */
router.post('/push-subscribe', async (req, res) => {
  try {
    const { subscription } = req.body ?? {};
    const saved = await saveUserPushSubscription({
      userId: req.user._id,
      role: req.user.role,
      subscription,
      userAgent: req.get('user-agent') || '',
    });
    res.status(201).json({ success: true, data: { subscribed: true, id: saved._id } });
  } catch (err) {
    res.status(err.status || 500).json({
      success: false,
      message: err.message || 'Failed to save push subscription',
    });
  }
});

/** POST /api/notifications/push-unsubscribe */
router.post('/push-unsubscribe', async (req, res) => {
  try {
    await removeUserPushSubscription({
      userId: req.user._id,
      endpoint: req.body?.endpoint,
    });
    res.json({ success: true, data: { unsubscribed: true } });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message || 'Failed to remove push subscription',
    });
  }
});

/** POST /api/notifications/test-push */
router.post('/test-push', isAdminOrManager, async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req, { allowAllForSuperAdmin: false });
    if (!tenantId) {
      return res.status(403).json({ success: false, message: 'A valid tenant assignment is required.' });
    }
    await notifyAdminsAndManagers({
      tenantId,
      type: 'system',
      level: 'info',
      title: 'SETU Phone Alerts Active',
      body: `Test push notification triggered by ${req.user.name}.`,
      url: '/salesman-tracking',
    });
    res.json({ success: true, message: 'Test notification dispatched to subscribed devices.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to send test push' });
  }
});

export default router;
