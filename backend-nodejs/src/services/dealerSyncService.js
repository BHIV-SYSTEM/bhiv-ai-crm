import Dealer from '../models/Dealer.js';
import DealerConversation from '../models/DealerConversation.js';
import DealerMappingAudit from '../models/DealerMappingAudit.js';
import Opportunity from '../models/Opportunity.js';
import Order from '../models/Order.js';
import SalesmanVisit from '../models/SalesmanVisit.js';
import User from '../models/User.js';
import { DEFAULT_TENANT_ID, USER_ROLES } from '../config/constants.js';
import {
  enrichReceivablesForUI,
  loadActiveReceivablesLedger,
} from './brightConnectionLedgerService.js';

export function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function normalizeGstin(gstin) {
  return String(gstin || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

export function normalizeName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export async function recordDealerAudit({
  tenantId,
  dealerId,
  action,
  previousCustomerUserId = null,
  newCustomerUserId = null,
  previousTallyShopId = null,
  newTallyShopId = null,
  confidence = 'NONE',
  sourceSystem = 'setu',
  note = '',
  performedBy = null,
  metadata = {},
}) {
  if (!dealerId) return null;
  return DealerMappingAudit.create({
    tenant_id: tenantId || DEFAULT_TENANT_ID,
    dealerId,
    action,
    previousCustomerUserId,
    newCustomerUserId,
    previousTallyShopId,
    newTallyShopId,
    confidence,
    sourceSystem,
    note,
    performedBy,
    metadata,
  });
}

/**
 * Evaluates all matching portal customer Users for a Tally/ledger shop and detects
 * exact unambiguous matches vs. ambiguous/conflicting multi-account matches.
 */
export function evaluateCustomerMatches(shop, customerUsers = []) {
  const shopGstin = normalizeGstin(shop.gstin);
  const shopPhone = normalizePhone(shop.phone);
  const shopName = normalizeName(shop.name);

  if (shopGstin) {
    const gstMatches = customerUsers.filter(
      (u) => normalizeGstin(u.shopDetails?.gstNumber) === shopGstin
    );
    if (gstMatches.length === 1) {
      return { user: gstMatches[0], confidence: 'EXACT_GSTIN', conflictUsers: [], requiresApproval: false };
    }
    if (gstMatches.length > 1) {
      return {
        user: null,
        confidence: 'EXACT_GSTIN',
        conflictUsers: gstMatches,
        conflictReason: `Multiple portal accounts (${gstMatches.length}) share GSTIN ${shopGstin}`,
        requiresApproval: true,
      };
    }
  }

  if (shopPhone && shopPhone.length >= 10) {
    const phoneMatches = customerUsers.filter(
      (u) => normalizePhone(u.shopDetails?.phone) === shopPhone
    );
    if (phoneMatches.length === 1) {
      return { user: phoneMatches[0], confidence: 'EXACT_PHONE', conflictUsers: [], requiresApproval: false };
    }
    if (phoneMatches.length > 1) {
      return {
        user: null,
        confidence: 'EXACT_PHONE',
        conflictUsers: phoneMatches,
        conflictReason: `Multiple portal accounts (${phoneMatches.length}) share phone ${shopPhone}`,
        requiresApproval: true,
      };
    }
  }

  if (shopName && shopName.length >= 4) {
    const nameMatches = customerUsers.filter((u) => {
      const uShop = normalizeName(u.shopDetails?.shopName);
      const uName = normalizeName(u.name);
      return uShop === shopName || uName === shopName;
    });
    if (nameMatches.length === 1) {
      // Name-only matches require explicit admin mapping approval
      return { user: nameMatches[0], confidence: 'NAME_MATCH', conflictUsers: [], requiresApproval: true };
    }
    if (nameMatches.length > 1) {
      return {
        user: null,
        confidence: 'NAME_MATCH',
        conflictUsers: nameMatches,
        conflictReason: `Multiple portal accounts (${nameMatches.length}) match name "${shop.name}"`,
        requiresApproval: true,
      };
    }
  }

  return { user: null, confidence: 'NONE', conflictUsers: [], requiresApproval: false };
}

/**
 * Backward-compatible helper returning the single best match when unambiguous.
 */
export function findBestCustomerMatch(shop, customerUsers = []) {
  const evaluated = evaluateCustomerMatches(shop, customerUsers);
  return { user: evaluated.user, confidence: evaluated.confidence };
}

/**
 * Scans unified Dealers within a tenant for duplicate GSTIN / phone collisions across
 * multiple Dealer records and flags conflictDetails / duplicateCandidates.
 */
export async function detectDuplicateDealersForTenant(
  tenantId = DEFAULT_TENANT_ID,
  ignoredCompanyGstins = ['27AJKPN4994K1ZD']
) {
  const ignoredSet = new Set(ignoredCompanyGstins.map(normalizeGstin).filter(Boolean));
  const dealers = await Dealer.find({ tenant_id: tenantId, isActive: true }).lean();
  const byGstin = new Map();
  const byPhone = new Map();

  for (const d of dealers) {
    const g = normalizeGstin(d.gstin);
    const p = normalizePhone(d.phone);
    if (g && g.length >= 10 && !ignoredSet.has(g)) {
      if (!byGstin.has(g)) byGstin.set(g, []);
      byGstin.get(g).push(d);
    }
    if (p && p.length >= 10) {
      if (!byPhone.has(p)) byPhone.set(p, []);
      byPhone.get(p).push(d);
    }
  }

  const flaggedIds = new Set();
  const addDupGroup = async (group, reasonLabel) => {
    if (group.length <= 1) return;
    for (const d of group) {
      const others = group.filter((o) => String(o._id) !== String(d._id));
      const candidates = others.map((o) => ({
        candidateDealerId: o._id,
        candidateUserId: o.customerUserId || null,
        matchReason: reasonLabel,
        detectedAt: new Date(),
      }));
      await Dealer.updateOne(
        { _id: d._id },
        {
          $set: {
            mappingStatus: 'CONFLICT',
            duplicateCandidates: candidates,
            'conflictDetails.hasConflict': true,
            'conflictDetails.reason': reasonLabel,
            'conflictDetails.conflictingShopIds': others.map((o) => o.tallyShopId).filter(Boolean),
          },
        }
      );
      if (!d.conflictDetails?.hasConflict) {
        await recordDealerAudit({
          tenantId,
          dealerId: d._id,
          action: 'CONFLICT_DETECTED',
          note: reasonLabel,
          sourceSystem: d.provenance?.sourceSystem || 'setu',
          metadata: { candidateDealerIds: others.map((o) => String(o._id)) },
        });
      }
      flaggedIds.add(String(d._id));
    }
  };

  for (const [gst, group] of byGstin.entries()) {
    await addDupGroup(group, `Duplicate dealer GSTIN detected (${gst})`);
  }
  for (const [phone, group] of byPhone.entries()) {
    await addDupGroup(group, `Duplicate dealer phone detected (${phone})`);
  }

  return flaggedIds.size;
}

/**
 * Synchronizes BrightConnectionLedger shops and portal customer Users into
 * canonical Dealer documents while preserving original IDs, source provenance,
 * mapping approvals, duplicate/conflict flags, and audit history.
 */
export async function syncDealersForTenant(tenantId = DEFAULT_TENANT_ID, actorId = null) {
  const [ledgerRaw, customerUsers, existingDealers] = await Promise.all([
    loadActiveReceivablesLedger(tenantId, { allowEmptyForNewTenant: true }),
    User.find({ tenant_id: tenantId, role: { $in: [USER_ROLES.CUSTOMER, USER_ROLES.DEALER] } }).lean(),
    Dealer.find({ tenant_id: tenantId }).lean(),
  ]);

  const enriched = enrichReceivablesForUI(ledgerRaw);
  const companyHeaderGstin = normalizeGstin(enriched.metadata?.gstin || '27AJKPN4994K1ZD');
  const rawShops = enriched.dealers || [];
  // Strip parent company header GSTIN so it is never mistakenly assigned as every individual dealer's GSTIN
  const shops = rawShops.map((s) => ({
    ...s,
    gstin: normalizeGstin(s.gstin) === companyHeaderGstin ? '' : s.gstin || '',
  }));
  const reportId = enriched.report_id || ledgerRaw?.report_id || null;
  const now = new Date();

  // Clean up any existing dealers that had the parent company's GSTIN falsely copied onto them
  if (companyHeaderGstin) {
    await Dealer.updateMany(
      {
        tenant_id: tenantId,
        gstin: companyHeaderGstin,
      },
      {
        $set: {
          gstin: '',
        },
      }
    );
    await Dealer.updateMany(
      {
        tenant_id: tenantId,
        'conflictDetails.reason': { $regex: companyHeaderGstin, $options: 'i' },
      },
      {
        $set: {
          mappingStatus: 'AUTO_APPROVED',
          duplicateCandidates: [],
          'conflictDetails.hasConflict': false,
          'conflictDetails.reason': '',
          'conflictDetails.conflictingShopIds': [],
        },
      }
    );
  }

  const byShopId = new Map();
  const byUserId = new Map();
  for (const d of existingDealers) {
    if (d.tallyShopId) byShopId.set(d.tallyShopId, d);
    if (d.customerUserId) byUserId.set(String(d.customerUserId), d);
  }

  const claimedUserIds = new Set(
    existingDealers.filter((d) => d.customerUserId).map((d) => String(d.customerUserId))
  );

  let createdCount = 0;
  let autoLinkedCount = 0;
  let conflictsDetected = 0;

  for (const shop of shops) {
    const existing = byShopId.get(shop.id);
    if (existing) {
      const update = {
        tallyShopCode: shop.code || existing.tallyShopCode,
        ledgerCustomerName: shop.name,
        initialOutstanding: Number(shop.outstanding || 0),
        initialOverdue: Number(shop.overdue || 0),
        creditLimit: existing.creditLimit || Number(shop.creditLimit || 500000),
        'sourceIds.tallyLedgerId': shop.id,
        'sourceIds.tallyShopCode': shop.code || existing.tallyShopCode,
        'provenance.sourceSystem': 'tally_receivables_ledger',
        'provenance.reportId': reportId,
        'provenance.tallyAuthority': true,
        'provenance.lastSyncedAt': now,
        ...(existing.gstin && normalizeGstin(existing.gstin) === companyHeaderGstin ? { gstin: '' } : {}),
      };
      if (!existing.geofence?.lat && shop.geofence?.lat) {
        update.geofence = { lat: shop.geofence.lat, lng: shop.geofence.lng };
      }

      if (!existing.customerUserId) {
        const availableUsers = customerUsers.filter((u) => !claimedUserIds.has(String(u._id)));
        const match = evaluateCustomerMatches(shop, availableUsers);
        if (match.conflictUsers.length > 1) {
          conflictsDetected += 1;
          update.mappingStatus = 'CONFLICT';
          update['conflictDetails.hasConflict'] = true;
          update['conflictDetails.reason'] = match.conflictReason;
          update['conflictDetails.conflictingUserIds'] = match.conflictUsers.map((u) => u._id);
          update.duplicateCandidates = match.conflictUsers.map((u) => ({
            candidateUserId: u._id,
            matchReason: match.conflictReason,
            detectedAt: now,
          }));
          await recordDealerAudit({
            tenantId,
            dealerId: existing._id,
            action: 'CONFLICT_DETECTED',
            newTallyShopId: shop.id,
            confidence: match.confidence,
            sourceSystem: 'tally_receivables_ledger',
            note: match.conflictReason,
            performedBy: actorId,
          });
        } else if (match.user) {
          update.customerUserId = match.user._id;
          update['sourceIds.portalUserId'] = match.user._id;
          update.linkStatus = 'AUTO_LINKED';
          update.matchConfidence = match.confidence;
          update.mappingStatus = match.requiresApproval ? 'PENDING_APPROVAL' : 'AUTO_APPROVED';
          update.linkedAt = now;
          claimedUserIds.add(String(match.user._id));
          autoLinkedCount += 1;
          await recordDealerAudit({
            tenantId,
            dealerId: existing._id,
            action: match.requiresApproval ? 'PENDING_APPROVAL' : 'AUTO_LINKED',
            newCustomerUserId: match.user._id,
            newTallyShopId: shop.id,
            confidence: match.confidence,
            sourceSystem: 'tally_receivables_ledger',
            note: `Matched Tally shop "${shop.name}" to portal account "${match.user.email}" via ${match.confidence}`,
            performedBy: actorId,
          });
        }
      }

      await Dealer.updateOne({ _id: existing._id }, { $set: update });
      if (update.customerUserId) {
        await User.updateOne({ _id: update.customerUserId }, { $set: { dealerId: existing._id } });
      }
      continue;
    }

    const availableUsers = customerUsers.filter((u) => !claimedUserIds.has(String(u._id)));
    const match = evaluateCustomerMatches(shop, availableUsers);
    const matchedUser = match.user;
    const hasMatchConflict = match.conflictUsers.length > 1;

    if (matchedUser) {
      claimedUserIds.add(String(matchedUser._id));
      autoLinkedCount += 1;
    }
    if (hasMatchConflict) conflictsDetected += 1;

    const created = await Dealer.create({
      tenant_id: tenantId,
      customerUserId: matchedUser?._id || null,
      tallyShopId: shop.id,
      tallyShopCode: shop.code || null,
      ledgerCustomerName: shop.name,
      name: shop.name,
      shopName: matchedUser?.shopDetails?.shopName || shop.name,
      ownerName: shop.owner || matchedUser?.name || '',
      email: matchedUser?.email || '',
      phone: shop.phone || matchedUser?.shopDetails?.phone || '',
      gstin: shop.gstin || matchedUser?.shopDetails?.gstNumber || '',
      address: shop.address || matchedUser?.shopDetails?.address || '',
      area: shop.area || '',
      city: shop.city || '',
      geofence: shop.geofence?.lat ? { lat: shop.geofence.lat, lng: shop.geofence.lng } : { lat: null, lng: null },
      creditLimit: Number(shop.creditLimit || 500000),
      initialOutstanding: Number(shop.outstanding || 0),
      initialOverdue: Number(shop.overdue || 0),
      linkStatus: matchedUser ? 'AUTO_LINKED' : 'UNLINKED_LEDGER',
      matchConfidence: matchedUser ? match.confidence : 'NONE',
      mappingStatus: hasMatchConflict
        ? 'CONFLICT'
        : matchedUser
          ? match.requiresApproval
            ? 'PENDING_APPROVAL'
            : 'AUTO_APPROVED'
          : 'AUTO_APPROVED',
      linkedAt: matchedUser ? now : null,
      sourceIds: {
        tallyLedgerId: shop.id,
        tallyShopCode: shop.code || null,
        portalUserId: matchedUser?._id || null,
        mergedTallyShopIds: [],
        mergedPortalUserIds: [],
      },
      provenance: {
        sourceSystem: 'tally_receivables_ledger',
        reportId,
        tallyAuthority: true,
        lastSyncedAt: now,
      },
      duplicateCandidates: hasMatchConflict
        ? match.conflictUsers.map((u) => ({
            candidateUserId: u._id,
            matchReason: match.conflictReason,
            detectedAt: now,
          }))
        : [],
      conflictDetails: hasMatchConflict
        ? {
            hasConflict: true,
            reason: match.conflictReason,
            conflictingUserIds: match.conflictUsers.map((u) => u._id),
          }
        : { hasConflict: false },
      isActive: true,
    });
    createdCount += 1;

    await recordDealerAudit({
      tenantId,
      dealerId: created._id,
      action: hasMatchConflict
        ? 'CONFLICT_DETECTED'
        : matchedUser
          ? match.requiresApproval
            ? 'PENDING_APPROVAL'
            : 'AUTO_LINKED'
          : 'CREATED',
      newCustomerUserId: matchedUser?._id || null,
      newTallyShopId: shop.id,
      confidence: matchedUser ? match.confidence : 'NONE',
      sourceSystem: 'tally_receivables_ledger',
      note: hasMatchConflict
        ? match.conflictReason
        : matchedUser
          ? `Created & matched via ${match.confidence}`
          : 'Imported unlinked Tally ledger dealer',
      performedBy: actorId,
    });

    byShopId.set(shop.id, created.toObject());
    if (matchedUser) {
      byUserId.set(String(matchedUser._id), created.toObject());
      await User.updateOne({ _id: matchedUser._id }, { $set: { dealerId: created._id } });
    }
  }

  for (const user of customerUsers) {
    if (byUserId.has(String(user._id)) || claimedUserIds.has(String(user._id))) continue;
    const created = await Dealer.create({
      tenant_id: tenantId,
      customerUserId: user._id,
      tallyShopId: null,
      tallyShopCode: null,
      name: user.shopDetails?.shopName || user.name,
      shopName: user.shopDetails?.shopName || user.name,
      ownerName: user.name,
      email: user.email || '',
      phone: user.shopDetails?.phone || '',
      gstin: user.shopDetails?.gstNumber || '',
      address: user.shopDetails?.address || '',
      linkStatus: 'PORTAL_ONLY',
      matchConfidence: 'NONE',
      mappingStatus: 'AUTO_APPROVED',
      sourceIds: {
        tallyLedgerId: null,
        tallyShopCode: null,
        portalUserId: user._id,
        mergedTallyShopIds: [],
        mergedPortalUserIds: [],
      },
      provenance: {
        sourceSystem: 'setu_portal',
        reportId: null,
        tallyAuthority: false,
        lastSyncedAt: now,
      },
      isActive: user.isActive !== false,
    });
    createdCount += 1;
    await User.updateOne({ _id: user._id }, { $set: { dealerId: created._id } });
    await recordDealerAudit({
      tenantId,
      dealerId: created._id,
      action: 'CREATED',
      newCustomerUserId: user._id,
      sourceSystem: 'setu_portal',
      note: `Created portal-only dealer from customer account ${user.email}`,
      performedBy: actorId,
    });
  }

  const dupConflicts = await detectDuplicateDealersForTenant(
    tenantId,
    companyHeaderGstin ? [companyHeaderGstin] : ['27AJKPN4994K1ZD']
  );

  const allDealers = await Dealer.find({ tenant_id: tenantId, isActive: true })
    .populate('customerUserId', 'name email shopDetails isActive')
    .populate('assignedSalesmanId', 'name email checkInRadiusMeters')
    .sort({ name: 1 })
    .lean();

  return {
    createdCount,
    autoLinkedCount,
    conflictsDetected: conflictsDetected + dupConflicts,
    totalDealers: allDealers.length,
    dealers: allDealers,
  };
}

/**
 * Manually link a Dealer (e.g., an unmatched Tally ledger shop) to a portal customer User,
 * preserving original IDs and writing an immutable mapping audit log.
 */
export async function manualLinkDealerToUser({
  dealerId,
  customerUserId,
  tenantId,
  actorId,
  note = '',
}) {
  const dealer = await Dealer.findOne({ _id: dealerId, tenant_id: tenantId });
  if (!dealer) {
    const err = new Error('Dealer not found');
    err.status = 404;
    throw err;
  }

  const user = await User.findOne({
    _id: customerUserId,
    tenant_id: tenantId,
    role: { $in: [USER_ROLES.CUSTOMER, USER_ROLES.DEALER] },
  });
  if (!user) {
    const err = new Error('Customer user account not found in this company');
    err.status = 404;
    throw err;
  }

  const prevUserId = dealer.customerUserId;

  // If this user was previously on a standalone PORTAL_ONLY dealer, merge/unlink that stub
  const previousStub = await Dealer.findOne({
    tenant_id: tenantId,
    customerUserId: user._id,
    _id: { $ne: dealer._id },
  });
  if (previousStub) {
    if (previousStub.linkStatus === 'PORTAL_ONLY' && !previousStub.tallyShopId) {
      await Promise.all([
        Order.updateMany({ dealerId: previousStub._id }, { $set: { dealerId: dealer._id } }),
        SalesmanVisit.updateMany({ dealerId: previousStub._id }, { $set: { dealerId: dealer._id } }),
        DealerConversation.updateMany({ dealerId: previousStub._id }, { $set: { dealerId: dealer._id } }),
        Opportunity.updateMany({ dealerId: previousStub._id }, { $set: { dealerId: dealer._id } }),
      ]);
      await Dealer.deleteOne({ _id: previousStub._id });
    } else {
      previousStub.customerUserId = null;
      previousStub.linkStatus = previousStub.tallyShopId ? 'UNLINKED_LEDGER' : 'PORTAL_ONLY';
      await previousStub.save();
    }
  }

  dealer.customerUserId = user._id;
  dealer.email = dealer.email || user.email || '';
  dealer.phone = dealer.phone || user.shopDetails?.phone || '';
  dealer.gstin = dealer.gstin || user.shopDetails?.gstNumber || '';
  dealer.address = dealer.address || user.shopDetails?.address || '';
  dealer.shopName = dealer.shopName || user.shopDetails?.shopName || dealer.name;
  dealer.linkStatus = 'MANUAL_LINKED';
  dealer.matchConfidence = 'MANUAL';
  dealer.mappingStatus = 'APPROVED';
  dealer.linkedBy = actorId || null;
  dealer.linkedAt = new Date();
  dealer.approvedBy = actorId || null;
  dealer.approvedAt = new Date();
  dealer.conflictDetails = {
    hasConflict: false,
    reason: '',
    conflictingUserIds: [],
    conflictingShopIds: [],
    resolvedAt: new Date(),
    resolvedBy: actorId || null,
    resolutionNote: note || 'Manually linked by admin',
  };
  dealer.sourceIds = {
    ...(dealer.sourceIds || {}),
    tallyLedgerId: dealer.tallyShopId || dealer.sourceIds?.tallyLedgerId || null,
    tallyShopCode: dealer.tallyShopCode || dealer.sourceIds?.tallyShopCode || null,
    portalUserId: user._id,
  };
  await dealer.save();

  await Promise.all([
    User.updateOne({ _id: user._id }, { $set: { dealerId: dealer._id } }),
    Order.updateMany(
      { tenant_id: tenantId, customerId: user._id, $or: [{ dealerId: null }, { dealerId: { $exists: false } }] },
      { $set: { dealerId: dealer._id } }
    ),
    recordDealerAudit({
      tenantId,
      dealerId: dealer._id,
      action: 'MANUAL_LINKED',
      previousCustomerUserId: prevUserId,
      newCustomerUserId: user._id,
      newTallyShopId: dealer.tallyShopId,
      confidence: 'MANUAL',
      sourceSystem: 'setu_admin',
      note: note || `Manually linked to portal customer ${user.email}`,
      performedBy: actorId,
    }),
  ]);

  return Dealer.findById(dealer._id)
    .populate('customerUserId', 'name email shopDetails isActive')
    .populate('assignedSalesmanId', 'name email checkInRadiusMeters')
    .lean();
}

/**
 * Explicitly approve or reject a pending auto-matched mapping.
 */
export async function approveDealerMapping({
  dealerId,
  tenantId,
  actorId,
  approve = true,
  note = '',
}) {
  const dealer = await Dealer.findOne({ _id: dealerId, tenant_id: tenantId });
  if (!dealer) {
    const err = new Error('Dealer not found');
    err.status = 404;
    throw err;
  }

  const prevUserId = dealer.customerUserId;

  if (approve) {
    dealer.mappingStatus = 'APPROVED';
    dealer.approvedBy = actorId || null;
    dealer.approvedAt = new Date();
    await dealer.save();
    await recordDealerAudit({
      tenantId,
      dealerId: dealer._id,
      action: 'MAPPING_APPROVED',
      previousCustomerUserId: prevUserId,
      newCustomerUserId: prevUserId,
      newTallyShopId: dealer.tallyShopId,
      confidence: dealer.matchConfidence,
      sourceSystem: 'setu_admin',
      note: note || 'Mapping approved by admin',
      performedBy: actorId,
    });
  } else {
    dealer.customerUserId = null;
    dealer.linkStatus = dealer.tallyShopId ? 'UNLINKED_LEDGER' : 'PORTAL_ONLY';
    dealer.mappingStatus = 'REJECTED';
    dealer.matchConfidence = 'NONE';
    await dealer.save();
    if (prevUserId) {
      await User.updateOne({ _id: prevUserId, dealerId: dealer._id }, { $set: { dealerId: null } });
    }
    await recordDealerAudit({
      tenantId,
      dealerId: dealer._id,
      action: 'MAPPING_REJECTED',
      previousCustomerUserId: prevUserId,
      newCustomerUserId: null,
      newTallyShopId: dealer.tallyShopId,
      confidence: 'NONE',
      sourceSystem: 'setu_admin',
      note: note || 'Auto-match rejected by admin',
      performedBy: actorId,
    });
  }

  return Dealer.findById(dealer._id)
    .populate('customerUserId', 'name email shopDetails isActive')
    .populate('assignedSalesmanId', 'name email checkInRadiusMeters')
    .lean();
}

/**
 * Resolve conflicting dealer mappings or merge a duplicate Dealer record into the canonical one
 * while preserving all original Tally & portal IDs in `sourceIds`.
 */
export async function resolveDealerConflict({
  dealerId,
  tenantId,
  actorId,
  chosenCustomerUserId = null,
  mergeFromDealerId = null,
  resolutionNote = '',
}) {
  const canonical = await Dealer.findOne({ _id: dealerId, tenant_id: tenantId });
  if (!canonical) {
    const err = new Error('Dealer not found');
    err.status = 404;
    throw err;
  }

  if (mergeFromDealerId && String(mergeFromDealerId) !== String(canonical._id)) {
    const duplicate = await Dealer.findOne({ _id: mergeFromDealerId, tenant_id: tenantId });
    if (duplicate) {
      const mergedTallyIds = new Set(canonical.sourceIds?.mergedTallyShopIds || []);
      if (duplicate.tallyShopId) mergedTallyIds.add(duplicate.tallyShopId);
      for (const id of duplicate.sourceIds?.mergedTallyShopIds || []) mergedTallyIds.add(id);

      const mergedUserIds = new Set(
        (canonical.sourceIds?.mergedPortalUserIds || []).map(String)
      );
      if (duplicate.customerUserId) mergedUserIds.add(String(duplicate.customerUserId));

      await Promise.all([
        Order.updateMany({ dealerId: duplicate._id }, { $set: { dealerId: canonical._id } }),
        SalesmanVisit.updateMany({ dealerId: duplicate._id }, { $set: { dealerId: canonical._id } }),
        DealerConversation.updateMany({ dealerId: duplicate._id }, { $set: { dealerId: canonical._id } }),
        Opportunity.updateMany({ dealerId: duplicate._id }, { $set: { dealerId: canonical._id } }),
      ]);

      canonical.sourceIds = {
        ...(canonical.sourceIds || {}),
        mergedTallyShopIds: Array.from(mergedTallyIds),
        mergedPortalUserIds: Array.from(mergedUserIds),
      };

      duplicate.isActive = false;
      duplicate.customerUserId = null;
      duplicate.mappingStatus = 'APPROVED';
      duplicate.conflictDetails = {
        hasConflict: false,
        reason: `Merged into canonical dealer ${canonical._id}`,
        resolvedAt: new Date(),
        resolvedBy: actorId || null,
        resolutionNote: resolutionNote || 'Merged duplicate dealer',
      };
      await duplicate.save();

      await recordDealerAudit({
        tenantId,
        dealerId: canonical._id,
        action: 'DUPLICATE_MERGED',
        newTallyShopId: duplicate.tallyShopId,
        sourceSystem: 'setu_admin',
        note: resolutionNote || `Merged duplicate dealer "${duplicate.name}" (${duplicate._id})`,
        performedBy: actorId,
        metadata: { mergedDealerId: String(duplicate._id) },
      });
    }
  }

  if (chosenCustomerUserId) {
    await manualLinkDealerToUser({
      dealerId: canonical._id,
      customerUserId: chosenCustomerUserId,
      tenantId,
      actorId,
      note: resolutionNote || 'Conflict resolved with selected portal user',
    });
  } else {
    canonical.mappingStatus = 'APPROVED';
    canonical.duplicateCandidates = [];
    canonical.conflictDetails = {
      hasConflict: false,
      reason: '',
      conflictingUserIds: [],
      conflictingShopIds: [],
      resolvedAt: new Date(),
      resolvedBy: actorId || null,
      resolutionNote: resolutionNote || 'Conflict resolved by admin',
    };
    canonical.approvedBy = actorId || null;
    canonical.approvedAt = new Date();
    await canonical.save();

    await recordDealerAudit({
      tenantId,
      dealerId: canonical._id,
      action: 'CONFLICT_RESOLVED',
      sourceSystem: 'setu_admin',
      note: resolutionNote || 'Conflict resolved by admin',
      performedBy: actorId,
    });
  }

  return Dealer.findById(canonical._id)
    .populate('customerUserId', 'name email shopDetails isActive')
    .populate('assignedSalesmanId', 'name email checkInRadiusMeters')
    .lean();
}

/**
 * Ensure a Dealer document exists for a given portal customer User (e.g. when placing an order).
 */
export async function ensureDealerForCustomerUser(customerUser, tenantId) {
  if (!customerUser) return null;
  const userId = customerUser._id || customerUser;
  let dealer = await Dealer.findOne({ tenant_id: tenantId, customerUserId: userId, isActive: true });
  if (dealer) return dealer;

  const userDoc =
    typeof customerUser === 'object' && customerUser.name
      ? customerUser
      : await User.findById(userId).lean();
  if (!userDoc) return null;

  dealer = await Dealer.create({
    tenant_id: tenantId,
    customerUserId: userDoc._id,
    tallyShopId: null,
    tallyShopCode: null,
    name: userDoc.shopDetails?.shopName || userDoc.name,
    shopName: userDoc.shopDetails?.shopName || userDoc.name,
    ownerName: userDoc.name,
    email: userDoc.email || '',
    phone: userDoc.shopDetails?.phone || '',
    gstin: userDoc.shopDetails?.gstNumber || '',
    address: userDoc.shopDetails?.address || '',
    linkStatus: 'PORTAL_ONLY',
    matchConfidence: 'NONE',
    mappingStatus: 'AUTO_APPROVED',
    sourceIds: {
      tallyLedgerId: null,
      tallyShopCode: null,
      portalUserId: userDoc._id,
    },
    provenance: {
      sourceSystem: 'setu_portal',
      tallyAuthority: false,
      lastSyncedAt: new Date(),
    },
    isActive: userDoc.isActive !== false,
  });

  await User.updateOne({ _id: userDoc._id }, { $set: { dealerId: dealer._id } }).catch(() => {});
  return dealer;
}

/**
 * Builds the Unified 360 Dealer Profile:
 * - Tally remains financial receivables authority when `tallyShopId` is configured;
 *   SETU never creates a duplicate accounting ledger or mutates Tally balances.
 * - Includes portal orders, salesman visits, receipts pending Tally reconciliation,
 *   CRM opportunities/follow-ups, conversation count, and mapping audit history.
 */
export async function buildDealerFinancialSummary(dealer, tenantId) {
  const orderMatch = { tenant_id: tenantId };
  const orConds = [{ dealerId: dealer._id }];
  if (dealer.customerUserId) {
    orConds.push({ customerId: dealer.customerUserId._id || dealer.customerUserId });
  }
  orderMatch.$or = orConds;

  const visitOr = [{ dealerId: dealer._id }];
  if (dealer.tallyShopId) visitOr.push({ shopId: dealer.tallyShopId });
  if (dealer.tallyShopCode) visitOr.push({ shopId: dealer.tallyShopCode });
  for (const mergedShopId of dealer.sourceIds?.mergedTallyShopIds || []) {
    visitOr.push({ shopId: mergedShopId });
  }

  const [orders, visits, opportunities, conversationsCount, mappingAudit] = await Promise.all([
    Order.find(orderMatch)
      .populate('salesmanId', 'name email')
      .populate('assignedSeller', 'name email')
      .sort({ createdAt: -1 })
      .lean(),
    SalesmanVisit.find({ tenantId, $or: visitOr })
      .populate('salesmanId', 'name email')
      .sort({ createdAt: -1 })
      .lean(),
    Opportunity.find({ tenant_id: tenantId, dealerId: dealer._id })
      .populate('ownerId', 'name email')
      .sort({ followUpDate: 1, createdAt: -1 })
      .lean(),
    DealerConversation.countDocuments({ tenant_id: tenantId, dealerId: dealer._id }),
    DealerMappingAudit.find({ tenant_id: tenantId, dealerId: dealer._id })
      .populate('performedBy', 'name email')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
  ]);

  const payments = [];
  for (const v of visits) {
    for (const p of v.payments || []) {
      payments.push({
        ...p,
        visitId: v.visitId,
        salesmanName: v.salesmanId?.name || 'Salesman',
      });
    }
  }

  const portalOrdersOperationalTotal = orders
    .filter((o) => o.status !== 'CANCELLED' && o.status !== 'ON_HOLD')
    .reduce((sum, o) => sum + Number(o.allocatedAmount || o.totalAmount || 0), 0);

  const paymentsCollected = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const hasTallyAuthority = Boolean(dealer.tallyShopId || dealer.provenance?.tallyAuthority);
  const tallyAuthoritativeOutstanding = Number(dealer.initialOutstanding || 0);
  const tallyAuthoritativeOverdue = Number(dealer.initialOverdue || 0);

  // Authoritative receivables come from Tally when configured; field receipts are shown
  // as pending Tally reconciliation (SETU never creates a duplicate accounting ledger).
  const creditLimit = Number(dealer.creditLimit || 500000);
  const displayOutstanding = hasTallyAuthority
    ? tallyAuthoritativeOutstanding
    : Number(portalOrdersOperationalTotal.toFixed(2));
  const netEstimatedAfterReceipts = Math.max(
    0,
    Number((tallyAuthoritativeOutstanding - paymentsCollected).toFixed(2))
  );

  return {
    orders,
    visits,
    payments,
    opportunities,
    conversationsCount,
    mappingAudit,
    reconciliation: {
      financialAuthority: hasTallyAuthority ? 'TALLY_AUTHORITATIVE' : 'SETU_PORTAL_NO_TALLY',
      tallyShopId: dealer.tallyShopId || null,
      tallyShopCode: dealer.tallyShopCode || null,
      portalUserId: dealer.customerUserId?._id || dealer.customerUserId || null,
      tallyAuthoritativeOutstanding,
      tallyAuthoritativeOverdue,
      fieldReceiptsPendingTallySync: Number(paymentsCollected.toFixed(2)),
      netEstimatedAfterFieldReceipts: netEstimatedAfterReceipts,
      portalOrdersOperationalTotal: Number(portalOrdersOperationalTotal.toFixed(2)),
      note: hasTallyAuthority
        ? 'Tally is the authoritative receivables source; SETU portal orders & field receipts are tracked for operational reconciliation without creating a duplicate ledger.'
        : 'No Tally ledger linked yet; showing SETU operational order totals only.',
    },
    stats: {
      totalOrders: orders.length,
      activeOrdersTotal: Number(portalOrdersOperationalTotal.toFixed(2)),
      initialOutstanding: tallyAuthoritativeOutstanding,
      paymentsCollected: Number(paymentsCollected.toFixed(2)),
      liveOutstanding: displayOutstanding,
      netEstimatedAfterReceipts,
      liveOverdue: tallyAuthoritativeOverdue,
      creditLimit,
      availableCredit: Math.max(0, Number((creditLimit - displayOutstanding).toFixed(2))),
      visitsCount: visits.length,
      opportunitiesCount: opportunities.length,
      conversationsCount,
    },
  };
}
