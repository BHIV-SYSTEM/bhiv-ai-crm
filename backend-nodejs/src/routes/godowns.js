import express from 'express';
import { body } from 'express-validator';
import Godown from '../models/Godown.js';
import Product from '../models/Product.js';
import InventoryLog from '../models/InventoryLog.js';
import { protect } from '../middleware/auth.js';
import { isAdminOrManager, denyCustomer, requireModule } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { HTTP_STATUS, INVENTORY_CHANGE_TYPE } from '../config/constants.js';
import { resolveRequestTenantId, tenantFilter, canAccessTenantDoc } from '../utils/tenantScope.js';
import { emitStockEvent, emitBosUpdate } from '../services/realtimeService.js';

const router = express.Router();
router.use(protect, requireModule('logistics'));

/**
 * GET /api/godowns
 * List all godowns for the current company along with total units & valuation in each.
 */
router.get('/', denyCustomer, async (req, res) => {
  try {
    const query = { ...tenantFilter(req, { allowAllForSuperAdmin: true }) };
    const [godowns, products] = await Promise.all([
      Godown.find(query).sort({ isDefault: -1, name: 1 }).lean(),
      Product.find(query).select('name sku stockQuantity reservedQuantity costPrice sellingPrice godownStocks').lean(),
    ]);

    const summaryByGodown = new Map();
    for (const g of godowns) {
      summaryByGodown.set(String(g._id), {
        skuCount: 0,
        totalQuantity: 0,
        reservedQuantity: 0,
        availableQuantity: 0,
        stockValueCost: 0,
        stockValueSelling: 0,
      });
    }

    let unassignedUnits = 0;
    for (const p of products) {
      const gStocks = Array.isArray(p.godownStocks) ? p.godownStocks : [];
      if (gStocks.length === 0) {
        unassignedUnits += Number(p.stockQuantity || 0);
        continue;
      }
      for (const entry of gStocks) {
        const key = String(entry.godownId);
        if (!summaryByGodown.has(key)) continue;
        const agg = summaryByGodown.get(key);
        const qty = Number(entry.quantity || 0);
        const resQty = Number(entry.reservedQuantity || 0);
        agg.skuCount += 1;
        agg.totalQuantity += qty;
        agg.reservedQuantity += resQty;
        agg.availableQuantity += Math.max(0, qty - resQty);
        agg.stockValueCost += qty * Number(p.costPrice || 0);
        agg.stockValueSelling += qty * Number(p.sellingPrice || 0);
      }
    }

    const enriched = godowns.map((g) => ({
      ...g,
      stats: summaryByGodown.get(String(g._id)),
    }));

    res.json({
      success: true,
      data: {
        godowns: enriched,
        unassignedUnits,
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to load godowns',
    });
  }
});

/**
 * POST /api/godowns
 * Create a new godown for the company.
 */
router.post(
  '/',
  isAdminOrManager,
  [
    body('name').trim().notEmpty().withMessage('Godown name is required'),
    body('code').trim().notEmpty().withMessage('Godown code is required'),
  ],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      if (!tenantId) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'A valid tenant assignment is required',
        });
      }
      const { name, code, address, city, state, managerName, phone, isDefault } = req.body;

      if (isDefault) {
        await Godown.updateMany({ tenant_id: tenantId }, { $set: { isDefault: false } });
      }

      const godown = await Godown.create({
        tenant_id: tenantId,
        name: name.trim(),
        code: code.trim().toUpperCase(),
        address: address || '',
        city: city || '',
        state: state || '',
        managerName: managerName || '',
        phone: phone || '',
        isDefault: Boolean(isDefault),
        createdBy: req.user._id,
      });

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Godown created successfully',
        data: { godown },
      });
    } catch (error) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: error.code === 11000 ? 'A godown with that code already exists' : error.message,
      });
    }
  }
);

/**
 * POST /api/godowns/stock
 * Set or adjust a product's stock inside a specific godown (keeps aggregate Product.stockQuantity synced).
 */
router.post(
  '/stock',
  isAdminOrManager,
  [
    body('productId').notEmpty().withMessage('productId is required'),
    body('godownId').notEmpty().withMessage('godownId is required'),
    body('quantity').isInt({ min: 0 }).withMessage('quantity must be >= 0'),
  ],
  validate,
  async (req, res) => {
    try {
      const { productId, godownId, quantity, mode = 'SET', notes = '' } = req.body;
      const [product, godown] = await Promise.all([
        Product.findById(productId),
        Godown.findById(godownId),
      ]);

      if (!product) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Product not found' });
      }
      if (!godown) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Godown not found' });
      }
      if (!canAccessTenantDoc(req, product) || !canAccessTenantDoc(req, godown)) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
      }
      if (product.tenant_id !== godown.tenant_id) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'Product and godown must belong to the same company',
        });
      }

      const prevTotal = Number(product.stockQuantity || 0);
      const qtyNum = Number(quantity);

      // If product had legacy flat stock without godown breakdown, assign legacy remainder to default godown or current godown
      if (!Array.isArray(product.godownStocks)) {
        product.godownStocks = [];
      }
      if (product.godownStocks.length === 0 && prevTotal > 0 && mode === 'ADD') {
        product.godownStocks.push({
          godownId: godown._id,
          godownName: godown.name,
          godownCode: godown.code,
          quantity: prevTotal,
          reservedQuantity: Number(product.reservedQuantity || 0),
        });
      }

      const idx = product.godownStocks.findIndex((g) => String(g.godownId) === String(godown._id));
      if (idx === -1) {
        product.godownStocks.push({
          godownId: godown._id,
          godownName: godown.name,
          godownCode: godown.code,
          quantity: qtyNum,
          reservedQuantity: 0,
        });
      } else {
        const currentGodownQty = Number(product.godownStocks[idx].quantity || 0);
        const nextGodownQty = mode === 'ADD' ? currentGodownQty + qtyNum : qtyNum;
        if (nextGodownQty < Number(product.godownStocks[idx].reservedQuantity || 0)) {
          return res.status(HTTP_STATUS.BAD_REQUEST).json({
            success: false,
            message: `Cannot set godown stock below reserved quantity (${product.godownStocks[idx].reservedQuantity})`,
          });
        }
        product.godownStocks[idx].quantity = nextGodownQty;
        product.godownStocks[idx].godownName = godown.name;
        product.godownStocks[idx].godownCode = godown.code;
      }

      product.markModified('godownStocks');
      await product.save();

      await InventoryLog.create({
        tenant_id: product.tenant_id,
        productId: product._id,
        changeType: INVENTORY_CHANGE_TYPE.MANUAL,
        quantityChanged: product.stockQuantity - prevTotal,
        previousStock: prevTotal,
        newStock: product.stockQuantity,
        godownId: godown._id,
        godownName: godown.name,
        allocationAction: mode === 'ADD' ? 'RESTOCK' : 'NONE',
        performedBy: req.user._id,
        notes: notes || `Godown stock updated in ${godown.name} (${godown.code})`,
      });

      emitStockEvent(product.tenant_id, {
        productId: String(product._id),
        sku: product.sku,
        stockQuantity: product.stockQuantity,
        reservedQuantity: product.reservedQuantity,
        availableQuantity: product.availableQuantity,
      });
      emitBosUpdate(product.tenant_id, { reason: 'godown_stock_updated' });

      res.json({
        success: true,
        message: `Updated ${product.name} stock in ${godown.name}`,
        data: { product },
      });
    } catch (error) {
      res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: error.message || 'Failed to update godown stock',
      });
    }
  }
);

export default router;

