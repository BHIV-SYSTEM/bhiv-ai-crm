import mongoose from 'mongoose';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import BrightConnectionLedger from '../models/BrightConnectionLedger.js';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

const LEGACY_LEDGER_KEY = 'bright_connection_active_receivables';

export function isLegacyDefaultTenant(tenantId) {
  return (
    !tenantId ||
    tenantId === DEFAULT_TENANT_ID ||
    tenantId === 'tenant_bright_connection' ||
    tenantId === 'platform_superadmin'
  );
}

export function getLedgerKeyForTenant(tenantId) {
  if (isLegacyDefaultTenant(tenantId)) return LEGACY_LEDGER_KEY;
  return `receivables_${String(tenantId).trim()}`;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const NODE_ROOT = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(__dirname, '../../..');
const BUNDLED_RECEIVABLES_JSON = path.join(NODE_ROOT, 'src', 'data', 'bright_connection_receivables.json');
const REPO_RECEIVABLES_JSON = path.join(REPO_ROOT, 'data', 'bright_connection_receivables.json');

const MUMBAI_LOCALITIES = [
  { match: ['VILE PARLE', 'VILEPARLE', 'VILES PARLE'], area: 'Vile Parle', lat: 19.0990, lng: 72.8439 },
  { match: ['SANTACRUZ', 'SANTACRUZE'], area: 'Santacruz', lat: 19.0843, lng: 72.8380 },
  { match: ['KHAR'], area: 'Khar', lat: 19.0700, lng: 72.8338 },
  { match: ['BANDRA'], area: 'Bandra East', lat: 19.0607, lng: 72.8465 },
  { match: ['MAROL'], area: 'Marol, Andheri East', lat: 19.1192, lng: 72.8826 },
  { match: ['SAKINAKA', 'SAKI VIHAR', 'ASALFA'], area: 'Sakinaka / Andheri East', lat: 19.1030, lng: 72.8880 },
  { match: ['CHANDIVALI', 'POWAI', 'TUNGA'], area: 'Powai / Chandivali', lat: 19.1176, lng: 72.9060 },
  { match: ['JUHU'], area: 'Juhu', lat: 19.1075, lng: 72.8263 },
  { match: ['GHATKOPAR'], area: 'Ghatkopar West', lat: 19.0868, lng: 72.9080 },
  { match: ['MAHAKALI', 'JB NAGAR', 'ANDHERI', 'ANDHRI'], area: 'Andheri East', lat: 19.1136, lng: 72.8697 },
];

export function resolveLocalityCoords(customerName, idx) {
  const upper = (customerName || '').toUpperCase();
  const hit = MUMBAI_LOCALITIES.find((loc) => loc.match.some((kw) => upper.includes(kw)));
  const base = hit || { area: 'Mumbai Western Suburbs', lat: 19.1136, lng: 72.8697 };
  const angle = ((idx * 137.5) % 360) * (Math.PI / 180);
  const radius = 0.0018 + (idx % 5) * 0.0007;
  return {
    area: base.area,
    lat: Number((base.lat + Math.cos(angle) * radius).toFixed(5)),
    lng: Number((base.lng + Math.sin(angle) * radius).toFixed(5)),
  };
}

export async function loadActiveReceivablesLedger(tenantId = null, { allowEmptyForNewTenant = false } = {}) {
  const key = getLedgerKeyForTenant(tenantId);

  if (mongoose.connection.readyState === 1) {
    const doc = await BrightConnectionLedger.findOne({ key }).lean();
    if (doc && Array.isArray(doc.customers) && doc.customers.length > 0) {
      return doc;
    }
  }

  if (isLegacyDefaultTenant(tenantId)) {
    for (const candidate of [BUNDLED_RECEIVABLES_JSON, REPO_RECEIVABLES_JSON]) {
      try {
        const raw = JSON.parse(await fs.readFile(candidate, 'utf8'));
        if (raw && Array.isArray(raw.customers) && raw.customers.length > 0) {
          if (mongoose.connection.readyState === 1) {
            await BrightConnectionLedger.findOneAndUpdate(
              { key },
              { $set: { ...raw, key, tenant_id: tenantId || DEFAULT_TENANT_ID } },
              { upsert: true, new: true }
            ).catch(() => {});
          }
          return raw;
        }
      } catch {
        // Try next fallback location
      }
    }
  }

  if (allowEmptyForNewTenant) {
    return {
      report_id: null,
      tenant_id: tenantId || DEFAULT_TENANT_ID,
      metadata: {},
      total_customers: 0,
      total_amount: 0,
      customers: [],
    };
  }

  throw new Error('No receivable PDF uploaded for this company yet. Please upload a PDF.');
}

export async function saveActiveReceivablesLedger(canonical, tenantId = null) {
  const key = getLedgerKeyForTenant(tenantId);
  const resolvedTenant = tenantId || canonical.tenant_id || DEFAULT_TENANT_ID;
  const docPayload = {
    ...canonical,
    key,
    tenant_id: resolvedTenant,
  };

  if (mongoose.connection.readyState === 1) {
    await BrightConnectionLedger.findOneAndUpdate(
      { key },
      { $set: docPayload },
      { upsert: true, new: true }
    );
  }
  if (isLegacyDefaultTenant(tenantId)) {
    for (const target of [BUNDLED_RECEIVABLES_JSON, REPO_RECEIVABLES_JSON]) {
      await fs.mkdir(path.dirname(target), { recursive: true }).catch(() => {});
      await fs.writeFile(target, JSON.stringify(docPayload, null, 2), 'utf8').catch(() => {});
    }
  }
}

export function enrichReceivablesForUI(raw, { radiusMeters = 50 } = {}) {
  const meta = raw.metadata || {};
  const customers = raw.customers || [];
  const dealers = customers.map((c, idx) => {
    const loc = resolveLocalityCoords(c.customer_name, idx);
    const entries = c.entries || [];
    const overdueAmount = entries
      .filter((e) => (e.overdue_by_days || 0) > 0 && (e.pending_amount || 0) > 0)
      .reduce((acc, e) => acc + Number(e.pending_amount || 0), 0);

    return {
      id: c.customer_id || `CUST-BC-${String(idx + 1).padStart(3, '0')}`,
      code: c.customer_id || `CUST-BC-${String(idx + 1).padStart(3, '0')}`,
      name: c.customer_name,
      company: meta.company_name || 'Bright Connections',
      tenantId: raw.tenant_id || 'tenant_bright_connection',
      city: 'Mumbai',
      region: 'Maharashtra',
      area: loc.area,
      address: `${c.customer_name}, ${loc.area}, Mumbai`,
      geofence: { lat: loc.lat, lng: loc.lng, radiusMeters },
      manager: 'Rajesh Menon (Field Agent - Mumbai Region)',
      owner: meta.group || 'ARUN CHALKE',
      creditLimit: 500000,
      outstanding: Number(c.total_pending_amount || 0),
      overdue: Number(overdueAmount.toFixed(2)),
      maxOverdueDays: Number(c.max_overdue_days || 0),
      invoiceCount: Number(c.invoice_count || entries.length),
      phone: '+91 98201 00' + String(idx + 100).slice(-3),
      gstin: meta.gstin || '27AJKPN4994K1ZD',
      group: meta.group || 'ARUN CHALKE',
      invoices: entries.map((e) => ({
        date: e.date || 'On Account',
        ref: e.ref_no || '-',
        pending: Number(e.pending_amount || 0),
        dueOn: e.due_on || '-',
        overdueDays: e.overdue_by_days ?? 0,
      })),
      tallySyncStatus: 'LIVE - Tally BizAnalyst PDF Ingested',
      tallyLastSync: raw.transformed_at || 'Just now',
    };
  });

  return {
    report_id: raw.report_id,
    tenant_id: raw.tenant_id || 'tenant_bright_connection',
    metadata: meta,
    validation: raw.validation || {},
    total_customers: raw.total_customers || dealers.length,
    total_amount: raw.total_amount || 0,
    dealers,
  };
}

