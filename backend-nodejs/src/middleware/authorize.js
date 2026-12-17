import { USER_ROLES, HTTP_STATUS } from '../config/constants.js';
import Company from '../models/Company.js';
import {
  hasCapability,
  isModuleEnabledForCompany,
} from '../services/rbacService.js';

export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: 'Not authenticated'
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: `Role '${req.user.role}' is not authorized to access this route`
      });
    }

    next();
  };
};

// Platform Super Admin only
export const isSuperAdmin = authorize(USER_ROLES.SUPER_ADMIN);

// Tenant Owner or Platform Super Admin
export const isTenantOwnerOrAbove = authorize(
  USER_ROLES.SUPER_ADMIN,
  USER_ROLES.TENANT_OWNER
);

// Company Admin / CXO / Tenant Owner / Super Admin
export const isAdmin = authorize(
  USER_ROLES.SUPER_ADMIN,
  USER_ROLES.TENANT_OWNER,
  USER_ROLES.CXO,
  USER_ROLES.ADMIN
);

// Department Manager / Manager / Admin / CXO / Tenant Owner / Super Admin
export const isAdminOrManager = authorize(
  USER_ROLES.SUPER_ADMIN,
  USER_ROLES.TENANT_OWNER,
  USER_ROLES.CXO,
  USER_ROLES.ADMIN,
  USER_ROLES.DEPT_MANAGER,
  USER_ROLES.MANAGER
);

// Team Lead and above
export const isTeamLeadOrAbove = authorize(
  USER_ROLES.SUPER_ADMIN,
  USER_ROLES.TENANT_OWNER,
  USER_ROLES.CXO,
  USER_ROLES.ADMIN,
  USER_ROLES.DEPT_MANAGER,
  USER_ROLES.MANAGER,
  USER_ROLES.TEAM_LEAD
);

// Check if user is customer or dealer buyer
export const isCustomer = authorize(USER_ROLES.CUSTOMER, USER_ROLES.DEALER);

// Staff roles that run the shop floor
export const isShopFloor = authorize(
  USER_ROLES.SUPER_ADMIN,
  USER_ROLES.TENANT_OWNER,
  USER_ROLES.CXO,
  USER_ROLES.ADMIN,
  USER_ROLES.DEPT_MANAGER,
  USER_ROLES.MANAGER,
  USER_ROLES.SELLER
);

// Sellers only
export const isSeller = authorize(USER_ROLES.SELLER);

/**
 * Enforce tenant module activation on backend APIs.
 * Platform Super Admin bypasses only when inspecting platform-wide, or checks targeted tenant.
 */
export const requireModule = (moduleKey) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(HTTP_STATUS.UNAUTHORIZED).json({
          success: false,
          message: 'Not authenticated',
        });
      }
      if (req.user.role === USER_ROLES.SUPER_ADMIN) {
        const targetedTenant = req.headers?.['x-tenant-id'] || req.query?.tenant_id;
        if (!targetedTenant || targetedTenant === 'all') return next();
        const targetComp = await Company.findOne({ tenant_id: targetedTenant }).select('enabledModules').lean();
        if (targetComp && !isModuleEnabledForCompany({ company: targetComp, moduleKey })) {
          return res.status(HTTP_STATUS.FORBIDDEN).json({
            success: false,
            code: 'module_disabled',
            message: `Module "${moduleKey}" is deactivated for tenant "${targetedTenant}".`,
          });
        }
        return next();
      }

      let company = req.company;
      if (!company && req.user.tenant_id) {
        company = await Company.findOne({ tenant_id: req.user.tenant_id }).select('enabledModules').lean();
      }
      if (!isModuleEnabledForCompany({ company, moduleKey })) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          code: 'module_disabled',
          message: `Module "${moduleKey}" is disabled for your company workspace.`,
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
};

/**
 * Enforce granular RBAC capability + action on backend routes.
 */
export const requireCapability = (capability, action = 'view') => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(HTTP_STATUS.UNAUTHORIZED).json({
          success: false,
          message: 'Not authenticated',
        });
      }
      let company = req.company;
      if (!company && req.user.tenant_id && req.user.role !== USER_ROLES.SUPER_ADMIN) {
        company = await Company.findOne({ tenant_id: req.user.tenant_id })
          .select('rolePermissionMatrix tenantPolicies')
          .lean();
      }
      if (!hasCapability({ user: req.user, company, capability, action })) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          code: 'capability_denied',
          message: `Permission denied: requires '${capability}:${action}'.`,
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
};

// Block customer-role callers from staff-wide data endpoints.
export const denyCustomer = (req, res, next) => {
  if (!req.user) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message: 'Not authenticated'
    });
  }
  if (req.user.role === USER_ROLES.CUSTOMER || req.user.role === USER_ROLES.DEALER) {
    return res.status(HTTP_STATUS.FORBIDDEN).json({
      success: false,
      message: `Role '${req.user.role}' is not authorized to access this route`
    });
  }
  next();
};

// Block portal/field roles from staff-wide data endpoints.
export const denyPortalRoles = (req, res, next) => {
  if (!req.user) {
    return res.status(HTTP_STATUS.UNAUTHORIZED).json({
      success: false,
      message: 'Not authenticated'
    });
  }
  if (
    req.user.role === USER_ROLES.CUSTOMER ||
    req.user.role === USER_ROLES.DEALER ||
    req.user.role === USER_ROLES.SELLER ||
    req.user.role === USER_ROLES.SALESMAN ||
    req.user.role === USER_ROLES.FIELD_AGENT ||
    req.user.role === USER_ROLES.EMPLOYEE
  ) {
    return res.status(HTTP_STATUS.FORBIDDEN).json({
      success: false,
      message: `Role '${req.user.role}' is not authorized to access this route`
    });
  }
  next();
};
