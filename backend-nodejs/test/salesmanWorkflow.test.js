import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import request from 'supertest';

import { USER_ROLES } from '../src/config/constants.js';
import {
  SALESMAN_GEOFENCE_RADIUS_METERS,
  evaluateSalesmanGeofence,
  getPdfShopsList,
  findPdfShopById,
} from '../src/services/salesmanService.js';
import { DEFAULT_TENANT_ID } from '../src/config/constants.js';
import { ensureVapidKeys } from '../src/services/pushNotificationService.js';
import salesmanRoutes from '../src/routes/salesman.js';
import adminSalesmanRoutes from '../src/routes/adminSalesman.js';

test('USER_ROLES includes salesman alongside existing roles', () => {
  assert.equal(USER_ROLES.SALESMAN, 'salesman');
  assert.equal(USER_ROLES.FIELD_AGENT, 'field_agent');
  assert.equal(USER_ROLES.ADMIN, 'admin');
});

test('uses a 500 metre geofence radius for salesman check-in', () => {
  assert.equal(SALESMAN_GEOFENCE_RADIUS_METERS, 500);
});

test('allows salesman check-in inside 500m radius', () => {
  const shopLocation = { lat: 19.1185, lng: 72.8480 };
  // ~111m north
  const nearby = { lat: 19.1195, lng: 72.8480 };
  const result = evaluateSalesmanGeofence({
    salesmanLocation: nearby,
    shopLocation,
    accuracyMeters: 15,
  });

  assert.equal(result.allowed, true);
  assert.equal(result.outcome, 'CHECK_IN_CONFIRMED');
  assert.equal(result.radiusMeters, 500);
  assert.ok(result.distanceMeters > 90 && result.distanceMeters < 130);
});

test('rejects salesman check-in outside 500m radius', () => {
  const shopLocation = { lat: 19.1185, lng: 72.8480 };
  // ~667m north
  const farAway = { lat: 19.1245, lng: 72.8480 };
  const result = evaluateSalesmanGeofence({
    salesmanLocation: farAway,
    shopLocation,
    accuracyMeters: 10,
  });

  assert.equal(result.allowed, false);
  assert.equal(result.outcome, 'OUTSIDE_500M_RADIUS');
  assert.ok(result.distanceMeters > 500);
});

test('rejects invalid accuracy or coordinates for salesman check-in', () => {
  const shopLocation = { lat: 19.1185, lng: 72.8480 };

  const badAcc = evaluateSalesmanGeofence({
    salesmanLocation: shopLocation,
    shopLocation,
    accuracyMeters: -5,
  });
  assert.equal(badAcc.allowed, false);
  assert.equal(badAcc.outcome, 'REJECTED_INVALID_ACCURACY');

  const badCoords = evaluateSalesmanGeofence({
    salesmanLocation: { lat: 999, lng: 72.848 },
    shopLocation,
    accuracyMeters: 10,
  });
  assert.equal(badCoords.allowed, false);
  assert.equal(badCoords.outcome, 'REJECTED_INVALID_COORDINATES');
});

test('loads shops from active PDF receivables ledger with 500m geofence', async () => {
  const { shops } = await getPdfShopsList(DEFAULT_TENANT_ID);
  assert.ok(Array.isArray(shops));
  assert.ok(shops.length > 0, 'Expected at least one shop from PDF ledger');

  const first = shops[0];
  assert.ok(first.id);
  assert.ok(first.name);
  assert.equal(first.geofence.radiusMeters, 500);
  assert.ok(Number.isFinite(first.geofence.lat));
  assert.ok(Number.isFinite(first.geofence.lng));

  const found = await findPdfShopById(first.id, DEFAULT_TENANT_ID);
  assert.equal(found?.id, first.id);
});

test('generates valid VAPID keys for Web Push notifications', async () => {
  const keys = await ensureVapidKeys();
  assert.ok(typeof keys.publicKey === 'string' && keys.publicKey.length > 20);
  assert.ok(typeof keys.privateKey === 'string' && keys.privateKey.length > 20);
});

test('salesman and admin salesman routes enforce authentication', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/salesman', salesmanRoutes);
  app.use('/api/admin/salesman', adminSalesmanRoutes);

  const resSalesman = await request(app).get('/api/salesman/shops');
  assert.equal(resSalesman.status, 401);

  const resAdmin = await request(app).get('/api/admin/salesman/summary');
  assert.equal(resAdmin.status, 401);
});

