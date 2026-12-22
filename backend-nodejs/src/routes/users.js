import express from 'express';
import { body } from 'express-validator';
import User from '../models/User.js';
import Company from '../models/Company.js';
import { protect } from '../middleware/auth.js';
import { isAdmin } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { HTTP_STATUS, USER_ROLES } from '../config/constants.js';
import { isSuperAdminUser, resolveRequestTenantId } from '../utils/tenantScope.js';
import { canManageRole, getRoleRank } from '../services/rbacService.js';

const router = express.Router();

function parseAssignedAreas(raw) {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const cleaned = String(item || '').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

function parseTerritoryLocation(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const label = typeof raw.label === 'string' ? raw.label.trim() : '';
  const lat = raw.lat !== undefined && raw.lat !== '' && raw.lat !== null ? Number(raw.lat) : undefined;
  const lng = raw.lng !== undefined && raw.lng !== '' && raw.lng !== null ? Number(raw.lng) : undefined;
  const radiusKm =
    raw.radiusKm !== undefined && raw.radiusKm !== '' && raw.radiusKm !== null
      ? Math.max(0.5, Math.min(200, Number(raw.radiusKm) || 5))
      : 5;

  const out = { label, radiusKm };
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    out.lat = lat;
    out.lng = lng;
  }
  return out;
}

// All routes require authentication and Admin / Super Admin role
router.use(protect);

// @route   GET /api/users/stats/summary
// @desc    Get user statistics (company-scoped for Admin, filterable for Super Admin)
// @access  Private/Admin
router.get('/stats/summary', isAdmin, async (req, res) => {
  try {
    const isSuper = isSuperAdminUser(req.user);
    const scopedTenant = resolveRequestTenantId(req, { allowAllForSuperAdmin: true });

    const baseQuery = {};
    if (!isSuper) {
      if (!scopedTenant) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'A valid tenant assignment is required.',
        });
      }
      baseQuery.tenant_id = scopedTenant;
      baseQuery.role = { $ne: USER_ROLES.SUPER_ADMIN };
    } else if (scopedTenant) {
      baseQuery.tenant_id = scopedTenant;
    }

    const [
      totalUsers,
      activeUsers,
      superAdminCount,
      adminCount,
      managerCount,
      salesmanCount,
      sellerCount,
      customerCount,
      dealerCount,
      fieldAgentCount,
    ] = await Promise.all([
      User.countDocuments(baseQuery),
      User.countDocuments({ ...baseQuery, isActive: true }),
      isSuper ? User.countDocuments({ ...baseQuery, role: USER_ROLES.SUPER_ADMIN }) : Promise.resolve(0),
      User.countDocuments({ ...baseQuery, role: USER_ROLES.ADMIN }),
      User.countDocuments({ ...baseQuery, role: USER_ROLES.MANAGER }),
      User.countDocuments({ ...baseQuery, role: USER_ROLES.SALESMAN }),
      User.countDocuments({ ...baseQuery, role: USER_ROLES.SELLER }),
      User.countDocuments({ ...baseQuery, role: USER_ROLES.CUSTOMER }),
      User.countDocuments({ ...baseQuery, role: USER_ROLES.DEALER }),
      User.countDocuments({ ...baseQuery, role: USER_ROLES.FIELD_AGENT }),
    ]);

    res.json({
      success: true,
      data: {
        totalUsers,
        activeUsers,
        inactiveUsers: totalUsers - activeUsers,
        byRole: {
          ...(isSuper ? { super_admin: superAdminCount } : {}),
          admin: adminCount,
          manager: managerCount,
          salesman: salesmanCount,
          seller: sellerCount,
          customer: customerCount,
          dealer: dealerCount,
          field_agent: fieldAgentCount,
        },
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

// @route   GET /api/users
// @desc    Get users (strictly company-scoped for Admin; filterable by tenant_id for Super Admin)
// @access  Private/Admin
router.get('/', isAdmin, async (req, res) => {
  try {
    const { role, search, page = 1, limit = 50 } = req.query;
    const isSuper = isSuperAdminUser(req.user);
    const scopedTenant = resolveRequestTenantId(req, { allowAllForSuperAdmin: true });

    const query = {};

    if (!isSuper) {
      if (!scopedTenant) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'A valid tenant assignment is required.',
        });
      }
      query.tenant_id = scopedTenant;
      // Regular company Admin can NEVER view super_admin accounts
      query.role = { $ne: USER_ROLES.SUPER_ADMIN };
    } else if (scopedTenant) {
      query.tenant_id = scopedTenant;
    }

    if (role) {
      if (!isSuper && role === USER_ROLES.SUPER_ADMIN) {
        return res.json({
          success: true,
          data: {
            users: [],
            pagination: { page: 1, limit: parseInt(limit), total: 0, pages: 0 },
          },
        });
      }
      query.role = role;
    }

    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }

    const [users, total, companies] = await Promise.all([
      User.find(query)
        .select('-password')
        .sort({ createdAt: -1 })
        .limit(parseInt(limit))
        .skip((parseInt(page) - 1) * parseInt(limit))
        .populate('createdBy', 'name email')
        .populate('departmentId', 'name code')
        .populate('teamId', 'name code')
        .populate('reportsTo', 'name email role')
        .lean(),
      User.countDocuments(query),
      Company.find({}).select('tenant_id name code').lean(),
    ]);

    const companyMap = new Map(companies.map((c) => [c.tenant_id, c]));
    const enrichedUsers = users.map((u) => {
      const comp = companyMap.get(u.tenant_id);
      return {
        ...u,
        companyName:
          u.role === USER_ROLES.SUPER_ADMIN
            ? 'Platform Super Admin'
            : comp?.name || u.tenant_id || 'Unassigned',
        companyCode: comp?.code || '',
      };
    });

    res.json({
      success: true,
      data: {
        users: enrichedUsers,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit)),
        },
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

// @route   POST /api/users
// @desc    Create new user (Admin creates within own company & cannot create super_admin; Super Admin creates across any company)
// @access  Private/Admin
router.post(
  '/',
  isAdmin,
  [
    body('email').isEmail().withMessage('Please provide a valid email'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
    body('name').notEmpty().withMessage('Name is required'),
    body('role').isIn(Object.values(USER_ROLES)).withMessage('Invalid role'),
  ],
  validate,
  async (req, res) => {
    try {
      const {
        email,
        password,
        name,
        role,
        shopDetails,
        assignedAreas,
        territoryLocation,
        departmentId,
        teamId,
        reportsTo,
        jobTitle,
        tenant_id: requestedTenant,
      } = req.body;
      const isSuper = isSuperAdminUser(req.user);

      // Guard: regular company Admin can NEVER create a super_admin
      if (!isSuper && role === USER_ROLES.SUPER_ADMIN) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'Only a Super Admin can create Super Admin accounts.',
        });
      }

      // Guard: actor cannot create equal or higher authority rank (except Platform Super Admin)
      if (!isSuper && !canManageRole({ actorRole: req.user.role, targetRole: role })) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: `Insufficient authority rank to assign role "${role}".`,
        });
      }

      const normalizedEmail = String(email).toLowerCase().trim();
      const existingUser = await User.findOne({ email: normalizedEmail });
      if (existingUser) {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: 'User with this email already exists',
        });
      }

      let assignedTenant;
      if (isSuper) {
        if (role === USER_ROLES.SUPER_ADMIN) {
          assignedTenant = 'platform_superadmin';
        } else {
          assignedTenant =
            (typeof requestedTenant === 'string' && requestedTenant.trim()) ||
            (typeof req.headers['x-tenant-id'] === 'string' && req.headers['x-tenant-id'] !== 'all'
              ? req.headers['x-tenant-id'].trim()
              : '');

          if (!assignedTenant) {
            return res.status(HTTP_STATUS.BAD_REQUEST).json({
              success: false,
              message: 'tenant_id is required when creating a non-super-admin user.',
            });
          }

          const companyExists = await Company.findOne({ tenant_id: assignedTenant }).lean();
          if (!companyExists) {
            return res.status(HTTP_STATUS.BAD_REQUEST).json({
              success: false,
              message: `Company workspace "${assignedTenant}" not found. Create or select a valid company first.`,
            });
          }
        }
      } else {
        // Admin is strictly locked to their own company tenant_id
        assignedTenant = resolveRequestTenantId(req, { allowAllForSuperAdmin: false });
        if (!assignedTenant) {
          return res.status(HTTP_STATUS.FORBIDDEN).json({
            success: false,
            message: 'A valid tenant assignment is required.',
          });
        }
      }

      if (assignedTenant && role !== USER_ROLES.SUPER_ADMIN) {
        const companyDoc = await Company.findOne({ tenant_id: assignedTenant }).select('tenantPolicies name').lean();
        const maxUsers = Number(companyDoc?.tenantPolicies?.maxUsers || 500);
        const currentCount = await User.countDocuments({ tenant_id: assignedTenant, role: { $ne: USER_ROLES.SUPER_ADMIN } });
        if (currentCount >= maxUsers) {
          return res.status(HTTP_STATUS.BAD_REQUEST).json({
            success: false,
            message: `Tenant user limit (${maxUsers}) reached for ${companyDoc?.name || assignedTenant}.`,
          });
        }
      }

      const parsedTerritory = parseTerritoryLocation(territoryLocation);
      const user = await User.create({
        name: String(name).trim(),
        email: normalizedEmail,
        password,
        role,
        tenant_id: assignedTenant,
        shopDetails,
        ...(departmentId ? { departmentId } : {}),
        ...(teamId ? { teamId } : {}),
        ...(reportsTo ? { reportsTo } : {}),
        ...(jobTitle !== undefined ? { jobTitle: String(jobTitle || '').trim() } : {}),
        ...(assignedAreas !== undefined ? { assignedAreas: parseAssignedAreas(assignedAreas) } : {}),
        ...(parsedTerritory ? { territoryLocation: parsedTerritory } : {}),
        createdBy: req.user._id,
      });

      const comp = await Company.findOne({ tenant_id: assignedTenant }).select('name code').lean();
      const publicUser = user.toPublicJSON();
      publicUser.companyName =
        role === USER_ROLES.SUPER_ADMIN ? 'Platform Super Admin' : comp?.name || assignedTenant;

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'User created successfully',
        data: { user: publicUser },
      });
    } catch (error) {
      res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
        success: false,
        message: error.message,
      });
    }
  }
);

// @route   GET /api/users/:id
// @desc    Get user by ID
// @access  Private/Admin
router.get('/:id', isAdmin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-password')
      .populate('createdBy', 'name email');

    if (!user) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'User not found',
      });
    }

    if (!isSuperAdminUser(req.user)) {
      const callerTenant = resolveRequestTenantId(req, { allowAllForSuperAdmin: false });
      if (
        !callerTenant ||
        user.role === USER_ROLES.SUPER_ADMIN ||
        user.tenant_id !== callerTenant
      ) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'Not authorized to access users outside your company',
        });
      }
    }

    res.json({
      success: true,
      data: { user },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

// @route   PUT /api/users/:id
// @desc    Update user
// @access  Private/Admin
router.put('/:id', isAdmin, async (req, res) => {
  try {
    const {
      name,
      email,
      role,
      shopDetails,
      assignedAreas,
      territoryLocation,
      departmentId,
      teamId,
      reportsTo,
      jobTitle,
      isActive,
      password,
      tenant_id,
    } = req.body;
    const isSuper = isSuperAdminUser(req.user);

    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'User not found',
      });
    }

    if (!isSuper) {
      const callerTenant = resolveRequestTenantId(req, { allowAllForSuperAdmin: false });
      if (
        !callerTenant ||
        user.role === USER_ROLES.SUPER_ADMIN ||
        user.tenant_id !== callerTenant
      ) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'Not authorized to modify this user',
        });
      }
      if (role === USER_ROLES.SUPER_ADMIN) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'Only a Super Admin can assign the Super Admin role',
        });
      }
      if (
        String(user._id) !== String(req.user._id) &&
        getRoleRank(user.role) >= getRoleRank(req.user.role)
      ) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'Cannot modify a user with equal or higher authority rank.',
        });
      }
      if (role && role !== user.role && !canManageRole({ actorRole: req.user.role, targetRole: role })) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: `Insufficient authority rank to assign role "${role}".`,
        });
      }
    }

    if (password !== undefined && password !== '') {
      if (String(password).length < 6) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: 'Password must be at least 6 characters',
        });
      }
      user.password = String(password);
    }

    if (name) user.name = name;
    if (email) user.email = String(email).toLowerCase().trim();
    if (role) user.role = role;
    if (shopDetails) user.shopDetails = shopDetails;
    if (departmentId !== undefined) user.departmentId = departmentId || null;
    if (teamId !== undefined) user.teamId = teamId || null;
    if (reportsTo !== undefined) user.reportsTo = reportsTo || null;
    if (jobTitle !== undefined) user.jobTitle = String(jobTitle || '').trim();
    if (assignedAreas !== undefined) user.assignedAreas = parseAssignedAreas(assignedAreas);
    if (territoryLocation !== undefined) {
      const parsedTerritory = parseTerritoryLocation(territoryLocation);
      if (parsedTerritory) user.territoryLocation = parsedTerritory;
    }
    if (typeof isActive !== 'undefined') user.isActive = isActive;

    if (isSuper && tenant_id && user.role !== USER_ROLES.SUPER_ADMIN) {
      const companyExists = await Company.findOne({ tenant_id }).lean();
      if (!companyExists) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: `Company workspace "${tenant_id}" not found.`,
        });
      }
      user.tenant_id = tenant_id;
    }

    await user.save();

    res.json({
      success: true,
      message: 'User updated successfully',
      data: { user: user.toPublicJSON() },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

// @route   DELETE /api/users/:id
// @desc    Delete user
// @access  Private/Admin
router.delete('/:id', isAdmin, async (req, res) => {
  try {
    const isSuper = isSuperAdminUser(req.user);
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'User not found',
      });
    }

    if (!isSuper) {
      const callerTenant = resolveRequestTenantId(req, { allowAllForSuperAdmin: false });
      if (
        !callerTenant ||
        user.role === USER_ROLES.SUPER_ADMIN ||
        user.tenant_id !== callerTenant
      ) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'Not authorized to delete this user',
        });
      }
    }

    if (user.role === USER_ROLES.SUPER_ADMIN) {
      const superCount = await User.countDocuments({ role: USER_ROLES.SUPER_ADMIN });
      if (superCount <= 1) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: 'Cannot delete the last Super Admin user',
        });
      }
    }

    if (user.role === USER_ROLES.ADMIN) {
      const adminCount = await User.countDocuments({
        role: USER_ROLES.ADMIN,
        tenant_id: user.tenant_id,
      });
      if (adminCount <= 1 && !isSuper) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: 'Cannot delete the last admin user for this company',
        });
      }
    }

    await user.deleteOne();

    res.json({
      success: true,
      message: 'User deleted successfully',
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

export default router;
