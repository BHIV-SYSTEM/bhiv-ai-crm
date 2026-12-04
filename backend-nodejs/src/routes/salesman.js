import express from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import SalesmanVisit from '../models/SalesmanVisit.js';
import { salesmanAuth } from '../middleware/salesmanAuth.js';
import { storeProofImage, deleteProofImage } from '../services/fieldAgent/proofStorageService.js';
import {
  SALESMAN_GEOFENCE_RADIUS_METERS,
  getPdfShopsList,
  findPdfShopById,
  evaluateSalesmanGeofence,
  buildShopLedgerSummary,
} from '../services/salesmanService.js';
import { notifyAdminsAndManagers } from '../services/pushNotificationService.js';

const router = express.Router();

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    const extensionMatches = /\.(jpe?g|png|webp)$/i.test(file.originalname || '');
    if (!allowedMimeTypes.has(file.mimetype) || !extensionMatches) {
      const error = new Error('Only JPEG, PNG, and WebP images are accepted.');
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  },
});

function handlePhotoUpload(req, res, next) {
  photoUpload.single('file')(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(status).json({
        success: false,
        message:
          error.code === 'LIMIT_FILE_SIZE'
            ? 'Image must not exceed 5 MB.'
            : 'Invalid photo upload. Upload one image using the "file" field.',
      });
    }
    return res.status(error.status || 400).json({
      success: false,
      message: error.message || 'Photo upload failed.',
    });
  });
}

router.use(salesmanAuth);

function formatINR(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`;
}

async function findOwnedVisit(visitId, user) {
  if (['admin', 'manager'].includes(user.role)) {
    return SalesmanVisit.findOne({ visitId: String(visitId) });
  }
  return SalesmanVisit.findOne({
    visitId: String(visitId),
    salesmanId: user._id,
  });
}

/**
 * GET /api/salesman/shops
 * Returns all shops from the active PDF ledger with 500m geofence coordinates
 * and whether the salesman currently has an active check-in at each shop.
 * Financial details remain locked until the salesman checks in within 500m.
 */
router.get('/shops', async (req, res) => {
  try {
    const { shops, metadata, reportId } = await getPdfShopsList();

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const myTodayVisits = await SalesmanVisit.find({
      salesmanId: req.user._id,
      createdAt: { $gte: startOfToday },
    })
      .sort({ createdAt: -1 })
      .lean();

    const latestVisitByShop = new Map();
    for (const v of myTodayVisits) {
      if (!latestVisitByShop.has(v.shopId)) {
        latestVisitByShop.set(v.shopId, v);
      }
    }

    const sanitizedShops = shops.map((s) => {
      const activeVisit = latestVisitByShop.get(s.id) || latestVisitByShop.get(s.code) || null;
      return {
        shopId: s.id,
        code: s.code,
        name: s.name,
        area: s.area,
        address: s.address,
        phone: s.phone,
        owner: s.owner,
        geofence: {
          lat: s.geofence.lat,
          lng: s.geofence.lng,
          radiusMeters: SALESMAN_GEOFENCE_RADIUS_METERS,
        },
        checkedInToday: Boolean(activeVisit),
        activeVisitId: activeVisit?.visitId || null,
        activeVisitStatus: activeVisit?.status || null,
        lastCheckedInAt: activeVisit?.checkIn?.checkedInAt || null,
        // Financial details are unlocked via /visits/:visitId/ledger only after check-in
        ledgerUnlocked: Boolean(activeVisit),
      };
    });

    return res.json({
      success: true,
      reportId,
      company: metadata?.company_name || 'Bright Connections',
      radiusMeters: SALESMAN_GEOFENCE_RADIUS_METERS,
      count: sanitizedShops.length,
      shops: sanitizedShops,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to load shops from PDF ledger.',
    });
  }
});

/**
 * POST /api/salesman/visits/check-in
 * Validates salesman GPS within 500m of the chosen shop, records check-in,
 * notifies Admin immediately, and returns the unlocked shop transaction history.
 */
router.post('/visits/check-in', async (req, res) => {
  try {
    const { shopId, salesmanLocation, accuracyMeters = 10, forceNew = false } = req.body ?? {};

    if (!shopId) {
      return res.status(400).json({
        success: false,
        message: 'shopId is required.',
      });
    }

    if (
      !salesmanLocation ||
      typeof salesmanLocation !== 'object' ||
      !Number.isFinite(Number(salesmanLocation.lat)) ||
      !Number.isFinite(Number(salesmanLocation.lng))
    ) {
      return res.status(400).json({
        success: false,
        message: 'Valid salesmanLocation { lat, lng } coordinates are required.',
      });
    }

    const shop = await findPdfShopById(shopId);
    if (!shop) {
      return res.status(404).json({
        success: false,
        message: 'Shop not found in active ledger.',
      });
    }

    const coords = {
      lat: Number(salesmanLocation.lat),
      lng: Number(salesmanLocation.lng),
    };
    const acc = Number(accuracyMeters);

    const decision = evaluateSalesmanGeofence({
      salesmanLocation: coords,
      shopLocation: shop.geofence,
      accuracyMeters: Number.isFinite(acc) ? acc : 0,
    });

    if (!decision.allowed) {
      return res.status(422).json({
        success: false,
        message:
          decision.outcome === 'OUTSIDE_500M_RADIUS'
            ? `You are ${Math.round(decision.distanceMeters)}m away from ${shop.name}. Move within ${SALESMAN_GEOFENCE_RADIUS_METERS}m to check in.`
            : 'Invalid GPS coordinates or accuracy.',
        decision,
      });
    }

    // Reuse an active CHECKED_IN visit at the same shop today unless forceNew is set
    if (!forceNew) {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const existingActive = await SalesmanVisit.findOne({
        salesmanId: req.user._id,
        shopId: shop.id,
        status: 'CHECKED_IN',
        createdAt: { $gte: startOfToday },
      });
      if (existingActive) {
        const shopLedger = await buildShopLedgerSummary(shop);
        return res.status(200).json({
          success: true,
          reused: true,
          message: `Already checked in at ${shop.name}. Shop transactions are unlocked.`,
          decision,
          visit: existingActive,
          shopLedger,
        });
      }
    }

    const visitId = `VST-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 4).toUpperCase()}`;

    const visit = await SalesmanVisit.create({
      visitId,
      tenantId: req.user.tenant_id || shop.tenantId || 'tenant_bright_connection',
      salesmanId: req.user._id,
      shopId: shop.id,
      shopSnapshot: {
        code: shop.code,
        name: shop.name,
        area: shop.area,
        address: shop.address,
        phone: shop.phone,
        gstin: shop.gstin,
        location: { lat: shop.geofence.lat, lng: shop.geofence.lng },
        initialOutstanding: shop.outstanding,
        initialOverdue: shop.overdue,
      },
      checkIn: {
        checkedInAt: new Date(),
        salesmanLocation: coords,
        accuracyMeters: decision.accuracyMeters,
        distanceMeters: decision.distanceMeters,
        radiusMeters: SALESMAN_GEOFENCE_RADIUS_METERS,
        withinRadius: true,
      },
      status: 'CHECKED_IN',
    });

    const shopLedger = await buildShopLedgerSummary(shop);

    // Notify Admin & Manager (in-app + phone Web Push)
    await notifyAdminsAndManagers({
      type: 'salesman_checkin',
      level: 'info',
      title: `Salesman Checked In: ${shop.name}`,
      body: `${req.user.name} checked in at ${shop.name} (${Math.round(decision.distanceMeters)}m away, within 500m).`,
      data: {
        visitId: visit.visitId,
        shopId: shop.id,
        shopName: shop.name,
        salesmanId: String(req.user._id),
        salesmanName: req.user.name,
        status: visit.status,
      },
      url: `/salesman-tracking?visitId=${encodeURIComponent(visit.visitId)}`,
      tag: `checkin-${visit.visitId}`,
    });

    return res.status(201).json({
      success: true,
      message: `Checked in at ${shop.name}! Shop transaction history is now unlocked.`,
      decision,
      visit,
      shopLedger,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Check-in failed.',
    });
  }
});

/**
 * GET /api/salesman/visits/my
 * Lists visits for the authenticated salesman.
 */
router.get('/visits/my', async (req, res) => {
  try {
    const visits = await SalesmanVisit.find({ salesmanId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    return res.json({
      success: true,
      count: visits.length,
      visits,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to load visits.',
    });
  }
});

/**
 * GET /api/salesman/visits/:visitId/ledger
 * Returns the full unlocked transaction & outstanding details for a checked-in visit.
 */
router.get('/visits/:visitId/ledger', async (req, res) => {
  try {
    const visit = await findOwnedVisit(req.params.visitId, req.user);
    if (!visit) {
      return res.status(404).json({
        success: false,
        message: 'Check-in visit not found. Please check in within 500m first.',
      });
    }

    const shop = await findPdfShopById(visit.shopId);
    const effectiveShop = shop || {
      id: visit.shopId,
      code: visit.shopSnapshot.code || visit.shopId,
      name: visit.shopSnapshot.name,
      area: visit.shopSnapshot.area,
      address: visit.shopSnapshot.address,
      phone: visit.shopSnapshot.phone,
      gstin: visit.shopSnapshot.gstin,
      outstanding: visit.shopSnapshot.initialOutstanding || 0,
      overdue: visit.shopSnapshot.initialOverdue || 0,
      invoices: [],
      creditLimit: 500000,
    };

    const shopLedger = await buildShopLedgerSummary(effectiveShop);

    return res.json({
      success: true,
      visit,
      shopLedger,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to load unlocked shop transactions.',
    });
  }
});

/**
 * POST /api/salesman/visits/:visitId/photo
 * Uploads a shop photo for the visit and sends a phone + system notification to Admin.
 */
router.post('/visits/:visitId/photo', handlePhotoUpload, async (req, res) => {
  let storedProof = null;
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'An image file is required in the "file" field.',
      });
    }

    const visit = await findOwnedVisit(req.params.visitId, req.user);
    if (!visit) {
      return res.status(404).json({
        success: false,
        message: 'Visit not found. Check in at the shop first.',
      });
    }

    storedProof = await storeProofImage(req.file.buffer);
    const photoEntry = {
      proofId: randomUUID(),
      fileReference: storedProof.fileReference,
      imageUrl: `/api/field-agent/proof/${encodeURIComponent(storedProof.fileReference)}`,
      caption: typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 300) : '',
      uploadedAt: new Date(),
    };

    visit.photos.push(photoEntry);
    await visit.save();

    await notifyAdminsAndManagers({
      type: 'salesman_photo',
      level: 'success',
      title: `Shop Photo Sent: ${visit.shopSnapshot.name}`,
      body: `${req.user.name} sent a shop photo from ${visit.shopSnapshot.name}.`,
      data: {
        visitId: visit.visitId,
        shopId: visit.shopId,
        shopName: visit.shopSnapshot.name,
        salesmanId: String(req.user._id),
        salesmanName: req.user.name,
        status: visit.status,
      },
      url: `/salesman-tracking?visitId=${encodeURIComponent(visit.visitId)}`,
      tag: `photo-${visit.visitId}-${photoEntry.proofId}`,
    });

    return res.status(201).json({
      success: true,
      message: 'Shop photo sent to Admin!',
      photo: photoEntry,
      visit,
    });
  } catch (error) {
    if (storedProof) {
      await deleteProofImage(storedProof.fileReference).catch(() => {});
    }
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to upload shop photo.',
    });
  }
});

/**
 * POST /api/salesman/visits/:visitId/payment
 * Records a payment collected at the shop, updates live outstanding, and notifies Admin.
 */
router.post('/visits/:visitId/payment', async (req, res) => {
  try {
    const { amount, mode = 'CASH', referenceId = '', invoiceRef = '', note = '' } = req.body ?? {};
    const parsedAmount = Number(amount);

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'A valid positive payment amount is required.',
      });
    }

    const allowedModes = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE'];
    const normalizedMode = String(mode).toUpperCase();
    if (!allowedModes.includes(normalizedMode)) {
      return res.status(400).json({
        success: false,
        message: `mode must be one of: ${allowedModes.join(', ')}`,
      });
    }

    const visit = await findOwnedVisit(req.params.visitId, req.user);
    if (!visit) {
      return res.status(404).json({
        success: false,
        message: 'Visit not found. Check in at the shop first.',
      });
    }

    const paymentEntry = {
      paymentId: `PAY-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 4).toUpperCase()}`,
      amount: Math.round(parsedAmount * 100) / 100,
      mode: normalizedMode,
      referenceId: String(referenceId || '').trim().slice(0, 120),
      invoiceRef: String(invoiceRef || '').trim().slice(0, 120),
      note: String(note || '').trim().slice(0, 500),
      recordedAt: new Date(),
    };

    visit.payments.push(paymentEntry);
    await visit.save();

    const shop = await findPdfShopById(visit.shopId);
    const shopLedger = shop ? await buildShopLedgerSummary(shop) : null;

    await notifyAdminsAndManagers({
      type: 'salesman_payment',
      level: 'success',
      title: `Payment ${formatINR(paymentEntry.amount)} (${normalizedMode})`,
      body: `${req.user.name} collected ${formatINR(paymentEntry.amount)} via ${normalizedMode} at ${visit.shopSnapshot.name}.`,
      data: {
        visitId: visit.visitId,
        shopId: visit.shopId,
        shopName: visit.shopSnapshot.name,
        salesmanId: String(req.user._id),
        salesmanName: req.user.name,
        status: normalizedMode,
      },
      url: `/salesman-tracking?visitId=${encodeURIComponent(visit.visitId)}&tab=payments`,
      tag: `payment-${paymentEntry.paymentId}`,
    });

    return res.status(201).json({
      success: true,
      message: `Payment of ${formatINR(paymentEntry.amount)} recorded & shared with Admin.`,
      payment: paymentEntry,
      visit,
      shopLedger,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to record payment.',
    });
  }
});

/**
 * POST /api/salesman/visits/:visitId/order-note
 * Saves an order / order notes taken by the salesman and shares it with Admin.
 */
router.post('/visits/:visitId/order-note', async (req, res) => {
  try {
    const { noteText, items = [], expectedDeliveryDate = '' } = req.body ?? {};
    const cleanNote = String(noteText || '').trim();
    const cleanItems = Array.isArray(items)
      ? items
          .filter((it) => it && String(it.name || '').trim())
          .map((it) => ({
            name: String(it.name).trim(),
            quantity: String(it.quantity || '1').trim(),
            rate: it.rate !== undefined && it.rate !== '' && Number.isFinite(Number(it.rate))
              ? Number(it.rate)
              : null,
          }))
      : [];

    if (!cleanNote && cleanItems.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please enter order notes or at least one item.',
      });
    }

    const visit = await findOwnedVisit(req.params.visitId, req.user);
    if (!visit) {
      return res.status(404).json({
        success: false,
        message: 'Visit not found. Check in at the shop first.',
      });
    }

    const orderNoteEntry = {
      orderNoteId: `ORDN-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 4).toUpperCase()}`,
      noteText: cleanNote || cleanItems.map((i) => `${i.name} (${i.quantity})`).join(', '),
      items: cleanItems,
      expectedDeliveryDate: String(expectedDeliveryDate || '').trim(),
      status: 'NEW',
      createdAt: new Date(),
    };

    visit.orderNotes.push(orderNoteEntry);
    await visit.save();

    await notifyAdminsAndManagers({
      type: 'salesman_order',
      level: 'info',
      title: `New Order Note: ${visit.shopSnapshot.name}`,
      body: `${req.user.name} shared order note: "${orderNoteEntry.noteText.slice(0, 90)}"`,
      data: {
        visitId: visit.visitId,
        shopId: visit.shopId,
        shopName: visit.shopSnapshot.name,
        salesmanId: String(req.user._id),
        salesmanName: req.user.name,
        status: 'NEW',
      },
      url: `/salesman-tracking?visitId=${encodeURIComponent(visit.visitId)}&tab=orders`,
      tag: `order-${orderNoteEntry.orderNoteId}`,
    });

    return res.status(201).json({
      success: true,
      message: 'Order notes shared with Admin!',
      orderNote: orderNoteEntry,
      visit,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to save order note.',
    });
  }
});

/**
 * PATCH /api/salesman/visits/:visitId/complete
 * Marks a shop visit as COMPLETED.
 */
router.patch('/visits/:visitId/complete', async (req, res) => {
  try {
    const visit = await findOwnedVisit(req.params.visitId, req.user);
    if (!visit) {
      return res.status(404).json({
        success: false,
        message: 'Visit not found.',
      });
    }

    visit.status = 'COMPLETED';
    await visit.save();

    return res.json({
      success: true,
      message: `Visit to ${visit.shopSnapshot.name} marked as completed.`,
      visit,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to complete visit.',
    });
  }
});

export default router;

