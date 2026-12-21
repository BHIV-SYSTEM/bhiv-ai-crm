import express from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import SalesmanVisit from '../models/SalesmanVisit.js';
import User from '../models/User.js';
import Company from '../models/Company.js';
import Dealer from '../models/Dealer.js';
import { salesmanAuth } from '../middleware/salesmanAuth.js';
import { storeProofImage, deleteProofImage } from '../services/fieldAgent/proofStorageService.js';
import {
  SALESMAN_GEOFENCE_RADIUS_METERS,
  resolveEffectiveGeofenceRadius,
  recordGeofenceAudit,
  getPdfShopsList,
  findPdfShopById,
  evaluateSalesmanGeofence,
  buildShopLedgerSummary,
  filterShopsForSalesman,
  findNearbyShopsWithinRadius,
  resolveNearestAreaLabel,
} from '../services/salesmanService.js';
import { notifyAdminsAndManagers, notifyUsers } from '../services/pushNotificationService.js';
import { resolveRequestTenantId, isSuperAdminUser } from '../utils/tenantScope.js';
import { computeAndSyncDailyReport } from '../services/salesmanReportService.js';
import { emitBosUpdate } from '../services/realtimeService.js';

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

async function findOwnedVisit(visitId, req) {
  const user = req.user;
  if (isSuperAdminUser(user)) {
    return SalesmanVisit.findOne({ visitId: String(visitId) });
  }
  if (['admin', 'manager'].includes(user.role)) {
    return SalesmanVisit.findOne({
      visitId: String(visitId),
      tenantId: resolveRequestTenantId(req),
    });
  }
  return SalesmanVisit.findOne({
    visitId: String(visitId),
    salesmanId: user._id,
    tenantId: resolveRequestTenantId(req),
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
    const tenantId = resolveRequestTenantId(req);
    const { shops: allShops, metadata, reportId } = await getPdfShopsList(tenantId);
    const shops = filterShopsForSalesman(allShops, req.user);

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [myTodayVisits, allTenantVisits, companyDoc, dealerDocs] = await Promise.all([
      SalesmanVisit.find({
        salesmanId: req.user._id,
        tenantId,
        createdAt: { $gte: startOfToday },
      })
        .sort({ createdAt: -1 })
        .lean(),
      SalesmanVisit.find({ tenantId }).select('shopId payments').lean(),
      Company.findOne({ tenant_id: tenantId })
        .select('defaultCheckInRadiusMeters maxCheckInRadiusMeters minCheckInRadiusMeters geofenceConfigVersion')
        .lean(),
      Dealer.find({ tenant_id: tenantId }).select('tallyShopId tallyShopCode checkInRadiusMeters tier').lean(),
    ]);

    const dealerByShopKey = new Map();
    for (const d of dealerDocs) {
      if (d.tallyShopId) dealerByShopKey.set(String(d.tallyShopId).toLowerCase(), d);
      if (d.tallyShopCode) dealerByShopKey.set(String(d.tallyShopCode).toLowerCase(), d);
    }

    const collectedByShop = new Map();
    for (const v of allTenantVisits) {
      const paid = (v.payments || []).reduce((sum, p) => sum + Number(p.amount || 0), 0);
      if (paid > 0 && v.shopId) {
        collectedByShop.set(v.shopId, (collectedByShop.get(v.shopId) || 0) + paid);
      }
    }

    const latestVisitByShop = new Map();
    for (const v of myTodayVisits) {
      if (!latestVisitByShop.has(v.shopId)) {
        latestVisitByShop.set(v.shopId, v);
      }
    }

    const baseRadius = resolveEffectiveGeofenceRadius({
      salesman: req.user,
      company: companyDoc,
    });

    const sanitizedShops = shops.map((s) => {
      const dealerDoc =
        dealerByShopKey.get(String(s.id || '').toLowerCase()) ||
        dealerByShopKey.get(String(s.code || '').toLowerCase()) ||
        null;
      const effectiveGeofence = resolveEffectiveGeofenceRadius({
        dealer: dealerDoc,
        salesman: req.user,
        company: companyDoc,
      });

      const activeVisit = latestVisitByShop.get(s.id) || latestVisitByShop.get(s.code) || null;
      const collected =
        (collectedByShop.get(s.id) || 0) +
        (s.code && s.code !== s.id ? collectedByShop.get(s.code) || 0 : 0);
      const initialOutstanding = Number(s.outstanding || 0);
      const liveOutstanding = Math.max(0, Number((initialOutstanding - collected).toFixed(2)));
      return {
        shopId: s.id,
        dealerId: dealerDoc?._id ? String(dealerDoc._id) : null,
        dealerTier: dealerDoc?.tier || 'STANDARD',
        code: s.code,
        name: s.name,
        area: s.area,
        address: s.address,
        phone: s.phone,
        owner: s.owner,
        outstandingAmount: liveOutstanding,
        overdueAmount: Number(s.overdue || 0),
        geofence: {
          lat: s.geofence.lat,
          lng: s.geofence.lng,
          radiusMeters: effectiveGeofence.radiusMeters,
          radiusSource: effectiveGeofence.appliedLevel,
          appliedLevel: effectiveGeofence.appliedLevel,
          configVersion: effectiveGeofence.configVersion,
          cappedByCompanyRestriction: effectiveGeofence.cappedByCompanyRestriction,
        },
        checkedInToday: Boolean(activeVisit),
        activeVisitId: activeVisit?.visitId || null,
        activeVisitStatus: activeVisit?.status || null,
        lastCheckedInAt: activeVisit?.checkIn?.checkedInAt || null,
        // Detailed bills & transactions remain unlocked via /visits/:visitId/ledger only after check-in
        ledgerUnlocked: Boolean(activeVisit),
      };
    });

    return res.json({
      success: true,
      reportId,
      company: metadata?.company_name || 'Bright Connections',
      radiusMeters: baseRadius.radiusMeters,
      radiusSource: baseRadius.appliedLevel,
      appliedLevel: baseRadius.appliedLevel,
      configVersion: baseRadius.configVersion,
      companyDefaultRadiusMeters:
        Number(companyDoc?.defaultCheckInRadiusMeters) || SALESMAN_GEOFENCE_RADIUS_METERS,
      companyMaxRadiusMeters: baseRadius.companyMaxRadiusMeters,
      companyMinRadiusMeters: baseRadius.companyMinRadiusMeters,
      assignedAreas: req.user.assignedAreas || [],
      territoryLocation: req.user.territoryLocation || null,
      dutyStatus: req.user.dutyStatus || { isOnDuty: true },
      count: sanitizedShops.length,
      totalCompanyShops: allShops.length,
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

    const tenantId = resolveRequestTenantId(req);
    const [shop, companyDoc, dealerDoc] = await Promise.all([
      findPdfShopById(shopId, tenantId),
      Company.findOne({ tenant_id: tenantId })
        .select('defaultCheckInRadiusMeters maxCheckInRadiusMeters minCheckInRadiusMeters geofenceConfigVersion')
        .lean(),
      Dealer.findOne({
        tenant_id: tenantId,
        $or: [{ tallyShopId: shopId }, { tallyShopCode: String(shopId).toUpperCase() }],
      })
        .select('_id checkInRadiusMeters')
        .lean(),
    ]);
    if (!shop) {
      return res.status(404).json({
        success: false,
        message: 'Shop not found in active ledger.',
      });
    }

    const effectiveGeofence = resolveEffectiveGeofenceRadius({
      dealer: dealerDoc,
      salesman: req.user,
      company: companyDoc,
    });
    const effectiveRadiusMeters = effectiveGeofence.radiusMeters;

    const coords = {
      lat: Number(salesmanLocation.lat),
      lng: Number(salesmanLocation.lng),
    };
    const acc = Number(accuracyMeters);

    const decision = {
      ...evaluateSalesmanGeofence({
        salesmanLocation: coords,
        shopLocation: shop.geofence,
        accuracyMeters: Number.isFinite(acc) ? acc : 0,
        radiusMeters: effectiveRadiusMeters,
      }),
      radiusSource: effectiveGeofence.appliedLevel,
      appliedLevel: effectiveGeofence.appliedLevel,
      configVersion: effectiveGeofence.configVersion,
      requestedRadiusMeters: effectiveGeofence.requestedRadiusMeters,
      cappedByCompanyRestriction: effectiveGeofence.cappedByCompanyRestriction,
      restrictionReason: effectiveGeofence.restrictionReason,
    };

    if (!decision.allowed) {
      await recordGeofenceAudit({
        tenant_id: tenantId,
        eventType: 'CHECKIN_EVALUATION',
        action: 'CHECKIN_REJECTED',
        configVersion: effectiveGeofence.configVersion,
        appliedLevel: effectiveGeofence.appliedLevel,
        requestedRadiusMeters: effectiveGeofence.requestedRadiusMeters,
        effectiveRadiusMeters,
        companyMaxRadiusMeters: effectiveGeofence.companyMaxRadiusMeters,
        companyMinRadiusMeters: effectiveGeofence.companyMinRadiusMeters,
        cappedByCompanyRestriction: effectiveGeofence.cappedByCompanyRestriction,
        salesmanId: req.user._id,
        dealerId: dealerDoc?._id || null,
        shopId: shop.id,
        shopName: shop.name,
        distanceMeters: decision.distanceMeters,
        accuracyMeters: decision.accuracyMeters,
        outcome: decision.outcome,
        allowed: false,
        performedBy: req.user._id,
      });

      return res.status(422).json({
        success: false,
        message:
          decision.outcome === 'OUTSIDE_500M_RADIUS' || decision.outcome === 'OUTSIDE_GEOFENCE_RADIUS'
            ? `You are ${Math.round(decision.distanceMeters)}m away from ${shop.name}. Move within ${effectiveRadiusMeters}m to check in.`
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
        tenantId,
        shopId: shop.id,
        status: 'CHECKED_IN',
        createdAt: { $gte: startOfToday },
      });
      if (existingActive) {
        const [shopLedger, nearbyShopsIn500m] = await Promise.all([
          buildShopLedgerSummary(shop, tenantId),
          findNearbyShopsWithinRadius({
            coords: salesmanLocation?.lat != null ? salesmanLocation : shop.geofence,
            excludeShopId: shop.id,
            tenantId,
            user: req.user,
            radiusMeters: effectiveRadiusMeters,
          }),
        ]);
        return res.status(200).json({
          success: true,
          reused: true,
          message: `Already checked in at ${shop.name}. Shop transactions are unlocked.`,
          decision,
          visit: existingActive,
          shopLedger,
          nearbyShopsIn500m,
        });
      }
    }

    const visitId = `VST-${Date.now().toString().slice(-6)}-${randomUUID().slice(0, 4).toUpperCase()}`;

    const visit = await SalesmanVisit.create({
      visitId,
      tenantId,
      salesmanId: req.user._id,
      shopId: shop.id,
      dealerId: dealerDoc?._id || null,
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
        radiusMeters: effectiveRadiusMeters,
        appliedLevel: effectiveGeofence.appliedLevel,
        configVersion: effectiveGeofence.configVersion,
        cappedByCompanyRestriction: effectiveGeofence.cappedByCompanyRestriction,
        withinRadius: true,
      },
      status: 'CHECKED_IN',
    });

    await recordGeofenceAudit({
      tenant_id: tenantId,
      eventType: 'CHECKIN_EVALUATION',
      action: 'CHECKIN_CONFIRMED',
      configVersion: effectiveGeofence.configVersion,
      appliedLevel: effectiveGeofence.appliedLevel,
      requestedRadiusMeters: effectiveGeofence.requestedRadiusMeters,
      effectiveRadiusMeters,
      companyMaxRadiusMeters: effectiveGeofence.companyMaxRadiusMeters,
      companyMinRadiusMeters: effectiveGeofence.companyMinRadiusMeters,
      cappedByCompanyRestriction: effectiveGeofence.cappedByCompanyRestriction,
      salesmanId: req.user._id,
      dealerId: dealerDoc?._id || null,
      shopId: shop.id,
      shopName: shop.name,
      visitId: visit.visitId,
      distanceMeters: decision.distanceMeters,
      accuracyMeters: decision.accuracyMeters,
      outcome: decision.outcome,
      allowed: true,
      performedBy: req.user._id,
    });

    // Keep salesman live GPS & On-Duty state updated on check-in
    if (Number.isFinite(Number(coords?.lat)) && Number.isFinite(Number(coords?.lng))) {
      await User.findByIdAndUpdate(req.user._id, {
        $set: {
          'dutyStatus.isOnDuty': true,
          'dutyStatus.liveLocation': {
            lat: Number(coords.lat),
            lng: Number(coords.lng),
            accuracyMeters: Number(decision.accuracyMeters || 0),
            areaLabel: `${shop.name}${shop.area ? ` (${shop.area})` : ''}`,
            updatedAt: new Date(),
          },
        },
      }).catch(() => {});
    }

    const [shopLedger, nearbyShopsIn500m] = await Promise.all([
      buildShopLedgerSummary(shop, tenantId),
      findNearbyShopsWithinRadius({
        coords: salesmanLocation?.lat != null ? salesmanLocation : shop.geofence,
        excludeShopId: shop.id,
        tenantId,
        user: req.user,
        radiusMeters: effectiveRadiusMeters,
      }),
    ]);

    // Notify Admin & Manager (in-app + phone Web Push) within this company only
    await notifyAdminsAndManagers({
      tenantId,
      type: 'salesman_checkin',
      level: 'info',
      title: `Salesman Checked In: ${shop.name}`,
      body: `${req.user.name} checked in at ${shop.name} (${Math.round(decision.distanceMeters)}m away, within ${effectiveRadiusMeters}m).`,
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

    // Notify the Salesman about nearby shops in radius & their outstanding balances
    const previewLines = nearbyShopsIn500m
      .slice(0, 4)
      .map(
        (s) =>
          `${s.name} (${s.distanceMeters}m • ${
            s.outstandingAmount > 0 ? `Due ${formatINR(s.outstandingAmount)}` : 'Settled'
          })`
      )
      .join(', ');
    const moreCount = Math.max(0, nearbyShopsIn500m.length - 4);
    const nearbyTitle =
      nearbyShopsIn500m.length > 0
        ? `${nearbyShopsIn500m.length} Shop${nearbyShopsIn500m.length > 1 ? 's' : ''} Within ${effectiveRadiusMeters}m Radius`
        : `Checked In: No Other Shops Within ${effectiveRadiusMeters}m`;
    const nearbyBody =
      nearbyShopsIn500m.length > 0
        ? `Near ${shop.name}: ${previewLines}${moreCount > 0 ? ` (+${moreCount} more)` : ''}.`
        : `You are checked in at ${shop.name}. No other assigned shops were found within ${effectiveRadiusMeters}m.`;

    await notifyUsers({
      userIds: [req.user._id],
      tenantId,
      type: 'salesman_nearby_shops',
      level: 'info',
      title: nearbyTitle,
      body: nearbyBody,
      data: {
        visitId: visit.visitId,
        shopId: shop.id,
        shopName: shop.name,
        nearbyCount: nearbyShopsIn500m.length,
        nearbyShopsIn500m: nearbyShopsIn500m.slice(0, 10),
      },
      url: '/salesman',
      tag: `nearby-500m-${visit.visitId}`,
    });

    await computeAndSyncDailyReport({
      tenantId,
      salesmanId: req.user._id,
    }).catch(() => {});

    return res.status(201).json({
      success: true,
      message: `Checked in at ${shop.name}! Shop transaction history is now unlocked.`,
      decision,
      visit,
      shopLedger,
      nearbyShopsIn500m,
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
    const tenantId = resolveRequestTenantId(req);
    const visits = await SalesmanVisit.find({ salesmanId: req.user._id, tenantId })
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
    const visit = await findOwnedVisit(req.params.visitId, req);
    if (!visit) {
      return res.status(404).json({
        success: false,
        message: 'Check-in visit not found. Please check in within 500m first.',
      });
    }

    const shop = await findPdfShopById(visit.shopId, visit.tenantId);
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

    const shopLedger = await buildShopLedgerSummary(effectiveShop, visit.tenantId);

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

    const visit = await findOwnedVisit(req.params.visitId, req);
    if (!visit) {
      return res.status(404).json({
        success: false,
        message: 'Visit not found. Check in at the shop first.',
      });
    }

    storedProof = await storeProofImage(req.file.buffer, {
      tenantId: visit.tenantId || req.user.tenant_id,
      uploadedBy: req.user._id,
    });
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
      tenantId: visit.tenantId,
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

    const visit = await findOwnedVisit(req.params.visitId, req);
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

    const shop = await findPdfShopById(visit.shopId, visit.tenantId);
    const shopLedger = shop ? await buildShopLedgerSummary(shop, visit.tenantId) : null;

    await notifyAdminsAndManagers({
      tenantId: visit.tenantId,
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

    await computeAndSyncDailyReport({
      tenantId: visit.tenantId,
      salesmanId: req.user._id,
    }).catch(() => {});
    emitBosUpdate(visit.tenantId, { reason: 'payment_recorded', visitId: visit.visitId });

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

    const visit = await findOwnedVisit(req.params.visitId, req);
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
      tenantId: visit.tenantId,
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

    await computeAndSyncDailyReport({
      tenantId: visit.tenantId,
      salesmanId: req.user._id,
    }).catch(() => {});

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
    const visit = await findOwnedVisit(req.params.visitId, req);
    if (!visit) {
      return res.status(404).json({
        success: false,
        message: 'Visit not found.',
      });
    }

    visit.status = 'COMPLETED';
    await visit.save();

    await computeAndSyncDailyReport({
      tenantId: visit.tenantId,
      salesmanId: req.user._id,
    }).catch(() => {});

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

/**
 * POST /api/salesman/location
 * Updates the salesman's live GPS location while On Duty.
 */
router.post('/location', async (req, res) => {
  try {
    const loc = req.body?.location || req.body || {};
    const lat = Number(loc.lat);
    const lng = Number(loc.lng);
    const accuracyMeters = Number(req.body?.accuracyMeters || loc.accuracyMeters || 0);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({
        success: false,
        message: 'Valid lat and lng coordinates are required.',
      });
    }

    const tenantId = resolveRequestTenantId(req);
    const areaLabel = await resolveNearestAreaLabel({ lat, lng, tenantId });
    const liveLocation = {
      lat,
      lng,
      accuracyMeters,
      areaLabel,
      updatedAt: new Date(),
    };

    await User.findByIdAndUpdate(req.user._id, {
      $set: {
        'dutyStatus.liveLocation': liveLocation,
      },
    });

    return res.json({
      success: true,
      liveLocation,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to update live location.',
    });
  }
});

/**
 * PATCH /api/salesman/duty
 * Toggles On-Duty / Off-Duty status and records exact location where salesman switched duty state.
 */
router.patch('/duty', async (req, res) => {
  try {
    const isOnDuty = Boolean(req.body?.onDuty);
    const loc = req.body?.location || {};
    const lat = Number(loc.lat);
    const lng = Number(loc.lng);
    const accuracyMeters = Number(req.body?.accuracyMeters || loc.accuracyMeters || 0);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

    const tenantId = resolveRequestTenantId(req);
    const resolvedArea = hasCoords
      ? await resolveNearestAreaLabel({ lat, lng, tenantId })
      : req.user.dutyStatus?.liveLocation?.areaLabel ||
        req.user.territoryLocation?.label ||
        'Location unavailable';

    const now = new Date();
    const updateSet = {
      'dutyStatus.isOnDuty': isOnDuty,
      'dutyStatus.lastDutyChangeAt': now,
      'dutyStatus.lastDutyAction': isOnDuty ? 'ON_DUTY' : 'OFF_DUTY',
    };

    if (hasCoords) {
      updateSet['dutyStatus.liveLocation'] = {
        lat,
        lng,
        accuracyMeters,
        areaLabel: resolvedArea,
        updatedAt: now,
      };
    }

    if (isOnDuty) {
      updateSet['dutyStatus.lastOnDutyLocation'] = {
        ...(hasCoords ? { lat, lng } : {}),
        areaLabel: resolvedArea,
        onDutyAt: now,
      };
    } else {
      updateSet['dutyStatus.lastOffDutyLocation'] = {
        ...(hasCoords ? { lat, lng } : {}),
        areaLabel: resolvedArea,
        offDutyAt: now,
      };
    }

    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updateSet },
      { new: true }
    )
      .select('dutyStatus')
      .lean();

    await notifyAdminsAndManagers({
      tenantId,
      type: 'salesman_duty',
      level: isOnDuty ? 'info' : 'warning',
      title: isOnDuty
        ? `Salesman On Duty: ${req.user.name}`
        : `Salesman Off Duty: ${req.user.name}`,
      body: isOnDuty
        ? `${req.user.name} started duty near ${resolvedArea}.`
        : `${req.user.name} went Off Duty at ${resolvedArea}.`,
      data: {
        salesmanId: String(req.user._id),
        salesmanName: req.user.name,
        isOnDuty,
        areaLabel: resolvedArea,
        lat: hasCoords ? lat : null,
        lng: hasCoords ? lng : null,
      },
      url: '/salesman-tracking',
      tag: `duty-${req.user._id}`,
    });

    return res.json({
      success: true,
      message: isOnDuty
        ? `On Duty started (${resolvedArea})`
        : `Off Duty marked at ${resolvedArea}`,
      dutyStatus: updated?.dutyStatus || { isOnDuty },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to update duty status.',
    });
  }
});

/**
 * GET /api/salesman/reports/daily
 * Auto-computed daily report for the logged-in salesman (visits, check-ins, payments, orders).
 */
router.get('/reports/daily', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const { date } = req.query;
    const report = await computeAndSyncDailyReport({
      tenantId,
      salesmanId: req.user._id,
      dateKey: date,
      emitRealtime: false,
    });
    return res.json({
      success: true,
      data: { report },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to generate daily salesman report.',
    });
  }
});

export default router;

