import { USER_ROLES, DEFAULT_TENANT_ID } from '../config/constants.js';

export const isSuperAdminUser = (user) => user?.role === USER_ROLES.SUPER_ADMIN;

/**
 * Resolve the effective tenant_id for the current request.
 * Non-super-admin users are ALWAYS strictly locked to their own req.user.tenant_id.
 * Super admins can target a specific company via X-Tenant-Id header or query/body `tenant_id`.
 */
export const resolveRequestTenantId = (req, { allowAllForSuperAdmin = false } = {}) => {
  if (isSuperAdminUser(req?.user)) {
    const requested =
      req.headers?.['x-tenant-id'] ||
      req.query?.tenant_id ||
      req.body?.tenant_id ||
      null;
    const clean = typeof requested === 'string' ? requested.trim() : '';
    if (clean && clean.toLowerCase() !== 'all') {
      return clean;
    }
    if (allowAllForSuperAdmin) {
      return null;
    }
    return req.user?.tenant_id || DEFAULT_TENANT_ID;
  }

  return req?.user?.tenant_id || DEFAULT_TENANT_ID;
};

/**
 * Returns a MongoDB query filter scoped to the caller's company.
 */
export const tenantFilter = (req, { field = 'tenant_id', allowAllForSuperAdmin = true } = {}) => {
  const tenantId = resolveRequestTenantId(req, { allowAllForSuperAdmin });
  if (!tenantId) return {};
  return { [field]: tenantId };
};

/**
 * Verifies whether req.user is allowed to access a document owned by a tenant.
 */
export const canAccessTenantDoc = (req, doc) => {
  if (!doc) return false;
  if (isSuperAdminUser(req?.user)) return true;
  const docTenant = doc.tenant_id || doc.tenantId;
  if (!docTenant) return false;
  return docTenant === (req?.user?.tenant_id || DEFAULT_TENANT_ID);
};

