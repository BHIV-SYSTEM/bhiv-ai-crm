import express from 'express';
import { body } from 'express-validator';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Shipment from '../models/Shipment.js';
import User from '../models/User.js';
import Dealer from '../models/Dealer.js';
import Godown from '../models/Godown.js';
import InventoryLog from '../models/InventoryLog.js';
import RestockRequest from '../models/RestockRequest.js';
import { protect } from '../middleware/auth.js';
import { isAdminOrManager, isCustomer, isShopFloor } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import {
  HTTP_STATUS,
  ORDER_STATUS,
  ORDER_ALLOCATION_STATUS,
  INVENTORY_CHANGE_TYPE,
  RESTOCK_STATUS,
  USER_ROLES,
  isBuyerRole,
} from '../config/constants.js';
import emailService from '../services/emailService.js';
import { publishOrderConfirmed } from '../services/arthaEventPublisher.js';
import Notification from '../models/Notification.js';
import { tenantFilter, resolveRequestTenantId, canAccessTenantDoc } from '../utils/tenantScope.js';
import { ensureDealerForCustomerUser } from '../services/dealerSyncService.js';
import {
  checkOrderAvailability,
  getCompanyAllocationPolicy,
  reserveProductUnitsAtomic,
  ensureRestockRequestForShortfall,
  sortOrdersByAllocationPolicy,
  convertReservationOnDispatch,
  releaseReservationOnCancel,
} from '../services/allocationService.js';
import { emitOrderEvent, emitStockEvent, emitBosUpdate } from '../services/realtimeService.js';
import { computeAndSyncDailyReport } from '../services/salesmanReportService.js';

const router = express.Router();

const DISPATCH_COURIERS = ['BlueDart Express', 'Delhivery', 'FedEx India', 'DTDC Logistics'];

/**
 * Create the logistics shipment for a dispatched order (idempotent — one
 * shipment per order number). Ships against the Order's orderNumber so the
 * existing /delivery routes can look it up by order.
 */
const ensureShipmentForOrder = async (order) => {
  try {
    const existing = await Shipment.findOne({ order_id: order.orderNumber, tenant_id: order.tenant_id });
    if (existing) return existing;

    const [created] = await Shipment.create([{
      tenant_id: order.tenant_id,
      shipment_id: `SHP-${Date.now().toString().slice(-6)}`,
      tracking_number: `TRK-${Math.floor(100000 + Math.random() * 900000)}`,
      order_id: order.orderNumber,
      courier_name: DISPATCH_COURIERS[Math.floor(Math.random() * DISPATCH_COURIERS.length)],
      status: 'PENDING_PICKUP',
      origin: 'Mumbai Distribution Hub',
      destination: order.shippingAddress?.address
        || order.shippingAddress?.shopName
        || 'Customer Warehouse',
      estimated_delivery: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
    }]);
    return created;
  } catch (e) {
    console.warn('Failed to create shipment for order:', e.message);
    return null;
  }
};

// All routes require authentication
router.use(protect);

/**
 * A seller may only touch an order that the admin assigned to them. Admins,
 * managers and customers use their own rules elsewhere. Returns true when the
 * caller is not a seller, so callers can simply do `if (!canSellerAccess(...))`.
 */
const canSellerAccess = (user, order) => {
  if (user?.role !== USER_ROLES.SELLER) return true;
  // `assignedSeller` may be a raw ObjectId (unpopulated fetch) or a populated
  // document ({ _id, name, email }) — normalize to the id either way.
  const assigned = order?.assignedSeller?._id || order?.assignedSeller;
  return !!assigned && assigned.toString() === user._id.toString();
};

/**
 * Admin (or manager) assigns a parcel to a seller. Both directions of the
 * isolation contract live here: the target must be a `seller`, and only staff
 * can assign.
 */
router.put('/:id/assign', isAdminOrManager, async (req, res) => {
  try {
    const { sellerId } = req.body;

    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'Order not found'
      });
    }
    if (!canAccessTenantDoc(req, order)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Forbidden: order belongs to another company'
      });
    }

    // sellerId === null / '' unassigns the parcel
    if (!sellerId) {
      order.assignedSeller = null;
      await order.save();
      const populated = await Order.findById(order._id)
        .populate('customerId', 'name email shopDetails')
        .populate('assignedSeller', 'name email');
      return res.json({
        success: true,
        message: 'Parcel unassigned',
        data: { order: populated }
      });
    }

    const seller = await User.findById(sellerId);
    if (!seller) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'Seller not found'
      });
    }
    if (seller.role !== USER_ROLES.SELLER) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: `User '${seller.email}' is a ${seller.role}, not a seller`
      });
    }
    if (order.tenant_id && seller.tenant_id !== order.tenant_id) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Cannot assign a parcel to a seller from a different company'
      });
    }

    order.assignedSeller = seller._id;
    await order.save();

    // Tell the seller they have new work.
    setImmediate(async () => {
      try {
        await Notification.notifyUsers([seller._id], {
          tenant_id: order.tenant_id,
          type: 'shipment',
          level: 'info',
          title: `Parcel ${order.orderNumber} assigned to you`,
          body: 'Open your Seller Portal to dispatch it.',
          data: {
            orderId: String(order._id),
            orderNumber: order.orderNumber,
            status: order.status,
          },
        });
      } catch (e) {
        console.warn('Assignment notification failed:', e.message);
      }
    });

    const populated = await Order.findById(order._id)
      .populate('customerId', 'name email shopDetails')
      .populate('dealerId', 'name shopName tier tallyShopCode')
      .populate('salesmanId', 'name email')
      .populate('assignedSeller', 'name email');

    emitOrderEvent(order.tenant_id, 'order:status_changed', { order: populated });

    res.json({
      success: true,
      message: `Parcel assigned to ${seller.name || seller.email}`,
      data: { order: populated }
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message
    });
  }
});

// @route   GET /api/orders
// @desc    Get all orders
// @access  Private
router.get('/', async (req, res) => {
  try {
    const { status, customerId, dealerId, salesmanId, allocationStatus, page = 1, limit = 50 } = req.query;
    
    const query = { ...tenantFilter(req, { allowAllForSuperAdmin: true }) };
    
    // Customers see their own orders.
    // Sellers see parcels assigned to them.
    // Salesmen see orders they booked.
    if (isBuyerRole(req.user.role)) {
      query.customerId = req.user._id;
    } else if (req.user.role === USER_ROLES.SELLER) {
      query.assignedSeller = req.user._id;
    } else if (req.user.role === USER_ROLES.SALESMAN) {
      query.salesmanId = req.user._id;
    } else {
      if (customerId) query.customerId = customerId;
      if (dealerId) query.dealerId = dealerId;
      if (salesmanId) query.salesmanId = salesmanId;
    }
    
    if (status) {
      query.status = status;
    }
    if (allocationStatus) {
      query.allocationStatus = allocationStatus;
    }

    const orders = await Order.find(query)
      .sort({ createdAt: -1 })
      .limit(parseInt(limit))
      .skip((parseInt(page) - 1) * parseInt(limit))
      .populate('customerId', 'name email shopDetails')
      .populate('dealerId', 'name shopName tier tallyShopCode checkInRadiusMeters')
      .populate('salesmanId', 'name email')
      .populate('assignedSeller', 'name email')
      .populate('items.productId', 'name sku')
      .populate('restockRequestIds', 'status requestedQuantity sku')
      .populate('tracking.dispatchedBy', 'name email');

    const total = await Order.countDocuments(query);

    res.json({
      success: true,
      data: {
        orders,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message
    });
  }
});

// @route   POST /api/orders/check-availability
// @desc    Pre-check live inventory (on-hand minus reserved) and return FULL / PARTIAL / NONE recommendation
// @access  Private
router.post('/check-availability', [
  body('items').isArray({ min: 1 }).withMessage('Items array is required'),
], validate, async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    if (!tenantId) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'A valid tenant assignment is required',
      });
    }
    const { items, godownId = null } = req.body;
    if (godownId) {
      const godown = await Godown.findOne({ _id: godownId, tenant_id: tenantId }).select('_id').lean();
      if (!godown) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({
          success: false,
          message: 'Godown not found',
        });
      }
    }
    const evaluation = await checkOrderAvailability({ tenantId, items, godownId });
    res.json({
      success: true,
      data: evaluation,
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to check inventory availability',
    });
  }
});

// @route   POST /api/orders/batch-allocate
// @desc    Arbitrate two or more simultaneous dealer bookings competing for the same stock using configured FCFS or PRIORITY rule
// @access  Private (Admin/Manager/Salesman)
router.post('/batch-allocate', [
  body('bookings').isArray({ min: 1 }).withMessage('At least one booking contender is required'),
], validate, async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const orderTenant = resolveRequestTenantId(req);
    if (!orderTenant) {
      await session.abortTransaction();
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'A valid tenant assignment is required',
      });
    }
    const policy = await getCompanyAllocationPolicy(orderTenant);
    const { bookings } = req.body;

    // Normalize contenders and compute provisional values for priority sorting
    const prepared = [];
    for (let idx = 0; idx < bookings.length; idx += 1) {
      const b = bookings[idx];
      let dealer = null;
      if (b.dealerId) {
        dealer = await Dealer.findOne({ _id: b.dealerId, tenant_id: orderTenant }).session(session).lean();
        if (!dealer) {
          await session.abortTransaction();
          return res.status(HTTP_STATUS.NOT_FOUND).json({
            success: false,
            message: `Dealer not found: ${b.dealerId}`,
          });
        }
      }
      let customerUser = null;
      if (b.customerId) {
        customerUser = await User.findOne({ _id: b.customerId, tenant_id: orderTenant }).session(session).lean();
        if (!customerUser) {
          await session.abortTransaction();
          return res.status(HTTP_STATUS.NOT_FOUND).json({
            success: false,
            message: `Customer not found: ${b.customerId}`,
          });
        }
      }
      if (!dealer && customerUser) {
        dealer = await ensureDealerForCustomerUser(customerUser, orderTenant);
      }
      if (!customerUser && dealer?.customerUserId) {
        customerUser = await User.findOne({ _id: dealer.customerUserId, tenant_id: orderTenant }).session(session).lean();
      }
      if (b.salesmanId) {
        const sm = await User.findOne({ _id: b.salesmanId, tenant_id: orderTenant }).select('_id').session(session).lean();
        if (!sm) {
          await session.abortTransaction();
          return res.status(HTTP_STATUS.NOT_FOUND).json({
            success: false,
            message: `Salesman not found: ${b.salesmanId}`,
          });
        }
      }
      if (b.godownId) {
        const g = await Godown.findOne({ _id: b.godownId, tenant_id: orderTenant }).select('_id').session(session).lean();
        if (!g) {
          await session.abortTransaction();
          return res.status(HTTP_STATUS.NOT_FOUND).json({
            success: false,
            message: `Godown not found: ${b.godownId}`,
          });
        }
      }
      const productIds = (b.items || []).map((it) => it.productId);
      const products = await Product.find({ _id: { $in: productIds }, tenant_id: orderTenant }).lean();
      const pMap = new Map(products.map((p) => [String(p._id), p]));
      const totalValue = (b.items || []).reduce((sum, it) => {
        const prod = pMap.get(String(it.productId));
        return sum + (prod ? prod.sellingPrice * Number(it.quantity || 1) : 0);
      }, 0);

      prepared.push({
        raw: b,
        dealer,
        customerUser: customerUser || req.user,
        dealerId: dealer?._id || null,
        totalAmount: totalValue,
        createdAt: b.bookedAt ? new Date(b.bookedAt) : new Date(Date.now() + idx),
      });
    }

    const sortedContenders = await sortOrdersByAllocationPolicy(prepared, orderTenant, policy);
    const createdOrders = [];

    for (const contender of sortedContenders) {
      const { raw, dealer, customerUser } = contender;
      const orderItems = [];
      const restockIds = [];
      let totalAmount = 0;
      let allocatedAmount = 0;
      let totalRequested = 0;
      let totalAllocated = 0;

      for (const item of raw.items || []) {
        const qty = Math.max(1, Number(item.quantity || 1));
        totalRequested += qty;

        const resv = await reserveProductUnitsAtomic({
          tenantId: orderTenant,
          productId: item.productId,
          requestedQty: qty,
          allowPartial: policy.allowPartialFulfillment,
          godownId: item.godownId || raw.godownId || null,
          session,
        });

        const product = resv.product;
        if (!product) {
          await session.abortTransaction();
          return res.status(HTTP_STATUS.NOT_FOUND).json({
            success: false,
            message: `Product not found: ${item.productId}`,
          });
        }

        const itemTotal = product.sellingPrice * qty;
        totalAmount += itemTotal;
        allocatedAmount += product.sellingPrice * resv.allocatedQty;
        totalAllocated += resv.allocatedQty;

        orderItems.push({
          productId: product._id,
          productName: product.name,
          sku: product.sku,
          quantity: qty,
          requestedQuantity: qty,
          allocatedQuantity: resv.allocatedQty,
          backorderQuantity: resv.backorderQty,
          godownId: resv.godownId,
          godownName: resv.godownName,
          price: product.sellingPrice,
          total: itemTotal,
        });

        await InventoryLog.create(
          [
            {
              tenant_id: orderTenant,
              productId: product._id,
              changeType: INVENTORY_CHANGE_TYPE.ORDER,
              quantityChanged: 0,
              previousStock: product.stockQuantity,
              newStock: product.stockQuantity,
              godownId: resv.godownId,
              godownName: resv.godownName,
              allocationAction: resv.allocatedQty > 0 ? 'RESERVE' : 'NONE',
              performedBy: req.user._id,
              notes: `Batch allocation (${policy.mode}): reserved ${resv.allocatedQty}/${qty}`,
            },
          ],
          { session }
        );

        const availableAfter = Math.max(
          0,
          Number(product.stockQuantity || 0) - Number(product.reservedQuantity || 0)
        );
        if (resv.backorderQty > 0 || availableAfter < product.minThreshold) {
          const restockReq = await ensureRestockRequestForShortfall({
            product,
            tenantId: orderTenant,
            shortfallQty: resv.backorderQty,
            session,
          });
          if (restockReq) restockIds.push(restockReq._id);
        }
      }

      const allocationStatus =
        totalAllocated === totalRequested
          ? ORDER_ALLOCATION_STATUS.FULLY_ALLOCATED
          : totalAllocated > 0
            ? ORDER_ALLOCATION_STATUS.PARTIAL
            : ORDER_ALLOCATION_STATUS.ON_HOLD;

      const [created] = await Order.create(
        [
          {
            tenant_id: orderTenant,
            customerId: customerUser._id,
            dealerId: dealer?._id || null,
            salesmanId: raw.salesmanId || (req.user.role === USER_ROLES.SALESMAN ? req.user._id : null),
            godownId: raw.godownId || null,
            items: orderItems,
            totalAmount,
            allocatedAmount,
            allocationStatus,
            allocationRuleUsed: policy.mode,
            allocationNote:
              allocationStatus === ORDER_ALLOCATION_STATUS.FULLY_ALLOCATED
                ? `Fully allocated via ${policy.mode}`
                : allocationStatus === ORDER_ALLOCATION_STATUS.PARTIAL
                  ? `Partially allocated (${totalAllocated}/${totalRequested} units) via ${policy.mode}; remainder linked to restock`
                  : `Placed on hold (${policy.mode} priority went to earlier/higher-priority dealer); linked to restock`,
            restockRequestIds: [...new Set(restockIds.map(String))],
            status:
              allocationStatus === ORDER_ALLOCATION_STATUS.ON_HOLD
                ? ORDER_STATUS.ON_HOLD
                : ORDER_STATUS.PLACED,
            notes: raw.notes || '',
            shippingAddress: {
              shopName: dealer?.shopName || dealer?.name || customerUser?.shopDetails?.shopName || '',
              address: dealer?.address || customerUser?.shopDetails?.address || '',
              phone: dealer?.phone || customerUser?.shopDetails?.phone || '',
            },
          },
        ],
        { session }
      );
      createdOrders.push(created);
    }

    await session.commitTransaction();

    for (const ord of createdOrders) {
      emitOrderEvent(orderTenant, 'order:created', { order: ord });
    }
    emitBosUpdate(orderTenant, { reason: 'batch_orders_allocated' });

    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: `Arbitrated ${createdOrders.length} concurrent bookings using ${policy.mode} rule`,
      data: {
        ruleUsed: policy.mode,
        orders: createdOrders,
      },
    });
  } catch (error) {
    await session.abortTransaction();
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Batch allocation failed',
    });
  } finally {
    session.endSession();
  }
});

// @route   POST /api/orders
// @desc    Create new order with atomic stock reservation & inventory-aware status
// @access  Private
router.post('/', [
  body('items').isArray({ min: 1 }).withMessage('Order must have at least one item'),
  body('items.*.productId').notEmpty().withMessage('Product ID is required'),
  body('items.*.quantity').isInt({ min: 1 }).withMessage('Quantity must be at least 1')
], validate, async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const {
      items,
      notes,
      dealerId: requestedDealerId,
      customerId: requestedCustomerId,
      salesmanId: requestedSalesmanId,
      godownId: requestedGodownId = null,
      allowPartialOrHold = true,
    } = req.body;
    const orderTenant = resolveRequestTenantId(req);
    if (!orderTenant) {
      await session.abortTransaction();
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'A valid tenant assignment is required',
      });
    }
    const policy = await getCompanyAllocationPolicy(orderTenant);

    if (requestedGodownId) {
      const godown = await Godown.findOne({ _id: requestedGodownId, tenant_id: orderTenant })
        .select('_id')
        .session(session)
        .lean();
      if (!godown) {
        await session.abortTransaction();
        return res.status(HTTP_STATUS.NOT_FOUND).json({
          success: false,
          message: 'Godown not found',
        });
      }
    }

    // Resolve dealer & customer linkage (strictly tenant-scoped)
    let dealerDoc = null;
    if (requestedDealerId) {
      dealerDoc = await Dealer.findOne({ _id: requestedDealerId, tenant_id: orderTenant }).session(session);
      if (!dealerDoc) {
        await session.abortTransaction();
        return res.status(HTTP_STATUS.NOT_FOUND).json({
          success: false,
          message: 'Dealer not found',
        });
      }
    }

    let orderCustomerId = req.user._id;
    let shippingInfo = req.user.shopDetails || {};

    if (!isBuyerRole(req.user.role)) {
      if (requestedCustomerId) {
        const custUser = await User.findOne({ _id: requestedCustomerId, tenant_id: orderTenant }).session(session);
        if (!custUser) {
          await session.abortTransaction();
          return res.status(HTTP_STATUS.NOT_FOUND).json({
            success: false,
            message: 'Customer not found',
          });
        }
        orderCustomerId = custUser._id;
        shippingInfo = custUser.shopDetails || shippingInfo;
        if (!dealerDoc) {
          dealerDoc = await ensureDealerForCustomerUser(custUser, orderTenant);
        }
      } else if (dealerDoc?.customerUserId) {
        const dealerUser = await User.findOne({ _id: dealerDoc.customerUserId, tenant_id: orderTenant })
          .select('_id')
          .session(session);
        if (dealerUser) {
          orderCustomerId = dealerUser._id;
        }
        shippingInfo = {
          shopName: dealerDoc.shopName || dealerDoc.name,
          address: dealerDoc.address,
          phone: dealerDoc.phone,
        };
      }
    } else if (!dealerDoc) {
      dealerDoc = await ensureDealerForCustomerUser(req.user, orderTenant);
    }

    if (req.user.role !== USER_ROLES.SALESMAN && requestedSalesmanId) {
      const sm = await User.findOne({ _id: requestedSalesmanId, tenant_id: orderTenant })
        .select('_id')
        .session(session)
        .lean();
      if (!sm) {
        await session.abortTransaction();
        return res.status(HTTP_STATUS.NOT_FOUND).json({
          success: false,
          message: 'Salesman not found',
        });
      }
    }

    const resolvedSalesmanId =
      req.user.role === USER_ROLES.SALESMAN
        ? req.user._id
        : requestedSalesmanId || dealerDoc?.assignedSalesmanId || null;

    // Validate and reserve inventory atomically at booking time
    const orderItems = [];
    const restockIds = [];
    let totalAmount = 0;
    let allocatedAmount = 0;
    let totalRequested = 0;
    let totalAllocated = 0;
    const touchedProducts = [];

    for (const item of items) {
      const qty = Math.max(1, Number(item.quantity || 1));
      totalRequested += qty;

      const existingProd = await Product.findOne({ _id: item.productId, tenant_id: orderTenant }).session(session);
      if (!existingProd) {
        await session.abortTransaction();
        return res.status(HTTP_STATUS.NOT_FOUND).json({
          success: false,
          message: `Product not found: ${item.productId}`
        });
      }
      if (!existingProd.isActive) {
        await session.abortTransaction();
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: `Product ${existingProd.name} is not available`
        });
      }

      const availableNow = Math.max(
        0,
        Number(existingProd.stockQuantity || 0) - Number(existingProd.reservedQuantity || 0)
      );
      if (!allowPartialOrHold && availableNow < qty) {
        await session.abortTransaction();
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: `Insufficient available stock for ${existingProd.name}. Available: ${availableNow}`
        });
      }

      const resv = await reserveProductUnitsAtomic({
        tenantId: orderTenant,
        productId: existingProd._id,
        requestedQty: qty,
        allowPartial: allowPartialOrHold && policy.allowPartialFulfillment,
        godownId: item.godownId || requestedGodownId || null,
        session,
      });

      const product = resv.product;
      touchedProducts.push(product);

      const itemTotal = product.sellingPrice * qty;
      totalAmount += itemTotal;
      allocatedAmount += product.sellingPrice * resv.allocatedQty;
      totalAllocated += resv.allocatedQty;

      orderItems.push({
        productId: product._id,
        productName: product.name,
        sku: product.sku,
        quantity: qty,
        requestedQuantity: qty,
        allocatedQuantity: resv.allocatedQty,
        backorderQuantity: resv.backorderQty,
        godownId: resv.godownId,
        godownName: resv.godownName,
        price: product.sellingPrice,
        total: itemTotal
      });

      // Log stock reservation
      await InventoryLog.create([{
        tenant_id: orderTenant,
        productId: product._id,
        changeType: INVENTORY_CHANGE_TYPE.ORDER,
        quantityChanged: 0,
        previousStock: product.stockQuantity,
        newStock: product.stockQuantity,
        godownId: resv.godownId,
        godownName: resv.godownName,
        allocationAction: resv.allocatedQty > 0 ? 'RESERVE' : 'NONE',
        performedBy: req.user._id,
        notes: `Reserved ${resv.allocatedQty}/${qty} units at booking`
      }], { session });

      const availableAfter = Math.max(
        0,
        Number(product.stockQuantity || 0) - Number(product.reservedQuantity || 0)
      );
      if (resv.backorderQty > 0 || availableAfter < product.minThreshold) {
        const restockReq = await ensureRestockRequestForShortfall({
          product,
          tenantId: orderTenant,
          shortfallQty: resv.backorderQty,
          session,
        });
        if (restockReq) {
          restockIds.push(restockReq._id);
        }
      }
    }

    const allocationStatus =
      totalAllocated === totalRequested
        ? ORDER_ALLOCATION_STATUS.FULLY_ALLOCATED
        : totalAllocated > 0
          ? ORDER_ALLOCATION_STATUS.PARTIAL
          : ORDER_ALLOCATION_STATUS.ON_HOLD;

    const initialStatus =
      allocationStatus === ORDER_ALLOCATION_STATUS.ON_HOLD
        ? ORDER_STATUS.ON_HOLD
        : ORDER_STATUS.PLACED;

    const allocationNote =
      allocationStatus === ORDER_ALLOCATION_STATUS.FULLY_ALLOCATED
        ? `Fully reserved (${totalAllocated}/${totalRequested} units)`
        : allocationStatus === ORDER_ALLOCATION_STATUS.PARTIAL
          ? `Partially reserved (${totalAllocated}/${totalRequested} units). Restock request linked for remaining ${totalRequested - totalAllocated} unit(s).`
          : `On hold: 0/${totalRequested} units available. Linked to restock request.`;

    // Create order
    const order = await Order.create([{
      tenant_id: orderTenant,
      customerId: orderCustomerId,
      dealerId: dealerDoc?._id || null,
      salesmanId: resolvedSalesmanId,
      godownId: requestedGodownId,
      items: orderItems,
      totalAmount,
      allocatedAmount,
      allocationStatus,
      allocationNote,
      allocationRuleUsed: policy.mode,
      restockRequestIds: [...new Set(restockIds.map(String))],
      status: initialStatus,
      notes,
      shippingAddress: {
        shopName: shippingInfo?.shopName || dealerDoc?.shopName || dealerDoc?.name || '',
        address: shippingInfo?.address || dealerDoc?.address || '',
        phone: shippingInfo?.phone || dealerDoc?.phone || '',
      }
    }], { session });

    await session.commitTransaction();

    // Send order confirmation email
    setImmediate(() => {
      emailService.sendOrderConfirmation(order[0], req.user);
    });

    // ARTHA: raise the invoice when units are allocated
    if (allocationStatus !== ORDER_ALLOCATION_STATUS.ON_HOLD) {
      setImmediate(() => {
        publishOrderConfirmed({ order: order[0], actorUser: req.user }).catch((e) =>
          console.warn('Failed to publish order.confirmed to ARTHA:', e.message)
        );
      });
    }

    // In-app notification: the owner/manager sees the new order immediately.
    setImmediate(async () => {
      try {
        const staff = await User.find({
          tenant_id: orderTenant,
          role: { $in: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.SELLER] },
        }).select('_id');
        await Notification.notifyUsers(
          staff.map((s) => s._id),
          {
            tenant_id: orderTenant,
            type: 'order',
            level: allocationStatus === ORDER_ALLOCATION_STATUS.FULLY_ALLOCATED ? 'info' : 'warning',
            title: `New order ${order[0].orderNumber} (${allocationStatus})`,
            body: `${dealerDoc?.shopName || req.user?.name || 'A dealer'} booked ${order[0].items.length} item(s) worth ₹${order[0].totalAmount}. ${allocationNote}`,
            data: {
              orderId: String(order[0]._id),
              orderNumber: order[0].orderNumber,
              status: order[0].status,
              allocationStatus,
            },
          }
        );
      } catch (e) {
        console.warn('Order notification failed:', e.message);
      }
    });

    // Populate order details
    const populatedOrder = await Order.findById(order[0]._id)
      .populate('customerId', 'name email shopDetails')
      .populate('dealerId', 'name shopName tier tallyShopCode')
      .populate('salesmanId', 'name email')
      .populate('items.productId', 'name sku')
      .populate('restockRequestIds', 'status requestedQuantity sku');

    // Real-time push to Admin, Salesman, Dispatch/Seller & Customer
    emitOrderEvent(orderTenant, 'order:created', { order: populatedOrder });
    emitOrderEvent(orderTenant, 'order:allocated', { order: populatedOrder });
    for (const p of touchedProducts) {
      emitStockEvent(orderTenant, {
        productId: String(p._id),
        sku: p.sku,
        stockQuantity: p.stockQuantity,
        reservedQuantity: p.reservedQuantity,
        availableQuantity: Math.max(0, Number(p.stockQuantity || 0) - Number(p.reservedQuantity || 0)),
      });
    }
    emitBosUpdate(orderTenant, { reason: 'order_created', orderId: String(order[0]._id) });
    if (resolvedSalesmanId) {
      computeAndSyncDailyReport({ tenantId: orderTenant, salesmanId: resolvedSalesmanId }).catch(() => {});
    }

    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message:
        allocationStatus === ORDER_ALLOCATION_STATUS.FULLY_ALLOCATED
          ? 'Order placed and stock reserved'
          : allocationStatus === ORDER_ALLOCATION_STATUS.PARTIAL
            ? 'Order placed with partial stock allocation; shortfall linked to restock'
            : 'Order placed on hold due to zero available stock; linked to restock request',
      data: { order: populatedOrder }
    });

  } catch (error) {
    await session.abortTransaction();
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message
    });
  } finally {
    session.endSession();
  }
});

// @route   GET /api/orders/:id
// @desc    Get order by ID
// @access  Private
router.get('/:id', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('customerId', 'name email shopDetails')
      .populate('assignedSeller', 'name email')
      .populate('items.productId', 'name sku')
      .populate('tracking.dispatchedBy', 'name email');

    if (!order) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'Order not found'
      });
    }
    if (!canAccessTenantDoc(req, order)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Forbidden: order belongs to another company'
      });
    }

    // Customers / Dealers can only view their own orders
    if (isBuyerRole(req.user.role) && order.customerId._id.toString() !== req.user._id.toString()) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Not authorized to view this order'
      });
    }

    // Sellers can only view parcels the admin assigned to them
    if (!canSellerAccess(req.user, order)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Not authorized to view this parcel'
      });
    }

    res.json({
      success: true,
      data: { order }
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message
    });
  }
});

// @route   GET /api/orders/:id/tracking
// @desc    Order tracking timeline + linked shipment (customer portal)
// @access  Private (owner or staff)
router.get('/:id/tracking', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('customerId', 'name email shopDetails')
      .populate('items.productId', 'name sku')
      .populate('tracking.dispatchedBy', 'name email');

    if (!order) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'Order not found'
      });
    }
    if (!canAccessTenantDoc(req, order)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Forbidden: order belongs to another company'
      });
    }

    // Customers / Dealers can only track their own orders
    if (isBuyerRole(req.user.role) && order.customerId._id.toString() !== req.user._id.toString()) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Not authorized to view this order'
      });
    }

    // Sellers can only track parcels the admin assigned to them
    if (!canSellerAccess(req.user, order)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Not authorized to view this parcel'
      });
    }

    const shipment = await Shipment.findOne({ order_id: order.orderNumber, tenant_id: order.tenant_id }).lean();

    const placedAt = order.tracking?.placedAt || order.createdAt;
    const dispatchedAt = order.tracking?.dispatchedAt || null;
    const deliveredAt = order.tracking?.deliveredAt || null;

    // ETA: prefer the real shipment estimate, otherwise derive one
    let eta = shipment?.estimated_delivery || null;
    if (!eta) {
      if (order.status === ORDER_STATUS.DELIVERED) {
        eta = deliveredAt ? new Date(deliveredAt).toISOString() : null;
      } else if (order.status === ORDER_STATUS.DISPATCHED && dispatchedAt) {
        eta = new Date(new Date(dispatchedAt).getTime() + 2 * 24 * 60 * 60 * 1000).toISOString();
      } else if (placedAt) {
        eta = new Date(new Date(placedAt).getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
      }
    }

    const courier = shipment?.courier_name || null;
    const dealer = shipment?.dealer_name || shipment?.worker?.name || null;

    /** Timestamp of a shipment timeline event (fall back to its stamp fields). */
    const eventAt = (key) => {
      const ev = (shipment?.events || []).find((e) => e.key === key);
      return ev?.at || null;
    };

    const placedStep = {
      key: 'placed',
      label: 'Order Placed',
      state: 'done',
      at: placedAt ? new Date(placedAt).toISOString() : null,
      description: 'We received your order'
    };
    const dispatchedStep = {
      key: 'dispatched',
      label: 'Handed to delivery partner',
      state: dispatchedAt ? 'done' : 'pending',
      at: dispatchedAt ? new Date(dispatchedAt).toISOString() : null,
      description: dispatchedAt
        ? `Handed to ${courier || 'our courier partner'}`
        : 'Being packed and handed to the courier'
    };

    // Dealer legs — only shown once a shipment exists for this order.
    const dealerSteps = shipment
      ? [
          {
            key: 'picked_up',
            label: 'Picked up by dealer',
            at: shipment.pickup_at || eventAt('picked_up'),
            description: dealer
              ? `${dealer} collected the parcel`
              : 'The delivery worker collected the parcel'
          },
          {
            key: 'out_for_delivery',
            label: 'Out for delivery',
            at: shipment.out_for_delivery_at || eventAt('out_for_delivery'),
            description: dealer
              ? `${dealer} is on the final leg`
              : 'The delivery worker is on the final leg'
          },
        ]
      : [];

    const deliveredAt2 = shipment?.delivered_at || eventAt('delivered') || deliveredAt;
    const deliveredStep = {
      key: 'delivered',
      label: 'Delivered',
      state: deliveredAt2 ? 'done' : 'pending',
      at: deliveredAt2 ? new Date(deliveredAt2).toISOString() : null,
      description: deliveredAt2
        ? (order.tracking?.confirmedByCustomer
            ? 'Delivered and confirmed by you'
            : 'Handed over — confirm receipt to close the order')
        : (eta ? `Expected by ${new Date(eta).toLocaleDateString()}` : 'Awaiting dispatch')
    };

    const withState = (step) => ({
      ...step,
      state: step.state || (step.at ? 'done' : 'pending'),
      at: step.at ? new Date(step.at).toISOString() : null,
    });

    const timeline = [
      placedStep,
      dispatchedStep,
      ...dealerSteps.map(withState),
      deliveredStep,
    ];

    // Worker start/end times for the seller-agent handover legs.
    const worker = shipment?.worker
      ? {
          name: shipment.worker.name || dealer || null,
          startedAt: shipment.worker.startedAt
            ? new Date(shipment.worker.startedAt).toISOString()
            : null,
          endedAt: shipment.worker.endedAt
            ? new Date(shipment.worker.endedAt).toISOString()
            : null,
        }
      : null;

    res.json({
      success: true,
      data: { order, shipment, eta, timeline, worker }
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message
    });
  }
});

// @route   PUT /api/orders/:id/dispatch
// @desc    Mark order as dispatched
// @access  Private/Admin/Manager
router.put('/:id/dispatch', isShopFloor, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'Order not found'
      });
    }
    if (!canAccessTenantDoc(req, order)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Forbidden: order belongs to another company'
      });
    }

    // A seller may only dispatch parcels the admin assigned to them.
    if (!canSellerAccess(req.user, order)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Not authorized to dispatch this parcel'
      });
    }

    if (order.status !== ORDER_STATUS.PLACED) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: `Order cannot be dispatched. Current status: ${order.status}`
      });
    }

    order.status = ORDER_STATUS.DISPATCHED;
    order.tracking.dispatchedAt = new Date();
    order.tracking.dispatchedBy = req.user._id;

    await order.save();

    // Convert booking reservation into physical stock deduction on dispatch
    await convertReservationOnDispatch({ order, actorId: req.user._id });

    // Logistics: register the shipment for this order (customer tracking)
    const shipment = await ensureShipmentForOrder(order);

    // Notify customer (email) after dispatch
    setImmediate(async () => {
      try {
        const customer = await User.findOne({ _id: order.customerId, tenant_id: order.tenant_id }).select('name email');
        if (customer?.email) {
          await emailService.sendOrderDispatched(order, customer);
        }
      } catch (e) {
        console.warn('Failed to send dispatched email:', e.message);
      }
    });

    // In-app notification: the customer can now track the shipment.
    setImmediate(async () => {
      try {
        await Notification.notifyUsers([order.customerId], {
          tenant_id: order.tenant_id,
          type: 'shipment',
          level: 'info',
          title: `Order ${order.orderNumber} dispatched`,
          body: 'Your parcel has been handed to the delivery partner. Track it live in your portal.',
          data: {
            orderId: String(order._id),
            orderNumber: order.orderNumber,
            shipmentId: shipment?.shipment_id || null,
            trackingNumber: shipment?.tracking_number || null,
            status: 'DISPATCHED',
          },
        });
      } catch (e) {
        console.warn('Dispatch notification failed:', e.message);
      }
    });

    const populatedOrder = await Order.findById(order._id)
      .populate('customerId', 'name email shopDetails')
      .populate('dealerId', 'name shopName tier tallyShopCode')
      .populate('salesmanId', 'name email')
      .populate('items.productId', 'name sku')
      .populate('tracking.dispatchedBy', 'name email');

    emitOrderEvent(order.tenant_id, 'order:status_changed', { order: populatedOrder });

    res.json({
      success: true,
      message: 'Order marked as dispatched',
      data: { order: populatedOrder, shipment }
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message
    });
  }
});

// @route   PUT /api/orders/:id/deliver
// @desc    Confirm delivery (by customer)
// @access  Private/Customer
router.put('/:id/deliver', isCustomer, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'Order not found'
      });
    }
    if (!canAccessTenantDoc(req, order)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Forbidden: order belongs to another company'
      });
    }

    // Verify order belongs to customer
    if (order.customerId.toString() !== req.user._id.toString()) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Not authorized to update this order'
      });
    }

    if (order.status !== ORDER_STATUS.DISPATCHED) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: `Order cannot be delivered. Current status: ${order.status}`
      });
    }

    order.status = ORDER_STATUS.DELIVERED;
    order.tracking.deliveredAt = new Date();
    order.tracking.confirmedByCustomer = true;

    await order.save();

    // Logistics: reflect delivery on the shipment record (if one exists)
    try {
      await Shipment.updateOne(
        { order_id: order.orderNumber, tenant_id: order.tenant_id },
        { $set: { status: 'DELIVERED' } }
      );
    } catch (e) {
      console.warn('Failed to update shipment on delivery:', e.message);
    }

    // Notify customer (email) after delivery confirmation
    setImmediate(async () => {
      try {
        const customer = await User.findOne({ _id: order.customerId, tenant_id: order.tenant_id }).select('name email');
        if (customer?.email) {
          await emailService.sendOrderDelivered(order, customer);
        }
      } catch (e) {
        console.warn('Failed to send delivered email:', e.message);
      }
    });

    // Recognise revenue in ARTHA (fire-and-forget, idempotent by order number)
    setImmediate(() => {
      publishOrderConfirmed({ order, actorUser: req.user }).catch((e) =>
        console.warn('Failed to publish order.confirmed to ARTHA:', e.message)
      );
    });

    // In-app notification: delivery confirmed, invoice is ready to pay.
    setImmediate(async () => {
      try {
        await Notification.notifyUsers([order.customerId], {
          tenant_id: order.tenant_id,
          type: 'invoice',
          level: 'success',
          title: `Order ${order.orderNumber} delivered`,
          body: 'Delivery confirmed. Your invoice has been generated in ARTHA — view it or pay now.',
          data: {
            orderId: String(order._id),
            orderNumber: order.orderNumber,
            status: 'DELIVERED',
          },
        });
      } catch (e) {
        console.warn('Delivery notification failed:', e.message);
      }
    });

    const populatedOrder = await Order.findById(order._id)
      .populate('customerId', 'name email shopDetails')
      .populate('dealerId', 'name shopName tier tallyShopCode')
      .populate('salesmanId', 'name email')
      .populate('items.productId', 'name sku')
      .populate('tracking.dispatchedBy', 'name email');

    emitOrderEvent(order.tenant_id, 'order:status_changed', { order: populatedOrder });
    emitBosUpdate(order.tenant_id, { reason: 'order_delivered', orderId: String(order._id) });

    res.json({
      success: true,
      message: 'Order marked as delivered',
      data: { order: populatedOrder }
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message
    });
  }
});

// @route   PUT /api/orders/:id/cancel
// @desc    Cancel order, release reserved stock, and re-allocate waiting orders
// @access  Private (Admin/Manager or owning Customer while PLACED/ON_HOLD)
router.put('/:id/cancel', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Order not found' });
    }
    if (!canAccessTenantDoc(req, order)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
    }
    const isOwner = String(order.customerId) === String(req.user._id);
    if (isBuyerRole(req.user.role) && !isOwner) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
    }
    if (![ORDER_STATUS.PLACED, ORDER_STATUS.ON_HOLD].includes(order.status)) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: `Only PLACED or ON_HOLD orders can be cancelled (current: ${order.status})`,
      });
    }

    await releaseReservationOnCancel({ order, actorId: req.user._id });

    const populatedOrder = await Order.findById(order._id)
      .populate('customerId', 'name email shopDetails')
      .populate('dealerId', 'name shopName tier tallyShopCode')
      .populate('salesmanId', 'name email')
      .populate('items.productId', 'name sku');

    emitOrderEvent(order.tenant_id, 'order:status_changed', { order: populatedOrder });

    res.json({
      success: true,
      message: 'Order cancelled and reserved stock released',
      data: { order: populatedOrder },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

// @route   GET /api/orders/stats/summary
// @desc    Get order statistics
// @access  Private/Admin/Manager
router.get('/stats/summary', isAdminOrManager, async (req, res) => {
  try {
    const tFilter = tenantFilter(req, { allowAllForSuperAdmin: true });
    const totalOrders = await Order.countDocuments(tFilter);
    const placedOrders = await Order.countDocuments({ ...tFilter, status: ORDER_STATUS.PLACED });
    const dispatchedOrders = await Order.countDocuments({ ...tFilter, status: ORDER_STATUS.DISPATCHED });
    const deliveredOrders = await Order.countDocuments({ ...tFilter, status: ORDER_STATUS.DELIVERED });

    // Get revenue statistics
    const orders = await Order.find({ ...tFilter, status: ORDER_STATUS.DELIVERED });
    const totalRevenue = orders.reduce((sum, order) => sum + order.totalAmount, 0);

    res.json({
      success: true,
      data: {
        totalOrders,
        placedOrders,
        dispatchedOrders,
        deliveredOrders,
        totalRevenue: totalRevenue.toFixed(2)
      }
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message
    });
  }
});

export default router;
