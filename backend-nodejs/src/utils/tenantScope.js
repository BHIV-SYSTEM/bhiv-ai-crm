import { USER_ROLES } from '../config/constants.js';

const UNASSIGNED_TENANT_SENTINEL = '__unassigned_tenant__';

export const isSuperAdminUser = (user) => user?.role === USER_ROLES.SUPER_ADMIN;

const normalizeTenant = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * Resolve the effective tenant_id for the current request.
 * Non-super-admin users are ALWAYS strictly locked to their own req.user.tenant_id
 * and NEVER fall back to a default company.
 * Super admins can target a specific company via X-Tenant-Id header or query/body `tenant_id`.
 */
export const resolveRequestTenantId = (req, { allowAllForSuperAdmin = false } = {}) => {
  if (isSuperAdminUser(req?.user)) {
    const requested =
      req.headers?.['x-tenant-id'] ||
      req.query?.tenant_id ||
      req.body?.tenant_id ||
      null;
    const clean = normalizeTenant(requested);
    if (clean && clean.toLowerCase() !== 'all') {
      return clean;
    }
    if (allowAllForSuperAdmin) {
      return null;
    }
    const ownTenant = normalizeTenant(req.user?.tenant_id);
    return ownTenant && ownTenant !== 'platform_superadmin' ? ownTenant : null;
  }

  const userTenant = normalizeTenant(req?.user?.tenant_id);
  return userTenant || null;
};

/**
 * Returns a MongoDB query filter scoped to the caller's company.
 * Fails closed to an impossible tenant sentinel if a non-super-admin caller lacks a tenant_id.
 */
export const tenantFilter = (req, { field = 'tenant_id', allowAllForSuperAdmin = true } = {}) => {
  if (isSuperAdminUser(req?.user)) {
    const tenantId = resolveRequestTenantId(req, { allowAllForSuperAdmin });
    if (!tenantId) {
      return allowAllForSuperAdmin ? {} : { [field]: UNASSIGNED_TENANT_SENTINEL };
    }
    return { [field]: tenantId };
  }

  const tenantId = resolveRequestTenantId(req, { allowAllForSuperAdmin: false });
  if (!tenantId) {
    return { [field]: UNASSIGNED_TENANT_SENTINEL };
  }
  return { [field]: tenantId };
};

/**
 * Verifies whether req.user is allowed to access a document owned by a tenant.
 */
export const canAccessTenantDoc = (req, doc) => {
  if (!doc) return false;
  if (isSuperAdminUser(req?.user)) return true;
  const userTenant = normalizeTenant(req?.user?.tenant_id);
  if (!userTenant) return false;
  const docTenant = normalizeTenant(doc.tenant_id || doc.tenantId);
  if (!docTenant) return false;
  return docTenant === userTenant;
};

