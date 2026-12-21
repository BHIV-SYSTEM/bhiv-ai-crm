import Company from '../models/Company.js';
import Dealer from '../models/Dealer.js';
import Godown from '../models/Godown.js';
import InventoryLog from '../models/InventoryLog.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import RestockRequest from '../models/RestockRequest.js';
import SalesmanVisit from '../models/SalesmanVisit.js';
import {
  ALLOCATION_MODE,
  INVENTORY_CHANGE_TYPE,
  ORDER_ALLOCATION_STATUS,
  ORDER_STATUS,
  RESTOCK_STATUS,
} from '../config/constants.js';
import emailService from './emailService.js';
import { emitBosUpdate, emitOrderEvent, emitStockEvent } from './realtimeService.js';

const TIER_RANK = {
  PLATINUM: 4,
  GOLD: 3,
  SILVER: 2,
  STANDARD: 1,
};

export function getAvailableUnits(product, godownId = null) {
  if (!product) return 0;
  if (godownId && Array.isArray(product.godownStocks) && product.godownStocks.length > 0) {
    const g = product.godownStocks.find((entry) => String(entry.godownId) === String(godownId));
    if (!g) return 0;
    return Math.max(0, Number(g.quantity || 0) - Number(g.reservedQuantity || 0));
  }
  return Math.max(0, Number(product.stockQuantity || 0) - Number(product.reservedQuantity || 0));
}

export async function getCompanyAllocationPolicy(tenantId) {
  const company = await Company.findOne({ tenant_id: tenantId })
    .select('allocationPolicy')
    .lean();
  return {
    mode: company?.allocationPolicy?.mode || ALLOCATION_MODE.FCFS,
    priorityOrder: company?.allocationPolicy?.priorityOrder || [
      'dealerTier',
      'orderValue',
      'outstandingStatus',
    ],
    allowPartialFulfillment: company?.allocationPolicy?.allowPartialFulfillment ?? true,
    maxOverdueRatioForPriority: company?.allocationPolicy?.maxOverdueRatioForPriority ?? 0.5,
  };
}

/**
 * Dry-run check: evaluate live inventory (on-hand minus reserved) for a proposed order
 * without mutating stock, returning FULL / PARTIAL / NONE + acceptance recommendation.
 */
export async function checkOrderAvailability({ tenantId, items = [], godownId = null }) {
  const productIds = items.map((i) => i.productId).filter(Boolean);
  const [products, openRestocks] = await Promise.all([
    Product.find({ _id: { $in: productIds }, tenant_id: tenantId }).lean(),
    RestockRequest.find({
      tenant_id: tenantId,
      productId: { $in: productIds },
      status: { $in: [RESTOCK_STATUS.PENDING, RESTOCK_STATUS.EMAIL_SENT] },
    })
      .select('productId requestedQuantity status')
      .lean(),
  ]);

  const productMap = new Map(products.map((p) => [String(p._id), p]));
  const restockMap = new Map(openRestocks.map((r) => [String(r.productId), r]));

  const lineChecks = [];
  let fullCount = 0;
  let noneCount = 0;

  for (const item of items) {
    const qty = Math.max(1, Number(item.quantity || 1));
    const product = productMap.get(String(item.productId));
    if (!product || !product.isActive) {
      noneCount += 1;
      lineChecks.push({
        productId: item.productId,
        productName: product?.name || 'Unknown Product',
        sku: product?.sku || '',
        requestedQuantity: qty,
        onHand: product?.stockQuantity || 0,
        reserved: product?.reservedQuantity || 0,
        available: 0,
        allocatableQuantity: 0,
        shortfallQuantity: qty,
        status: 'NONE',
        openRestockRequest: null,
      });
      continue;
    }

    const onHand = Number(product.stockQuantity || 0);
    const reserved = Number(product.reservedQuantity || 0);
    const available = getAvailableUnits(product, godownId);
    const allocatable = Math.min(qty, available);
    const shortfall = Math.max(0, qty - allocatable);

    let status = 'FULL';
    if (allocatable === 0) {
      status = 'NONE';
      noneCount += 1;
    } else if (allocatable < qty) {
      status = 'PARTIAL';
    } else {
      fullCount += 1;
    }

    lineChecks.push({
      productId: String(product._id),
      productName: product.name,
      sku: product.sku,
      unitPrice: product.sellingPrice,
      onHand,
      reserved,
      available,
      requestedQuantity: qty,
      allocatableQuantity: allocatable,
      shortfallQuantity: shortfall,
      status,
      openRestockRequest: restockMap.get(String(product._id)) || null,
    });
  }

  let overallStatus = 'PARTIAL';
  let recommendation = 'ACCEPT_PARTIAL';
  if (fullCount === lineChecks.length && lineChecks.length > 0) {
    overallStatus = 'FULL';
    recommendation = 'ACCEPT';
  } else if (noneCount === lineChecks.length) {
    overallStatus = 'NONE';
    recommendation = 'HOLD_AND_RESTOCK';
  }

  return {
    overallStatus,
    recommendation,
    needsRestock: lineChecks.some((l) => l.shortfallQuantity > 0),
    lines: lineChecks,
  };
}

/**
 * Compute live dealer outstanding snapshot for priority scoring.
 */
async function getDealerOutstandingMap(tenantId, dealerIds = []) {
  const map = new Map();
  if (!dealerIds.length) return map;

  const dealers = await Dealer.find({ _id: { $in: dealerIds }, tenant_id: tenantId })
    .select('_id tier creditLimit initialOutstanding initialOverdue tallyShopId tallyShopCode')
    .lean();

  const shopKeys = dealers.flatMap((d) => [d.tallyShopId, d.tallyShopCode].filter(Boolean));
  const visits = await SalesmanVisit.find({
    tenantId,
    $or: [{ dealerId: { $in: dealerIds } }, ...(shopKeys.length ? [{ shopId: { $in: shopKeys } }] : [])],
  })
    .select('dealerId shopId payments')
    .lean();

  const paidByDealer = new Map();
  for (const v of visits) {
    const paid = (v.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0);
    if (paid <= 0) continue;
    if (v.dealerId) {
      const k = String(v.dealerId);
      paidByDealer.set(k, (paidByDealer.get(k) || 0) + paid);
    }
  }

  for (const d of dealers) {
    const paid = paidByDealer.get(String(d._id)) || 0;
    const outstanding = Math.max(0, Number(d.initialOutstanding || 0) - paid);
    const overdue = Math.max(0, Number(d.initialOverdue || 0) - paid);
    const creditLimit = Math.max(1, Number(d.creditLimit || 500000));
    map.set(String(d._id), {
      tier: d.tier || 'STANDARD',
      outstanding,
      overdue,
      creditLimit,
      overdueRatio: outstanding > 0 ? overdue / outstanding : 0,
      creditUtilization: outstanding / creditLimit,
    });
  }

  return map;
}

/**
 * Sort contender orders using the company's configured allocation rule:
 * - FCFS: earliest booking timestamp first
 * - PRIORITY: configurable criteria order (dealerTier, orderValue, outstandingStatus)
 */
export async function sortOrdersByAllocationPolicy(orders = [], tenantId, policyOverride = null) {
  const policy = policyOverride || (await getCompanyAllocationPolicy(tenantId));
  if (policy.mode === ALLOCATION_MODE.FCFS) {
    return [...orders].sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );
  }

  const dealerIds = [...new Set(orders.map((o) => o.dealerId).filter(Boolean).map(String))];
  const outstandingMap = await getDealerOutstandingMap(tenantId, dealerIds);

  const metricsFor = (order) => {
    const dealerStats = order.dealerId ? outstandingMap.get(String(order.dealerId)) : null;
    const tierScore = TIER_RANK[dealerStats?.tier || 'STANDARD'] || 1;
    const orderValue = Number(order.totalAmount || 0);
    const overdueRatio = dealerStats?.overdueRatio ?? 0;
    const cleanCredit = overdueRatio <= (policy.maxOverdueRatioForPriority ?? 0.5) ? 1 : 0;
    return {
      dealerTier: tierScore,
      orderValue,
      outstandingStatus: cleanCredit * 1000 - overdueRatio * 100 - (dealerStats?.creditUtilization ?? 0),
    };
  };

  return [...orders].sort((a, b) => {
    const ma = metricsFor(a);
    const mb = metricsFor(b);
    for (const criterion of policy.priorityOrder || ['dealerTier', 'orderValue', 'outstandingStatus']) {
      const diff = (mb[criterion] ?? 0) - (ma[criterion] ?? 0);
      if (Math.abs(diff) > 1e-6) return diff;
    }
    return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
  });
}

/**
 * Atomically reserve up to `requestedQty` units on `Product` using conditional Mongo updates
 * so two simultaneous orders can never allocate the same stock units.
 */
export async function reserveProductUnitsAtomic({
  tenantId,
  productId,
  requestedQty,
  allowPartial = true,
  godownId = null,
  session = null,
}) {
  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new Error('tenantId is required for atomic stock reservation');
  }
  const cleanTenantId = tenantId.trim();
  const qty = Math.max(1, Number(requestedQty || 1));

  if (godownId) {
    const ownedGodown = await Godown.findOne({ _id: godownId, tenant_id: cleanTenantId })
      .select('_id')
      .session(session)
      .lean();
    if (!ownedGodown) {
      throw new Error('Godown not found for tenant');
    }
  }

  // Attempt 1: Reserve full requested quantity atomically (strictly tenant-scoped)
  const fullUpdate = await Product.findOneAndUpdate(
    {
      _id: productId,
      tenant_id: cleanTenantId,
      isActive: true,
      $expr: {
        $gte: [{ $subtract: ['$stockQuantity', { $ifNull: ['$reservedQuantity', 0] }] }, qty],
      },
    },
    { $inc: { reservedQuantity: qty } },
    { new: true, session }
  );

  if (fullUpdate) {
    const chosenGodown = await syncGodownReservation(fullUpdate, qty, godownId, session);
    return {
      product: fullUpdate,
      allocatedQty: qty,
      backorderQty: 0,
      godownId: chosenGodown?.godownId || null,
      godownName: chosenGodown?.godownName || '',
    };
  }

  // Attempt 2: Partial reservation loop (race-safe, tenant-scoped)
  const latest = await Product.findOne({ _id: productId, tenant_id: cleanTenantId }).session(session);
  if (!latest || !latest.isActive) {
    return { product: latest, allocatedQty: 0, backorderQty: qty, godownId: null, godownName: '' };
  }

  let allocatedQty = 0;
  let updatedProduct = latest;

  if (allowPartial) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const current = attempt === 0
        ? latest
        : await Product.findOne({ _id: productId, tenant_id: cleanTenantId }).session(session);
      if (!current) break;
      const avail = Math.max(0, Number(current.stockQuantity || 0) - Number(current.reservedQuantity || 0));
      const tryQty = Math.min(qty, avail);
      if (tryQty <= 0) break;

      const partialUpdate = await Product.findOneAndUpdate(
        {
          _id: productId,
          tenant_id: cleanTenantId,
          $expr: {
            $gte: [{ $subtract: ['$stockQuantity', { $ifNull: ['$reservedQuantity', 0] }] }, tryQty],
          },
        },
        { $inc: { reservedQuantity: tryQty } },
        { new: true, session }
      );
      if (partialUpdate) {
        allocatedQty = tryQty;
        updatedProduct = partialUpdate;
        break;
      }
    }
  }

  const chosenGodown =
    allocatedQty > 0 ? await syncGodownReservation(updatedProduct, allocatedQty, godownId, session) : null;

  return {
    product: updatedProduct,
    allocatedQty,
    backorderQty: Math.max(0, qty - allocatedQty),
    godownId: chosenGodown?.godownId || null,
    godownName: chosenGodown?.godownName || '',
  };
}

async function syncGodownReservation(product, qtyToReserve, preferredGodownId = null, session = null) {
  if (!product || !Array.isArray(product.godownStocks) || product.godownStocks.length === 0) {
    return null;
  }

  let remaining = qtyToReserve;
  let primaryGodown = null;
  const ordered = [...product.godownStocks].sort((a, b) => {
    if (preferredGodownId && String(a.godownId) === String(preferredGodownId)) return -1;
    if (preferredGodownId && String(b.godownId) === String(preferredGodownId)) return 1;
    const availA = Number(a.quantity || 0) - Number(a.reservedQuantity || 0);
    const availB = Number(b.quantity || 0) - Number(b.reservedQuantity || 0);
    return availB - availA;
  });

  for (const g of ordered) {
    if (remaining <= 0) break;
    const avail = Math.max(0, Number(g.quantity || 0) - Number(g.reservedQuantity || 0));
    if (avail <= 0) continue;
    const take = Math.min(remaining, avail);
    g.reservedQuantity = Number(g.reservedQuantity || 0) + take;
    remaining -= take;
    if (!primaryGodown) {
      primaryGodown = { godownId: g.godownId, godownName: g.godownName };
    }
  }

  product.markModified('godownStocks');
  await product.save({ session });
  return primaryGodown;
}

/**
 * Create or return an open RestockRequest linked to an order shortfall.
 */
export async function ensureRestockRequestForShortfall({
  product,
  tenantId,
  shortfallQty = 0,
  session = null,
}) {
  if (!product) return null;
  const existing = await RestockRequest.findOne({
    tenant_id: tenantId,
    productId: product._id,
    status: { $in: [RESTOCK_STATUS.PENDING, RESTOCK_STATUS.EMAIL_SENT] },
  }).session(session);

  if (existing) {
    if (shortfallQty > 0) {
      existing.requestedQuantity = Math.max(existing.requestedQuantity, shortfallQty);
      existing.currentStock = product.stockQuantity;
      await existing.save({ session });
    }
    return existing;
  }

  const available = Math.max(0, Number(product.stockQuantity || 0) - Number(product.reservedQuantity || 0));
  const targetQty = Math.max(
    shortfallQty,
    (product.minThreshold || 10) * 2 - available,
    product.minThreshold || 10
  );

  const [created] = await RestockRequest.create(
    [
      {
        tenant_id: tenantId,
        productId: product._id,
        productName: product.name,
        sku: product.sku,
        currentStock: product.stockQuantity,
        threshold: product.minThreshold,
        requestedQuantity: targetQty,
        supplierEmail: product.supplier?.email || '',
        supplierName: product.supplier?.name || '',
        status: RESTOCK_STATUS.PENDING,
        notes: shortfallQty > 0 ? `Triggered by order shortfall of ${shortfallQty} unit(s)` : '',
      },
    ],
    { session }
  );

  if (product.supplier?.email) {
    setImmediate(async () => {
      try {
        const emailResult = await emailService.sendRestockEmail(product, created);
        if (emailResult.success) {
          created.status = RESTOCK_STATUS.EMAIL_SENT;
          created.emailSentAt = new Date();
          await created.save();
        }
      } catch (e) {
        console.warn('Restock email send failed:', e.message);
      }
    });
  }

  return created;
}

/**
 * Convert reserved stock into physical deduction when an order is dispatched.
 */
export async function convertReservationOnDispatch({ order, actorId }) {
  for (const item of order.items || []) {
    const qtyToDeduct = Number(item.allocatedQuantity ?? item.quantity ?? 0);
    if (qtyToDeduct <= 0) continue;

    const product = await Product.findOne({ _id: item.productId, tenant_id: order.tenant_id });
    if (!product) continue;

    const previousStock = Number(product.stockQuantity || 0);
    const releaseReserved = Math.min(Number(product.reservedQuantity || 0), qtyToDeduct);
    const physicalDeduct = Math.min(previousStock, qtyToDeduct);

    if (Array.isArray(product.godownStocks) && product.godownStocks.length > 0) {
      let rem = physicalDeduct;
      const ordered = [...product.godownStocks].sort((a, b) => {
        if (item.godownId && String(a.godownId) === String(item.godownId)) return -1;
        if (item.godownId && String(b.godownId) === String(item.godownId)) return 1;
        return Number(b.reservedQuantity || 0) - Number(a.reservedQuantity || 0);
      });
      for (const g of ordered) {
        if (rem <= 0) break;
        const take = Math.min(rem, Number(g.quantity || 0));
        if (take <= 0) continue;
        g.quantity -= take;
        g.reservedQuantity = Math.max(0, Number(g.reservedQuantity || 0) - take);
        rem -= take;
      }
      product.markModified('godownStocks');
    } else {
      product.stockQuantity = Math.max(0, previousStock - physicalDeduct);
      product.reservedQuantity = Math.max(0, Number(product.reservedQuantity || 0) - releaseReserved);
    }

    await product.save();

    await InventoryLog.create({
      tenant_id: order.tenant_id,
      productId: product._id,
      changeType: INVENTORY_CHANGE_TYPE.ORDER,
      quantityChanged: -physicalDeduct,
      previousStock,
      newStock: product.stockQuantity,
      orderId: order._id,
      godownId: item.godownId || null,
      godownName: item.godownName || '',
      allocationAction: 'DEDUCT',
      performedBy: actorId,
      notes: `Dispatched order ${order.orderNumber}`,
    });

    emitStockEvent(order.tenant_id, {
      productId: String(product._id),
      sku: product.sku,
      stockQuantity: product.stockQuantity,
      reservedQuantity: product.reservedQuantity,
      availableQuantity: product.availableQuantity,
    });
  }

  emitBosUpdate(order.tenant_id, { reason: 'order_dispatched', orderId: String(order._id) });
}

/**
 * Release reserved stock when an order is cancelled, then re-allocate to waiting orders.
 */
export async function releaseReservationOnCancel({ order, actorId }) {
  const touchedProductIds = [];
  for (const item of order.items || []) {
    const qtyToRelease = Number(item.allocatedQuantity || 0);
    if (qtyToRelease <= 0) continue;

    const product = await Product.findOne({ _id: item.productId, tenant_id: order.tenant_id });
    if (!product) continue;

    const releaseQty = Math.min(Number(product.reservedQuantity || 0), qtyToRelease);
    if (Array.isArray(product.godownStocks) && product.godownStocks.length > 0) {
      let rem = releaseQty;
      for (const g of product.godownStocks) {
        if (rem <= 0) break;
        const take = Math.min(rem, Number(g.reservedQuantity || 0));
        if (take <= 0) continue;
        g.reservedQuantity -= take;
        rem -= take;
      }
      product.markModified('godownStocks');
    } else {
      product.reservedQuantity = Math.max(0, Number(product.reservedQuantity || 0) - releaseQty);
    }
    await product.save();

    item.allocatedQuantity = 0;
    item.backorderQuantity = 0;
    touchedProductIds.push(product._id);

    await InventoryLog.create({
      tenant_id: order.tenant_id,
      productId: product._id,
      changeType: INVENTORY_CHANGE_TYPE.RETURN,
      quantityChanged: 0,
      previousStock: product.stockQuantity,
      newStock: product.stockQuantity,
      orderId: order._id,
      allocationAction: 'RELEASE',
      performedBy: actorId,
      notes: `Released ${releaseQty} reserved unit(s) on order cancel ${order.orderNumber}`,
    });

    emitStockEvent(order.tenant_id, {
      productId: String(product._id),
      sku: product.sku,
      stockQuantity: product.stockQuantity,
      reservedQuantity: product.reservedQuantity,
      availableQuantity: product.availableQuantity,
    });
  }

  order.allocationStatus = ORDER_ALLOCATION_STATUS.RELEASED;
  order.allocatedAmount = 0;
  order.status = ORDER_STATUS.CANCELLED;
  await order.save();

  for (const pid of touchedProductIds) {
    await allocatePendingOrdersForProduct({ productId: pid, tenantId: order.tenant_id });
  }
  emitBosUpdate(order.tenant_id, { reason: 'order_cancelled', orderId: String(order._id) });
}

/**
 * Re-allocate waiting ON_HOLD / PARTIAL orders when stock becomes available (restock or cancel)
 * following the tenant's configured FCFS or PRIORITY rule.
 */
export async function allocatePendingOrdersForProduct({ productId, tenantId }) {
  const waitingOrders = await Order.find({
    tenant_id: tenantId,
    status: { $ne: ORDER_STATUS.CANCELLED },
    allocationStatus: { $in: [ORDER_ALLOCATION_STATUS.ON_HOLD, ORDER_ALLOCATION_STATUS.PARTIAL] },
    'items.productId': productId,
    'items.backorderQuantity': { $gt: 0 },
  });

  if (!waitingOrders.length) return [];

  const policy = await getCompanyAllocationPolicy(tenantId);
  const sorted = await sortOrdersByAllocationPolicy(waitingOrders, tenantId, policy);
  const updatedOrders = [];

  for (const order of sorted) {
    let changed = false;
    for (const item of order.items) {
      if (String(item.productId) !== String(productId)) continue;
      const needed = Number(item.backorderQuantity || 0);
      if (needed <= 0) continue;

      const resv = await reserveProductUnitsAtomic({
        tenantId,
        productId,
        requestedQty: needed,
        allowPartial: policy.allowPartialFulfillment,
        godownId: item.godownId || order.godownId || null,
      });

      if (resv.allocatedQty > 0) {
        item.allocatedQuantity = Number(item.allocatedQuantity || 0) + resv.allocatedQty;
        item.backorderQuantity = Math.max(0, needed - resv.allocatedQty);
        if (resv.godownId && !item.godownId) {
          item.godownId = resv.godownId;
          item.godownName = resv.godownName;
        }
        changed = true;
      }
    }

    if (!changed) continue;

    const totalBackorder = order.items.reduce((s, it) => s + Number(it.backorderQuantity || 0), 0);
    const totalAllocated = order.items.reduce((s, it) => s + Number(it.allocatedQuantity || 0), 0);

    order.allocatedAmount = order.items.reduce(
      (s, it) => s + Number(it.allocatedQuantity || 0) * Number(it.price || 0),
      0
    );

    if (totalBackorder === 0) {
      order.allocationStatus = ORDER_ALLOCATION_STATUS.FULLY_ALLOCATED;
      if (order.status === ORDER_STATUS.ON_HOLD) {
        order.status = ORDER_STATUS.PLACED;
      }
    } else if (totalAllocated > 0) {
      order.allocationStatus = ORDER_ALLOCATION_STATUS.PARTIAL;
      if (order.status === ORDER_STATUS.ON_HOLD) {
        order.status = ORDER_STATUS.PLACED;
      }
    }

    order.allocationRuleUsed = policy.mode;
    await order.save();
    updatedOrders.push(order);

    emitOrderEvent(tenantId, 'order:allocated', { order });
    emitOrderEvent(tenantId, 'order:status_changed', { order });
  }

  return updatedOrders;
}

