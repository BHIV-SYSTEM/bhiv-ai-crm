import express from 'express';
import SalesmanVisit from '../models/SalesmanVisit.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { isAdminOrManager } from '../middleware/authorize.js';
import { USER_ROLES } from '../config/constants.js';
import { getPdfShopsList } from '../services/salesmanService.js';
import {
  loadActiveReceivablesLedger,
  saveActiveReceivablesLedger,
  enrichReceivablesForUI,
} from '../services/brightConnectionLedgerService.js';
import { resolveRequestTenantId, canAccessTenantDoc } from '../utils/tenantScope.js';

const router = express.Router();

router.use(protect);
router.use(isAdminOrManager);

/**
 * GET /api/admin/salesman/summary
 * Live KPIs for Admin Salesman Tracking dashboard.
 */
router.get('/summary', async (req, res) => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const tenantId = resolveRequestTenantId(req, { allowAllForSuperAdmin: true });
    const visitFilter = tenantId ? { tenantId } : {};
    const salesmanFilter = {
      role: USER_ROLES.SALESMAN,
      ...(tenantId ? { tenant_id: tenantId } : {}),
    };

    const [allVisits, salesmen] = await Promise.all([
      SalesmanVisit.find(visitFilter).lean(),
      User.find(salesmanFilter)
        .select('name email isActive lastLogin tenant_id assignedAreas territoryLocation dutyStatus')
        .lean(),
    ]);

    let todayCheckIns = 0;
    let todayPaymentsTotal = 0;
    let allPaymentsTotal = 0;
    let newOrderNotesCount = 0;
    let photosCount = 0;
    const activeSalesmenToday = new Set();

    for (const v of allVisits) {
      const checkedInAt = v.checkIn?.checkedInAt ? new Date(v.checkIn.checkedInAt) : new Date(v.createdAt);
      if (checkedInAt >= startOfToday) {
        todayCheckIns += 1;
        activeSalesmenToday.add(String(v.salesmanId));
      }
      photosCount += (v.photos || []).length;
      for (const p of v.payments || []) {
        const amt = Number(p.amount || 0);
        allPaymentsTotal += amt;
        if (new Date(p.recordedAt) >= startOfToday) {
          todayPaymentsTotal += amt;
        }
      }
      for (const n of v.orderNotes || []) {
        if (n.status === 'NEW') {
          newOrderNotesCount += 1;
        }
      }
    }

    const onDutyCount = salesmen.filter((s) => s.dutyStatus?.isOnDuty !== false).length;
    const offDutyCount = salesmen.filter((s) => s.dutyStatus?.isOnDuty === false).length;

    return res.json({
      success: true,
      summary: {
        totalSalesmen: salesmen.length,
        activeSalesmenToday: activeSalesmenToday.size,
        onDutyCount,
        offDutyCount,
        todayCheckIns,
        totalVisits: allVisits.length,
        photosCount,
        todayPaymentsTotal: Number(todayPaymentsTotal.toFixed(2)),
        allPaymentsTotal: Number(allPaymentsTotal.toFixed(2)),
        newOrderNotesCount,
      },
      salesmen,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to compute salesman summary.',
    });
  }
});

/**
 * GET /api/admin/salesman/visits
 * Filterable list of salesman shop visits, check-ins, photos, payments, and order notes.
 */
router.get('/visits', async (req, res) => {
  try {
    const { salesmanId, shopId, status, date, search } = req.query;
    const tenantId = resolveRequestTenantId(req, { allowAllForSuperAdmin: true });
    const query = tenantId ? { tenantId } : {};

    if (salesmanId) query.salesmanId = salesmanId;
    if (shopId) query.shopId = shopId;
    if (status && ['CHECKED_IN', 'COMPLETED'].includes(status)) {
      query.status = status;
    }
    if (date) {
      const start = new Date(`${date}T00:00:00.000Z`);
      const end = new Date(`${date}T23:59:59.999Z`);
      if (!Number.isNaN(start.getTime())) {
        query.createdAt = { $gte: start, $lte: end };
      }
    }
    if (search) {
      query.$or = [
        { visitId: { $regex: search, $options: 'i' } },
        { 'shopSnapshot.name': { $regex: search, $options: 'i' } },
        { 'shopSnapshot.area': { $regex: search, $options: 'i' } },
      ];
    }

    const visits = await SalesmanVisit.find(query)
      .populate('salesmanId', 'name email role')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    return res.json({
      success: true,
      count: visits.length,
      visits,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to load salesman visits.',
    });
  }
});

/**
 * GET /api/admin/salesman/shops
 * Returns all PDF shops enriched with live check-in & payment collection totals.
 */
router.get('/shops', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req, { allowAllForSuperAdmin: false });
    const visitFilter = tenantId ? { tenantId } : {};
    const [{ shops }, visits] = await Promise.all([
      getPdfShopsList(tenantId),
      SalesmanVisit.find(visitFilter).populate('salesmanId', 'name email').sort({ createdAt: -1 }).lean(),
    ]);

    const visitsByShop = new Map();
    for (const v of visits) {
      const list = visitsByShop.get(v.shopId) || [];
      list.push(v);
      visitsByShop.set(v.shopId, list);
    }

    const enrichedShops = shops.map((s) => {
      const shopVisits = visitsByShop.get(s.id) || [];
      const totalCollected = shopVisits.reduce(
        (acc, v) => acc + (v.payments || []).reduce((pSum, p) => pSum + Number(p.amount || 0), 0),
        0
      );
      const latestVisit = shopVisits[0] || null;
      return {
        ...s,
        visitCount: shopVisits.length,
        totalCollected: Number(totalCollected.toFixed(2)),
        liveOutstanding: Math.max(0, Number((Number(s.outstanding || 0) - totalCollected).toFixed(2))),
        lastVisitAt: latestVisit?.checkIn?.checkedInAt || latestVisit?.createdAt || null,
        lastVisitedBy: latestVisit?.salesmanId?.name || null,
      };
    });

    return res.json({
      success: true,
      count: enrichedShops.length,
      shops: enrichedShops,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to load shops overview.',
    });
  }
});

/**
 * PATCH /api/admin/salesman/visits/:visitId/order-notes/:noteId
 * Admin acknowledges or marks an order note as converted.
 */
router.patch('/visits/:visitId/order-notes/:noteId', async (req, res) => {
  try {
    const { status, adminComment = '' } = req.body ?? {};
    if (!['NEW', 'ACKNOWLEDGED', 'CONVERTED'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'status must be NEW, ACKNOWLEDGED, or CONVERTED.',
      });
    }

    const visit = await SalesmanVisit.findOne({ visitId: req.params.visitId });
    if (!visit) {
      return res.status(404).json({
        success: false,
        message: 'Visit not found.',
      });
    }
    if (!canAccessTenantDoc(req, visit)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: visit belongs to another company.',
      });
    }

    const note = (visit.orderNotes || []).find((n) => n.orderNoteId === req.params.noteId);
    if (!note) {
      return res.status(404).json({
        success: false,
        message: 'Order note not found.',
      });
    }

    note.status = status;
    note.adminComment = String(adminComment || '').trim().slice(0, 500);
    note.reviewedBy = req.user._id;
    note.reviewedAt = new Date();

    await visit.save();

    return res.json({
      success: true,
      message: `Order note marked as ${status}.`,
      visit,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to update order note status.',
    });
  }
});

/**
 * PUT /api/admin/salesman/:salesmanId/area
 * Admin updates a salesman's assigned area(s) and base territory coordinates/location.
 */
router.put('/:salesmanId/area', async (req, res) => {
  try {
    const salesman = await User.findById(req.params.salesmanId);
    if (!salesman || salesman.role !== USER_ROLES.SALESMAN) {
      return res.status(404).json({
        success: false,
        message: 'Salesman account not found.',
      });
    }

    if (!canAccessTenantDoc(req, salesman, 'tenant_id')) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: salesman belongs to another company.',
      });
    }

    const { assignedAreas, territoryLocation } = req.body ?? {};
    if (assignedAreas !== undefined) {
      const list = Array.isArray(assignedAreas)
        ? assignedAreas
        : typeof assignedAreas === 'string'
          ? assignedAreas.split(',')
          : [];
      const seen = new Set();
      const cleaned = [];
      for (const item of list) {
        const val = String(item || '').trim();
        if (val && !seen.has(val.toLowerCase())) {
          seen.add(val.toLowerCase());
          cleaned.push(val);
        }
      }
      salesman.assignedAreas = cleaned;
    }

    if (territoryLocation && typeof territoryLocation === 'object') {
      const lat =
        territoryLocation.lat !== undefined &&
        territoryLocation.lat !== '' &&
        territoryLocation.lat !== null
          ? Number(territoryLocation.lat)
          : undefined;
      const lng =
        territoryLocation.lng !== undefined &&
        territoryLocation.lng !== '' &&
        territoryLocation.lng !== null
          ? Number(territoryLocation.lng)
          : undefined;
      const radiusKm =
        territoryLocation.radiusKm !== undefined
          ? Math.max(0.5, Math.min(200, Number(territoryLocation.radiusKm) || 5))
          : salesman.territoryLocation?.radiusKm || 5;

      salesman.territoryLocation = {
        label: String(territoryLocation.label ?? salesman.territoryLocation?.label ?? '').trim(),
        radiusKm,
        ...(Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : {}),
      };
    }

    await salesman.save();

    return res.json({
      success: true,
      message: `Updated territory assignment for ${salesman.name}.`,
      salesman: salesman.toPublicJSON(),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to update salesman territory.',
    });
  }
});

const TEST_SHOP_PREFIXES = [
  'Shree Ganesh Electronics',
  'Apex Mobile Hub',
  'Mahalaxmi Telecom & Appliances',
  'Sagar Hardware & Electricals',
  'Navrang Digital Mart',
  'New Sai Enterprises',
  'Metro Link Traders',
  'Riddhi Siddhi Mobile NX',
  'Shreeji Gift & General Store',
  'Vardhaman Electric Corner',
  'Nidhi Communication Center',
  'Patel Super Electronics',
  'Omkar Telecom Plaza',
  'Ashapura Mobile Point',
  'Bajarang Electricals & Co',
];

/**
 * POST /api/admin/salesman/shops/seed-nearby
 * Directly creates realistic test shops within ~90m–360m of given coordinates (no PDF needed).
 */
router.post('/shops/seed-nearby', async (req, res) => {
  try {
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      return res.status(400).json({
        success: false,
        message: 'Valid latitude and longitude coordinates are required.',
      });
    }

    const areaName = String(req.body?.areaName || 'Goregaon West').trim().slice(0, 80) || 'Goregaon West';
    const city = String(req.body?.city || 'Mumbai').trim().slice(0, 60) || 'Mumbai';
    const count = Math.max(1, Math.min(15, Number(req.body?.count) || 5));
    const salesmanId = req.body?.salesmanId ? String(req.body.salesmanId).trim() : '';

    const tenantId = resolveRequestTenantId(req, { allowAllForSuperAdmin: false });
    const raw = await loadActiveReceivablesLedger(tenantId, { allowEmptyForNewTenant: true });
    const existingCustomers = Array.isArray(raw.customers) ? [...raw.customers] : [];

    const nowIso = new Date().toISOString();
    const stamp = Date.now().toString().slice(-4);
    const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    const createdShops = [];

    for (let i = 0; i < count; i++) {
      // Spread shops radially between ~90m and ~360m so all are within the 500m check-in geofence
      const angle = ((i * (360 / count) + Math.random() * 25) * Math.PI) / 180;
      const distMeters = 90 + ((i * 57) % 270) + Math.round(Math.random() * 35);
      const shopLat = Number((lat + (distMeters / 111320) * Math.cos(angle)).toFixed(6));
      const shopLng = Number((lng + (distMeters / (111320 * cosLat)) * Math.sin(angle)).toFixed(6));

      const baseTitle = TEST_SHOP_PREFIXES[(existingCustomers.length + i) % TEST_SHOP_PREFIXES.length];
      const custId = `TEST-SHP-${stamp}${String(i + 1).padStart(2, '0')}`;
      const inv1Amt = Math.round((2500 + Math.random() * 14500) / 10) * 10;
      const inv2Amt = Math.round((1200 + Math.random() * 9800) / 10) * 10;
      const totalPending = inv1Amt + inv2Amt;
      const areaUpper = areaName.split(',')[0].trim().toUpperCase();

      const customerDoc = {
        mdu_type: 'receivable_customer_ledger',
        tenant_id: tenantId,
        customer_id: custId,
        customer_name: `${baseTitle} - ${areaUpper}`,
        area: areaName,
        city,
        address: `${baseTitle}, ${areaName}, ${city}`,
        geofence: { lat: shopLat, lng: shopLng },
        is_test_shop: true,
        group: raw.metadata?.group || 'FIELD TEST SHOPS',
        total_pending_amount: totalPending,
        invoice_count: 2,
        max_overdue_days: 15 + i * 7,
        entries: [
          {
            date: '05 Nov 26',
            ref_no: `TST/${stamp}/${i + 1}A`,
            pending_amount: inv1Amt,
            due_on: '20 Nov 26',
            overdue_by_days: 15 + i * 7,
          },
          {
            date: '24 Nov 26',
            ref_no: `TST/${stamp}/${i + 1}B`,
            pending_amount: inv2Amt,
            due_on: '04 Dec 26',
            overdue_by_days: 8 + i * 3,
          },
        ],
        canonical_version: '1.0',
        transformed_at: nowIso,
      };

      existingCustomers.unshift(customerDoc);
      createdShops.push(customerDoc);
    }

    const totalAmount = Number(
      existingCustomers.reduce((sum, c) => sum + Number(c.total_pending_amount || 0), 0).toFixed(2)
    );

    const updatedCanonical = {
      ...raw,
      report_id: raw.report_id || `RCV-TEST-${stamp}`,
      tenant_id: tenantId,
      metadata: {
        ...(raw.metadata || {}),
        company_name: raw.metadata?.company_name || 'SETU Test Ledger',
        source_file: raw.metadata?.source_file || 'Direct Test Shops',
      },
      total_customers: existingCustomers.length,
      total_amount: totalAmount,
      customers: existingCustomers,
      transformed_at: nowIso,
    };

    await saveActiveReceivablesLedger(updatedCanonical, tenantId);

    // Optionally ensure selected salesman has this area assigned so shops appear in their portal immediately
    let assignedSalesmanName = null;
    if (salesmanId) {
      const sm = await User.findById(salesmanId);
      if (sm && sm.role === USER_ROLES.SALESMAN && canAccessTenantDoc(req, sm, 'tenant_id')) {
        const currentAreas = Array.isArray(sm.assignedAreas) ? sm.assignedAreas : [];
        if (
          currentAreas.length > 0 &&
          !currentAreas.some((a) => a.toLowerCase() === areaName.toLowerCase())
        ) {
          sm.assignedAreas = [...currentAreas, areaName];
          await sm.save();
        }
        assignedSalesmanName = sm.name;
      }
    }

    const enriched = enrichReceivablesForUI(updatedCanonical);
    return res.status(201).json({
      success: true,
      message: `Created ${createdShops.length} test shops near ${areaName} (${lat.toFixed(4)}, ${lng.toFixed(4)})${
        assignedSalesmanName ? ` & enabled for ${assignedSalesmanName}` : ''
      }.`,
      createdCount: createdShops.length,
      totalCustomers: enriched.total_customers,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to generate nearby test shops.',
    });
  }
});

/**
 * DELETE /api/admin/salesman/shops/test-shops
 * Removes all directly seeded test shops (preserving ingested PDF shops).
 */
router.delete('/shops/test-shops', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req, { allowAllForSuperAdmin: false });
    const raw = await loadActiveReceivablesLedger(tenantId, { allowEmptyForNewTenant: true });
    const allCustomers = Array.isArray(raw.customers) ? raw.customers : [];
    const kept = allCustomers.filter((c) => !c.is_test_shop);
    const removedCount = allCustomers.length - kept.length;

    const totalAmount = Number(
      kept.reduce((sum, c) => sum + Number(c.total_pending_amount || 0), 0).toFixed(2)
    );

    await saveActiveReceivablesLedger(
      {
        ...raw,
        tenant_id: tenantId,
        total_customers: kept.length,
        total_amount: totalAmount,
        customers: kept,
        transformed_at: new Date().toISOString(),
      },
      tenantId
    );

    return res.json({
      success: true,
      message: `Removed ${removedCount} test shop${removedCount === 1 ? '' : 's'}.`,
      removedCount,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to remove test shops.',
    });
  }
});

export default router;

