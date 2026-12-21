import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const KEY_BYTES = 32;

/**
 * Derives a 256-bit Key Encryption Key (KEK) from a configured hex/base64/passphrase secret.
 * In production, KEK wrapping should be delegated to an external KMS (AWS KMS / GCP KMS / Vault)
 * with CMEK/BYOK support so application hosts never hold long-term master keys.
 */
export function resolveMasterKek(rawMasterKey = process.env.TENANT_KEK_MASTER_KEY) {
  if (!rawMasterKey || typeof rawMasterKey !== 'string' || !rawMasterKey.trim()) {
    return null;
  }
  const clean = rawMasterKey.trim();
  if (/^[0-9a-f]{64}$/i.test(clean)) {
    return Buffer.from(clean, 'hex');
  }
  return crypto.createHash('sha256').update(clean, 'utf8').digest();
}

export function generateTenantDek() {
  return crypto.randomBytes(KEY_BYTES);
}

/**
 * Wrap (encrypt) a per-tenant Data Encryption Key (DEK) with the master KEK,
 * binding AAD to `tenantId` so a wrapped DEK cannot be transplanted across tenants.
 */
export function wrapTenantDek({ dek, tenantId, masterKek }) {
  if (!Buffer.isBuffer(dek) || dek.length !== KEY_BYTES) {
    throw new Error('DEK must be a 32-byte Buffer');
  }
  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new Error('tenantId is required for DEK wrapping');
  }
  if (!Buffer.isBuffer(masterKek) || masterKek.length !== KEY_BYTES) {
    throw new Error('masterKek must be a 32-byte Buffer');
  }

  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, masterKek, iv);
  cipher.setAAD(Buffer.from(`dek:${tenantId.trim()}`, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(dek), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    alg: ALGORITHM,
    tenantId: tenantId.trim(),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    wrappedKey: ciphertext.toString('base64'),
  };
}

export function unwrapTenantDek({ envelope, tenantId, masterKek }) {
  if (!envelope || !tenantId || !Buffer.isBuffer(masterKek)) {
    throw new Error('Valid envelope, tenantId, and masterKek are required');
  }
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ciphertext = Buffer.from(envelope.wrappedKey, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, masterKek, iv);
  decipher.setAAD(Buffer.from(`dek:${tenantId.trim()}`, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

/**
 * Encrypt sensitive tenant plaintext (string or Buffer) using the tenant's DEK
 * and AES-256-GCM authenticated encryption bound to `tenantId`.
 */
export function encryptTenantPayload({ plaintext, dek, tenantId }) {
  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new Error('tenantId is required for tenant encryption');
  }
  if (!Buffer.isBuffer(dek) || dek.length !== KEY_BYTES) {
    throw new Error('dek must be a 32-byte Buffer');
  }
  const dataBuf = Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(String(plaintext), 'utf8');
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, dek, iv);
  cipher.setAAD(Buffer.from(`payload:${tenantId.trim()}`, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(dataBuf), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    v: 1,
    alg: ALGORITHM,
    tenantId: tenantId.trim(),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

export function decryptTenantPayload({ encrypted, dek, tenantId, asBuffer = false }) {
  if (!encrypted || !tenantId || !Buffer.isBuffer(dek)) {
    throw new Error('Valid encrypted envelope, dek, and tenantId are required');
  }
  const iv = Buffer.from(encrypted.iv, 'base64');
  const tag = Buffer.from(encrypted.tag, 'base64');
  const ciphertext = Buffer.from(encrypted.ciphertext, 'base64');

  const decipher = crypto.createDecipheriv(ALGORITHM, dek, iv);
  decipher.setAAD(Buffer.from(`payload:${tenantId.trim()}`, 'utf8'));
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return asBuffer ? plain : plain.toString('utf8');
}

export default {
  resolveMasterKek,
  generateTenantDek,
  wrapTenantDek,
  unwrapTenantDek,
  encryptTenantPayload,
  decryptTenantPayload,
};
