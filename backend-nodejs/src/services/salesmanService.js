import SalesmanVisit from '../models/SalesmanVisit.js';
import GeofenceAuditLog from '../models/GeofenceAuditLog.js';
import {
  loadActiveReceivablesLedger,
  enrichReceivablesForUI,
} from './brightConnectionLedgerService.js';
import { calculateDistanceMeters } from './fieldAgent/fieldAgentLifecycle.js';

export const SALESMAN_GEOFENCE_RADIUS_METERS = 500;

/**
 * Resolve effective GPS check-in radius in meters deterministically:
 * 1. Salesman-specific override
 * 2. Dealer-specific override
 * 3. Company-level default
 * 4. Global fallback (500 m)
 *
 * Mandatory Company security restrictions (maxCheckInRadiusMeters / minCheckInRadiusMeters)
 * cannot be bypassed by any Salesman or Dealer override.
 */
export function resolveEffectiveGeofenceRadius({ dealer = null, salesman = null, company = null } = {}) {
  let candidate = SALESMAN_GEOFENCE_RADIUS_METERS;
  let appliedLevel = 'DEFAULT';

  const salesmanRadius = Number(salesman?.checkInRadiusMeters);
  const dealerRadius = Number(dealer?.checkInRadiusMeters);
  const companyRadius = Number(company?.defaultCheckInRadiusMeters);

  if (Number.isFinite(salesmanRadius) && salesmanRadius > 0) {
    candidate = salesmanRadius;
    appliedLevel = 'SALESMAN';
  } else if (Number.isFinite(dealerRadius) && dealerRadius > 0) {
    candidate = dealerRadius;
    appliedLevel = 'DEALER';
  } else if (Number.isFinite(companyRadius) && companyRadius > 0) {
    candidate = companyRadius;
    appliedLevel = 'COMPANY';
  }

  const companyMax = Number(company?.maxCheckInRadiusMeters);
  const companyMin = Number(company?.minCheckInRadiusMeters);
  let effective = candidate;
  let cappedByCompanyRestriction = false;
  let restrictionReason = null;

  if (Number.isFinite(companyMax) && companyMax > 0 && effective > companyMax) {
    effective = companyMax;
    cappedByCompanyRestriction = true;
    restrictionReason = 'CAPPED_BY_COMPANY_MAX';
  }
  if (Number.isFinite(companyMin) && companyMin > 0 && effective < companyMin) {
    effective = companyMin;
    cappedByCompanyRestriction = true;
    restrictionReason = 'RAISED_TO_COMPANY_MIN';
  }

  return {
    radiusMeters: effective,
    requestedRadiusMeters: candidate,
    source: appliedLevel,
    appliedLevel,
    configVersion: Number(company?.geofenceConfigVersion || 1),
    companyMaxRadiusMeters: Number.isFinite(companyMax) && companyMax > 0 ? companyMax : null,
    companyMinRadiusMeters: Number.isFinite(companyMin) && companyMin > 0 ? companyMin : null,
    cappedByCompanyRestriction,
    restrictionReason,
  };
}

/**
 * Validate a proposed Salesman or Dealer override against mandatory Company security bounds.
 */
export function validateOverrideAgainstCompanyPolicy({ radiusMeters, company = null } = {}) {
  const num = Number(radiusMeters);
  if (!Number.isFinite(num) || num < 10 || num > 50000) {
    return {
      ok: false,
      message: 'Radius must be between 10 and 50,000 meters.',
    };
  }
  const companyMax = Number(company?.maxCheckInRadiusMeters);
  if (Number.isFinite(companyMax) && companyMax > 0 && num > companyMax) {
    return {
      ok: false,
      message: `Override (${num}m) cannot exceed the company mandatory maximum security limit of ${companyMax}m.`,
    };
  }
  const companyMin = Number(company?.minCheckInRadiusMeters);
  if (Number.isFinite(companyMin) && companyMin > 0 && num < companyMin) {
    return {
      ok: false,
      message: `Override (${num}m) cannot be below the company minimum security radius of ${companyMin}m.`,
    };
  }
  return { ok: true, radiusMeters: Math.round(num) };
}

export async function recordGeofenceAudit(entry = {}) {
  try {
    return await GeofenceAuditLog.create(entry);
  } catch (err) {
    console.warn('GeofenceAuditLog write skipped:', err.message);
    return null;
  }
}

export function filterShopsForSalesman(shops = [], user = null) {
  if (!user || user.role !== 'salesman') return shops;

  const areas = Array.isArray(user.assignedAreas)
    ? user.assignedAreas.map((a) => String(a || '').trim().toLowerCase()).filter(Boolean)
    : [];

  const lat = Number(user.territoryLocation?.lat);
  const lng = Number(user.territoryLocation?.lng);
  const radiusKm = Number(user.territoryLocation?.radiusKm || 5);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && radiusKm > 0;

  if (areas.length === 0 && !hasCoords) {
    return shops;
  }

  return shops.filter((s) => {
    const sArea = String(s.area || '').trim().toLowerCase();
    const sAddress = String(s.address || '').trim().toLowerCase();

    if (areas.length > 0) {
      return areas.some((area) => {
        if (sArea) {
          return sArea === area || sArea.includes(area) || area.includes(sArea);
        }
        return Boolean(sAddress && sAddress.includes(area));
      });
    }

    if (hasCoords && s.geofence?.lat && s.geofence?.lng) {
      try {
        const dist = calculateDistanceMeters(
          { lat, lng },
          { lat: Number(s.geofence.lat), lng: Number(s.geofence.lng) }
        );
        return dist <= radiusKm * 1000;
      } catch {
        return true;
      }
    }

    return true;
  });
}

export async function getPdfShopsList(tenantId = null) {
  const raw = await loadActiveReceivablesLedger(tenantId, { allowEmptyForNewTenant: true });
  const enriched = enrichReceivablesForUI(raw, {
    radiusMeters: SALESMAN_GEOFENCE_RADIUS_METERS,
  });
  return {
    reportId: enriched.report_id,
    tenantId: enriched.tenant_id,
    metadata: enriched.metadata,
    shops: enriched.dealers,
  };
}

export async function findPdfShopById(shopId, tenantId = null) {
  const normalized = String(shopId || '').trim().toLowerCase();
  if (!normalized) return null;
  const { shops } = await getPdfShopsList(tenantId);
  return (
    shops.find(
      (s) =>
        s.id.toLowerCase() === normalized ||
        s.code.toLowerCase() === normalized
    ) || null
  );
}

export function evaluateSalesmanGeofence({
  salesmanLocation,
  shopLocation,
  accuracyMeters = 0,
  radiusMeters = SALESMAN_GEOFENCE_RADIUS_METERS,
}) {
  const effectiveRadius =
    Number.isFinite(Number(radiusMeters)) && Number(radiusMeters) > 0
      ? Number(radiusMeters)
      : SALESMAN_GEOFENCE_RADIUS_METERS;

  if (!Number.isFinite(accuracyMeters) || accuracyMeters < 0) {
    return {
      allowed: false,
      outcome: 'REJECTED_INVALID_ACCURACY',
      distanceMeters: null,
      radiusMeters: effectiveRadius,
    };
  }

  let distanceMeters;
  try {
    distanceMeters = calculateDistanceMeters(salesmanLocation, shopLocation);
  } catch {
    return {
      allowed: false,
      outcome: 'REJECTED_INVALID_COORDINATES',
      distanceMeters: null,
      radiusMeters: effectiveRadius,
    };
  }

  const roundedDistance = Math.round(distanceMeters * 100) / 100;
  const allowed = roundedDistance <= effectiveRadius;

  return {
    allowed,
    outcome: allowed
      ? 'CHECK_IN_CONFIRMED'
      : effectiveRadius === SALESMAN_GEOFENCE_RADIUS_METERS
        ? 'OUTSIDE_500M_RADIUS'
        : 'OUTSIDE_GEOFENCE_RADIUS',
    distanceMeters: roundedDistance,
    accuracyMeters,
    radiusMeters: effectiveRadius,
    evaluatedAt: new Date().toISOString(),
  };
}

/**
 * Build full unlocked transaction history, pending invoices, and live outstanding
 * for a shop using PDF ledger data minus any payments recorded via SalesmanVisits.
 */
export async function buildShopLedgerSummary(shop, tenantId = null) {
  const visitFilter = {
    $or: [{ shopId: shop.id }, { shopId: shop.code }],
  };
  if (tenantId) {
    visitFilter.tenantId = tenantId;
  }
  const visitsForShop = await SalesmanVisit.find(visitFilter)
    .populate('salesmanId', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  const recordedPayments = [];
  for (const v of visitsForShop) {
    for (const p of v.payments || []) {
      recordedPayments.push({
        paymentId: p.paymentId,
        visitId: v.visitId,
        salesmanName: v.salesmanId?.name || 'Salesman',
        amount: Number(p.amount || 0),
        mode: p.mode,
        referenceId: p.referenceId || '',
        invoiceRef: p.invoiceRef || '',
        note: p.note || '',
        recordedAt: p.recordedAt,
      });
    }
  }

  const totalCollectedBySalesmen = recordedPayments.reduce(
    (sum, p) => sum + p.amount,
    0
  );
  const initialOutstanding = Number(shop.outstanding || 0);
  const initialOverdue = Number(shop.overdue || 0);
  const liveOutstanding = Math.max(0, Number((initialOutstanding - totalCollectedBySalesmen).toFixed(2)));
  const liveOverdue = Math.max(0, Number((initialOverdue - totalCollectedBySalesmen).toFixed(2)));

  // Combine PDF invoices (Sale) and collected payments (Receipt) into a chronological ledger
  const rawLedgerRows = [
    ...(shop.invoices || []).map((inv, idx) => ({
      id: `INV-${idx}-${inv.ref}`,
      date: inv.date || 'On Account',
      type: Number(inv.pending || 0) < 0 ? 'Receipt' : 'Sale',
      number: inv.ref || `INV-${idx + 1}`,
      narration: `Bill Due ${inv.dueOn || '-'} (${inv.overdueDays || 0}d overdue)`,
      amount: Math.abs(Number(inv.pending || 0)),
      overdueDays: Number(inv.overdueDays || 0),
      dueOn: inv.dueOn || '-',
    })),
    ...recordedPayments.map((p) => ({
      id: p.paymentId,
      date: new Date(p.recordedAt).toISOString().slice(0, 10),
      type: 'Receipt',
      number: p.referenceId || p.paymentId,
      narration: `Collected by ${p.salesmanName} via ${p.mode}${p.note ? ` — ${p.note}` : ''}`,
      amount: p.amount,
      overdueDays: 0,
      dueOn: '-',
    })),
  ];

  // Sort ascending to compute running balance, then return newest first
  const asc = [...rawLedgerRows].sort((a, b) => new Date(a.date) - new Date(b.date));
  let running = 0;
  const withBalance = asc.map((row) => {
    const debit = row.type === 'Sale' ? row.amount : 0;
    const credit = row.type === 'Receipt' ? row.amount : 0;
    running = running + debit - credit;
    return {
      ...row,
      debit,
      credit,
      balance: Math.max(0, Number(running.toFixed(2))),
    };
  });

  const transactions = withBalance.reverse();
  const creditLimit = Number(shop.creditLimit || 500000);

  return {
    shop: {
      id: shop.id,
      code: shop.code,
      name: shop.name,
      area: shop.area,
      address: shop.address,
      phone: shop.phone,
      gstin: shop.gstin,
      owner: shop.owner,
      creditLimit,
      initialOutstanding,
      totalCollectedBySalesmen: Number(totalCollectedBySalesmen.toFixed(2)),
      outstanding: liveOutstanding,
      overdue: liveOverdue,
      availableCredit: Math.max(0, Number((creditLimit - liveOutstanding).toFixed(2))),
      tallySyncStatus: shop.tallySyncStatus,
      tallyLastSync: shop.tallyLastSync,
    },
    invoices: shop.invoices || [],
    recordedPayments,
    transactions,
    stats: {
      totalInvoices: (shop.invoices || []).length,
      totalVouchers: transactions.length,
      initialOutstanding,
      totalCollectedBySalesmen: Number(totalCollectedBySalesmen.toFixed(2)),
      outstandingAmount: liveOutstanding,
      overdueAmount: liveOverdue,
      creditLimit,
      availableCredit: Math.max(0, Number((creditLimit - liveOutstanding).toFixed(2))),
    },
  };
}

/**
 * Find all territory-eligible shops within `radiusMeters` of `coords`
 * (excluding the currently checked-in shop), enriched with live outstanding balances.
 */
export async function findNearbyShopsWithinRadius({
  coords,
  excludeShopId = null,
  tenantId = null,
  user = null,
  radiusMeters = SALESMAN_GEOFENCE_RADIUS_METERS,
}) {
  const lat = Number(coords?.lat);
  const lng = Number(coords?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];

  const { shops: allShops } = await getPdfShopsList(tenantId);
  const eligibleShops = filterShopsForSalesman(allShops, user);
  const normalizedExclude = String(excludeShopId || '').trim().toLowerCase();

  const visitFilter = tenantId ? { tenantId } : {};
  const tenantVisits = await SalesmanVisit.find(visitFilter).select('shopId payments').lean();
  const collectedByShop = new Map();
  for (const v of tenantVisits) {
    const paid = (v.payments || []).reduce((sum, p) => sum + Number(p.amount || 0), 0);
    if (paid > 0 && v.shopId) {
      collectedByShop.set(v.shopId, (collectedByShop.get(v.shopId) || 0) + paid);
    }
  }

  const nearby = [];
  for (const s of eligibleShops) {
    if (!s.geofence?.lat || !s.geofence?.lng) continue;
    const isExcluded =
      normalizedExclude &&
      (String(s.id || '').toLowerCase() === normalizedExclude ||
        String(s.code || '').toLowerCase() === normalizedExclude);
    if (isExcluded) continue;

    let distanceMeters = null;
    try {
      distanceMeters = Math.round(
        calculateDistanceMeters(
          { lat, lng },
          { lat: Number(s.geofence.lat), lng: Number(s.geofence.lng) }
        )
      );
    } catch {
      distanceMeters = null;
    }

    if (distanceMeters === null || distanceMeters > radiusMeters) continue;

    const collected =
      (collectedByShop.get(s.id) || 0) +
      (s.code && s.code !== s.id ? collectedByShop.get(s.code) || 0 : 0);
    const initialOutstanding = Number(s.outstanding || 0);
    const liveOutstanding = Math.max(0, Number((initialOutstanding - collected).toFixed(2)));

    nearby.push({
      shopId: s.id,
      code: s.code,
      name: s.name,
      area: s.area,
      distanceMeters,
      outstandingAmount: liveOutstanding,
    });
  }

  return nearby.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

/**
 * Resolve a human-readable nearby shop / area label for a salesman's GPS coordinates.
 */
export async function resolveNearestAreaLabel({ lat, lng, tenantId = null }) {
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return '';

  try {
    const { shops } = await getPdfShopsList(tenantId);
    let closest = null;
    let closestDist = Infinity;

    for (const s of shops) {
      if (!s.geofence?.lat || !s.geofence?.lng) continue;
      const d = calculateDistanceMeters(
        { lat: numLat, lng: numLng },
        { lat: Number(s.geofence.lat), lng: Number(s.geofence.lng) }
      );
      if (d < closestDist) {
        closestDist = d;
        closest = s;
      }
    }

    if (closest && closestDist <= SALESMAN_GEOFENCE_RADIUS_METERS) {
      return `${closest.name}${closest.area ? ` (${closest.area})` : ''} • ${Math.round(closestDist)}m`;
    }
    if (closest && closestDist <= 5000) {
      return `Near ${closest.area || closest.name} (~${Math.round(closestDist)}m)`;
    }
  } catch {
    // Fall through to coordinate string
  }

  return `${numLat.toFixed(4)}, ${numLng.toFixed(4)}`;
}

