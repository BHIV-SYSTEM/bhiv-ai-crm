import mongoose from 'mongoose';
import Company from '../models/Company.js';
import User from '../models/User.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import Supplier from '../models/Supplier.js';
import Shipment from '../models/Shipment.js';
import InventoryLog from '../models/InventoryLog.js';
import RestockRequest from '../models/RestockRequest.js';
import EmailLog from '../models/EmailLog.js';
import Notification from '../models/Notification.js';
import { USER_ROLES, DEFAULT_TENANT_ID } from '../config/constants.js';

let bootstrapped = false;

async function dropLegacyUniqueIndex(Model, indexName) {
  try {
    const indexes = await Model.collection.indexes();
    const target = indexes.find((idx) => idx.name === indexName && idx.unique);
    if (target) {
      await Model.collection.dropIndex(indexName);
      await Model.syncIndexes();
      console.log(`🔧 Dropped legacy global unique index "${indexName}" on ${Model.collection.name}`);
    }
  } catch (err) {
    // Non-fatal if collection doesn't exist yet or index already replaced
    if (!String(err.message || '').includes('ns does not exist')) {
      console.warn(`Index check skipped on ${Model.collection.name}:`, err.message);
    }
  }
}

export async function bootstrapPlatform() {
  if (bootstrapped || mongoose.connection.readyState !== 1) return;
  bootstrapped = true;

  try {
    // 1. Ensure default company exists for legacy single-tenant data
    const defaultCompany = await Company.findOne({ tenant_id: DEFAULT_TENANT_ID });
    if (!defaultCompany) {
      await Company.create({
        tenant_id: DEFAULT_TENANT_ID,
        name: process.env.DEFAULT_COMPANY_NAME || 'SETU Primary Company',
        code: 'SETU-001',
        email: process.env.ADMIN_EMAIL || 'admin@company.com',
        industry: 'Logistics & Distribution',
        isActive: true,
      });
      console.log(`🏢 Seeded default company workspace (${DEFAULT_TENANT_ID})`);
    }

    // 2. Ensure a Super Admin user exists if none exists yet
    const existingSuperAdmin = await User.findOne({ role: USER_ROLES.SUPER_ADMIN });
    if (!existingSuperAdmin) {
      const email = (process.env.SUPER_ADMIN_EMAIL || 'superadmin@setu.com').toLowerCase().trim();
      const existingByEmail = await User.findOne({ email });
      if (!existingByEmail) {
        const superAdmin = await User.create({
          name: process.env.SUPER_ADMIN_NAME || 'Platform Super Admin',
          email,
          password: process.env.SUPER_ADMIN_PASSWORD || 'SuperAdmin@123',
          role: USER_ROLES.SUPER_ADMIN,
          tenant_id: 'platform_superadmin',
          isActive: true,
        });
        console.log(`👑 Seeded Super Admin: ${superAdmin.email}`);
      }
    }

    // 3. Drop legacy global unique indexes that conflict with multi-tenancy
    await Promise.all([
      dropLegacyUniqueIndex(Product, 'sku_1'),
      dropLegacyUniqueIndex(Supplier, 'name_1'),
    ]);

    // 4. Backfill any legacy records lacking tenant_id so existing data stays visible to default company
    const models = [
      Product,
      Order,
      Supplier,
      Shipment,
      InventoryLog,
      RestockRequest,
      EmailLog,
      Notification,
    ];
    await Promise.all(
      models.map((Model) =>
        Model.updateMany(
          { $or: [{ tenant_id: { $exists: false } }, { tenant_id: null }, { tenant_id: '' }] },
          { $set: { tenant_id: DEFAULT_TENANT_ID } }
        ).catch(() => {})
      )
    );
  } catch (err) {
    bootstrapped = false;
    console.warn('⚠️ Platform bootstrap error:', err.message);
  }
}

export default bootstrapPlatform;

