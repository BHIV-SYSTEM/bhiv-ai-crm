import test from 'node:test';
import assert from 'node:assert/strict';
import { USER_ROLES, DEFAULT_TENANT_ID } from '../src/config/constants.js';
import {
  isSuperAdminUser,
  resolveRequestTenantId,
  tenantFilter,
  canAccessTenantDoc,
} from '../src/utils/tenantScope.js';
import {
  getLedgerKeyForTenant,
  isLegacyDefaultTenant,
} from '../src/services/brightConnectionLedgerService.js';

test('USER_ROLES defines super_admin alongside admin and salesman', () => {
  assert.equal(USER_ROLES.SUPER_ADMIN, 'super_admin');
  assert.equal(USER_ROLES.ADMIN, 'admin');
  assert.equal(USER_ROLES.SALESMAN, 'salesman');
});

test('Company admin cannot override tenant_id via headers or query params', () => {
  const req = {
    user: { role: USER_ROLES.ADMIN, tenant_id: 'comp_alpha_001' },
    headers: { 'x-tenant-id': 'comp_beta_002' },
    query: { tenant_id: 'comp_beta_002' },
    body: { tenant_id: 'comp_beta_002' },
  };
  assert.equal(isSuperAdminUser(req.user), false);
  assert.equal(resolveRequestTenantId(req, { allowAllForSuperAdmin: true }), 'comp_alpha_001');
  assert.deepEqual(tenantFilter(req, { allowAllForSuperAdmin: true }), {
    tenant_id: 'comp_alpha_001',
  });
});

test('Super admin can target a specific company via X-Tenant-Id or query all', () => {
  const targetedReq = {
    user: { role: USER_ROLES.SUPER_ADMIN, tenant_id: 'platform_superadmin' },
    headers: { 'x-tenant-id': 'comp_beta_002' },
    query: {},
    body: {},
  };
  assert.equal(isSuperAdminUser(targetedReq.user), true);
  assert.equal(resolveRequestTenantId(targetedReq, { allowAllForSuperAdmin: true }), 'comp_beta_002');
  assert.deepEqual(tenantFilter(targetedReq, { allowAllForSuperAdmin: true }), {
    tenant_id: 'comp_beta_002',
  });

  const allReq = {
    user: { role: USER_ROLES.SUPER_ADMIN, tenant_id: 'platform_superadmin' },
    headers: {},
    query: {},
    body: {},
  };
  assert.equal(resolveRequestTenantId(allReq, { allowAllForSuperAdmin: true }), null);
  assert.deepEqual(tenantFilter(allReq, { allowAllForSuperAdmin: true }), {});
});

test('canAccessTenantDoc blocks cross-company access for company admins and allows super_admin', () => {
  const companyAReq = { user: { role: USER_ROLES.ADMIN, tenant_id: 'comp_alpha_001' } };
  const superAdminReq = { user: { role: USER_ROLES.SUPER_ADMIN, tenant_id: 'platform_superadmin' } };

  assert.equal(canAccessTenantDoc(companyAReq, { tenant_id: 'comp_alpha_001' }), true);
  assert.equal(canAccessTenantDoc(companyAReq, { tenant_id: 'comp_beta_002' }), false);
  assert.equal(canAccessTenantDoc(companyAReq, {}), false);
  assert.equal(canAccessTenantDoc(superAdminReq, { tenant_id: 'comp_beta_002' }), true);
});

test('Bright Connection ledger keys are isolated per new company tenant', () => {
  assert.equal(isLegacyDefaultTenant(DEFAULT_TENANT_ID), true);
  assert.equal(getLedgerKeyForTenant(DEFAULT_TENANT_ID), 'bright_connection_active_receivables');
  assert.equal(isLegacyDefaultTenant('comp_acme_123'), false);
  assert.equal(getLedgerKeyForTenant('comp_acme_123'), 'receivables_comp_acme_123');
});

