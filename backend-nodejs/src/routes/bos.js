import express from 'express';
import Dealer from '../models/Dealer.js';
import Godown from '../models/Godown.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import RestockRequest from '../models/RestockRequest.js';
import SalesmanVisit from '../models/SalesmanVisit.js';
import { protect } from '../middleware/auth.js';
import { isAdminOrManager, requireModule, requireCapability } from '../middleware/authorize.js';
import { HTTP_STATUS, ORDER_STATUS, RESTOCK_STATUS } from '../config/constants.js';
import { resolveRequestTenantId } from '../utils/tenantScope.js';

const router = express.Router();
router.use(protect, requireModule('bos'), isAdminOrManager, requireCapability('bos', 'view'));

/**
 * GET /api/bos/summary
 * Business Operating System (BOS) unified view:
 * 1. Total stocks
 * 2. Article-wise stocks
 * 3. Godown-wise stocks
 * 4. Sales figures
 * 5. Customer-wise outstanding
 */
router.get('/summary', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const startOfYear = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);

    const [products, godowns, dealers, orders, visits, openRestocks] = await Promise.all([
      Product.find({ tenant_id: tenantId, isActive: true }).sort({ name: 1 }).lean(),
      Godown.find({ tenant_id: tenantId, isActive: true }).sort({ isDefault: -1, name: 1 }).lean(),
      Dealer.find({ tenant_id: tenantId, isActive: true })
        .populate('customerUserId', 'name email')
        .sort({ name: 1 })
        .lean(),
      Order.find({ tenant_id: tenantId }).lean(),
      SalesmanVisit.find({ tenantId }).select('dealerId shopId payments').lean(),
      RestockRequest.find({
        tenant_id: tenantId,
        status: { $in: [RESTOCK_STATUS.PENDING, RESTOCK_STATUS.EMAIL_SENT] },
      }).lean(),
    ]);

    const openRestockByProduct = new Map(openRestocks.map((r) => [String(r.productId), r]));

    // 1 & 2. Total & Article-wise Stocks
    let totalOnHand = 0;
    let totalReserved = 0;
    let totalAvailable = 0;
    let totalCostValue = 0;
    let totalSellingValue = 0;
    let lowStockCount = 0;

    const godownAggMap = new Map();
    for (const g of godowns) {
      godownAggMap.set(String(g._id), {
        godownId: String(g._id),
        name: g.name,
        code: g.code,
        city: g.city || '',
        isDefault: Boolean(g.isDefault),
        skuCount: 0,
        totalUnits: 0,
        reservedUnits: 0,
        availableUnits: 0,
        stockValueCost: 0,
        stockValueSelling: 0,
      });
    }

    let unassignedUnits = 0;
    let unassignedReserved = 0;
    let unassignedCostValue = 0;
    let unassignedSellingValue = 0;

    const articleWiseStocks = products.map((p) => {
      const onHand = Number(p.stockQuantity || 0);
      const reserved = Number(p.reservedQuantity || 0);
      const available = Math.max(0, onHand - reserved);
      const costValue = Number((onHand * Number(p.costPrice || 0)).toFixed(2));
      const sellingValue = Number((onHand * Number(p.sellingPrice || 0)).toFixed(2));
      const isLowStock = available < Number(p.minThreshold || 0);

      totalOnHand += onHand;
      totalReserved += reserved;
      totalAvailable += available;
      totalCostValue += costValue;
      totalSellingValue += sellingValue;
      if (isLowStock) lowStockCount += 1;

      const gStocks = Array.isArray(p.godownStocks) ? p.godownStocks : [];
      if (gStocks.length === 0) {
        unassignedUnits += onHand;
        unassignedReserved += reserved;
        unassignedCostValue += costValue;
        unassignedSellingValue += sellingValue;
      } else {
        for (const gs of gStocks) {
          const gKey = String(gs.godownId);
          if (!godownAggMap.has(gKey)) {
            godownAggMap.set(gKey, {
              godownId: gKey,
              name: gs.godownName || 'Godown',
              code: gs.godownCode || '',
              city: '',
              isDefault: false,
              skuCount: 0,
              totalUnits: 0,
              reservedUnits: 0,
              availableUnits: 0,
              stockValueCost: 0,
              stockValueSelling: 0,
            });
          }
          const agg = godownAggMap.get(gKey);
          const gQty = Number(gs.quantity || 0);
          const gRes = Number(gs.reservedQuantity || 0);
          agg.skuCount += 1;
          agg.totalUnits += gQty;
          agg.reservedUnits += gRes;
          agg.availableUnits += Math.max(0, gQty - gRes);
          agg.stockValueCost += gQty * Number(p.costPrice || 0);
          agg.stockValueSelling += gQty * Number(p.sellingPrice || 0);
        }
      }

      return {
        productId: String(p._id),
        sku: p.sku,
        name: p.name,
        category: p.category || 'General',
        unit: p.unit || 'pieces',
        onHand,
        reserved,
        available,
        minThreshold: Number(p.minThreshold || 0),
        isLowStock,
        costPrice: Number(p.costPrice || 0),
        sellingPrice: Number(p.sellingPrice || 0),
        costValue,
        sellingValue,
        godownBreakdown: gStocks.map((gs) => ({
          godownId: String(gs.godownId),
          godownName: gs.godownName,
          godownCode: gs.godownCode,
          quantity: Number(gs.quantity || 0),
          reservedQuantity: Number(gs.reservedQuantity || 0),
          availableQuantity: Math.max(0, Number(gs.quantity || 0) - Number(gs.reservedQuantity || 0)),
        })),
        openRestockRequest: openRestockByProduct.get(String(p._id)) || null,
      };
    });

    // 3. Godown-wise Stocks
    const godownWiseStocks = Array.from(godownAggMap.values()).map((g) => ({
      ...g,
      stockValueCost: Number(g.stockValueCost.toFixed(2)),
      stockValueSelling: Number(g.stockValueSelling.toFixed(2)),
    }));
    if (unassignedUnits > 0 || godownWiseStocks.length === 0) {
      godownWiseStocks.push({
        godownId: 'unassigned',
        name: 'Default / Unassigned Warehouse',
        code: 'DEFAULT',
        city: '',
        isDefault: godowns.length === 0,
        skuCount: products.filter((p) => !p.godownStocks || p.godownStocks.length === 0).length,
        totalUnits: unassignedUnits,
        reservedUnits: unassignedReserved,
        availableUnits: Math.max(0, unassignedUnits - unassignedReserved),
        stockValueCost: Number(unassignedCostValue.toFixed(2)),
        stockValueSelling: Number(unassignedSellingValue.toFixed(2)),
      });
    }

    // 4. Sales Figures
    const activeOrders = orders.filter((o) => o.status !== ORDER_STATUS.CANCELLED);
    const todayOrders = activeOrders.filter((o) => new Date(o.createdAt) >= startOfToday);
    const monthOrders = activeOrders.filter((o) => new Date(o.createdAt) >= startOfMonth);
    const yearOrders = activeOrders.filter((o) => new Date(o.createdAt) >= startOfYear);

    const sumVal = (arr) => Number(arr.reduce((s, o) => s + Number(o.totalAmount || 0), 0).toFixed(2));
    const sumAlloc = (arr) =>
      Number(arr.reduce((s, o) => s + Number(o.allocatedAmount || o.totalAmount || 0), 0).toFixed(2));

    let totalPaymentsCollected = 0;
    const paidByDealerId = new Map();
    const paidByShopId = new Map();

    for (const v of visits) {
      const paid = (v.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0);
      totalPaymentsCollected += paid;
      if (paid > 0) {
        if (v.dealerId) {
          const dk = String(v.dealerId);
          paidByDealerId.set(dk, (paidByDealerId.get(dk) || 0) + paid);
        }
        if (v.shopId) {
          paidByShopId.set(v.shopId, (paidByShopId.get(v.shopId) || 0) + paid);
        }
      }
    }

    // 5. Customer-wise Outstanding
    const ordersByDealer = new Map();
    const ordersByCustomer = new Map();
    for (const o of activeOrders) {
      if (o.status === ORDER_STATUS.ON_HOLD) continue;
      if (o.dealerId) {
        const dk = String(o.dealerId);
        if (!ordersByDealer.has(dk)) ordersByDealer.set(dk, []);
        ordersByDealer.get(dk).push(o);
      }
      if (o.customerId) {
        const ck = String(o.customerId);
        if (!ordersByCustomer.has(ck)) ordersByCustomer.set(ck, []);
        ordersByCustomer.get(ck).push(o);
      }
    }

    let totalLiveOutstanding = 0;
    let totalOverdue = 0;

    const customerWiseOutstanding = dealers
      .map((d) => {
        const dk = String(d._id);
        const ck = d.customerUserId ? String(d.customerUserId._id || d.customerUserId) : null;
        const dealerOrders = ordersByDealer.get(dk) || (ck ? ordersByCustomer.get(ck) : []) || [];
        const activeOrdersTotal = dealerOrders.reduce(
          (s, o) => s + Number(o.allocatedAmount || o.totalAmount || 0),
          0
        );
        const collected =
          (paidByDealerId.get(dk) || 0) +
          (!paidByDealerId.has(dk) && d.tallyShopId ? paidByShopId.get(d.tallyShopId) || 0 : 0);

        const hasTallyAuthority = Boolean(d.tallyShopId || d.provenance?.tallyAuthority);
        const initialOutstanding = Number(d.initialOutstanding || 0);
        const initialOverdue = Number(d.initialOverdue || 0);
        const liveOutstanding = hasTallyAuthority
          ? initialOutstanding
          : Number(activeOrdersTotal.toFixed(2));
        const netAfterReceipts = Math.max(
          0,
          Number((initialOutstanding - collected).toFixed(2))
        );
        const overdueAmount = initialOverdue;
        const creditLimit = Number(d.creditLimit || 500000);

        totalLiveOutstanding += liveOutstanding;
        totalOverdue += overdueAmount;

        return {
          dealerId: dk,
          name: d.shopName || d.name,
          tallyShopCode: d.tallyShopCode || '',
          financialAuthority: hasTallyAuthority ? 'TALLY_AUTHORITATIVE' : 'SETU_PORTAL_NO_TALLY',
          tier: d.tier || 'STANDARD',
          linkStatus: d.linkStatus,
          mappingStatus: d.mappingStatus || 'AUTO_APPROVED',
          phone: d.phone || '',
          ordersCount: dealerOrders.length,
          activeOrdersValue: Number(activeOrdersTotal.toFixed(2)),
          initialOutstanding,
          paymentsCollected: Number(collected.toFixed(2)),
          liveOutstanding,
          netAfterReceipts,
          overdueAmount,
          creditLimit,
          availableCredit: Math.max(0, Number((creditLimit - liveOutstanding).toFixed(2))),
          lastOrderAt: dealerOrders[0]?.createdAt || null,
        };
      })
      .sort((a, b) => b.liveOutstanding - a.liveOutstanding);

    res.json({
      success: true,
      data: {
        generatedAt: new Date().toISOString(),
        totalStocks: {
          skuCount: products.length,
          totalOnHand,
          totalReserved,
          totalAvailable,
          totalCostValue: Number(totalCostValue.toFixed(2)),
          totalSellingValue: Number(totalSellingValue.toFixed(2)),
          lowStockCount,
          openRestockCount: openRestocks.length,
        },
        articleWiseStocks,
        godownWiseStocks,
        salesFigures: {
          today: { ordersCount: todayOrders.length, value: sumVal(todayOrders), allocatedValue: sumAlloc(todayOrders) },
          monthToDate: { ordersCount: monthOrders.length, value: sumVal(monthOrders), allocatedValue: sumAlloc(monthOrders) },
          yearToDate: { ordersCount: yearOrders.length, value: sumVal(yearOrders), allocatedValue: sumAlloc(yearOrders) },
          allTime: {
            ordersCount: activeOrders.length,
            value: sumVal(activeOrders),
            deliveredCount: activeOrders.filter((o) => o.status === ORDER_STATUS.DELIVERED).length,
            onHoldCount: activeOrders.filter((o) => o.status === ORDER_STATUS.ON_HOLD).length,
            totalPaymentsCollected: Number(totalPaymentsCollected.toFixed(2)),
          },
        },
        outstandingTotals: {
          totalLiveOutstanding: Number(totalLiveOutstanding.toFixed(2)),
          totalOverdue: Number(totalOverdue.toFixed(2)),
          dealersCount: customerWiseOutstanding.length,
        },
        customerWiseOutstanding,
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to compute BOS summary',
    });
  }
});

export default router;

