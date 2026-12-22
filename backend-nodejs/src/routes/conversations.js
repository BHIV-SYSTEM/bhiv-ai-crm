import express from 'express';
import { body } from 'express-validator';
import mongoose from 'mongoose';
import Dealer from '../models/Dealer.js';
import DealerConversation from '../models/DealerConversation.js';
import Order from '../models/Order.js';
import InventoryLog from '../models/InventoryLog.js';
import { protect } from '../middleware/auth.js';
import { denyCustomer } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import {
  HTTP_STATUS,
  INVENTORY_CHANGE_TYPE,
  ORDER_ALLOCATION_STATUS,
  ORDER_STATUS,
  USER_ROLES,
  isBuyerRole,
} from '../config/constants.js';
import { resolveRequestTenantId, canAccessTenantDoc } from '../utils/tenantScope.js';
import {
  getCompanyAllocationPolicy,
  reserveProductUnitsAtomic,
  ensureRestockRequestForShortfall,
} from '../services/allocationService.js';
import {
  emitConversationMessage,
  emitOrderEvent,
  emitStockEvent,
  emitBosUpdate,
} from '../services/realtimeService.js';
import { computeAndSyncDailyReport } from '../services/salesmanReportService.js';

const router = express.Router({ mergeParams: true });
router.use(protect);

function canAccessDealerConversation(req, dealer) {
  if (!canAccessTenantDoc(req, dealer)) return false;
  if (isBuyerRole(req.user?.role)) {
    const uid = String(req.user._id);
    const linkedIds = [
      dealer.customerUserId && String(dealer.customerUserId),
      dealer.sourceIds?.portalUserId && String(dealer.sourceIds.portalUserId),
    ].filter(Boolean);
    const matchesDealer = req.user.dealerId && String(req.user.dealerId) === String(dealer._id);
    return matchesDealer || linkedIds.includes(uid);
  }
  return true;
}

/**
 * GET /api/dealers/:dealerId/messages
 * Continuous cross-salesman, cross-visit conversation thread anchored to a Dealer.
 */
router.get('/:dealerId/messages', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const dealer = await Dealer.findById(req.params.dealerId).lean();
    if (!dealer) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Dealer not found' });
    }
    if (!canAccessDealerConversation(req, dealer)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
    }

    const messages = await DealerConversation.find({
      tenant_id: dealer.tenant_id || tenantId,
      dealerId: dealer._id,
    })
      .populate('linkedOrderId', 'orderNumber status allocationStatus totalAmount allocatedAmount createdAt')
      .sort({ createdAt: 1 })
      .lean();

    res.json({
      success: true,
      data: {
        dealer: {
          _id: dealer._id,
          name: dealer.name,
          shopName: dealer.shopName,
          tallyShopCode: dealer.tallyShopCode,
        },
        messages,
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to load dealer conversation',
    });
  }
});

/**
 * POST /api/dealers/:dealerId/messages
 * Appends a message/visit note to the dealer's continuous thread and broadcasts it in real time.
 */
router.post(
  '/:dealerId/messages',
  [body('body').trim().notEmpty().withMessage('Message body is required')],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const dealer = await Dealer.findById(req.params.dealerId).lean();
      if (!dealer) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Dealer not found' });
      }
      if (!canAccessDealerConversation(req, dealer)) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
      }

      const {
        body: messageBody,
        messageType = 'CHAT',
        visitId = '',
        discussedItems = [],
      } = req.body;

      const msg = await DealerConversation.create({
        tenant_id: dealer.tenant_id || tenantId,
        dealerId: dealer._id,
        shopId: dealer.tallyShopId || '',
        visitId: visitId || '',
        senderId: req.user._id,
        senderName: req.user.name || req.user.email,
        senderRole: req.user.role,
        messageType,
        body: messageBody.trim(),
        discussedItems: Array.isArray(discussedItems) ? discussedItems : [],
      });

      const populated = await DealerConversation.findById(msg._id)
        .populate('linkedOrderId', 'orderNumber status allocationStatus totalAmount')
        .lean();

      emitConversationMessage(dealer.tenant_id || tenantId, dealer._id, populated);

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Message added to dealer conversation',
        data: { message: populated },
      });
    } catch (error) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: error.message || 'Failed to post message',
      });
    }
  }
);

/**
 * POST /api/dealers/:dealerId/messages/:msgId/create-order
 * Creates an inventory-aware Order directly from a dealer conversation thread message.
 */
router.post(
  '/:dealerId/messages/:msgId/create-order',
  denyCustomer,
  [body('items').isArray({ min: 1 }).withMessage('At least one product item is required')],
  validate,
  async (req, res) => {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const tenantId = resolveRequestTenantId(req);
      const [dealer, sourceMsg] = await Promise.all([
        Dealer.findById(req.params.dealerId).session(session),
        DealerConversation.findById(req.params.msgId).session(session),
      ]);

      if (!dealer || !sourceMsg || String(sourceMsg.dealerId) !== String(dealer._id)) {
        await session.abortTransaction();
        return res.status(HTTP_STATUS.NOT_FOUND).json({
          success: false,
          message: 'Dealer or conversation message not found',
        });
      }
      if (!canAccessTenantDoc(req, dealer)) {
        await session.abortTransaction();
        return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
      }

      const effectiveTenant = dealer.tenant_id || tenantId;
      const policy = await getCompanyAllocationPolicy(effectiveTenant);
      const { items, notes = '' } = req.body;

      const orderItems = [];
      const restockIds = [];
      let totalAmount = 0;
      let allocatedAmount = 0;
      let totalReq = 0;
      let totalAlloc = 0;
      const touchedProducts = [];

      for (const item of items) {
        const qty = Math.max(1, Number(item.quantity || 1));
        totalReq += qty;

        const resv = await reserveProductUnitsAtomic({
          tenantId: effectiveTenant,
          productId: item.productId,
          requestedQty: qty,
          allowPartial: policy.allowPartialFulfillment,
          godownId: item.godownId || null,
          session,
        });
        if (!resv.product) {
          await session.abortTransaction();
          return res.status(HTTP_STATUS.NOT_FOUND).json({
            success: false,
            message: `Product not found: ${item.productId}`,
          });
        }

        const product = resv.product;
        touchedProducts.push(product);
        const itemTotal = product.sellingPrice * qty;
        totalAmount += itemTotal;
        allocatedAmount += product.sellingPrice * resv.allocatedQty;
        totalAlloc += resv.allocatedQty;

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
              tenant_id: effectiveTenant,
              productId: product._id,
              changeType: INVENTORY_CHANGE_TYPE.ORDER,
              quantityChanged: 0,
              previousStock: product.stockQuantity,
              newStock: product.stockQuantity,
              godownId: resv.godownId,
              godownName: resv.godownName,
              allocationAction: resv.allocatedQty > 0 ? 'RESERVE' : 'NONE',
              performedBy: req.user._id,
              notes: `Reserved from dealer conversation thread (${dealer.shopName || dealer.name})`,
            },
          ],
          { session }
        );

        if (resv.backorderQty > 0) {
          const rr = await ensureRestockRequestForShortfall({
            product,
            tenantId: effectiveTenant,
            shortfallQty: resv.backorderQty,
            session,
          });
          if (rr) restockIds.push(rr._id);
        }
      }

      const allocationStatus =
        totalAlloc === totalReq
          ? ORDER_ALLOCATION_STATUS.FULLY_ALLOCATED
          : totalAlloc > 0
            ? ORDER_ALLOCATION_STATUS.PARTIAL
            : ORDER_ALLOCATION_STATUS.ON_HOLD;

      const [order] = await Order.create(
        [
          {
            tenant_id: effectiveTenant,
            customerId: dealer.customerUserId || req.user._id,
            dealerId: dealer._id,
            salesmanId:
              req.user.role === USER_ROLES.SALESMAN
                ? req.user._id
                : dealer.assignedSalesmanId || null,
            items: orderItems,
            totalAmount,
            allocatedAmount,
            allocationStatus,
            allocationRuleUsed: policy.mode,
            allocationNote: `Booked from dealer conversation: "${sourceMsg.body.slice(0, 80)}"`,
            restockRequestIds: [...new Set(restockIds.map(String))],
            status:
              allocationStatus === ORDER_ALLOCATION_STATUS.ON_HOLD
                ? ORDER_STATUS.ON_HOLD
                : ORDER_STATUS.PLACED,
            notes: notes || `Booked from conversation thread`,
            shippingAddress: {
              shopName: dealer.shopName || dealer.name,
              address: dealer.address || '',
              phone: dealer.phone || '',
            },
          },
        ],
        { session }
      );

      sourceMsg.linkedOrderId = order._id;
      sourceMsg.linkedOrderNumber = order.orderNumber;
      await sourceMsg.save({ session });

      const [systemMsg] = await DealerConversation.create(
        [
          {
            tenant_id: effectiveTenant,
            dealerId: dealer._id,
            shopId: dealer.tallyShopId || '',
            visitId: sourceMsg.visitId || '',
            senderId: req.user._id,
            senderName: req.user.name || req.user.email,
            senderRole: req.user.role,
            messageType: 'ORDER_CREATED',
            body: `Order ${order.orderNumber} created (${allocationStatus}, ₹${order.totalAmount.toLocaleString('en-IN')})`,
            linkedOrderId: order._id,
            linkedOrderNumber: order.orderNumber,
          },
        ],
        { session }
      );

      await session.commitTransaction();

      const [populatedOrder, populatedMsg] = await Promise.all([
        Order.findById(order._id)
          .populate('customerId', 'name email shopDetails')
          .populate('dealerId', 'name shopName tier tallyShopCode')
          .populate('salesmanId', 'name email')
          .lean(),
        DealerConversation.findById(systemMsg._id)
          .populate('linkedOrderId', 'orderNumber status allocationStatus totalAmount')
          .lean(),
      ]);

      emitConversationMessage(effectiveTenant, dealer._id, populatedMsg);
      emitOrderEvent(effectiveTenant, 'order:created', { order: populatedOrder });
      for (const p of touchedProducts) {
        emitStockEvent(effectiveTenant, {
          productId: String(p._id),
          sku: p.sku,
          stockQuantity: p.stockQuantity,
          reservedQuantity: p.reservedQuantity,
          availableQuantity: Math.max(
            0,
            Number(p.stockQuantity || 0) - Number(p.reservedQuantity || 0)
          ),
        });
      }
      emitBosUpdate(effectiveTenant, { reason: 'order_created_from_thread', orderId: String(order._id) });
      if (order.salesmanId) {
        computeAndSyncDailyReport({ tenantId: effectiveTenant, salesmanId: order.salesmanId }).catch(() => {});
      }

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: `Order ${order.orderNumber} booked from conversation`,
        data: { order: populatedOrder, message: populatedMsg },
      });
    } catch (error) {
      await session.abortTransaction();
      res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: error.message || 'Failed to create order from conversation',
      });
    } finally {
      session.endSession();
    }
  }
);

export default router;
