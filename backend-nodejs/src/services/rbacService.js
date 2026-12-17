import {
  CAPABILITY_KEYS,
  PERMISSION_ACTIONS,
  ROLE_HIERARCHY_RANK,
  TENANT_MODULE_KEYS,
  USER_ROLES,
} from '../config/constants.js';

const ALL_ACTIONS = [...PERMISSION_ACTIONS];
const FULL_CAPABILITIES = Object.fromEntries(CAPABILITY_KEYS.map((c) => [c, [...ALL_ACTIONS]]));

export const DEFAULT_ROLE_CAPABILITIES = {
  [USER_ROLES.SUPER_ADMIN]: FULL_CAPABILITIES,
  [USER_ROLES.TENANT_OWNER]: {
    ...FULL_CAPABILITIES,
    tenants: ['view'], // Only Platform Super Admin creates/deletes tenants
  },
  [USER_ROLES.CXO]: {
    ...FULL_CAPABILITIES,
    tenants: ['view'],
  },
  [USER_ROLES.ADMIN]: {
    ...FULL_CAPABILITIES,
    tenants: ['view'],
  },
  [USER_ROLES.DEPT_MANAGER]: {
    org_structure: ['view'],
    users: ['view'],
    dealers: ['view', 'create', 'edit', 'approve'],
    opportunities: ['view', 'create', 'edit', 'assign', 'export'],
    orders: ['view', 'create', 'edit', 'approve', 'assign', 'export'],
    inventory: ['view', 'create', 'edit', 'export'],
    bos: ['view', 'export'],
    geofence: ['view'],
    reports: ['view', 'export'],
    marketing: ['view', 'create', 'edit'],
    pmc: ['view', 'create', 'edit', 'assign'],
    approvals: ['view', 'approve'],
    cxo_suite: [],
  },
  [USER_ROLES.MANAGER]: {
    org_structure: ['view'],
    users: ['view'],
    dealers: ['view', 'create', 'edit', 'approve'],
    opportunities: ['view', 'create', 'edit', 'assign', 'export'],
    orders: ['view', 'create', 'edit', 'approve', 'assign', 'export'],
    inventory: ['view', 'create', 'edit', 'export'],
    bos: ['view', 'export'],
    geofence: ['view'],
    reports: ['view', 'export'],
    marketing: ['view', 'create', 'edit'],
    pmc: ['view', 'create', 'edit', 'assign'],
    approvals: ['view', 'approve'],
    cxo_suite: [],
  },
  [USER_ROLES.TEAM_LEAD]: {
    org_structure: ['view'],
    dealers: ['view', 'edit'],
    opportunities: ['view', 'create', 'edit', 'assign'],
    orders: ['view', 'create', 'edit'],
    inventory: ['view'],
    reports: ['view'],
    pmc: ['view', 'create', 'edit', 'assign'],
    approvals: ['view'],
  },
  [USER_ROLES.EMPLOYEE]: {
    dealers: ['view'],
    opportunities: ['view', 'create', 'edit'],
    orders: ['view', 'create'],
    pmc: ['view', 'edit'],
  },
  [USER_ROLES.SALESMAN]: {
    dealers: ['view'],
    opportunities: ['view', 'create', 'edit'],
    orders: ['view', 'create'],
    reports: ['view'],
  },
  [USER_ROLES.SELLER]: {
    orders: ['view', 'edit'],
  },
  [USER_ROLES.FIELD_AGENT]: {
    pmc: ['view', 'edit'],
  },
  [USER_ROLES.CUSTOMER]: {
    orders: ['view', 'create'],
  },
  [USER_ROLES.DEALER]: {
    orders: ['view', 'create'],
  },
};

export function getRoleRank(role) {
  return ROLE_HIERARCHY_RANK[role] || 0;
}

export function canManageRole({ actorRole, targetRole }) {
  if (actorRole === USER_ROLES.SUPER_ADMIN) return true;
  if (targetRole === USER_ROLES.SUPER_ADMIN) return false;
  return getRoleRank(actorRole) > getRoleRank(targetRole);
}

export function getDefaultEnabledModules() {
  return Object.fromEntries(TENANT_MODULE_KEYS.map((k) => [k, true]));
}

export function isModuleEnabledForCompany({ company = null, moduleKey }) {
  if (!moduleKey) return true;
  if (!company || !company.enabledModules) return true;
  return company.enabledModules[moduleKey] !== false;
}

/**
 * Resolve effective permissions for a user by merging:
 * 1. Base role capabilities
 * 2. Company-level rolePermissionMatrix overrides
 * 3. User-level customPermissions delegations
 */
export function resolveEffectivePermissions({ user = null, company = null } = {}) {
  if (!user) return {};
  const role = user.role || USER_ROLES.CUSTOMER;
  const base = DEFAULT_ROLE_CAPABILITIES[role] || {};
  const companyMatrix = company?.rolePermissionMatrix?.[role] || {};

  const resolved = {};
  for (const cap of CAPABILITY_KEYS) {
    const actions = new Set(Array.isArray(base[cap]) ? base[cap] : []);
    if (Array.isArray(companyMatrix[cap])) {
      actions.clear();
      for (const act of companyMatrix[cap]) actions.add(act);
    }
    resolved[cap] = actions;
  }

  // Per-user delegated overrides (only applied if company allows authority delegation or user is super_admin)
  const delegationAllowed =
    role === USER_ROLES.SUPER_ADMIN ||
    company?.tenantPolicies?.allowAuthorityDelegation !== false;

  if (delegationAllowed && Array.isArray(user.customPermissions)) {
    for (const entry of user.customPermissions) {
      if (!entry?.capability) continue;
      if (!resolved[entry.capability]) resolved[entry.capability] = new Set();
      for (const act of entry.actions || []) {
        resolved[entry.capability].add(act);
      }
    }
  }

  return Object.fromEntries(
    Object.entries(resolved).map(([cap, set]) => [cap, Array.from(set)])
  );
}

export function hasCapability({ user = null, company = null, capability, action = 'view' } = {}) {
  if (!user) return false;
  if (user.role === USER_ROLES.SUPER_ADMIN) return true;
  const perms = resolveEffectivePermissions({ user, company });
  const allowedActions = perms[capability] || [];
  return allowedActions.includes(action);
}

