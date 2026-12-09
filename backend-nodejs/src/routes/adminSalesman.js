import express from 'express';
import SalesmanVisit from '../models/SalesmanVisit.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { isAdminOrManager } from '../middleware/authorize.js';
import { USER_ROLES } from '../config/constants.js';
import { getPdfShopsList } from '../services/salesmanService.js';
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

export default router;

