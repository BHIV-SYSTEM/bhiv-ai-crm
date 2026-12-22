import express from 'express';
import Dealer from '../models/Dealer.js';
import Order from '../models/Order.js';
import { protect } from '../middleware/auth.js';
import { isAdminOrManager } from '../middleware/authorize.js';
import { HTTP_STATUS, ORDER_STATUS } from '../config/constants.js';
import { resolveRequestTenantId } from '../utils/tenantScope.js';

const router = express.Router();
router.use(protect, isAdminOrManager);

/**
 * GET /api/reports/repeat-orders
 * Repeat-order analytics by Dealer and by Salesman (count, repeat rate, frequency, and value over time).
 */
router.get('/repeat-orders', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    if (!tenantId) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'A valid tenant assignment is required.',
      });
    }
    const { startDate, endDate } = req.query;

    const query = {
      tenant_id: tenantId,
      status: { $ne: ORDER_STATUS.CANCELLED },
    };
    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        query.createdAt.$lte = end;
      }
    }

    const [orders, dealers] = await Promise.all([
      Order.find(query)
        .populate('customerId', 'name email shopDetails')
        .populate('dealerId', 'name shopName tallyShopCode tier')
        .populate('salesmanId', 'name email')
        .sort({ createdAt: 1 })
        .lean(),
      Dealer.find({ tenant_id: tenantId }).select('_id name shopName tallyShopCode').lean(),
    ]);

    const dealerMap = new Map(dealers.map((d) => [String(d._id), d]));

    // Group by dealer (fallback to customerId if dealerId not set)
    const byDealer = new Map();
    const bySalesmanDealer = new Map();
    const monthlyTrend = new Map();

    for (const o of orders) {
      const dealerKey = o.dealerId
        ? `D:${String(o.dealerId._id || o.dealerId)}`
        : `C:${String(o.customerId?._id || o.customerId)}`;
      const dealerName =
        o.dealerId?.shopName ||
        o.dealerId?.name ||
        dealerMap.get(String(o.dealerId))?.shopName ||
        o.customerId?.shopDetails?.shopName ||
        o.customerId?.name ||
        'Unknown Dealer';

      if (!byDealer.has(dealerKey)) {
        byDealer.set(dealerKey, {
          dealerKey,
          dealerId: o.dealerId?._id ? String(o.dealerId._id) : null,
          dealerName,
          tallyShopCode: o.dealerId?.tallyShopCode || '',
          orders: [],
        });
      }
      byDealer.get(dealerKey).orders.push(o);

      // Salesman -> Dealer tracking
      if (o.salesmanId) {
        const smId = String(o.salesmanId._id || o.salesmanId);
        const smName = o.salesmanId.name || 'Salesman';
        if (!bySalesmanDealer.has(smId)) {
          bySalesmanDealer.set(smId, {
            salesmanId: smId,
            salesmanName: smName,
            salesmanEmail: o.salesmanId.email || '',
            dealers: new Map(),
          });
        }
        const smEntry = bySalesmanDealer.get(smId);
        if (!smEntry.dealers.has(dealerKey)) {
          smEntry.dealers.set(dealerKey, []);
        }
        smEntry.dealers.get(dealerKey).push(o);
      }
    }

    // Dealer-level metrics + monthly repeat trend
    const dealerAnalytics = [];
    for (const entry of byDealer.values()) {
      const sorted = entry.orders; // already sorted asc
      const totalOrders = sorted.length;
      const repeatOrders = Math.max(0, totalOrders - 1);
      const totalValue = sorted.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
      const repeatValue = sorted.slice(1).reduce((s, o) => s + Number(o.totalAmount || 0), 0);

      let avgDaysBetweenOrders = null;
      if (totalOrders >= 2) {
        const firstMs = new Date(sorted[0].createdAt).getTime();
        const lastMs = new Date(sorted[totalOrders - 1].createdAt).getTime();
        avgDaysBetweenOrders = Number(
          (((lastMs - firstMs) / (1000 * 60 * 60 * 24)) / (totalOrders - 1)).toFixed(1)
        );
      }

      // Monthly trend bucket (first vs repeat)
      sorted.forEach((o, idx) => {
        const d = new Date(o.createdAt);
        const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (!monthlyTrend.has(month)) {
          monthlyTrend.set(month, {
            month,
            firstOrdersCount: 0,
            repeatOrdersCount: 0,
            firstOrdersValue: 0,
            repeatOrdersValue: 0,
          });
        }
        const bucket = monthlyTrend.get(month);
        const val = Number(o.totalAmount || 0);
        if (idx === 0) {
          bucket.firstOrdersCount += 1;
          bucket.firstOrdersValue += val;
        } else {
          bucket.repeatOrdersCount += 1;
          bucket.repeatOrdersValue += val;
        }
      });

      dealerAnalytics.push({
        dealerId: entry.dealerId || entry.dealerKey,
        dealerName: entry.dealerName,
        tallyShopCode: entry.tallyShopCode,
        totalOrders,
        repeatOrders,
        repeatRatePct: Number(((repeatOrders / totalOrders) * 100).toFixed(1)),
        avgDaysBetweenOrders,
        totalValue: Number(totalValue.toFixed(2)),
        repeatValue: Number(repeatValue.toFixed(2)),
        firstOrderAt: sorted[0].createdAt,
        lastOrderAt: sorted[totalOrders - 1].createdAt,
      });
    }

    dealerAnalytics.sort((a, b) => b.repeatOrders - a.repeatOrders || b.repeatValue - a.repeatValue);

    // Salesman-level repeat analytics (orders from the same business)
    const salesmanAnalytics = [];
    for (const sm of bySalesmanDealer.values()) {
      let totalOrders = 0;
      let repeatOrders = 0;
      let repeatCustomersCount = 0;
      let totalValue = 0;
      let repeatValue = 0;
      const intervalSamples = [];

      for (const dOrders of sm.dealers.values()) {
        totalOrders += dOrders.length;
        totalValue += dOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
        if (dOrders.length > 1) {
          repeatCustomersCount += 1;
          repeatOrders += dOrders.length - 1;
          repeatValue += dOrders.slice(1).reduce((s, o) => s + Number(o.totalAmount || 0), 0);
          const spanDays =
            (new Date(dOrders[dOrders.length - 1].createdAt).getTime() -
              new Date(dOrders[0].createdAt).getTime()) /
            (1000 * 60 * 60 * 24);
          intervalSamples.push(spanDays / (dOrders.length - 1));
        }
      }

      salesmanAnalytics.push({
        salesmanId: sm.salesmanId,
        salesmanName: sm.salesmanName,
        salesmanEmail: sm.salesmanEmail,
        uniqueBusinesses: sm.dealers.size,
        repeatBusinesses: repeatCustomersCount,
        totalOrders,
        repeatOrders,
        repeatRatePct: totalOrders > 0 ? Number(((repeatOrders / totalOrders) * 100).toFixed(1)) : 0,
        avgDaysBetweenRepeatOrders:
          intervalSamples.length > 0
            ? Number((intervalSamples.reduce((a, b) => a + b, 0) / intervalSamples.length).toFixed(1))
            : null,
        totalValue: Number(totalValue.toFixed(2)),
        repeatValue: Number(repeatValue.toFixed(2)),
      });
    }

    salesmanAnalytics.sort((a, b) => b.repeatOrders - a.repeatOrders || b.repeatValue - a.repeatValue);

    const trend = Array.from(monthlyTrend.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((m) => ({
        ...m,
        firstOrdersValue: Number(m.firstOrdersValue.toFixed(2)),
        repeatOrdersValue: Number(m.repeatOrdersValue.toFixed(2)),
      }));

    res.json({
      success: true,
      data: {
        summary: {
          totalOrders: orders.length,
          uniqueDealers: dealerAnalytics.length,
          repeatDealers: dealerAnalytics.filter((d) => d.repeatOrders > 0).length,
          totalRepeatOrders: dealerAnalytics.reduce((s, d) => s + d.repeatOrders, 0),
          totalRepeatValue: Number(
            dealerAnalytics.reduce((s, d) => s + d.repeatValue, 0).toFixed(2)
          ),
        },
        byDealer: dealerAnalytics,
        bySalesman: salesmanAnalytics,
        trend,
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to compute repeat-order analytics',
    });
  }
});

export default router;

