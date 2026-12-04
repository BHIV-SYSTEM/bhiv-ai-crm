import { createRequire } from 'node:module';
import mongoose from 'mongoose';

const require = createRequire(import.meta.url);
const webpush = require('web-push');
import PushSubscription from '../models/PushSubscription.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { USER_ROLES } from '../config/constants.js';

const vapidConfigSchema = new mongoose.Schema(
  {
    key: { type: String, unique: true, default: 'default_vapid' },
    publicKey: { type: String, required: true },
    privateKey: { type: String, required: true },
  },
  { timestamps: true }
);

const PushVapidConfig =
  mongoose.models.PushVapidConfig ||
  mongoose.model('PushVapidConfig', vapidConfigSchema);

let cachedVapidKeys = null;

/**
 * Resolve VAPID keys from environment or persist an auto-generated pair in MongoDB.
 */
export async function ensureVapidKeys() {
  if (cachedVapidKeys) return cachedVapidKeys;

  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();

  if (envPub && envPriv) {
    cachedVapidKeys = { publicKey: envPub, privateKey: envPriv };
  } else if (mongoose.connection.readyState === 1) {
    let existing = await PushVapidConfig.findOne({ key: 'default_vapid' }).lean();
    if (!existing) {
      const generated = webpush.generateVAPIDKeys();
      try {
        existing = await PushVapidConfig.create({
          key: 'default_vapid',
          publicKey: generated.publicKey,
          privateKey: generated.privateKey,
        });
      } catch {
        existing = await PushVapidConfig.findOne({ key: 'default_vapid' }).lean();
      }
    }
    if (existing) {
      cachedVapidKeys = {
        publicKey: existing.publicKey,
        privateKey: existing.privateKey,
      };
    }
  }

  if (!cachedVapidKeys) {
    const generated = webpush.generateVAPIDKeys();
    cachedVapidKeys = generated;
  }

  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@bhiv-setu.local';
  webpush.setVapidDetails(
    subject,
    cachedVapidKeys.publicKey,
    cachedVapidKeys.privateKey
  );

  return cachedVapidKeys;
}

export async function getPublicVapidKey() {
  const keys = await ensureVapidKeys();
  return keys.publicKey;
}

export async function saveUserPushSubscription({
  userId,
  role,
  subscription,
  userAgent = '',
}) {
  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    const err = new Error('Invalid push subscription payload');
    err.status = 400;
    throw err;
  }

  return PushSubscription.findOneAndUpdate(
    { endpoint: subscription.endpoint },
    {
      $set: {
        userId,
        role,
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
        },
        userAgent,
        isActive: true,
        lastUsedAt: new Date(),
      },
    },
    { upsert: true, new: true }
  ).lean();
}

export async function removeUserPushSubscription({ userId, endpoint }) {
  if (!endpoint) return { deletedCount: 0 };
  return PushSubscription.deleteOne({ userId, endpoint });
}

/**
 * Persist in-app Notifications and send Web Push notifications to all active Admins & Managers.
 * Never throws so primary API actions remain reliable.
 */
export async function notifyAdminsAndManagers({
  type = 'system',
  level = 'info',
  title,
  body,
  data = {},
  url = '/salesman-tracking',
  tag = null,
}) {
  try {
    if (mongoose.connection.readyState !== 1) return;

    const staffUsers = await User.find({
      role: { $in: [USER_ROLES.ADMIN, USER_ROLES.MANAGER] },
      isActive: true,
    })
      .select('_id')
      .lean();

    const staffIds = staffUsers.map((u) => u._id);
    if (staffIds.length === 0) return;

    // 1. Save in-app operational notifications
    await Notification.notifyUsers(staffIds, {
      type,
      level,
      title,
      body,
      data: {
        ...data,
        url,
      },
    });

    // 2. Dispatch real Web Push notifications to subscribed devices/phones
    await ensureVapidKeys();
    const subscriptions = await PushSubscription.find({
      userId: { $in: staffIds },
      isActive: true,
    });

    if (subscriptions.length === 0) return;

    const payload = JSON.stringify({
      title,
      body,
      tag: tag || `setu-${type}-${Date.now()}`,
      data: {
        ...data,
        url,
        type,
      },
    });

    await Promise.allSettled(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.keys.p256dh,
                auth: sub.keys.auth,
              },
            },
            payload
          );
          sub.lastUsedAt = new Date();
          await sub.save().catch(() => {});
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            sub.isActive = false;
            await sub.save().catch(() => {});
          } else {
            console.warn('Web push send error:', err?.message || err);
          }
        }
      })
    );
  } catch (err) {
    console.warn('notifyAdminsAndManagers failed:', err?.message || err);
  }
}
