import express from 'express';
import crypto from 'node:crypto';
import { body } from 'express-validator';
import ControlTask from '../models/ControlTask.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { isAdmin, requireCapability } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { HTTP_STATUS, USER_ROLES } from '../config/constants.js';
import { resolveRequestTenantId } from '../utils/tenantScope.js';
import {
  buildBiqosConsolidatedFeed,
  buildCxoBriefing,
  CXO_PERSONAS,
  pushBiqosFeedToRemote,
} from '../services/cxoBiqosService.js';

const router = express.Router();

const timingSafeStringEqual = (provided, expected) => {
  const a = Buffer.from(String(provided || ''), 'utf8');
  const b = Buffer.from(String(expected || ''), 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
};

/**
 * Allows either authenticated staff JWT (checked against cxo_suite capability)
 * OR machine-to-machine BHIV integration API key (X-SETU-API-Key).
 */
const cxoOrMachineAuth = (capabilityAction = 'view') => {
  return (req, res, next) => {
    const integrationKey =
      process.env.SETU_INTEGRATION_API_KEY ||
      (process.env.NODE_ENV !== 'production' ? 'dev-setu-integration-key-2026' : undefined);

    if (integrationKey && timingSafeStringEqual(req.get('X-SETU-API-Key'), integrationKey)) {
      const requestedTenant = req.get('x-tenant-id') || req.query.tenant_id || '';
      const cleanTenant = typeof requestedTenant === 'string' ? requestedTenant.trim() : '';
      if (!cleanTenant || cleanTenant.toLowerCase() === 'all') {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'X-Tenant-Id header or tenant_id query parameter is required for machine access.',
        });
      }
      req.isMachineCaller = true;
      req.user = {
        _id: null,
        role: USER_ROLES.SUPER_ADMIN,
        tenant_id: cleanTenant,
      };
      return next();
    }

    return protect(req, res, (err) => {
      if (err) return next(err);
      return requireCapability('cxo_suite', capabilityAction)(req, res, next);
    });
  };
};

/**
 * GET /api/cxo/personas
 */
router.get('/cxo/personas', protect, requireCapability('cxo_suite', 'view'), (_req, res) => {
  res.json({
    success: true,
    data: { personas: Object.values(CXO_PERSONAS) },
  });
});

/**
 * GET /api/cxo/briefing?persona=CEO|CFO|CHRO|COO|CTO|CMO|CLO|CISO|PMC
 */
router.get('/cxo/briefing', cxoOrMachineAuth('view'), async (req, res) => {
  try {
    const tenantId = req.isMachineCaller
      ? req.user.tenant_id
      : resolveRequestTenantId(req);
    const persona = req.query.persona || 'CEO';
    const briefing = await buildCxoBriefing({
      tenantId,
      persona,
      company: req.company || null,
    });

    if (!briefing) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: `Unknown CXO persona '${persona}'.`,
      });
    }

    return res.json({ success: true, data: briefing });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to build CXO briefing',
    });
  }
});

/**
 * POST /api/cxo/actions/dispatch
 * Executive dispatches a governed cross-department action item into Control Centre.
 */
router.post(
  '/cxo/actions/dispatch',
  protect,
  isAdmin,
  requireCapability('cxo_suite', 'assign'),
  [
    body('persona').trim().notEmpty().withMessage('CXO persona is required'),
    body('title').trim().notEmpty().withMessage('Action title is required'),
  ],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      if (!tenantId) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'A valid tenant assignment is required.',
        });
      }
      const { persona, title, description = '', assignedTo = null, departmentId = null, priority = 'HIGH' } = req.body;

      let assigneeId = assignedTo;
      if (assigneeId) {
        const ownedAssignee = await User.findOne({ _id: assigneeId, tenant_id: tenantId }).select('_id').lean();
        if (!ownedAssignee) {
          return res.status(HTTP_STATUS.NOT_FOUND).json({
            success: false,
            message: 'Assigned user not found in this company.',
          });
        }
      } else {
        const fallbackUser = await User.findOne({
          tenant_id: tenantId,
          isActive: true,
          role: { $in: [USER_ROLES.DEPT_MANAGER, USER_ROLES.MANAGER, USER_ROLES.ADMIN, USER_ROLES.TENANT_OWNER] },
        })
          .select('_id')
          .lean();
        assigneeId = fallbackUser?._id || req.user._id;
      }

      const task = await ControlTask.create({
        tenant_id: tenantId,
        departmentId: departmentId || null,
        assignedTo: assigneeId,
        assignedBy: req.user._id,
        title: `[${String(persona).toUpperCase()}] ${title.trim()}`,
        description: String(description || '').trim(),
        priority: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(priority) ? priority : 'HIGH',
        status: 'PENDING',
        dependencies: [`CXO Directive (${String(persona).toUpperCase()})`],
      });

      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: `Executive action dispatched from ${persona} lens`,
        data: { task },
      });
    } catch (error) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: error.message || 'Failed to dispatch executive action',
      });
    }
  }
);

/**
 * GET /api/biqos/feed
 * Consolidated BIQOS business intelligence feed (JWT or X-SETU-API-Key).
 */
router.get('/biqos/feed', cxoOrMachineAuth('view'), async (req, res) => {
  try {
    const tenantId = req.isMachineCaller
      ? req.user.tenant_id
      : resolveRequestTenantId(req);
    const feed = await buildBiqosConsolidatedFeed({
      tenantId,
      company: req.company || null,
    });

    return res.json({ success: true, data: feed });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to build BIQOS feed',
    });
  }
});

/**
 * POST /api/biqos/push
 * Push consolidated BIQOS feed to configured BIQOS_INGEST_URL (or honestly report NOT_CONFIGURED).
 */
router.post(
  '/biqos/push',
  protect,
  requireCapability('cxo_suite', 'export'),
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const feed = await buildBiqosConsolidatedFeed({
        tenantId,
        company: req.company || null,
      });
      const pushResult = await pushBiqosFeedToRemote({ feed });

      return res.json({
        success: true,
        data: {
          pushResult,
          feed,
        },
      });
    } catch (error) {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: error.message || 'Failed to push BIQOS feed',
      });
    }
  }
);

export default router;

