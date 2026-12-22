import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';

import authRoutes from '../src/routes/auth.js';
import orderFinanceRoutes from '../src/routes/orderFinance.js';
import emsRoutes from '../src/routes/ems.js';
import { protect, generateToken } from '../src/middleware/auth.js';
import { bootstrapPlatform } from '../src/utils/bootstrapPlatform.js';
import User from '../src/models/User.js';
import Company from '../src/models/Company.js';
import Order from '../src/models/Order.js';
import ArthaEventLog from '../src/models/ArthaEventLog.js';
import Product from '../src/models/Product.js';
import Supplier from '../src/models/Supplier.js';
import EmailLog from '../src/models/EmailLog.js';
import emailService from '../src/services/emailService.js';
import { USER_ROLES } from '../src/config/constants.js';

const buildTestApp = () => {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/order-finance', orderFinanceRoutes);
  app.use('/api/ems', emsRoutes);
  app.get('/api/protected-check', protect, (req, res) => {
    res.json({ success: true, userId: String(req.user._id), tenant_id: req.user.tenant_id });
  });
  return app;
};

const withPatchedEnvAndDb = async (fn) => {
  const origSecret = process.env.JWT_SECRET;
  const origReadyState = mongoose.connection.readyState;
  process.env.JWT_SECRET = 'phase1-security-test-secret-key';
  try {
    await fn();
  } finally {
    mongoose.connection.readyState = origReadyState;
    if (origSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = origSecret;
  }
};

test('1.1 Auth: login during DB outage fails closed with 503 and never mints standalone admin token', async () => {
  await withPatchedEnvAndDb(async () => {
    mongoose.connection.readyState = 0;
    const app = buildTestApp();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@company.com', password: 'wrong-password' });

    assert.equal(res.status, 503);
    assert.equal(res.body.success, false);
    assert.equal(res.body.data, undefined);
  });
});

test('1.1 Auth: login with wrong password fails with 401 when DB is live', async () => {
  await withPatchedEnvAndDb(async () => {
    mongoose.connection.readyState = 1;
    const origFindOne = User.findOne;
    User.findOne = () => ({
      select: async () => ({
        _id: new mongoose.Types.ObjectId(),
        email: 'user@compA.test',
        role: USER_ROLES.ADMIN,
        tenant_id: 'comp_a',
        isActive: true,
        comparePassword: async () => false,
      }),
    });

    try {
      const app = buildTestApp();
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'user@compA.test', password: 'BadPassword!' });
      assert.equal(res.status, 401);
      assert.equal(res.body.success, false);
    } finally {
      User.findOne = origFindOne;
    }
  });
});

test('1.1 Auth: protect fails closed on DB outage (503) and rejects fabricated/nonexistent/deleted/disabled users after reconnect', async () => {
  await withPatchedEnvAndDb(async () => {
    const app = buildTestApp();
    const realId = new mongoose.Types.ObjectId();
    const validToken = generateToken(realId);

    // 1) DB offline -> 503
    mongoose.connection.readyState = 0;
    const offlineRes = await request(app)
      .get('/api/protected-check')
      .set('Authorization', `Bearer ${validToken}`);
    assert.equal(offlineRes.status, 503);

    // 2) Reconnect DB -> fabricated standalone token ID (non-ObjectId) rejected 401
    mongoose.connection.readyState = 1;
    const standaloneToken = jwt.sign({ id: 'usr_standalone_001' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const standaloneRes = await request(app)
      .get('/api/protected-check')
      .set('Authorization', `Bearer ${standaloneToken}`);
    assert.equal(standaloneRes.status, 401);

    // 3) Valid JWT for nonexistent user -> 401
    const origUserFindById = User.findById;
    const origCompanyFindOne = Company.findOne;
    User.findById = () => ({ select: async () => null });
    try {
      const missingRes = await request(app)
        .get('/api/protected-check')
        .set('Authorization', `Bearer ${validToken}`);
      assert.equal(missingRes.status, 401);

      // 4) Disabled user -> 403
      User.findById = () => ({
        select: async () => ({
          _id: realId,
          role: USER_ROLES.ADMIN,
          tenant_id: 'comp_a',
          isActive: false,
        }),
      });
      const disabledRes = await request(app)
        .get('/api/protected-check')
        .set('Authorization', `Bearer ${validToken}`);
      assert.equal(disabledRes.status, 403);

      // 5) Soft-deleted user -> 401
      User.findById = () => ({
        select: async () => ({
          _id: realId,
          role: USER_ROLES.ADMIN,
          tenant_id: 'comp_a',
          isActive: true,
          isDeleted: true,
        }),
      });
      const deletedRes = await request(app)
        .get('/api/protected-check')
        .set('Authorization', `Bearer ${validToken}`);
      assert.equal(deletedRes.status, 401);

      // 6) Active user with valid active company -> 200
      User.findById = () => ({
        select: async () => ({
          _id: realId,
          role: USER_ROLES.ADMIN,
          tenant_id: 'comp_a',
          isActive: true,
        }),
      });
      Company.findOne = () => ({
        select: () => ({
          lean: async () => ({ tenant_id: 'comp_a', name: 'Company A', code: 'COMPA', isActive: true }),
        }),
      });
      const okRes = await request(app)
        .get('/api/protected-check')
        .set('Authorization', `Bearer ${validToken}`);
      assert.equal(okRes.status, 200);
      assert.equal(okRes.body.tenant_id, 'comp_a');
    } finally {
      User.findById = origUserFindById;
      Company.findOne = origCompanyFindOne;
    }
  });
});

test('1.2 Bootstrap: does not create predictable SuperAdmin@123 account or silently backfill tenant data', async () => {
  await withPatchedEnvAndDb(async () => {
    mongoose.connection.readyState = 1;
    const origSuperEmail = process.env.SUPER_ADMIN_EMAIL;
    const origSuperPass = process.env.SUPER_ADMIN_PASSWORD;
    delete process.env.SUPER_ADMIN_EMAIL;
    delete process.env.SUPER_ADMIN_PASSWORD;

    const createdUsers = [];
    let backfillCalled = false;

    const origCompCount = Company.countDocuments;
    const origUserFindOne = User.findOne;
    const origUserCreate = User.create;
    const origProductCol = Product.collection;
    const origSupplierCol = Supplier.collection;
    const origOrderUpdateMany = Order.updateMany;

    Company.countDocuments = async () => 1;
    User.findOne = () => ({ select: async () => null });
    User.create = async (doc) => {
      createdUsers.push(doc);
      return doc;
    };
    Order.updateMany = async () => {
      backfillCalled = true;
      return { modifiedCount: 0 };
    };
    Object.defineProperty(Product, 'collection', {
      configurable: true,
      value: { name: 'products', indexes: async () => [] },
    });
    Object.defineProperty(Supplier, 'collection', {
      configurable: true,
      value: { name: 'suppliers', indexes: async () => [] },
    });

    try {
      await bootstrapPlatform();
      assert.equal(createdUsers.length, 0);
      assert.equal(backfillCalled, false);

      // Weak/default SuperAdmin@123 must also be rejected
      process.env.SUPER_ADMIN_EMAIL = 'super@test.local';
      process.env.SUPER_ADMIN_PASSWORD = 'SuperAdmin@123';
      await bootstrapPlatform({ force: true });
      assert.equal(createdUsers.length, 0);

      // Strong explicit credentials provision once without logging password
      process.env.SUPER_ADMIN_PASSWORD = 'V3ryStr0ng!Unique#Pass99';
      await bootstrapPlatform({ force: true });
      assert.equal(createdUsers.length, 1);
      assert.equal(createdUsers[0].email, 'super@test.local');
      assert.equal(createdUsers[0].role, USER_ROLES.SUPER_ADMIN);
    } finally {
      Company.countDocuments = origCompCount;
      User.findOne = origUserFindOne;
      User.create = origUserCreate;
      Order.updateMany = origOrderUpdateMany;
      Object.defineProperty(Product, 'collection', { configurable: true, value: origProductCol });
      Object.defineProperty(Supplier, 'collection', { configurable: true, value: origSupplierCol });
      if (origSuperEmail !== undefined) process.env.SUPER_ADMIN_EMAIL = origSuperEmail;
      if (origSuperPass !== undefined) process.env.SUPER_ADMIN_PASSWORD = origSuperPass;
    }
  });
});

test('1.3 Order Finance IDOR: Company A admin cannot retrieve Company B order finance by known orderId', async () => {
  await withPatchedEnvAndDb(async () => {
    mongoose.connection.readyState = 1;
    const app = buildTestApp();
    const companyAUserId = new mongoose.Types.ObjectId();
    const companyBOrderId = new mongoose.Types.ObjectId();
    const tokenA = generateToken(companyAUserId);

    const origUserFindById = User.findById;
    const origCompanyFindOne = Company.findOne;
    const origOrderFindOne = Order.findOne;
    const origArthaFindOne = ArthaEventLog.findOne;

    let capturedOrderQuery = null;

    User.findById = () => ({
      select: async () => ({
        _id: companyAUserId,
        role: USER_ROLES.ADMIN,
        tenant_id: 'comp_a',
        isActive: true,
      }),
    });
    Company.findOne = () => ({
      select: () => ({
        lean: async () => ({ tenant_id: 'comp_a', name: 'Company A', code: 'COMPA', isActive: true }),
      }),
    });
    Order.findOne = async (query) => {
      capturedOrderQuery = query;
      return query.tenant_id === 'comp_b'
        ? { _id: companyBOrderId, tenant_id: 'comp_b', orderNumber: 'ORD-B-1', status: 'PLACED' }
        : null;
    };
    ArthaEventLog.findOne = () => ({ sort: async () => null });

    try {
      const res = await request(app)
        .get(`/api/order-finance/${companyBOrderId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      assert.equal(res.status, 404);
      assert.equal(capturedOrderQuery?.tenant_id, 'comp_a');
    } finally {
      User.findById = origUserFindById;
      Company.findOne = origCompanyFindOne;
      Order.findOne = origOrderFindOne;
      ArthaEventLog.findOne = origArthaFindOne;
    }
  });
});

test('1.4 EMS Restock IDOR: Company A cannot trigger restock alert using Company B productId or supplierId', async () => {
  await withPatchedEnvAndDb(async () => {
    mongoose.connection.readyState = 1;
    const app = buildTestApp();
    const companyAUserId = new mongoose.Types.ObjectId();
    const companyBProductId = new mongoose.Types.ObjectId();
    const companyBSupplierId = new mongoose.Types.ObjectId();
    const companyAProductId = new mongoose.Types.ObjectId();
    const tokenA = generateToken(companyAUserId);

    const origUserFindById = User.findById;
    const origCompanyFindOne = Company.findOne;
    const origProductFindOne = Product.findOne;
    const origSupplierFindOne = Supplier.findOne;
    const origEmailLogCreate = EmailLog.create;
    const origSendRestock = emailService.sendRestockEmail;

    let emailsSent = 0;
    const createdLogs = [];

    User.findById = () => ({
      select: async () => ({
        _id: companyAUserId,
        role: USER_ROLES.ADMIN,
        tenant_id: 'comp_a',
        isActive: true,
      }),
    });
    Company.findOne = () => ({
      select: () => ({
        lean: async () => ({ tenant_id: 'comp_a', name: 'Company A', code: 'COMPA', isActive: true }),
      }),
    });
    Product.findOne = async (query) => {
      if (String(query._id) === String(companyAProductId) && query.tenant_id === 'comp_a') {
        return {
          _id: companyAProductId,
          tenant_id: 'comp_a',
          name: 'Widget A',
          sku: 'WID-A',
          stockQuantity: 2,
          minThreshold: 10,
          unit: 'units',
          supplier: { email: 'supplierA@example.com' },
        };
      }
      return null;
    };
    Supplier.findOne = async (query) => {
      if (query.email === 'supplierb@example.com' && query.tenant_id?.$ne === 'comp_a') {
        return { _id: companyBSupplierId };
      }
      return null;
    };
    EmailLog.create = async (doc) => {
      createdLogs.push(doc);
      return doc;
    };
    emailService.sendRestockEmail = async () => {
      emailsSent += 1;
      return { success: true, messageId: 'msg-1' };
    };

    try {
      // Cross-tenant productId blocked
      const resProd = await request(app)
        .post('/api/ems/restock-alert')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ productId: String(companyBProductId), supplierEmail: 'any@example.com' });
      assert.equal(resProd.status, 404);
      assert.equal(emailsSent, 0);

      // Cross-tenant supplierId blocked
      const resSup = await request(app)
        .post('/api/ems/restock-alert')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ supplierId: String(companyBSupplierId), productName: 'Test' });
      assert.equal(resSup.status, 404);
      assert.equal(emailsSent, 0);

      // Cross-tenant supplier email blocked
      const resForeignEmail = await request(app)
        .post('/api/ems/restock-alert')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ supplierEmail: 'supplierB@example.com', productName: 'Test' });
      assert.equal(resForeignEmail.status, 403);
      assert.equal(emailsSent, 0);

      // Own product succeeds and tags EmailLog with tenant_id = comp_a
      const resOwn = await request(app)
        .post('/api/ems/restock-alert')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ productId: String(companyAProductId) });
      assert.equal(resOwn.status, 200);
      assert.equal(emailsSent, 1);
      assert.equal(createdLogs.length, 1);
      assert.equal(createdLogs[0].tenant_id, 'comp_a');
    } finally {
      User.findById = origUserFindById;
      Company.findOne = origCompanyFindOne;
      Product.findOne = origProductFindOne;
      Supplier.findOne = origSupplierFindOne;
      EmailLog.create = origEmailLogCreate;
      emailService.sendRestockEmail = origSendRestock;
    }
  });
});
