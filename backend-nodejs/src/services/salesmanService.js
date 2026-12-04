import SalesmanVisit from '../models/SalesmanVisit.js';
import {
  loadActiveReceivablesLedger,
  enrichReceivablesForUI,
} from './brightConnectionLedgerService.js';
import { calculateDistanceMeters } from './fieldAgent/fieldAgentLifecycle.js';

export const SALESMAN_GEOFENCE_RADIUS_METERS = 500;

export async function getPdfShopsList() {
  const raw = await loadActiveReceivablesLedger();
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

export async function findPdfShopById(shopId) {
  const normalized = String(shopId || '').trim().toLowerCase();
  if (!normalized) return null;
  const { shops } = await getPdfShopsList();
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
}) {
  if (!Number.isFinite(accuracyMeters) || accuracyMeters < 0) {
    return {
      allowed: false,
      outcome: 'REJECTED_INVALID_ACCURACY',
      distanceMeters: null,
      radiusMeters: SALESMAN_GEOFENCE_RADIUS_METERS,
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
      radiusMeters: SALESMAN_GEOFENCE_RADIUS_METERS,
    };
  }

  const roundedDistance = Math.round(distanceMeters * 100) / 100;
  const allowed = roundedDistance <= SALESMAN_GEOFENCE_RADIUS_METERS;

  return {
    allowed,
    outcome: allowed ? 'CHECK_IN_CONFIRMED' : 'OUTSIDE_500M_RADIUS',
    distanceMeters: roundedDistance,
    accuracyMeters,
    radiusMeters: SALESMAN_GEOFENCE_RADIUS_METERS,
    evaluatedAt: new Date().toISOString(),
  };
}

/**
 * Build full unlocked transaction history, pending invoices, and live outstanding
 * for a shop using PDF ledger data minus any payments recorded via SalesmanVisits.
 */
export async function buildShopLedgerSummary(shop) {
  const visitsForShop = await SalesmanVisit.find({
    $or: [{ shopId: shop.id }, { shopId: shop.code }],
  })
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

