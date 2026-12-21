import express from 'express';
import { body } from 'express-validator';
import crypto from 'node:crypto';
import Company from '../models/Company.js';
import User from '../models/User.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import { protect } from '../middleware/auth.js';
import { isSuperAdmin, isAdminOrManager } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { HTTP_STATUS, USER_ROLES, TENANT_MODULE_KEYS } from '../config/constants.js';
import { resolveRequestTenantId } from '../utils/tenantScope.js';
import { getDefaultEnabledModules } from '../services/rbacService.js';

const router = express.Router();

router.use(protect);

function buildTenantSlug(name) {
  const slug = String(name || 'company')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24) || 'company';
  const suffix = crypto.randomBytes(3).toString('hex');
  return `comp_${slug}_${suffix}`;
}

function buildCompanyCode(name) {
  const letters = String(name || 'COMP')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 5) || 'COMP';
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${letters}-${suffix}`;
}

/**
 * GET /api/companies/my
 * Returns the authenticated user's company metadata (or platform badge for super_admin).
 */
router.get('/my', async (req, res) => {
  try {
    if (req.user.role === USER_ROLES.SUPER_ADMIN) {
      const requestedTenant = req.headers['x-tenant-id'];
      const activeCompany = requestedTenant && requestedTenant !== 'all'
        ? await Company.findOne({ tenant_id: requestedTenant }).lean()
        : null;
      return res.json({
        success: true,
        data: {
          isPlatformAdmin: true,
          company: activeCompany || {
            tenant_id: req.user.tenant_id,
            name: 'SETU Platform (All Companies)',
            code: 'PLATFORM',
            isActive: true,
          },
        },
      });
    }

    const tenantId = resolveRequestTenantId(req, { allowAllForSuperAdmin: false });
    if (!tenantId) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'A valid tenant assignment is required.',
      });
    }
    const company = await Company.findOne({ tenant_id: tenantId }).lean();
    return res.json({
      success: true,
      data: {
        isPlatformAdmin: false,
        company: company || {
          tenant_id: tenantId,
          name: 'Company Workspace',
          code: tenantId.toUpperCase(),
          isActive: true,
        },
      },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

/**
 * PUT /api/companies/my/settings
 * Admin/Manager/SuperAdmin: update company operational settings (default GPS check-in radius & stock allocation policy).
 */
router.put('/my/settings', isAdminOrManager, async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    if (!tenantId) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'A valid tenant assignment is required.',
      });
    }
    const company = await Company.findOne({ tenant_id: tenantId });
    if (!company) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'Company workspace not found',
      });
    }

    if (req.body.defaultCheckInRadiusMeters !== undefined) {
      const r = Number(req.body.defaultCheckInRadiusMeters);
      if (!Number.isFinite(r) || r < 10 || r > 50000) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: 'defaultCheckInRadiusMeters must be between 10 and 50000',
        });
      }
      company.defaultCheckInRadiusMeters = Math.round(r);
    }

    if (req.body.allocationPolicy && typeof req.body.allocationPolicy === 'object') {
      const { mode, priorityOrder, allowPartialFulfillment, maxOverdueRatioForPriority } =
        req.body.allocationPolicy;
      if (mode && ['FCFS', 'PRIORITY'].includes(mode)) {
        company.allocationPolicy.mode = mode;
      }
      if (Array.isArray(priorityOrder) && priorityOrder.length > 0) {
        const validKeys = ['dealerTier', 'orderValue', 'outstandingStatus'];
        const filtered = priorityOrder.filter((k) => validKeys.includes(k));
        if (filtered.length > 0) {
          company.allocationPolicy.priorityOrder = filtered;
        }
      }
      if (typeof allowPartialFulfillment === 'boolean') {
        company.allocationPolicy.allowPartialFulfillment = allowPartialFulfillment;
      }
      if (maxOverdueRatioForPriority !== undefined) {
        const ratio = Number(maxOverdueRatioForPriority);
        if (Number.isFinite(ratio) && ratio >= 0 && ratio <= 1) {
          company.allocationPolicy.maxOverdueRatioForPriority = ratio;
        }
      }
    }

    await company.save();
    return res.json({
      success: true,
      message: 'Company settings updated successfully',
      data: { company },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

/**
 * GET /api/companies
 * Super Admin only: list all companies with live per-company stats.
 */
router.get('/', isSuperAdmin, async (req, res) => {
  try {
    const { search, status } = req.query;
    const query = {};
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
        { tenant_id: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }
    if (status === 'active') query.isActive = true;
    if (status === 'inactive') query.isActive = false;

    const companies = await Company.find(query)
      .sort({ createdAt: -1 })
      .populate('createdBy', 'name email')
      .populate('ownerUserId', 'name email role')
      .lean();

    const tenantIds = companies.map((c) => c.tenant_id);

    const [userAgg, orderAgg, productAgg] = await Promise.all([
      User.aggregate([
        { $match: { tenant_id: { $in: tenantIds }, role: { $ne: USER_ROLES.SUPER_ADMIN } } },
        {
          $group: {
            _id: '$tenant_id',
            totalUsers: { $sum: 1 },
            adminCount: { $sum: { $cond: [{ $eq: ['$role', USER_ROLES.ADMIN] }, 1, 0] } },
            managerCount: { $sum: { $cond: [{ $eq: ['$role', USER_ROLES.MANAGER] }, 1, 0] } },
            salesmanCount: { $sum: { $cond: [{ $eq: ['$role', USER_ROLES.SALESMAN] }, 1, 0] } },
            customerCount: { $sum: { $cond: [{ $eq: ['$role', USER_ROLES.CUSTOMER] }, 1, 0] } },
            dealerCount: { $sum: { $cond: [{ $eq: ['$role', USER_ROLES.DEALER] }, 1, 0] } },
          },
        },
      ]),
      Order.aggregate([
        { $match: { tenant_id: { $in: tenantIds } } },
        { $group: { _id: '$tenant_id', totalOrders: { $sum: 1 } } },
      ]),
      Product.aggregate([
        { $match: { tenant_id: { $in: tenantIds } } },
        { $group: { _id: '$tenant_id', totalProducts: { $sum: 1 } } },
      ]),
    ]);

    const userMap = new Map(userAgg.map((r) => [r._id, r]));
    const orderMap = new Map(orderAgg.map((r) => [r._id, r.totalOrders]));
    const productMap = new Map(productAgg.map((r) => [r._id, r.totalProducts]));

    const enriched = companies.map((c) => {
      const u = userMap.get(c.tenant_id) || {};
      return {
        ...c,
        stats: {
          totalUsers: u.totalUsers || 0,
          adminCount: u.adminCount || 0,
          managerCount: u.managerCount || 0,
          salesmanCount: u.salesmanCount || 0,
          customerCount: u.customerCount || 0,
          dealerCount: u.dealerCount || 0,
          totalOrders: orderMap.get(c.tenant_id) || 0,
          totalProducts: productMap.get(c.tenant_id) || 0,
        },
      };
    });

    return res.json({
      success: true,
      data: { companies: enriched },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

/**
 * POST /api/companies
 * Super Admin only: create a company workspace and optionally its initial Admin user.
 */
router.post(
  '/',
  isSuperAdmin,
  [body('name').trim().notEmpty().withMessage('Company name is required')],
  validate,
  async (req, res) => {
    try {
      const {
        name,
        code,
        email = '',
        phone = '',
        address = '',
        gstNumber = '',
        industry = 'Logistics & Distribution',
        adminName,
        adminEmail,
        adminPassword,
      } = req.body;

      // Validate optional initial admin credentials upfront before creating the company
      const wantsAdmin = Boolean(adminEmail || adminName || adminPassword);
      if (wantsAdmin) {
        if (!adminName || !adminEmail || !adminPassword) {
          return res.status(HTTP_STATUS.BAD_REQUEST).json({
            success: false,
            message: 'To create an initial Admin, provide adminName, adminEmail, and adminPassword.',
          });
        }
        if (String(adminPassword).length < 6) {
          return res.status(HTTP_STATUS.BAD_REQUEST).json({
            success: false,
            message: 'Admin password must be at least 6 characters.',
          });
        }
        const existingUser = await User.findOne({ email: String(adminEmail).toLowerCase().trim() });
        if (existingUser) {
          return res.status(HTTP_STATUS.CONFLICT).json({
            success: false,
            message: `User with email "${adminEmail}" already exists.`,
          });
        }
      }

      const tenant_id = buildTenantSlug(name);
      const companyCode = code ? String(code).toUpperCase().trim() : buildCompanyCode(name);

      const dupCode = await Company.findOne({ code: companyCode });
      if (dupCode) {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: `Company code "${companyCode}" already exists.`,
        });
      }

      const company = await Company.create({
        tenant_id,
        name: String(name).trim(),
        code: companyCode,
        email: String(email).toLowerCase().trim(),
        phone: String(phone).trim(),
        address: String(address).trim(),
        gstNumber: String(gstNumber).toUpperCase().trim(),
        industry: String(industry).trim() || 'Logistics & Distribution',
        isActive: true,
        createdBy: req.user._id,
      });

      let initialAdmin = null;
      if (wantsAdmin) {
        initialAdmin = await User.create({
          name: String(adminName).trim(),
          email: String(adminEmail).toLowerCase().trim(),
          password: String(adminPassword),
          role: USER_ROLES.ADMIN,
          tenant_id: company.tenant_id,
          isActive: true,
          createdBy: req.user._id,
        });
      }

      return res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: initialAdmin
          ? `Company "${company.name}" and Admin "${initialAdmin.email}" created successfully`
          : `Company "${company.name}" created successfully`,
        data: {
          company,
          adminUser: initialAdmin ? initialAdmin.toPublicJSON() : null,
        },
      });
    } catch (error) {
      return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: error.message,
      });
    }
  }
);

/**
 * PUT /api/companies/:id/modules
 * Platform Super Admin: activate/deactivate modules & configure tenant-level policies.
 */
router.put('/:id/modules', isSuperAdmin, async (req, res) => {
  try {
    const company = await Company.findById(req.params.id);
    if (!company) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Company not found' });
    }

    const { enabledModules, tenantPolicies } = req.body;
    if (enabledModules && typeof enabledModules === 'object') {
      const current = { ...getDefaultEnabledModules(), ...(company.enabledModules || {}) };
      for (const key of TENANT_MODULE_KEYS) {
        if (typeof enabledModules[key] === 'boolean') {
          current[key] = enabledModules[key];
        }
      }
      company.enabledModules = current;
      company.markModified('enabledModules');
    }

    if (tenantPolicies && typeof tenantPolicies === 'object') {
      const nextPolicies = { ...(company.tenantPolicies || {}) };
      if (tenantPolicies.maxUsers !== undefined) {
        const parsedMax = Number(tenantPolicies.maxUsers);
        if (!Number.isFinite(parsedMax) || parsedMax < 1 || parsedMax > 100000) {
          return res.status(HTTP_STATUS.BAD_REQUEST).json({
            success: false,
            message: 'maxUsers must be between 1 and 100000',
          });
        }
        nextPolicies.maxUsers = Math.round(parsedMax);
      }
      if (typeof tenantPolicies.allowAuthorityDelegation === 'boolean') {
        nextPolicies.allowAuthorityDelegation = tenantPolicies.allowAuthorityDelegation;
      }
      if (typeof tenantPolicies.requireMappingApproval === 'boolean') {
        nextPolicies.requireMappingApproval = tenantPolicies.requireMappingApproval;
      }
      if (typeof tenantPolicies.enforceDepartmentIsolation === 'boolean') {
        nextPolicies.enforceDepartmentIsolation = tenantPolicies.enforceDepartmentIsolation;
      }
      company.tenantPolicies = nextPolicies;
    }

    await company.save();
    return res.json({
      success: true,
      message: `Updated modules & policies for "${company.name}"`,
      data: {
        company,
        enabledModules: company.enabledModules,
        tenantPolicies: company.tenantPolicies,
      },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

/**
 * POST /api/companies/:id/appoint-owner
 * Platform Super Admin: appoint or create the Tenant Owner for a company workspace.
 */
router.post('/:id/appoint-owner', isSuperAdmin, async (req, res) => {
  try {
    const company = await Company.findById(req.params.id);
    if (!company) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Company not found' });
    }

    const { userId, name, email, password } = req.body;
    let owner = null;

    if (userId) {
      owner = await User.findOne({ _id: userId, tenant_id: company.tenant_id });
      if (!owner) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({
          success: false,
          message: 'Selected user does not belong to this company workspace',
        });
      }
      owner.role = USER_ROLES.TENANT_OWNER;
      await owner.save();
    } else {
      if (!name || !email || !password) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: 'Provide either an existing userId or name, email, and password to create a Tenant Owner.',
        });
      }
      if (String(password).length < 6) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: 'Password must be at least 6 characters.',
        });
      }
      const normalizedEmail = String(email).toLowerCase().trim();
      const existing = await User.findOne({ email: normalizedEmail });
      if (existing) {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: `User with email "${normalizedEmail}" already exists.`,
        });
      }
      owner = await User.create({
        name: String(name).trim(),
        email: normalizedEmail,
        password: String(password),
        role: USER_ROLES.TENANT_OWNER,
        tenant_id: company.tenant_id,
        jobTitle: 'Tenant Owner / Super Admin',
        isActive: true,
        createdBy: req.user._id,
      });
    }

    company.ownerUserId = owner._id;
    await company.save();

    return res.json({
      success: true,
      message: `${owner.name} appointed as Tenant Owner for "${company.name}"`,
      data: {
        company,
        owner: owner.toPublicJSON(),
      },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

/**
 * PUT /api/companies/:id
 * Super Admin only: update company profile or active status.
 */
router.put('/:id', isSuperAdmin, async (req, res) => {
  try {
    const { name, email, phone, address, gstNumber, industry, isActive } = req.body;
    const company = await Company.findById(req.params.id);

    if (!company) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'Company not found',
      });
    }

    if (name !== undefined && String(name).trim()) company.name = String(name).trim();
    if (email !== undefined) company.email = String(email).toLowerCase().trim();
    if (phone !== undefined) company.phone = String(phone).trim();
    if (address !== undefined) company.address = String(address).trim();
    if (gstNumber !== undefined) company.gstNumber = String(gstNumber).toUpperCase().trim();
    if (industry !== undefined) company.industry = String(industry).trim();
    if (typeof isActive === 'boolean') company.isActive = isActive;

    await company.save();

    return res.json({
      success: true,
      message: 'Company updated successfully',
      data: { company },
    });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

/**
 * DELETE /api/companies/:id
 * Super Admin only: delete company if it has zero users (safety guard).
 */
router.delete('/:id', isSuperAdmin, async (req, res) => {
  try {
    const company = await Company.findById(req.params.id);
    if (!company) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'Company not found',
      });
    }

    const userCount = await User.countDocuments({ tenant_id: company.tenant_id });
    if (userCount > 0) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: `Cannot delete "${company.name}" because ${userCount} user(s) belong to it. Deactivate the company or remove its users first.`,
      });
    }

    await company.deleteOne();
    return res.json({
      success: true,
      message: `Company "${company.name}" deleted successfully`,
    });
  } catch (error) {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

export default router;

