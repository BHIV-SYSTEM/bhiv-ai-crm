import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import request from 'supertest';

import {
  resolveEffectiveGeofenceRadius,
  validateOverrideAgainstCompanyPolicy,
  evaluateSalesmanGeofence,
} from '../src/services/salesmanService.js';
import {
  findBestCustomerMatch,
  evaluateCustomerMatches,
} from '../src/services/dealerSyncService.js';
import {
  getAvailableUnits,
  sortOrdersByAllocationPolicy,
} from '../src/services/allocationService.js';

import dealerRoutes from '../src/routes/dealers.js';
import godownRoutes from '../src/routes/godowns.js';
import opportunityRoutes from '../src/routes/opportunities.js';
import bosRoutes from '../src/routes/bos.js';
import reportRoutes from '../src/routes/reports.js';
import orgRoutes from '../src/routes/org.js';
import controlCentreRoutes from '../src/routes/controlCentre.js';
import capabilitiesRoutes from '../src/routes/capabilities.js';
import cxoBiqosRoutes from '../src/routes/cxoBiqos.js';
import {
  CXO_PERSONAS,
  pushBiqosFeedToRemote,
} from '../src/services/cxoBiqosService.js';
import {
  computePmcHistoricalAndForecast,
  resolveFreshnessStatus,
  validateIndependentReviewDecision,
} from '../src/services/pmcService.js';
import { buildDepartmentalAndInfraRegistry } from '../src/services/bhivRegistryService.js';
import { resolveControlCentreAccess } from '../src/services/controlCentreService.js';
import { requireModule, requireCapability, isCustomer, denyCustomer, denyPortalRoles } from '../src/middleware/authorize.js';
import { USER_ROLES, isBuyerRole } from '../src/config/constants.js';
import Dealer from '../src/models/Dealer.js';
import {
  groupPageItemsIntoLines,
  parseReceivablePagesLines,
  parseReceivableCsvBuffer,
} from '../src/services/brightConnectionPdfService.js';
import {
  canManageRole,
  getRoleRank,
  hasCapability,
  isModuleEnabledForCompany,
  resolveEffectivePermissions,
} from '../src/services/rbacService.js';

test('GPS radius priority strictly follows Salesman > Dealer > Company > 500m default with unbypassable security cap', () => {
  const r1 = resolveEffectiveGeofenceRadius({
    salesman: { checkInRadiusMeters: 800 },
    dealer: { checkInRadiusMeters: 200 },
    company: { defaultCheckInRadiusMeters: 1000, geofenceConfigVersion: 3 },
  });
  assert.equal(r1.radiusMeters, 800);
  assert.equal(r1.appliedLevel, 'SALESMAN');
  assert.equal(r1.configVersion, 3);
  assert.equal(r1.cappedByCompanyRestriction, false);

  const r2 = resolveEffectiveGeofenceRadius({
    salesman: { checkInRadiusMeters: null },
    dealer: { checkInRadiusMeters: 350 },
    company: { defaultCheckInRadiusMeters: 1000, geofenceConfigVersion: 4 },
  });
  assert.equal(r2.radiusMeters, 350);
  assert.equal(r2.appliedLevel, 'DEALER');

  const r3 = resolveEffectiveGeofenceRadius({
    salesman: { checkInRadiusMeters: null },
    dealer: null,
    company: { defaultCheckInRadiusMeters: 1200 },
  });
  assert.equal(r3.radiusMeters, 1200);
  assert.equal(r3.appliedLevel, 'COMPANY');

  const r4 = resolveEffectiveGeofenceRadius({});
  assert.equal(r4.radiusMeters, 500);
  assert.equal(r4.appliedLevel, 'DEFAULT');

  // Mandatory Company Max Cap cannot be bypassed by Salesman or Dealer override
  const capped = resolveEffectiveGeofenceRadius({
    salesman: { checkInRadiusMeters: 2000 },
    dealer: { checkInRadiusMeters: 1500 },
    company: { defaultCheckInRadiusMeters: 500, maxCheckInRadiusMeters: 900, geofenceConfigVersion: 5 },
  });
  assert.equal(capped.radiusMeters, 900);
  assert.equal(capped.requestedRadiusMeters, 2000);
  assert.equal(capped.appliedLevel, 'SALESMAN');
  assert.equal(capped.cappedByCompanyRestriction, true);
  assert.equal(capped.restrictionReason, 'CAPPED_BY_COMPANY_MAX');

  // Mandatory Company Min Floor cannot be bypassed either
  const floored = resolveEffectiveGeofenceRadius({
    dealer: { checkInRadiusMeters: 25 },
    company: { defaultCheckInRadiusMeters: 500, minCheckInRadiusMeters: 100 },
  });
  assert.equal(floored.radiusMeters, 100);
  assert.equal(floored.cappedByCompanyRestriction, true);
  assert.equal(floored.restrictionReason, 'RAISED_TO_COMPANY_MIN');

  // Save-time override validation rejects exceeding company max cap
  const invalidOverride = validateOverrideAgainstCompanyPolicy({
    radiusMeters: 1500,
    company: { maxCheckInRadiusMeters: 800, minCheckInRadiusMeters: 100 },
  });
  assert.equal(invalidOverride.ok, false);
});

test('evaluateSalesmanGeofence honors custom radius overrides', () => {
  const shopLocation = { lat: 19.1185, lng: 72.848 };
  // ~667m north
  const salesmanLocation = { lat: 19.1245, lng: 72.848 };

  const strictCheck = evaluateSalesmanGeofence({
    salesmanLocation,
    shopLocation,
    accuracyMeters: 10,
    radiusMeters: 500,
  });
  assert.equal(strictCheck.allowed, false);
  assert.equal(strictCheck.outcome, 'OUTSIDE_500M_RADIUS');

  const expandedCheck = evaluateSalesmanGeofence({
    salesmanLocation,
    shopLocation,
    accuracyMeters: 10,
    radiusMeters: 1000,
  });
  assert.equal(expandedCheck.allowed, true);
  assert.equal(expandedCheck.outcome, 'CHECK_IN_CONFIRMED');
  assert.equal(expandedCheck.radiusMeters, 1000);
});

test('findBestCustomerMatch links ledger shops by GSTIN, phone, or normalized name', () => {
  const users = [
    {
      _id: 'u1',
      name: 'Rajesh Sharma',
      shopDetails: { shopName: 'Andheri Electronics', phone: '+91 98200 11223', gstNumber: '27ABCDE1234F1Z5' },
    },
    {
      _id: 'u2',
      name: 'Tanvi Patel',
      shopDetails: { shopName: 'Tanvi Mobile Hub', phone: '9811122233', gstNumber: '' },
    },
  ];

  const byGstin = findBestCustomerMatch(
    { name: 'Different Name', phone: '', gstin: '27abcde1234f1z5' },
    users
  );
  assert.equal(byGstin.user._id, 'u1');
  assert.equal(byGstin.confidence, 'EXACT_GSTIN');

  const byPhone = findBestCustomerMatch(
    { name: 'Unknown', phone: '98111-22233', gstin: '' },
    users
  );
  assert.equal(byPhone.user._id, 'u2');
  assert.equal(byPhone.confidence, 'EXACT_PHONE');

  const byName = findBestCustomerMatch(
    { name: 'Andheri Electronics', phone: '', gstin: '' },
    users
  );
  assert.equal(byName.user._id, 'u1');
  assert.equal(byName.confidence, 'NAME_MATCH');

  const nameApprovalCheck = evaluateCustomerMatches(
    { name: 'Andheri Electronics', phone: '', gstin: '' },
    users
  );
  assert.equal(nameApprovalCheck.requiresApproval, true);

  const duplicateUsers = [
    ...users,
    {
      _id: 'u3',
      name: 'Duplicate GSTIN Account',
      shopDetails: { shopName: 'Other Shop', phone: '9000000000', gstNumber: '27ABCDE1234F1Z5' },
    },
  ];
  const conflictCheck = evaluateCustomerMatches(
    { name: 'Andheri Electronics', phone: '', gstin: '27ABCDE1234F1Z5' },
    duplicateUsers
  );
  assert.equal(conflictCheck.user, null);
  assert.equal(conflictCheck.conflictUsers.length, 2);
});

test('getAvailableUnits computes on-hand minus reserved across product & godowns', () => {
  const product = {
    stockQuantity: 100,
    reservedQuantity: 35,
    godownStocks: [
      { godownId: 'g1', quantity: 60, reservedQuantity: 25 },
      { godownId: 'g2', quantity: 40, reservedQuantity: 10 },
    ],
  };

  assert.equal(getAvailableUnits(product), 65);
  assert.equal(getAvailableUnits(product, 'g1'), 35);
  assert.equal(getAvailableUnits(product, 'g2'), 30);
  assert.equal(getAvailableUnits(product, 'g_missing'), 0);
});

test('sortOrdersByAllocationPolicy orders contenders deterministically in FCFS mode', async () => {
  const o1 = { _id: '1', totalAmount: 5000, createdAt: '2026-12-01T10:00:05Z' };
  const o2 = { _id: '2', totalAmount: 90000, createdAt: '2026-12-01T10:00:01Z' };

  const sorted = await sortOrdersByAllocationPolicy([o1, o2], 'tenant_test', {
    mode: 'FCFS',
  });
  assert.deepEqual(
    sorted.map((o) => o._id),
    ['2', '1']
  );
});

test('sortOrdersByAllocationPolicy orders contenders by orderValue in PRIORITY mode', async () => {
  const lowValEarly = { _id: '1', totalAmount: 5000, createdAt: '2026-12-01T10:00:00Z' };
  const highValLate = { _id: '2', totalAmount: 90000, createdAt: '2026-12-01T10:00:05Z' };

  const sorted = await sortOrdersByAllocationPolicy([lowValEarly, highValLate], 'tenant_test', {
    mode: 'PRIORITY',
    priorityOrder: ['orderValue'],
    maxOverdueRatioForPriority: 0.5,
  });
  assert.deepEqual(
    sorted.map((o) => o._id),
    ['2', '1']
  );
});

test('all new customization routes enforce authentication (401 without token)', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/dealers', dealerRoutes);
  app.use('/api/godowns', godownRoutes);
  app.use('/api/opportunities', opportunityRoutes);
  app.use('/api/bos', bosRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/org', orgRoutes);
  app.use('/api/control-centre', controlCentreRoutes);
  app.use('/api/capabilities', capabilitiesRoutes);
  app.use('/api', cxoBiqosRoutes);

  for (const path of [
    '/api/dealers',
    '/api/godowns',
    '/api/opportunities',
    '/api/bos/summary',
    '/api/reports/repeat-orders',
    '/api/org/permissions/me',
    '/api/org/departments',
    '/api/org/teams',
    '/api/org/rbac-matrix',
    '/api/control-centre/overview',
    '/api/capabilities/registry',
    '/api/capabilities/marketing/campaigns',
    '/api/capabilities/pmc/projects',
    '/api/capabilities/ai-agents',
    '/api/cxo/personas',
    '/api/cxo/briefing',
    '/api/biqos/feed',
  ]) {
    const res = await request(app).get(path);
    assert.equal(res.status, 401, `Expected 401 for unauthenticated ${path}`);
  }
});

test('Multi-tenant hierarchy ranks and canManageRole prevent privilege escalation', () => {
  assert.ok(getRoleRank('super_admin') > getRoleRank('tenant_owner'));
  assert.ok(getRoleRank('tenant_owner') > getRoleRank('cxo'));
  assert.equal(getRoleRank('cxo'), getRoleRank('admin'));
  assert.ok(getRoleRank('admin') > getRoleRank('dept_manager'));
  assert.ok(getRoleRank('dept_manager') > getRoleRank('team_lead'));
  assert.ok(getRoleRank('team_lead') > getRoleRank('employee'));
  assert.ok(getRoleRank('employee') > getRoleRank('customer'));

  assert.equal(canManageRole({ actorRole: 'super_admin', targetRole: 'tenant_owner' }), true);
  assert.equal(canManageRole({ actorRole: 'tenant_owner', targetRole: 'cxo' }), true);
  assert.equal(canManageRole({ actorRole: 'cxo', targetRole: 'tenant_owner' }), false);
  assert.equal(canManageRole({ actorRole: 'admin', targetRole: 'super_admin' }), false);
  assert.equal(canManageRole({ actorRole: 'dept_manager', targetRole: 'team_lead' }), true);
  assert.equal(canManageRole({ actorRole: 'team_lead', targetRole: 'dept_manager' }), false);
});

test('Tenant module toggle and RBAC capability matrix enforce backend 403 responses', async () => {
  const company = {
    enabledModules: { crm: true, bos: false },
    rolePermissionMatrix: {
      dept_manager: { bos: [] },
    },
  };
  assert.equal(isModuleEnabledForCompany({ company, moduleKey: 'crm' }), true);
  assert.equal(isModuleEnabledForCompany({ company, moduleKey: 'bos' }), false);

  const deptManager = { role: 'dept_manager', tenant_id: 'comp_test', customPermissions: [] };
  const perms = resolveEffectivePermissions({ user: deptManager, company });
  assert.deepEqual(perms.bos, []);
  assert.equal(hasCapability({ user: deptManager, company, capability: 'bos', action: 'view' }), false);
  assert.equal(hasCapability({ user: deptManager, company, capability: 'dealers', action: 'approve' }), true);

  // Delegated customPermission grants capability even when role default does not
  const delegatedLead = {
    role: 'team_lead',
    tenant_id: 'comp_test',
    customPermissions: [{ capability: 'approvals', actions: ['view', 'approve'] }],
  };
  assert.equal(
    hasCapability({ user: delegatedLead, company, capability: 'approvals', action: 'approve' }),
    true
  );

  // Express middleware enforcement check
  const app = express();
  app.use((req, _res, next) => {
    req.user = deptManager;
    req.company = company;
    next();
  });
  app.get('/mod-bos', requireModule('bos'), (_req, res) => res.json({ ok: true }));
  app.get('/cap-bos', requireCapability('bos', 'view'), (_req, res) => res.json({ ok: true }));
  app.get('/mod-crm', requireModule('crm'), requireCapability('dealers', 'approve'), (_req, res) =>
    res.json({ ok: true })
  );

  const modBlocked = await request(app).get('/mod-bos');
  assert.equal(modBlocked.status, 403);
  assert.equal(modBlocked.body.code, 'module_disabled');

  const capBlocked = await request(app).get('/cap-bos');
  assert.equal(capBlocked.status, 403);
  assert.equal(capBlocked.body.code, 'capability_denied');

  const allowed = await request(app).get('/mod-crm');
  assert.equal(allowed.status, 200);
  assert.equal(allowed.body.ok, true);
});

test('5-level Control Centre access enforces role rank and blocks upward inspection', () => {
  const owner = resolveControlCentreAccess({ actorRole: 'tenant_owner' });
  assert.equal(owner.allowed, true);
  assert.equal(owner.actorDefaultLevel, 'LEVEL_A');
  assert.deepEqual(owner.allowedLevels, ['LEVEL_A', 'LEVEL_B', 'LEVEL_C', 'LEVEL_D', 'LEVEL_E']);

  const cxo = resolveControlCentreAccess({ actorRole: 'cxo', requestedLevel: 'LEVEL_A' });
  assert.equal(cxo.allowed, false);

  const mgr = resolveControlCentreAccess({ actorRole: 'dept_manager', requestedLevel: 'LEVEL_B' });
  assert.equal(mgr.allowed, false);
  const mgrOk = resolveControlCentreAccess({ actorRole: 'dept_manager' });
  assert.equal(mgrOk.allowed, true);
  assert.equal(mgrOk.effectiveLevel, 'LEVEL_C');

  const lead = resolveControlCentreAccess({ actorRole: 'team_lead', requestedLevel: 'LEVEL_C' });
  assert.equal(lead.allowed, false);
  const leadOk = resolveControlCentreAccess({ actorRole: 'team_lead' });
  assert.equal(leadOk.effectiveLevel, 'LEVEL_D');

  const emp = resolveControlCentreAccess({ actorRole: 'employee', requestedLevel: 'LEVEL_D' });
  assert.equal(emp.allowed, false);
  const empOk = resolveControlCentreAccess({ actorRole: 'employee' });
  assert.equal(empOk.effectiveLevel, 'LEVEL_E');

  const cust = resolveControlCentreAccess({ actorRole: 'customer' });
  assert.equal(cust.allowed, false);
});

test('Departmental & BHIV Infrastructure Registry classifies capabilities honestly without mocking', async () => {
  const result = await buildDepartmentalAndInfraRegistry({
    company: { enabledModules: { marketing: false, crm: true } },
    liveProbe: false,
  });

  assert.equal(result.departmentalCapabilities.length, 11);
  assert.equal(result.sharedInfrastructure.length, 9);

  const marketing = result.departmentalCapabilities.find((c) => c.key === 'marketing');
  assert.equal(marketing.moduleEnabled, false);

  const crm = result.departmentalCapabilities.find((c) => c.key === 'crm');
  assert.equal(crm.moduleEnabled, true);
  assert.equal(crm.integrationStatus, 'ACTIVE');

  // Verify TANTRA / PRANA / KARMA are NOT marked connected/mocked when env is unset
  const tantra = result.sharedInfrastructure.find((i) => i.key === 'tantra');
  if (!process.env.TANTRA_BASE_URL) {
    assert.equal(tantra.status, 'NOT_CONFIGURED');
  }
});

test('CXO Suite defines all 9 personas and BIQOS push reports honest NOT_CONFIGURED when unset', async () => {
  const personaKeys = Object.keys(CXO_PERSONAS);
  assert.deepEqual(personaKeys, ['CEO', 'CFO', 'CHRO', 'COO', 'CTO', 'CMO', 'CLO', 'CISO', 'PMC']);

  if (!process.env.BIQOS_INGEST_URL) {
    const pushRes = await pushBiqosFeedToRemote({ feed: { schemaVersion: 'biqos.setu.v1' } });
    assert.equal(pushRes.pushed, false);
    assert.equal(pushRes.status, 'NOT_CONFIGURED');
  }
});

test('PMC freshness semantics, independent review guard, and INSUFFICIENT_DATA forecasting work cleanly', () => {
  const now = new Date('2026-12-16T12:00:00Z');

  assert.equal(resolveFreshnessStatus({ lastSyncedAt: '2026-12-16T11:30:00Z', now }).state, 'LIVE');
  assert.equal(resolveFreshnessStatus({ lastSyncedAt: '2026-12-16T08:00:00Z', now }).state, 'STALE');
  assert.equal(resolveFreshnessStatus({ lastSyncedAt: null, now }).state, 'UNKNOWN');
  assert.equal(resolveFreshnessStatus({ hasMissingSource: true, lastSyncedAt: now, now }).state, 'MISSING');
  assert.equal(resolveFreshnessStatus({ isBlocked: true, lastSyncedAt: now, now }).state, 'BLOCKED');

  // Self-approval & AI agent self-approval blocked
  assert.equal(
    validateIndependentReviewDecision({
      task: { assignedTo: 'u1' },
      actorUser: { _id: 'u1', role: 'dept_manager' },
      nextStatus: 'APPROVED',
    }).allowed,
    false
  );
  assert.equal(
    validateIndependentReviewDecision({
      task: { assignedTo: 'u1' },
      actorUser: { _id: 'u2', role: 'dept_manager' },
      nextStatus: 'APPROVED',
      actorType: 'AI_AGENT',
    }).allowed,
    false
  );
  assert.equal(
    validateIndependentReviewDecision({
      task: { assignedTo: 'u1' },
      actorUser: { _id: 'u2', role: 'team_lead' },
      nextStatus: 'APPROVED',
    }).allowed,
    true
  );

  // INSUFFICIENT_DATA guard when < 5 tasks or < 3 delivered
  const insufficient = computePmcHistoricalAndForecast({
    projects: [{ id: 'p1' }],
    milestones: [{ status: 'COMPLETED' }],
    tasks: [
      { status: 'APPROVED', evidenceRef: 'ref-1' },
      { status: 'PENDING' },
    ],
  });
  assert.equal(insufficient.predictiveForecast.status, 'INSUFFICIENT_DATA');
  assert.equal(insufficient.actualHistorical.evidenceCompletenessPct, 100);

  // PROTOTYPE_ESTIMATE when sample threshold is satisfied
  const sufficient = computePmcHistoricalAndForecast({
    projects: [{ id: 'p1' }],
    milestones: [],
    tasks: [
      { status: 'APPROVED', evidenceRef: 'ref-1' },
      { status: 'APPROVED', evidenceRef: 'ref-2' },
      { status: 'COMPLETED', evidenceRef: '' },
      { status: 'IN_PROGRESS' },
      { status: 'BLOCKED' },
    ],
  });
  assert.equal(sufficient.predictiveForecast.status, 'PROTOTYPE_ESTIMATE');
  assert.ok(sufficient.predictiveForecast.estimatedRemainingDays > 0);
});

test('Dedicated dealer user role behaves as a buyer portal account and is blocked from staff routes', async () => {
  assert.equal(USER_ROLES.DEALER, 'dealer');
  assert.equal(isBuyerRole(USER_ROLES.DEALER), true);
  assert.equal(isBuyerRole(USER_ROLES.CUSTOMER), true);
  assert.equal(isBuyerRole(USER_ROLES.SALESMAN), false);
  assert.equal(getRoleRank('dealer'), getRoleRank('customer'));
  assert.equal(hasCapability({ user: { role: 'dealer' }, company: {}, capability: 'orders', action: 'create' }), true);

  const dealerUser = { _id: 'dealer-user-1', role: 'dealer', tenant_id: 'comp_test' };
  const app = express();
  app.use((req, _res, next) => {
    req.user = dealerUser;
    req.company = { enabledModules: { orders: true } };
    next();
  });
  app.get('/buyer-only', isCustomer, (_req, res) => res.json({ ok: true }));
  app.get('/orders-cap', requireCapability('orders', 'create'), (_req, res) => res.json({ ok: true }));
  app.get('/staff-deny-customer', denyCustomer, (_req, res) => res.json({ ok: true }));
  app.get('/staff-deny-portal', denyPortalRoles, (_req, res) => res.json({ ok: true }));

  const buyerRes = await request(app).get('/buyer-only');
  assert.equal(buyerRes.status, 200);

  const ordersRes = await request(app).get('/orders-cap');
  assert.equal(ordersRes.status, 200);

  const staffBlockedRes = await request(app).get('/staff-deny-customer');
  assert.equal(staffBlockedRes.status, 403);

  const portalBlockedRes = await request(app).get('/staff-deny-portal');
  assert.equal(portalBlockedRes.status, 403);

  // Verify Dealer document schema accepts AUTO_APPROVED and APPROVED mappingStatus without validation error
  const unlinkedDealer = new Dealer({ name: 'Test Shop', mappingStatus: 'AUTO_APPROVED', linkStatus: 'PORTAL_ONLY' });
  assert.equal(unlinkedDealer.validateSync(), undefined);
  const linkedDealer = new Dealer({ name: 'Test Shop 2', mappingStatus: 'APPROVED', linkStatus: 'MANUAL_LINKED' });
  assert.equal(linkedDealer.validateSync(), undefined);
});

test('Multi-format receivable parser handles BizAnalyst, shifted Tally tables, party summaries, freeform lines, CSV, and detects scanned PDFs', () => {
  // 1) Shifted / Landscape Tally ERP bill-wise table (different X coordinates + DD-MM-YYYY + INR currency)
  const makeItem = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y], width: str.length * 5 });
  const tallyItems = [
    makeItem('Party Name', 40, 720),
    makeItem('Bill Date', 260, 720),
    makeItem('Ref No', 360, 720),
    makeItem('Pending Amount', 500, 720),
    makeItem('Overdue Days', 640, 720),

    makeItem('MAHAVIR TRADERS', 40, 700),
    makeItem('15-11-2026', 260, 700),
    makeItem('INV-901', 360, 700),
    makeItem('₹18,500.50 Dr', 500, 700),
    makeItem('14', 640, 700),

    makeItem('SHREE ENTERPRISES', 40, 680),
    makeItem('01/12/2026', 260, 680),
    makeItem('INV-905', 360, 680),
    makeItem('Rs. 24,000/-', 500, 680),
    makeItem('0', 640, 680),
  ];
  const tallyParsed = parseReceivablePagesLines([groupPageItemsIntoLines(tallyItems)], 'TallyPrime-Receivable.pdf');
  assert.equal(tallyParsed.metadata.parse_strategy, 'dynamic_erp_table');
  assert.equal(tallyParsed.total_customers, 2);
  assert.equal(tallyParsed.total_amount, 42500.5);

  // 2) 2-column Ledger Summary table (Ledger Account | Closing Balance)
  const summaryItems = [
    makeItem('Ledger Account', 50, 720),
    makeItem('Closing Balance', 420, 720),
    makeItem('A1 COLLECTION VILEPARLE', 50, 700),
    makeItem('14,138.00', 420, 700),
    makeItem('ALFA MOBILE HUB', 50, 680),
    makeItem('9,250.00 Dr', 420, 680),
    makeItem('Grand Total', 50, 650),
    makeItem('23,388.00', 420, 650),
  ];
  const summaryParsed = parseReceivablePagesLines([groupPageItemsIntoLines(summaryItems)], 'PartySummary.pdf');
  assert.equal(summaryParsed.metadata.parse_strategy, 'dynamic_erp_table');
  assert.equal(summaryParsed.total_customers, 2);
  assert.equal(summaryParsed.total_amount, 23388);

  // 3) Headerless freeform line fallback
  const freeformItems = [
    makeItem('1. KIRAN ELECTRONICS ANDHERI', 40, 700),
    makeItem('Rs. 31,400', 420, 700),
    makeItem('2. BALAJI DISTRIBUTORS', 40, 680),
    makeItem('12,600.25', 420, 680),
  ];
  const freeformParsed = parseReceivablePagesLines([groupPageItemsIntoLines(freeformItems)], 'CustomSheet.pdf');
  assert.equal(freeformParsed.metadata.parse_strategy, 'generic_line_fallback');
  assert.equal(freeformParsed.total_customers, 2);
  assert.equal(freeformParsed.total_amount, 44000.25);

  // 4) Scanned PDF detection throws structured SCANNED_PDF error cleanly
  assert.throws(
    () => parseReceivablePagesLines([[]], 'ScannedScan.pdf'),
    (err) => err.code === 'SCANNED_PDF'
  );

  // 5) CSV / Excel export parsing
  const csvParsed = parseReceivableCsvBuffer(
    Buffer.from('Party Name,City,Pending Amount,Overdue Days\n"APEX ELECTRICALS",Mumbai,"15,200.00",12\nGrand Total,,15200,\n'),
    'Export.csv'
  );
  assert.equal(csvParsed.metadata.parse_strategy, 'csv_tabular');
  assert.equal(csvParsed.total_customers, 1);
  assert.equal(csvParsed.total_amount, 15200);
});

