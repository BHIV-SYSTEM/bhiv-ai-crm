import mongoose from 'mongoose';
import Company from '../models/Company.js';
import User from '../models/User.js';
import Product from '../models/Product.js';
import Supplier from '../models/Supplier.js';
import { USER_ROLES, DEFAULT_TENANT_ID } from '../config/constants.js';

let bootstrapped = false;

const FORBIDDEN_DEFAULT_PASSWORDS = new Set([
  'superadmin@123',
  'admin@123',
  'admin@123456',
  'password',
  'password123',
  '12345678',
]);

const isStrongProvisionPassword = (password) => {
  if (typeof password !== 'string') return false;
  const trimmed = password.trim();
  if (trimmed.length < 12) return false;
  if (FORBIDDEN_DEFAULT_PASSWORDS.has(trimmed.toLowerCase())) return false;
  const hasUpper = /[A-Z]/.test(trimmed);
  const hasLower = /[a-z]/.test(trimmed);
  const hasDigit = /\d/.test(trimmed);
  const hasSymbol = /[^A-Za-z0-9]/.test(trimmed);
  return hasUpper && hasLower && hasDigit && hasSymbol;
};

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

export async function bootstrapPlatform({ force = false } = {}) {
  if ((bootstrapped && !force) || mongoose.connection.readyState !== 1) return;
  bootstrapped = true;

  try {
    // 1. Seed initial company only on an empty database in non-production (or explicit opt-in)
    const companyCount = await Company.countDocuments();
    if (companyCount === 0 && (process.env.NODE_ENV !== 'production' || process.env.SEED_DEFAULT_COMPANY === 'true')) {
      await Company.create({
        tenant_id: DEFAULT_TENANT_ID,
        name: process.env.DEFAULT_COMPANY_NAME || 'SETU Primary Company',
        code: 'SETU-001',
        email: process.env.ADMIN_EMAIL || 'admin@company.com',
        industry: 'Logistics & Distribution',
        isActive: true,
      });
      console.log(`🏢 Seeded initial company workspace (${DEFAULT_TENANT_ID})`);
    }

    // 2. Secure one-time Super Admin provisioning: never use hardcoded credentials or predictable defaults.
    const existingSuperAdmin = await User.findOne({ role: USER_ROLES.SUPER_ADMIN }).select('_id');
    if (!existingSuperAdmin) {
      const email = typeof process.env.SUPER_ADMIN_EMAIL === 'string'
        ? process.env.SUPER_ADMIN_EMAIL.toLowerCase().trim()
        : '';
      const password = typeof process.env.SUPER_ADMIN_PASSWORD === 'string'
        ? process.env.SUPER_ADMIN_PASSWORD
        : '';

      if (!email || !password) {
        console.warn('ℹ️ Super Admin bootstrap skipped: SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD must both be configured.');
      } else if (!isStrongProvisionPassword(password)) {
        console.warn('⚠️ Super Admin bootstrap rejected: SUPER_ADMIN_PASSWORD does not meet complexity requirements.');
      } else {
        const existingByEmail = await User.findOne({ email }).select('_id');
        if (!existingByEmail) {
          await User.create({
            name: process.env.SUPER_ADMIN_NAME || 'Platform Super Admin',
            email,
            password,
            role: USER_ROLES.SUPER_ADMIN,
            tenant_id: 'platform_superadmin',
            isActive: true,
          });
          console.log('👑 One-time Super Admin account provisioned.');
        }
      }
    }

    // 3. Drop legacy global unique indexes that conflict with multi-tenancy
    await Promise.all([
      dropLegacyUniqueIndex(Product, 'sku_1'),
      dropLegacyUniqueIndex(Supplier, 'name_1'),
    ]);

    // 4. Never silently reassign records lacking tenant_id across tenants.
    //    Legacy backfills must be performed explicitly by an audited migration script.
  } catch (err) {
    bootstrapped = false;
    console.warn('⚠️ Platform bootstrap error:', err.message);
  }
}

export default bootstrapPlatform;

