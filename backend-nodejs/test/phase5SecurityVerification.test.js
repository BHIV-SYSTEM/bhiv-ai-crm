import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import authRoutes from '../src/routes/auth.js';
import userRoutes from '../src/routes/users.js';
import companyRoutes from '../src/routes/companies.js';
import productRoutes from '../src/routes/products.js';
import orderRoutes from '../src/routes/orders.js';
import orderFinanceRoutes from '../src/routes/orderFinance.js';
import inventoryRoutes from '../src/routes/inventory.js';
import godownRoutes from '../src/routes/godowns.js';
import supplierRoutes from '../src/routes/suppliers.js';
import dealerRoutes from '../src/routes/dealers.js';
import conversationRoutes from '../src/routes/conversations.js';
import emsRoutes from '../src/routes/ems.js';
import fieldAgentRoutes from '../src/routes/fieldAgent.js';
import fieldReviewsRoutes from '../src/routes/fieldReviews.js';
import llmQueryRoutes from '../src/routes/llmQuery.js';
import financialRoutes from '../src/routes/financial.js';
import notificationRoutes from '../src/routes/notifications.js';
import reportRoutes from '../src/routes/reports.js';
import setuRoutes from '../src/routes/setu.js';

import { generateToken } from '../src/middleware/auth.js';
import { reserveProductUnitsAtomic } from '../src/services/allocationService.js';
import { listPersistentAgentTasks } from '../src/services/fieldAgent/persistentFieldAgentTaskService.js';
import { tenantFilter, resolveRequestTenantId } from '../src/utils/tenantScope.js';
import {
  generateTenantDek,
  wrapTenantDek,
  unwrapTenantDek,
  encryptTenantPayload,
  decryptTenantPayload,
  resolveMasterKek,
} from '../src/utils/tenantEnvelopeCrypto.js';
import { redactUrlQuery, safeErrorSummary } from '../src/utils/logRedactor.js';
import { isOriginAllowed, strictCorsPreflightMiddleware } from '../src/utils/corsPolicy.js';
import {
  initRealtime,
  emitOrderEvent,
  emitConversationMessage,
} from '../src/services/realtimeService.js';
import { USER_ROLES } from '../src/config/constants.js';

import User from '../src/models/User.js';
import Company from '../src/models/Company.js';
import Product from '../src/models/Product.js';
import Supplier from '../src/models/Supplier.js';
import Godown from '../src/models/Godown.js';
import Order from '../src/models/Order.js';
import Dealer from '../src/models/Dealer.js';
import Notification from '../src/models/Notification.js';
import FieldAgentTask from '../src/models/FieldAgentTask.js';
import FieldAgentProofFile from '../src/models/FieldAgentProofFile.js';
import ArthaEventLog from '../src/models/ArthaEventLog.js';

const TENANT_A = 'comp_alpha_test';
const TENANT_B = 'comp_beta_test';

const IDS = {
  adminA: new mongoose.Types.ObjectId(),
  customerA: new mongoose.Types.ObjectId(),
  agentA: new mongoose.Types.ObjectId(),
  adminB: new mongoose.Types.ObjectId(),
  customerB: new mongoose.Types.ObjectId(),
  productA: new mongoose.Types.ObjectId(),
  productB: new mongoose.Types.ObjectId(),
  supplierB: new mongoose.Types.ObjectId(),
  godownB: new mongoose.Types.ObjectId(),
  orderA: new mongoose.Types.ObjectId(),
  orderB: new mongoose.Types.ObjectId(),
  dealerB: new mongoose.Types.ObjectId(),
  notifB: new mongoose.Types.ObjectId(),
};

const USERS = new Map([
  [String(IDS.adminA), { _id: IDS.adminA, name: 'Admin A', email: 'admin@alpha.test', role: USER_ROLES.ADMIN, tenant_id: TENANT_A, isActive: true, toPublicJSON() { return this; } }],
  [String(IDS.customerA), { _id: IDS.customerA, name: 'Customer A', email: 'cust@alpha.test', role: USER_ROLES.CUSTOMER, tenant_id: TENANT_A, isActive: true, shopDetails: { shopName: 'Alpha Shop', gstNumber: '27ALPHA1234A1Z5' }, toPublicJSON() { return this; } }],
  [String(IDS.agentA), { _id: IDS.agentA, name: 'Agent A', email: 'agent@alpha.test', role: USER_ROLES.FIELD_AGENT, tenant_id: TENANT_A, isActive: true, toPublicJSON() { return this; } }],
  [String(IDS.adminB), { _id: IDS.adminB, name: 'Admin B', email: 'admin@beta.test', role: USER_ROLES.ADMIN, tenant_id: TENANT_B, isActive: true, toPublicJSON() { return this; } }],
  [String(IDS.customerB), { _id: IDS.customerB, name: 'Customer B', email: 'cust@beta.test', role: USER_ROLES.CUSTOMER, tenant_id: TENANT_B, isActive: true, shopDetails: { shopName: 'Beta Shop', gstNumber: '27BETA1234B1Z5' }, toPublicJSON() { return this; } }],
]);

const COMPANIES = new Map([
  [TENANT_A, { tenant_id: TENANT_A, name: 'Company Alpha', code: 'ALPHA', isActive: true }],
  [TENANT_B, { tenant_id: TENANT_B, name: 'Company Beta', code: 'BETA', isActive: true }],
]);

const buildApp = () => {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/companies', companyRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/order-finance', orderFinanceRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/godowns', godownRoutes);
  app.use('/api/suppliers', supplierRoutes);
  app.use('/api/dealers', dealerRoutes);
  app.use('/api/dealers', conversationRoutes);
  app.use('/api/ems', emsRoutes);
  app.use('/api/field-agent', fieldAgentRoutes);
  app.use('/api/field-reviews', fieldReviewsRoutes);
  app.use('/api/llm-query', llmQueryRoutes);
  app.use('/api/financial', financialRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/setu', setuRoutes);
  return app;
};

const chainQuery = (value) => {
  const q = {
    select: () => q,
    populate: () => q,
    sort: () => q,
    limit: () => q,
    skip: () => q,
    session: () => q,
    lean: async () => value,
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  return q;
};

const withPhase5Harness = async (fn) => {
  const origSecret = process.env.JWT_SECRET;
  const origReady = mongoose.connection.readyState;
  const origUserFindById = User.findById;
  const origCompanyFindOne = Company.findOne;

  process.env.JWT_SECRET = 'phase5-verification-secret-key';
  mongoose.connection.readyState = 1;

  User.findById = (id) => chainQuery(USERS.get(String(id)) || null);
  Company.findOne = (query) => chainQuery(COMPANIES.get(query?.tenant_id) || null);

  try {
    await fn({
      app: buildApp(),
      tokenAdminA: generateToken(IDS.adminA),
      tokenCustA: generateToken(IDS.customerA),
      tokenAgentA: generateToken(IDS.agentA),
      tokenAdminB: generateToken(IDS.adminB),
    });
  } finally {
    mongoose.connection.readyState = origReady;
    User.findById = origUserFindById;
    Company.findOne = origCompanyFindOne;
    if (origSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = origSecret;
  }
};

test('Phase 5 Auth & Tenant Edge Cases: expired JWT, invalid tenant, missing tenant, spoofed headers/body, and unauthorized admin access', async () => {
  await withPhase5Harness(async ({ app, tokenAdminA, tokenCustA }) => {
    // Expired JWT -> 401
    const expiredToken = jwt.sign({ id: IDS.adminA }, process.env.JWT_SECRET, { expiresIn: '-10s' });
    const expiredRes = await request(app)
      .get('/api/products')
      .set('Authorization', `Bearer ${expiredToken}`);
    assert.equal(expiredRes.status, 401);

    // Invalid tenant identity (company does not exist) -> 403
    const ghostTenantUserId = new mongoose.Types.ObjectId();
    USERS.set(String(ghostTenantUserId), {
      _id: ghostTenantUserId,
      role: USER_ROLES.ADMIN,
      tenant_id: 'nonexistent_tenant_xyz',
      isActive: true,
    });
    const invalidTenantRes = await request(app)
      .get('/api/products')
      .set('Authorization', `Bearer ${generateToken(ghostTenantUserId)}`);
    USERS.delete(String(ghostTenantUserId));
    assert.equal(invalidTenantRes.status, 403);

    // Missing tenant identity in tenantScope fails closed (never falls back to DEFAULT_TENANT_ID)
    const missingTenantReq = { user: { role: USER_ROLES.ADMIN, tenant_id: '' }, headers: { 'x-tenant-id': TENANT_B }, query: {}, body: {} };
    assert.equal(resolveRequestTenantId(missingTenantReq), null);
    assert.deepEqual(tenantFilter(missingTenantReq), { tenant_id: '__unassigned_tenant__' });

    // Customer cannot access staff/admin routes
    for (const [method, url] of [
      ['get', '/api/users'],
      ['get', '/api/companies'],
      ['post', '/api/llm-query'],
      ['get', '/api/financial/expenses'],
      ['post', '/api/ems/restock-alert'],
      ['post', '/api/notifications/test-push'],
    ]) {
      const r = await request(app)[method](url).set('Authorization', `Bearer ${tokenCustA}`).send({ query: 'test' });
      assert.equal(r.status, 403, `Expected 403 for customer on ${method.toUpperCase()} ${url}, got ${r.status}`);
    }

    // Manipulated X-Tenant-Id header & request body tenant_id ignored for Company A admin
    const origProdCreate = Product.create;
    let createdPayload = null;
    Product.create = async (doc) => {
      createdPayload = doc;
      return { ...doc, _id: IDS.productA };
    };
    try {
      const createRes = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${tokenAdminA}`)
        .set('X-Tenant-Id', TENANT_B)
        .send({
          tenant_id: TENANT_B,
          name: 'Alpha Widget',
          sku: 'ALP-1',
          costPrice: 10,
          sellingPrice: 20,
          stockQuantity: 50,
          minThreshold: 5,
        });
      assert.equal(createRes.status, 201);
      assert.equal(createdPayload.tenant_id, TENANT_A);
    } finally {
      Product.create = origProdCreate;
    }
  });
});

test('Phase 5 Cross-Tenant Isolation: Orders, Invoices, Products, Suppliers, Inventory, Warehouses, Dealers, Notifications, Reports, Users', async () => {
  await withPhase5Harness(async ({ app, tokenAdminA, tokenCustA }) => {
    const origProdFindById = Product.findById;
    const origSupFindById = Supplier.findById;
    const origGodownFindById = Godown.findById;
    const origOrderFindById = Order.findById;
    const origOrderFindOne = Order.findOne;
    const origDealerFindById = Dealer.findById;
    const origUserFindOne = User.findOne;
    const origNotifFindOneAndUpdate = Notification.findOneAndUpdate;
    const origOrderFind = Order.find;
    const origDealerFind = Dealer.find;

    Product.findById = (id) => chainQuery(String(id) === String(IDS.productB) ? { _id: IDS.productB, tenant_id: TENANT_B, stockQuantity: 100, reservedQuantity: 0 } : null);
    Supplier.findById = (id) => chainQuery(String(id) === String(IDS.supplierB) ? { _id: IDS.supplierB, tenant_id: TENANT_B, name: 'Beta Sup' } : null);
    Godown.findById = (id) => chainQuery(String(id) === String(IDS.godownB) ? { _id: IDS.godownB, tenant_id: TENANT_B, name: 'Beta Godown', code: 'BG1' } : null);
    Order.findById = (id) => {
      if (String(id) === String(IDS.orderB)) return chainQuery({ _id: IDS.orderB, tenant_id: TENANT_B, customerId: IDS.customerB, orderNumber: 'ORD-B' });
      if (String(id) === String(IDS.orderA)) return chainQuery({ _id: IDS.orderA, tenant_id: TENANT_A, customerId: IDS.customerA, orderNumber: 'ORD-A' });
      return chainQuery(null);
    };
    Order.findOne = (q) => chainQuery(q.tenant_id === TENANT_B ? { _id: IDS.orderB, tenant_id: TENANT_B } : null);
    Dealer.findById = (id) => chainQuery(String(id) === String(IDS.dealerB) ? { _id: IDS.dealerB, tenant_id: TENANT_B, name: 'Beta Dealer' } : null);
    User.findOne = () => chainQuery(null);
    Notification.findOneAndUpdate = (q) => chainQuery(q.tenant_id === TENANT_B ? { _id: IDS.notifB } : null);

    const capturedReportQueries = [];
    Order.find = (q) => {
      capturedReportQueries.push(q);
      return chainQuery([]);
    };
    Dealer.find = (q) => {
      capturedReportQueries.push(q);
      return chainQuery([]);
    };

    try {
      // Negative cross-tenant checks
      assert.equal((await request(app).get(`/api/products/${IDS.productB}`).set('Authorization', `Bearer ${tokenAdminA}`)).status, 403);
      assert.equal((await request(app).put(`/api/products/${IDS.productB}`).set('Authorization', `Bearer ${tokenAdminA}`).send({ sellingPrice: 1 })).status, 403);
      assert.equal((await request(app).delete(`/api/products/${IDS.productB}`).set('Authorization', `Bearer ${tokenAdminA}`)).status, 403);
      assert.equal((await request(app).put(`/api/suppliers/${IDS.supplierB}`).set('Authorization', `Bearer ${tokenAdminA}`).send({ name: 'Hijack' })).status, 403);
      assert.equal((await request(app).delete(`/api/suppliers/${IDS.supplierB}`).set('Authorization', `Bearer ${tokenAdminA}`)).status, 403);
      assert.equal((await request(app).post('/api/inventory/adjust').set('Authorization', `Bearer ${tokenAdminA}`).send({ productId: String(IDS.productB), quantity: 5, changeType: 'MANUAL' })).status, 403);
      assert.equal((await request(app).post('/api/godowns/stock').set('Authorization', `Bearer ${tokenAdminA}`).send({ productId: String(IDS.productB), godownId: String(IDS.godownB), quantity: 10 })).status, 403);
      assert.equal((await request(app).get(`/api/orders/${IDS.orderB}`).set('Authorization', `Bearer ${tokenAdminA}`)).status, 403);
      assert.equal((await request(app).get(`/api/order-finance/${IDS.orderB}`).set('Authorization', `Bearer ${tokenAdminA}`)).status, 404);
      assert.equal((await request(app).get(`/api/dealers/${IDS.dealerB}`).set('Authorization', `Bearer ${tokenAdminA}`)).status, 403);
      assert.equal((await request(app).get(`/api/dealers/${IDS.dealerB}/messages`).set('Authorization', `Bearer ${tokenAdminA}`)).status, 403);
      assert.equal((await request(app).get(`/api/users/${IDS.adminB}`).set('Authorization', `Bearer ${tokenAdminA}`)).status, 403);
      assert.equal((await request(app).put(`/api/notifications/${IDS.notifB}/read`).set('Authorization', `Bearer ${tokenAdminA}`)).status, 404);

      // Atomic stock reservation rejects missing tenantId
      await assert.rejects(
        () => reserveProductUnitsAtomic({ productId: IDS.productB, requestedQty: 1 }),
        /tenantId is required/
      );

      // Reports strictly filter by Company A tenant_id
      const repRes = await request(app)
        .get('/api/reports/repeat-orders')
        .set('Authorization', `Bearer ${tokenAdminA}`)
        .set('X-Tenant-Id', TENANT_B);
      assert.equal(repRes.status, 200);
      assert.ok(capturedReportQueries.every((q) => q.tenant_id === TENANT_A));

      // Positive: Company A customer can view own order
      const ownOrderRes = await request(app)
        .get(`/api/orders/${IDS.orderA}`)
        .set('Authorization', `Bearer ${tokenCustA}`);
      assert.equal(ownOrderRes.status, 200);
    } finally {
      Product.findById = origProdFindById;
      Supplier.findById = origSupFindById;
      Godown.findById = origGodownFindById;
      Order.findById = origOrderFindById;
      Order.findOne = origOrderFindOne;
      Dealer.findById = origDealerFindById;
      User.findOne = origUserFindOne;
      Notification.findOneAndUpdate = origNotifFindOneAndUpdate;
      Order.find = origOrderFind;
      Dealer.find = origDealerFind;
    }
  });
});

test('Phase 5 Cross-Tenant Isolation: Field Agent tasks, Proof Images, AI Queries, and SETU integrations', async () => {
  await withPhase5Harness(async ({ app, tokenAdminA }) => {
    const origTaskFind = FieldAgentTask.find;
    const origTaskFindOne = FieldAgentTask.findOne;
    const origProofFindOne = FieldAgentProofFile.findOne;
    const origProdCount = Product.countDocuments;
    const origOrderCount = Order.countDocuments;

    let capturedTaskListQuery = null;
    const aiQueries = [];

    FieldAgentTask.find = (q) => {
      capturedTaskListQuery = q;
      return chainQuery([]);
    };
    FieldAgentTask.findOne = (q) => {
      if (q['proof.fileReference']) {
        return chainQuery({ tenantId: TENANT_B, assignedAgentId: IDS.agentA });
      }
      return chainQuery(q.tenantId === TENANT_B ? { taskId: 'TASK-B', tenantId: TENANT_B } : null);
    };
    FieldAgentProofFile.findOne = () =>
      chainQuery({
        fileReference: 'proof:11111111-1111-1111-1111-111111111111',
        tenantId: TENANT_B,
        mimeType: 'image/png',
        data: Buffer.from('89504e470d0a1a0a', 'hex'),
      });
    Product.countDocuments = async (q) => {
      aiQueries.push({ model: 'Product', q });
      return 3;
    };
    Order.countDocuments = async (q) => {
      aiQueries.push({ model: 'Order', q });
      return 7;
    };

    try {
      // Field Agent task list never has cross-tenant exception (even for tenant_sampada_001)
      await listPersistentAgentTasks({ agentId: String(IDS.adminA), tenantId: 'tenant_sampada_001', role: 'admin' });
      assert.deepEqual(capturedTaskListQuery, { tenantId: 'tenant_sampada_001' });

      // Field review cross-tenant task blocked
      const revRes = await request(app)
        .get('/api/field-reviews/TASK-B')
        .set('Authorization', `Bearer ${tokenAdminA}`);
      assert.equal(revRes.status, 404);

      // Proof image: unauthenticated -> 401; Company A requesting Company B proof -> 403
      const unauthProof = await request(app).get('/api/field-agent/proof/proof:11111111-1111-1111-1111-111111111111');
      assert.equal(unauthProof.status, 401);

      const crossProof = await request(app)
        .get('/api/field-agent/proof/proof:11111111-1111-1111-1111-111111111111')
        .set('Authorization', `Bearer ${tokenAdminA}`);
      assert.equal(crossProof.status, 403);

      // Positive: Company A proof image returns 200 with private no-store cache headers
      FieldAgentProofFile.findOne = () =>
        chainQuery({
          fileReference: 'proof:22222222-2222-2222-2222-222222222222',
          tenantId: TENANT_A,
          mimeType: 'image/png',
          data: Buffer.from('89504e470d0a1a0a', 'hex'),
        });
      FieldAgentTask.findOne = () => chainQuery({ tenantId: TENANT_A, assignedAgentId: IDS.agentA });
      const ownProof = await request(app)
        .get('/api/field-agent/proof/proof:22222222-2222-2222-2222-222222222222')
        .set('Authorization', `Bearer ${tokenAdminA}`);
      assert.equal(ownProof.status, 200);
      assert.equal(ownProof.headers['cache-control'], 'private, no-store');

      // AI query scopes all DB counts strictly to TENANT_A
      const aiRes = await request(app)
        .post('/api/llm-query')
        .set('Authorization', `Bearer ${tokenAdminA}`)
        .send({ query: 'How many products do I have?' });
      assert.equal(aiRes.status, 200);
      assert.ok(aiQueries.length > 0 && aiQueries.every((item) => item.q.tenant_id === TENANT_A));

      // SETU Mitra query rejects cross-tenant body spoofing
      const mitraRes = await request(app)
        .post('/api/setu/mitra/query')
        .set('Authorization', `Bearer ${tokenAdminA}`)
        .send({ tenant_id: TENANT_B, store_id: 'STR_1', query: 'summary' });
      assert.equal(mitraRes.status, 403);
    } finally {
      FieldAgentTask.find = origTaskFind;
      FieldAgentTask.findOne = origTaskFindOne;
      FieldAgentProofFile.findOne = origProofFindOne;
      Product.countDocuments = origProdCount;
      Order.countDocuments = origOrderCount;
    }
  });
});

test('Phase 4 Crypto & Log Redaction: per-tenant envelope encryption isolates tenants and log redactor scrubs secrets', () => {
  const masterKek = resolveMasterKek('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef');
  const dekA = generateTenantDek();
  const dekB = generateTenantDek();

  const wrappedA = wrapTenantDek({ dek: dekA, tenantId: TENANT_A, masterKek });
  const unwrappedA = unwrapTenantDek({ envelope: wrappedA, tenantId: TENANT_A, masterKek });
  assert.deepEqual(unwrappedA, dekA);

  // Wrapped DEK for Company A cannot be unwrapped as Company B (AAD mismatch)
  assert.throws(() => unwrapTenantDek({ envelope: wrappedA, tenantId: TENANT_B, masterKek }));

  // Ciphertext encrypted for Company A cannot be decrypted by Company B's DEK or AAD
  const encrypted = encryptTenantPayload({ plaintext: 'CONFIDENTIAL_INVOICE_123', dek: dekA, tenantId: TENANT_A });
  assert.equal(decryptTenantPayload({ encrypted, dek: dekA, tenantId: TENANT_A }), 'CONFIDENTIAL_INVOICE_123');
  assert.throws(() => decryptTenantPayload({ encrypted, dek: dekB, tenantId: TENANT_A }));
  assert.throws(() => decryptTenantPayload({ encrypted, dek: dekA, tenantId: TENANT_B }));

  // Log redaction strips tokens, query strings, and Mongo URIs
  assert.equal(redactUrlQuery('/api/auth/sso/artha?ticket=secret-ticket-123'), '/api/auth/sso/artha?[REDACTED]');
  const sampleUri = 'mongodb+srv://' + 'u:p' + '@host/db';
  const summary = safeErrorSummary(new Error(`Failed with Bearer eyJhbGciOiJIUzI1NiJ9.abc.def and ${sampleUri}`));
  assert.equal(summary.message.includes('eyJhbGciOiJIUzI1NiJ9'), false);
  assert.equal(summary.message.includes('u:p@host'), false);
});

test('Phase 3/Audit CORS Policy: rejects untrusted origins and enforces strict domain allowlist', async () => {
  const prodEnv = { NODE_ENV: 'production', CORS_ORIGINS: '' };
  assert.equal(isOriginAllowed('https://setu.blackholeinfiverse.com', prodEnv), true);
  assert.equal(isOriginAllowed('https://ai-crm-sigma-five.vercel.app', prodEnv), true);
  assert.equal(isOriginAllowed('https://evil.example.com', prodEnv), false);
  assert.equal(isOriginAllowed('https://evil-blackholeinfiverse.com', prodEnv), false);
  assert.equal(isOriginAllowed('http://localhost:5173', prodEnv), false);

  const corsApp = express();
  corsApp.use(strictCorsPreflightMiddleware(prodEnv));
  corsApp.get('/ping', (_req, res) => res.json({ ok: true }));

  const blocked = await request(corsApp).get('/ping').set('Origin', 'https://evil.example.com');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers['access-control-allow-origin'], undefined);

  const allowed = await request(corsApp).get('/ping').set('Origin', 'https://setu.blackholeinfiverse.com');
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers['access-control-allow-origin'], 'https://setu.blackholeinfiverse.com');
});

test('Phase 5 Cross-Tenant Isolation (Socket.IO): enforces auth, blocks cross-tenant dealer:subscribe, and isolates events', async () => {
  await withPhase5Harness(async ({ tokenAdminA, tokenAdminB }) => {
    const origDealerFindOne = Dealer.findOne;
    Dealer.findOne = (q) =>
      chainQuery(
        String(q?._id) === String(IDS.dealerB) && q?.tenant_id === TENANT_B
          ? { _id: IDS.dealerB, tenant_id: TENANT_B, customerUserId: IDS.customerB }
          : null
      );

    const server = http.createServer();
    const io = initRealtime(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}/socket.io/?EIO=4&transport=polling`;

    const connectPolling = async (token) => {
      const openRes = await fetch(baseUrl);
      const openBody = await openRes.text();
      assert.equal(openBody.startsWith('0'), true);
      const { sid } = JSON.parse(openBody.slice(1));

      const connectPacket = token ? `40${JSON.stringify({ token })}` : '40';
      await fetch(`${baseUrl}&sid=${encodeURIComponent(sid)}`, {
        method: 'POST',
        body: connectPacket,
      });

      const pollRes = await fetch(`${baseUrl}&sid=${encodeURIComponent(sid)}`);
      const pollText = await pollRes.text();
      return { sid, pollText };
    };

    try {
      // 1. Missing token rejected by Socket.IO auth middleware
      const unauth = await connectPolling(null);
      assert.match(unauth.pollText, /^44.*"Unauthorized: missing token"/);

      // 2. Database outage fails closed for Socket.IO auth
      mongoose.connection.readyState = 0;
      const dbDown = await connectPolling(tokenAdminA);
      assert.match(dbDown.pollText, /^44.*"Unauthorized: database unavailable"/);
      mongoose.connection.readyState = 1;

      // 3. Company A and Company B authenticate cleanly
      const clientA = await connectPolling(tokenAdminA);
      assert.match(clientA.pollText, /^40/);
      const clientB = await connectPolling(tokenAdminB);
      assert.match(clientB.pollText, /^40/);

      // 4. Company A cannot subscribe to Company B dealer room (cross-tenant rejection)
      await fetch(`${baseUrl}&sid=${encodeURIComponent(clientA.sid)}`, {
        method: 'POST',
        body: `420${JSON.stringify(['dealer:subscribe', String(IDS.dealerB)])}`,
      });
      const subAckA = await (await fetch(`${baseUrl}&sid=${encodeURIComponent(clientA.sid)}`)).text();
      assert.match(subAckA, /^430/);
      const [ackPayloadA] = JSON.parse(subAckA.slice(3));
      assert.equal(ackPayloadA.ok, false);
      assert.match(ackPayloadA.error, /Forbidden/);

      // 5. Company B subscribes cleanly to its own dealer room
      await fetch(`${baseUrl}&sid=${encodeURIComponent(clientB.sid)}`, {
        method: 'POST',
        body: `421${JSON.stringify(['dealer:subscribe', String(IDS.dealerB)])}`,
      });
      const subAckB = await (await fetch(`${baseUrl}&sid=${encodeURIComponent(clientB.sid)}`)).text();
      assert.match(subAckB, /^431/);
      const [ackPayloadB] = JSON.parse(subAckB.slice(3));
      assert.equal(ackPayloadB.ok, true);

      // 6. Events emitted for Tenant B arrive only on Tenant B socket, never on Tenant A socket
      const pollWaitA = fetch(`${baseUrl}&sid=${encodeURIComponent(clientA.sid)}`, {
        signal: AbortSignal.timeout(350),
      }).then((r) => r.text()).catch(() => '');

      const pollWaitB = fetch(`${baseUrl}&sid=${encodeURIComponent(clientB.sid)}`, {
        signal: AbortSignal.timeout(1500),
      }).then((r) => r.text());

      await new Promise((resolve) => setTimeout(resolve, 40));
      emitOrderEvent(TENANT_B, 'order:created', { order: { _id: IDS.orderB } });
      emitConversationMessage(TENANT_B, IDS.dealerB, { body: 'Tenant B secret reply' });

      const [receivedA, receivedB] = await Promise.all([pollWaitA, pollWaitB]);
      assert.equal(receivedA.includes('order:created'), false);
      assert.equal(receivedA.includes('Tenant B secret reply'), false);
      assert.equal(receivedB.includes('order:created') || receivedB.includes('Tenant B secret reply'), true);
    } finally {
      Dealer.findOne = origDealerFindOne;
      await new Promise((resolve) => io.close(() => resolve()));
      await new Promise((resolve) => server.close(() => resolve()));
    }
  });
});
