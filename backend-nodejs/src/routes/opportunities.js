import express from 'express';
import { body } from 'express-validator';
import mongoose from 'mongoose';
import Opportunity from '../models/Opportunity.js';
import Dealer from '../models/Dealer.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import InventoryLog from '../models/InventoryLog.js';
import { protect } from '../middleware/auth.js';
import { denyCustomer, requireModule } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import {
  HTTP_STATUS,
  INVENTORY_CHANGE_TYPE,
  OPPORTUNITY_STAGE,
  ORDER_ALLOCATION_STATUS,
  ORDER_STATUS,
  USER_ROLES,
} from '../config/constants.js';
import { resolveRequestTenantId, canAccessTenantDoc } from '../utils/tenantScope.js';
import {
  getCompanyAllocationPolicy,
  reserveProductUnitsAtomic,
  ensureRestockRequestForShortfall,
} from '../services/allocationService.js';
import { emitOrderEvent, emitStockEvent, emitBosUpdate } from '../services/realtimeService.js';

const router = express.Router();
router.use(protect, requireModule('crm'), denyCustomer);

const STAGE_DEFAULT_PROBABILITY = {
  [OPPORTUNITY_STAGE.LEAD]: 15,
  [OPPORTUNITY_STAGE.QUALIFIED]: 35,
  [OPPORTUNITY_STAGE.PROPOSAL]: 55,
  [OPPORTUNITY_STAGE.NEGOTIATION]: 80,
  [OPPORTUNITY_STAGE.WON]: 100,
  [OPPORTUNITY_STAGE.LOST]: 0,
};

/**
 * GET /api/opportunities
 * List sales pipeline opportunities with stage summary metrics.
 */
router.get('/', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const { stage, ownerId, dealerId, search, overdueOnly } = req.query;

    const query = { tenant_id: tenantId };
    if (req.user.role === USER_ROLES.SALESMAN) {
      query.ownerId = req.user._id;
    } else if (ownerId) {
      query.ownerId = ownerId;
    }

    if (stage) query.stage = String(stage).toUpperCase();
    if (dealerId) query.dealerId = dealerId;
    if (String(overdueOnly).toLowerCase() === 'true') {
      query.followUpDate = { $lt: new Date() };
      query.stage = { $nin: [OPPORTUNITY_STAGE.WON, OPPORTUNITY_STAGE.LOST] };
    }
    if (search) {
      const rx = { $regex: String(search).trim(), $options: 'i' };
      query.$or = [{ title: rx }, { nextAction: rx }, { notes: rx }];
    }

    const opportunities = await Opportunity.find(query)
      .populate('dealerId', 'name shopName phone tier tallyShopCode')
      .populate('customerId', 'name email shopDetails')
      .populate('ownerId', 'name email role')
      .populate('convertedOrderId', 'orderNumber status totalAmount')
      .sort({ followUpDate: 1, createdAt: -1 })
      .lean();

    const active = opportunities.filter(
      (o) => o.stage !== OPPORTUNITY_STAGE.WON && o.stage !== OPPORTUNITY_STAGE.LOST
    );
    const won = opportunities.filter((o) => o.stage === OPPORTUNITY_STAGE.WON);
    const lost = opportunities.filter((o) => o.stage === OPPORTUNITY_STAGE.LOST);
    const pipelineValue = active.reduce((s, o) => s + Number(o.expectedValue || 0), 0);
    const wonValue = won.reduce((s, o) => s + Number(o.expectedValue || 0), 0);
    const closedTotal = won.length + lost.length;

    res.json({
      success: true,
      data: {
        opportunities,
        summary: {
          total: opportunities.length,
          activeCount: active.length,
          wonCount: won.length,
          lostCount: lost.length,
          pipelineValue: Number(pipelineValue.toFixed(2)),
          wonValue: Number(wonValue.toFixed(2)),
          conversionRate: closedTotal > 0 ? Number(((won.length / closedTotal) * 100).toFixed(1)) : 0,
        },
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to load opportunities',
    });
  }
});

/**
 * POST /api/opportunities
 */
router.post(
  '/',
  [body('title').trim().notEmpty().withMessage('Opportunity title is required')],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const {
        title,
        dealerId = null,
        customerId = null,
        ownerId,
        stage = OPPORTUNITY_STAGE.LEAD,
        expectedValue = 0,
        probability,
        followUpDate = null,
        nextAction = '',
        items = [],
        notes = '',
      } = req.body;

      const resolvedStage = Object.values(OPPORTUNITY_STAGE).includes(stage)
        ? stage
        : OPPORTUNITY_STAGE.LEAD;

      let resolvedCustomerId = customerId;
      if (dealerId) {
        const dealer = await Dealer.findOne({ _id: dealerId, tenant_id: tenantId })
          .select('customerUserId')
          .lean();
        if (!dealer) {
          return res.status(HTTP_STATUS.NOT_FOUND).json({
            success: false,
            message: 'Dealer not found in this company',
          });
        }
        if (!resolvedCustomerId) {
          resolvedCustomerId = dealer.customerUserId || null;
        }
      }

      const opp = await Opportunity.create({
        tenant_id: tenantId,
        title: title.trim(),
        dealerId: dealerId || null,
        customerId: resolvedCustomerId || null,
        ownerId: ownerId || req.user._id,
        stage: resolvedStage,
        expectedValue: Math.max(0, Number(expectedValue || 0)),
        probability:
          probability !== undefined
            ? Number(probability)
            : STAGE_DEFAULT_PROBABILITY[resolvedStage] ?? 20,
        followUpDate: followUpDate ? new Date(followUpDate) : null,
        nextAction,
        items,
        notes,
        closedAt:
          resolvedStage === OPPORTUNITY_STAGE.WON || resolvedStage === OPPORTUNITY_STAGE.LOST
            ? new Date()
            : null,
        createdBy: req.user._id,
      });

      const populated = await Opportunity.findById(opp._id)
        .populate('dealerId', 'name shopName phone tier tallyShopCode')
        .populate('customerId', 'name email shopDetails')
        .populate('ownerId', 'name email role')
        .lean();

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Opportunity created',
        data: { opportunity: populated },
      });
    } catch (error) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: error.message || 'Failed to create opportunity',
      });
    }
  }
);

/**
 * PUT /api/opportunities/:id
 */
router.put('/:id', async (req, res) => {
  try {
    const opp = await Opportunity.findById(req.params.id);
    if (!opp) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Opportunity not found' });
    }
    if (!canAccessTenantDoc(req, opp)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
    }

    const fields = [
      'title',
      'dealerId',
      'customerId',
      'ownerId',
      'stage',
      'expectedValue',
      'probability',
      'followUpDate',
      'nextAction',
      'items',
      'lostReason',
      'notes',
    ];
    for (const f of fields) {
      if (req.body[f] !== undefined) {
        opp[f] = req.body[f];
      }
    }

    if (req.body.stage && STAGE_DEFAULT_PROBABILITY[req.body.stage] !== undefined && req.body.probability === undefined) {
      opp.probability = STAGE_DEFAULT_PROBABILITY[req.body.stage];
    }
    if (opp.stage === OPPORTUNITY_STAGE.WON || opp.stage === OPPORTUNITY_STAGE.LOST) {
      opp.closedAt = opp.closedAt || new Date();
    } else {
      opp.closedAt = null;
    }

    await opp.save();

    const populated = await Opportunity.findById(opp._id)
      .populate('dealerId', 'name shopName phone tier tallyShopCode')
      .populate('customerId', 'name email shopDetails')
      .populate('ownerId', 'name email role')
      .populate('convertedOrderId', 'orderNumber status totalAmount')
      .lean();

    res.json({
      success: true,
      message: 'Opportunity updated',
      data: { opportunity: populated },
    });
  } catch (error) {
    res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message || 'Failed to update opportunity',
    });
  }
});

/**
 * PATCH /api/opportunities/:id/stage
 */
router.patch('/:id/stage', async (req, res) => {
  try {
    const opp = await Opportunity.findById(req.params.id);
    if (!opp) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Opportunity not found' });
    }
    if (!canAccessTenantDoc(req, opp)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
    }

    const { stage, lostReason } = req.body;
    if (!Object.values(OPPORTUNITY_STAGE).includes(stage)) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: 'Invalid stage' });
    }

    opp.stage = stage;
    opp.probability = STAGE_DEFAULT_PROBABILITY[stage] ?? opp.probability;
    if (stage === OPPORTUNITY_STAGE.LOST && lostReason !== undefined) {
      opp.lostReason = lostReason;
    }
    opp.closedAt =
      stage === OPPORTUNITY_STAGE.WON || stage === OPPORTUNITY_STAGE.LOST ? new Date() : null;
    await opp.save();

    const populated = await Opportunity.findById(opp._id)
      .populate('dealerId', 'name shopName phone tier tallyShopCode')
      .populate('customerId', 'name email shopDetails')
      .populate('ownerId', 'name email role')
      .populate('convertedOrderId', 'orderNumber status totalAmount')
      .lean();

    res.json({
      success: true,
      message: `Opportunity moved to ${stage}`,
      data: { opportunity: populated },
    });
  } catch (error) {
    res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message,
    });
  }
});

/**
 * POST /api/opportunities/:id/convert-to-order
 * Converts an opportunity (with product items) into an inventory-aware Order and marks stage WON.
 */
router.post('/:id/convert-to-order', async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const opp = await Opportunity.findById(req.params.id).session(session);
    if (!opp) {
      await session.abortTransaction();
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Opportunity not found' });
    }
    if (!canAccessTenantDoc(req, opp)) {
      await session.abortTransaction();
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
    }

    const itemsInput = Array.isArray(req.body.items) && req.body.items.length > 0 ? req.body.items : opp.items;
    if (!itemsInput || itemsInput.length === 0) {
      await session.abortTransaction();
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: 'At least one product item is required to convert an opportunity to an order.',
      });
    }

    const tenantId = opp.tenant_id;
    const dealer = opp.dealerId
      ? await Dealer.findOne({ _id: opp.dealerId, tenant_id: tenantId }).session(session)
      : null;
    const policy = await getCompanyAllocationPolicy(tenantId);

    const orderItems = [];
    const restockIds = [];
    let totalAmount = 0;
    let allocatedAmount = 0;
    let totalReq = 0;
    let totalAlloc = 0;
    const touchedProducts = [];

    for (const item of itemsInput) {
      const qty = Math.max(1, Number(item.quantity || 1));
      totalReq += qty;

      const resv = await reserveProductUnitsAtomic({
        tenantId,
        productId: item.productId,
        requestedQty: qty,
        allowPartial: policy.allowPartialFulfillment,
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
            tenant_id: tenantId,
            productId: product._id,
            changeType: INVENTORY_CHANGE_TYPE.ORDER,
            quantityChanged: 0,
            previousStock: product.stockQuantity,
            newStock: product.stockQuantity,
            allocationAction: resv.allocatedQty > 0 ? 'RESERVE' : 'NONE',
            performedBy: req.user._id,
            notes: `Reserved from CRM Opportunity "${opp.title}"`,
          },
        ],
        { session }
      );

      if (resv.backorderQty > 0) {
        const rr = await ensureRestockRequestForShortfall({
          product,
          tenantId,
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
          tenant_id: tenantId,
          customerId: opp.customerId || dealer?.customerUserId || req.user._id,
          dealerId: dealer?._id || opp.dealerId || null,
          salesmanId: opp.ownerId,
          items: orderItems,
          totalAmount,
          allocatedAmount,
          allocationStatus,
          allocationRuleUsed: policy.mode,
          restockRequestIds: [...new Set(restockIds.map(String))],
          status:
            allocationStatus === ORDER_ALLOCATION_STATUS.ON_HOLD
              ? ORDER_STATUS.ON_HOLD
              : ORDER_STATUS.PLACED,
          notes: `Converted from Opportunity: ${opp.title}`,
          shippingAddress: {
            shopName: dealer?.shopName || dealer?.name || '',
            address: dealer?.address || '',
            phone: dealer?.phone || '',
          },
        },
      ],
      { session }
    );

    opp.stage = OPPORTUNITY_STAGE.WON;
    opp.probability = 100;
    opp.closedAt = new Date();
    opp.convertedOrderId = order._id;
    await opp.save({ session });

    await session.commitTransaction();

    const populatedOrder = await Order.findById(order._id)
      .populate('customerId', 'name email shopDetails')
      .populate('dealerId', 'name shopName tier tallyShopCode')
      .populate('salesmanId', 'name email')
      .lean();

    emitOrderEvent(tenantId, 'order:created', { order: populatedOrder });
    for (const p of touchedProducts) {
      emitStockEvent(tenantId, {
        productId: String(p._id),
        sku: p.sku,
        stockQuantity: p.stockQuantity,
        reservedQuantity: p.reservedQuantity,
        availableQuantity: Math.max(0, Number(p.stockQuantity || 0) - Number(p.reservedQuantity || 0)),
      });
    }
    emitBosUpdate(tenantId, { reason: 'opportunity_converted', orderId: String(order._id) });

    res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: `Opportunity converted to Order ${order.orderNumber}`,
      data: { opportunity: opp, order: populatedOrder },
    });
  } catch (error) {
    await session.abortTransaction();
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to convert opportunity',
    });
  } finally {
    session.endSession();
  }
});

/**
 * DELETE /api/opportunities/:id
 */
router.delete('/:id', async (req, res) => {
  try {
    const opp = await Opportunity.findById(req.params.id);
    if (!opp) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Opportunity not found' });
    }
    if (!canAccessTenantDoc(req, opp)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
    }
    await opp.deleteOne();
    res.json({ success: true, message: 'Opportunity deleted' });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
  }
});

export default router;

