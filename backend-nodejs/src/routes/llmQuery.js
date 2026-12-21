import express from 'express';
import { protect } from '../middleware/auth.js';
import { denyPortalRoles } from '../middleware/authorize.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import { tenantFilter, resolveRequestTenantId } from '../utils/tenantScope.js';

const router = express.Router();

// All routes require authentication
router.use(protect);
// Staff-only: the query engine reads company-wide CRM data
router.use(denyPortalRoles);

const SENSITIVE_CONTEXT_KEYS = new Set([
  'password',
  'token',
  'jwt',
  'secret',
  'apikey',
  'api_key',
  'authorization',
  'email',
  'phone',
  'gstnumber',
  'gstin',
  'address',
  'tenant_id',
  'tenantid',
]);

const sanitizeExternalContext = (ctx) => {
  if (!ctx || typeof ctx !== 'object' || Array.isArray(ctx)) return {};
  const clean = {};
  for (const [k, v] of Object.entries(ctx)) {
    if (SENSITIVE_CONTEXT_KEYS.has(String(k).toLowerCase())) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      clean[k] = v;
    }
  }
  return clean;
};

const resolveSecureUniguruUrl = () => {
  const raw = (process.env.UNIGURU_SERVICE_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const allowInsecure =
      process.env.NODE_ENV !== 'production' && process.env.ALLOW_INSECURE_AI_HTTP === 'true';
    if (parsed.protocol !== 'https:' && !allowInsecure) {
      return null;
    }
    return raw;
  } catch {
    return null;
  }
};

// @route   POST /api/llm-query
// @desc    Process a natural language query about the CRM data
// @access  Private
router.post('/', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req, { allowAllForSuperAdmin: false });
    if (!tenantId) {
      return res.status(403).json({
        success: false,
        message: 'A valid tenant assignment is required'
      });
    }
    const tFilter = tenantFilter(req, { allowAllForSuperAdmin: false });

    const { query, context = {} } = req.body;

    if (!query) {
      return res.status(400).json({
        success: false,
        message: 'Query is required'
      });
    }

    const queryLower = String(query).toLowerCase();
    let response = {};

    const isAnalyticalQuery = /^(how|why|what strategies|explain|optimize|recommend|suggest|ways to)/i.test(queryLower) || queryLower.includes('optimize') || queryLower.includes('strategy');

    // Simple database count queries (strictly tenant-scoped; never expose global counts)
    if (!isAnalyticalQuery && (queryLower.includes('how many product') || queryLower.includes('inventory summary') || queryLower.includes('stock alert'))) {
      const totalProducts = await Product.countDocuments(tFilter);
      const lowStockProducts = await Product.countDocuments({
        ...tFilter,
        $expr: { $lte: ['$stockQuantity', { $ifNull: ['$minThreshold', 10] }] }
      });
      const activeProducts = await Product.countDocuments({ ...tFilter, isActive: true });

      response = {
        answer: `You have ${totalProducts} products in inventory. ${activeProducts} are active and ${lowStockProducts} are low on stock.`,
        data: { totalProducts, activeProducts, lowStockProducts },
        type: 'inventory_summary'
      };
    } else if (!isAnalyticalQuery && (queryLower.includes('pending order') || queryLower.includes('show order') || queryLower.includes('order summary'))) {
      const totalOrders = await Order.countDocuments(tFilter);
      const pendingOrders = await Order.countDocuments({ ...tFilter, status: { $in: ['PLACED', 'ON_HOLD', 'pending'] } });
      const completedOrders = await Order.countDocuments({ ...tFilter, status: { $in: ['DELIVERED', 'completed', 'delivered'] } });

      response = {
        answer: `You have ${totalOrders} total orders. ${pendingOrders} are pending and ${completedOrders} are completed/delivered.`,
        data: { totalOrders, pendingOrders, completedOrders },
        type: 'order_summary'
      };
    } else if (queryLower.includes('help') && !isAnalyticalQuery) {
      response = {
        answer: 'I can help you with:\n- Product and inventory queries (e.g., "How many products do I have?")\n- Order information (e.g., "Show me pending orders")\n- AI reasoning and optimization advice\n\nTry asking me about your products, orders, or strategy advice!',
        type: 'help'
      };
    } else {
      // Generic query - Dispatch to UniGuru AI Reasoning Service over HTTPS with tenant-scoped auth
      try {
        const uniguruUrl = resolveSecureUniguruUrl();
        const apiToken = (process.env.UNIGURU_API_TOKEN || '').trim();
        const callerName = process.env.UNIGURU_CALLER_NAME || 'bhiv-setu';

        if (!uniguruUrl || !apiToken) {
          throw new Error('UniGuru HTTPS endpoint or API token is not configured');
        }

        const headers = {
          'Content-Type': 'application/json',
          'X-Caller-Name': callerName,
          'X-Tenant-Id': tenantId,
          Authorization: `Bearer ${apiToken}`,
          'X-Service-Token': apiToken,
        };

        const uniguruRes = await fetch(`${uniguruUrl}/ask`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            query,
            context: {
              ...sanitizeExternalContext(context),
              caller: callerName,
              domain: 'CRM & Inventory',
              tenant_id: tenantId,
            }
          })
        });

        if (uniguruRes.ok) {
          const resultData = await uniguruRes.json();
          response = {
            answer: resultData.answer || 'Query answered by UniGuru',
            data: resultData,
            type: 'uniguru_ai'
          };
        } else {
          throw new Error(`UniGuru returned status ${uniguruRes.status}`);
        }
      } catch {
        const totalProducts = await Product.countDocuments(tFilter);
        const totalOrders = await Order.countDocuments(tFilter);

        response = {
          answer: `Here's a quick overview: You have ${totalProducts} products and ${totalOrders} orders in your company workspace. Try asking more specific questions about your inventory or orders!`,
          data: { totalProducts, totalOrders },
          type: 'general_summary'
        };
      }
    }

    res.json({
      success: true,
      data: {
        query,
        ...response,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('LLM Query error:', error.message);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to process query'
    });
  }
});

// @route   GET /api/llm-query/examples  
// @desc    Get example queries
// @access  Private
router.get('/examples', async (req, res) => {
  try {
    res.json({
      success: true,
      data: {
        examples: [
          'How many products do I have?',
          'Show me pending orders',
          'Which products are low on stock?',
          'Give me an inventory summary',
          'What are my recent sales?',
          'How many active products are there?'
        ]
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
