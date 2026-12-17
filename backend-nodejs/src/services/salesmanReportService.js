import DailySalesmanReport from '../models/DailySalesmanReport.js';
import Order from '../models/Order.js';
import SalesmanVisit from '../models/SalesmanVisit.js';
import User from '../models/User.js';
import { ORDER_STATUS, USER_ROLES } from '../config/constants.js';
import { emitDailyReportUpdate } from './realtimeService.js';

export function getLocalDateKey(date = new Date()) {
  const d = new Date(date);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getDayRange(dateKey) {
  const clean = /^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))
    ? String(dateKey)
    : getLocalDateKey();
  const start = new Date(`${clean}T00:00:00.000`);
  const end = new Date(`${clean}T23:59:59.999`);
  return { dateKey: clean, start, end };
}

export function getMonthRange(monthKey) {
  const now = new Date();
  const fallback = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const clean = /^\d{4}-\d{2}$/.test(String(monthKey || '')) ? String(monthKey) : fallback;
  const [y, m] = clean.split('-').map(Number);
  const start = new Date(y, m - 1, 1, 0, 0, 0, 0);
  const end = new Date(y, m, 0, 23, 59, 59, 999);
  const prevStart = new Date(y, m - 2, 1, 0, 0, 0, 0);
  const prevEnd = new Date(y, m - 1, 0, 23, 59, 59, 999);
  return { monthKey: clean, start, end, prevStart, prevEnd };
}

/**
 * Recomputes a salesman's daily report (visits, check-ins, payments collected, orders taken),
 * persists it to DailySalesmanReport, and broadcasts it in real time to the salesman + admin panel.
 */
export async function computeAndSyncDailyReport({
  tenantId,
  salesmanId,
  dateKey = getLocalDateKey(),
  emitRealtime = true,
}) {
  if (!tenantId || !salesmanId) return null;
  const { dateKey: cleanDateKey, start, end } = getDayRange(dateKey);

  const [visits, orders] = await Promise.all([
    SalesmanVisit.find({
      tenantId,
      salesmanId,
      createdAt: { $gte: start, $lte: end },
    }).lean(),
    Order.find({
      tenant_id: tenantId,
      salesmanId,
      status: { $ne: ORDER_STATUS.CANCELLED },
      createdAt: { $gte: start, $lte: end },
    }).lean(),
  ]);

  let validCheckIns = 0;
  let completedVisits = 0;
  let paymentsCollectedCount = 0;
  let paymentsTotal = 0;
  let orderNotesCount = 0;
  const paymentModeBreakdown = { CASH: 0, UPI: 0, BANK_TRANSFER: 0, CHEQUE: 0 };

  for (const v of visits) {
    if (v.checkIn?.withinRadius !== false) validCheckIns += 1;
    if (v.status === 'COMPLETED') completedVisits += 1;
    for (const p of v.payments || []) {
      const amt = Number(p.amount || 0);
      paymentsCollectedCount += 1;
      paymentsTotal += amt;
      if (paymentModeBreakdown[p.mode] !== undefined) {
        paymentModeBreakdown[p.mode] += amt;
      }
    }
    orderNotesCount += (v.orderNotes || []).length;
  }

  const ordersCount = orders.length;
  const ordersValue = Number(
    orders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0).toFixed(2)
  );

  const updated = await DailySalesmanReport.findOneAndUpdate(
    { tenant_id: tenantId, salesmanId, dateKey: cleanDateKey },
    {
      $set: {
        visitsCount: visits.length,
        validCheckIns,
        completedVisits,
        paymentsCollectedCount,
        paymentsTotal: Number(paymentsTotal.toFixed(2)),
        paymentModeBreakdown: {
          CASH: Number(paymentModeBreakdown.CASH.toFixed(2)),
          UPI: Number(paymentModeBreakdown.UPI.toFixed(2)),
          BANK_TRANSFER: Number(paymentModeBreakdown.BANK_TRANSFER.toFixed(2)),
          CHEQUE: Number(paymentModeBreakdown.CHEQUE.toFixed(2)),
        },
        ordersCount,
        ordersValue,
        orderNotesCount,
        lastUpdatedAt: new Date(),
      },
    },
    { upsert: true, new: true }
  )
    .populate('salesmanId', 'name email assignedAreas')
    .lean();

  if (emitRealtime) {
    emitDailyReportUpdate(tenantId, salesmanId, updated);
  }

  return updated;
}

/**
 * Generates/retrieves live daily reports for all salesmen in a company for a given date.
 */
export async function getDailyReportsForTenant({ tenantId, dateKey = getLocalDateKey() }) {
  const salesmen = await User.find({
    tenant_id: tenantId,
    role: USER_ROLES.SALESMAN,
    isActive: true,
  })
    .select('_id name email assignedAreas')
    .lean();

  const reports = await Promise.all(
    salesmen.map((s) =>
      computeAndSyncDailyReport({
        tenantId,
        salesmanId: s._id,
        dateKey,
        emitRealtime: false,
      })
    )
  );

  return reports.filter(Boolean);
}

/**
 * Computes Month-End Business Summary per salesman:
 * total sales value, collections, orders, visits, unique dealers visited, and prior-month comparison.
 */
export async function getMonthlyBusinessSummary({ tenantId, monthKey }) {
  const { monthKey: cleanMonthKey, start, end, prevStart, prevEnd } = getMonthRange(monthKey);

  const [salesmen, curOrders, prevOrders, curVisits] = await Promise.all([
    User.find({ tenant_id: tenantId, role: USER_ROLES.SALESMAN })
      .select('name email assignedAreas isActive')
      .lean(),
    Order.find({
      tenant_id: tenantId,
      salesmanId: { $ne: null },
      status: { $ne: ORDER_STATUS.CANCELLED },
      createdAt: { $gte: start, $lte: end },
    }).lean(),
    Order.find({
      tenant_id: tenantId,
      salesmanId: { $ne: null },
      status: { $ne: ORDER_STATUS.CANCELLED },
      createdAt: { $gte: prevStart, $lte: prevEnd },
    }).lean(),
    SalesmanVisit.find({
      tenantId,
      createdAt: { $gte: start, $lte: end },
    }).lean(),
  ]);

  const bySalesman = new Map();
  for (const s of salesmen) {
    bySalesman.set(String(s._id), {
      salesmanId: String(s._id),
      salesmanName: s.name,
      salesmanEmail: s.email,
      assignedAreas: s.assignedAreas || [],
      totalSales: 0,
      totalOrders: 0,
      totalCollections: 0,
      totalVisits: 0,
      uniqueDealersVisited: new Set(),
      previousMonthSales: 0,
      salesGrowthPct: 0,
    });
  }

  for (const o of curOrders) {
    const key = String(o.salesmanId);
    if (!bySalesman.has(key)) continue;
    const row = bySalesman.get(key);
    row.totalOrders += 1;
    row.totalSales += Number(o.totalAmount || 0);
  }

  for (const o of prevOrders) {
    const key = String(o.salesmanId);
    if (!bySalesman.has(key)) continue;
    bySalesman.get(key).previousMonthSales += Number(o.totalAmount || 0);
  }

  for (const v of curVisits) {
    const key = String(v.salesmanId);
    if (!bySalesman.has(key)) continue;
    const row = bySalesman.get(key);
    row.totalVisits += 1;
    if (v.dealerId || v.shopId) {
      row.uniqueDealersVisited.add(String(v.dealerId || v.shopId));
    }
    for (const p of v.payments || []) {
      row.totalCollections += Number(p.amount || 0);
    }
  }

  const summaries = Array.from(bySalesman.values())
    .map((r) => {
      const totalSales = Number(r.totalSales.toFixed(2));
      const prevSales = Number(r.previousMonthSales.toFixed(2));
      const growth =
        prevSales > 0
          ? Number((((totalSales - prevSales) / prevSales) * 100).toFixed(1))
          : totalSales > 0
            ? 100
            : 0;
      return {
        salesmanId: r.salesmanId,
        salesmanName: r.salesmanName,
        salesmanEmail: r.salesmanEmail,
        assignedAreas: r.assignedAreas,
        totalSales,
        totalOrders: r.totalOrders,
        totalCollections: Number(r.totalCollections.toFixed(2)),
        totalVisits: r.totalVisits,
        uniqueDealersVisited: r.uniqueDealersVisited.size,
        previousMonthSales: prevSales,
        salesGrowthPct: growth,
      };
    })
    .sort((a, b) => b.totalSales - a.totalSales);

  const totals = summaries.reduce(
    (acc, s) => ({
      totalSales: Number((acc.totalSales + s.totalSales).toFixed(2)),
      totalCollections: Number((acc.totalCollections + s.totalCollections).toFixed(2)),
      totalOrders: acc.totalOrders + s.totalOrders,
      totalVisits: acc.totalVisits + s.totalVisits,
    }),
    { totalSales: 0, totalCollections: 0, totalOrders: 0, totalVisits: 0 }
  );

  return {
    monthKey: cleanMonthKey,
    totals,
    salesmen: summaries,
  };
}

