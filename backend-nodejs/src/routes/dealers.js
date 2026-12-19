import express from 'express';
import { body } from 'express-validator';
import Dealer from '../models/Dealer.js';
import DealerMappingAudit from '../models/DealerMappingAudit.js';
import Company from '../models/Company.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { isAdminOrManager, denyCustomer, requireModule } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { HTTP_STATUS, DEALER_TIER, USER_ROLES } from '../config/constants.js';
import { resolveRequestTenantId, canAccessTenantDoc } from '../utils/tenantScope.js';
import {
  validateOverrideAgainstCompanyPolicy,
  recordGeofenceAudit,
} from '../services/salesmanService.js';
import {
  syncDealersForTenant,
  manualLinkDealerToUser,
  approveDealerMapping,
  resolveDealerConflict,
  buildDealerFinancialSummary,
} from '../services/dealerSyncService.js';

const router = express.Router();
router.use(protect, requireModule('crm'));

/**
 * GET /api/dealers
 * List unified dealers for the tenant (optionally triggering ledger-to-user auto-sync).
 */
router.get('/', denyCustomer, async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const { sync = 'false', linkStatus, mappingStatus, search, tier } = req.query;

    if (String(sync).toLowerCase() === 'true') {
      await syncDealersForTenant(tenantId, req.user._id);
    }

    const query = { tenant_id: tenantId, isActive: true };
    if (linkStatus) {
      query.linkStatus = String(linkStatus).toUpperCase();
    }
    if (mappingStatus) {
      query.mappingStatus = String(mappingStatus).toUpperCase();
    }
    if (tier) {
      query.tier = String(tier).toUpperCase();
    }
    if (search) {
      const rx = { $regex: String(search).trim(), $options: 'i' };
      query.$or = [
        { name: rx },
        { shopName: rx },
        { ownerName: rx },
        { phone: rx },
        { gstin: rx },
        { tallyShopCode: rx },
      ];
    }

    const dealers = await Dealer.find(query)
      .populate('customerUserId', 'name email shopDetails isActive')
      .populate('assignedSalesmanId', 'name email checkInRadiusMeters')
      .sort({ name: 1 })
      .lean();

    const unlinkedCustomerUsers = await User.find({
      tenant_id: tenantId,
      role: { $in: [USER_ROLES.CUSTOMER, USER_ROLES.DEALER] },
    })
      .select('name email role shopDetails isActive dealerId')
      .lean();

    res.json({
      success: true,
      data: {
        dealers,
        customerUsers: unlinkedCustomerUsers,
        stats: {
          total: dealers.length,
          autoLinked: dealers.filter((d) => d.linkStatus === 'AUTO_LINKED').length,
          manualLinked: dealers.filter((d) => d.linkStatus === 'MANUAL_LINKED').length,
          unlinkedLedger: dealers.filter((d) => d.linkStatus === 'UNLINKED_LEDGER').length,
          portalOnly: dealers.filter((d) => d.linkStatus === 'PORTAL_ONLY').length,
          conflictsCount: dealers.filter((d) => d.mappingStatus === 'CONFLICT' || d.conflictDetails?.hasConflict).length,
          pendingApprovalCount: dealers.filter((d) => d.mappingStatus === 'PENDING_APPROVAL').length,
        },
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to fetch dealers',
    });
  }
});

/**
 * GET /api/dealers/me
 * Fetch the logged-in buyer/dealer user's own unified Dealer profile.
 */
router.get('/me', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const orFilters = [
      { customerUserId: req.user._id },
      { 'sourceIds.portalUserId': req.user._id },
    ];
    if (req.user.dealerId) {
      orFilters.push({ _id: req.user.dealerId });
    }
    const dealer = await Dealer.findOne({
      tenant_id: tenantId,
      isActive: true,
      $or: orFilters,
    })
      .populate('assignedSalesmanId', 'name email checkInRadiusMeters')
      .lean();

    res.json({
      success: true,
      data: { dealer: dealer || null },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to fetch linked dealer profile',
    });
  }
});

/**
 * GET /api/dealers/conflicts
 * List dealers with duplicate candidates, mapping conflicts, or pending mapping approvals.
 */
router.get('/conflicts', isAdminOrManager, async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const items = await Dealer.find({
      tenant_id: tenantId,
      isActive: true,
      $or: [
        { mappingStatus: { $in: ['CONFLICT', 'PENDING_APPROVAL'] } },
        { 'conflictDetails.hasConflict': true },
      ],
    })
      .populate('customerUserId', 'name email shopDetails')
      .populate('duplicateCandidates.candidateDealerId', 'name shopName tallyShopId tallyShopCode phone gstin')
      .populate('duplicateCandidates.candidateUserId', 'name email shopDetails')
      .sort({ updatedAt: -1 })
      .lean();

    res.json({
      success: true,
      data: {
        conflicts: items,
        count: items.length,
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to load conflicts',
    });
  }
});

/**
 * POST /api/dealers/sync
 * Trigger explicit Tally/ledger <-> portal customer unification for the tenant.
 */
router.post('/sync', isAdminOrManager, async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const result = await syncDealersForTenant(tenantId, req.user._id);
    res.json({
      success: true,
      message: `Synchronized ${result.totalDealers} dealers (${result.autoLinkedCount} auto-linked, ${result.conflictsDetected || 0} conflicts detected).`,
      data: result,
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to sync dealers',
    });
  }
});

/**
 * POST /api/dealers
 * Create a unified dealer record manually.
 */
router.post(
  '/',
  isAdminOrManager,
  [body('name').trim().notEmpty().withMessage('Dealer name is required')],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const {
        name,
        shopName,
        ownerName,
        email,
        phone,
        gstin,
        address,
        area,
        city,
        tier,
        creditLimit,
        checkInRadiusMeters,
        assignedSalesmanId,
        customerUserId,
        createAccount,
        accountEmail,
        accountPassword,
        lat,
        lng,
      } = req.body;

      const wantAccount = Boolean(createAccount);
      const resolvedAccountEmail = String(accountEmail || email || '').toLowerCase().trim();

      if (wantAccount) {
        if (!resolvedAccountEmail || !resolvedAccountEmail.includes('@')) {
          return res.status(HTTP_STATUS.BAD_REQUEST).json({
            success: false,
            message: 'Valid login email is required when creating a dealer portal account',
          });
        }
        if (!accountPassword || String(accountPassword).length < 6) {
          return res.status(HTTP_STATUS.BAD_REQUEST).json({
            success: false,
            message: 'Portal password must be at least 6 characters',
          });
        }
        const existingUser = await User.findOne({ email: resolvedAccountEmail }).lean();
        if (existingUser) {
          return res.status(HTTP_STATUS.CONFLICT).json({
            success: false,
            message: 'A user account with this email already exists',
          });
        }
      }

      let linkedUser = null;
      if (!wantAccount && customerUserId) {
        linkedUser = await User.findOne({
          _id: customerUserId,
          tenant_id: tenantId,
          role: { $in: [USER_ROLES.CUSTOMER, USER_ROLES.DEALER] },
        });
        if (!linkedUser) {
          return res.status(HTTP_STATUS.NOT_FOUND).json({
            success: false,
            message: 'Selected buyer user account not found in this company',
          });
        }
      }

      const resolvedShopName = String(shopName || name).trim();
      const parsedLat = lat !== undefined && lat !== '' && lat !== null ? Number(lat) : NaN;
      const parsedLng = lng !== undefined && lng !== '' && lng !== null ? Number(lng) : NaN;

      const dealer = await Dealer.create({
        tenant_id: tenantId,
        name: String(name).trim(),
        shopName: resolvedShopName,
        ownerName: ownerName || '',
        email: resolvedAccountEmail || email || '',
        phone: phone || '',
        gstin: gstin || '',
        address: address || '',
        area: area || '',
        city: city || '',
        tier: Object.values(DEALER_TIER).includes(tier) ? tier : DEALER_TIER.STANDARD,
        creditLimit: Number.isFinite(Number(creditLimit)) ? Number(creditLimit) : 500000,
        checkInRadiusMeters:
          checkInRadiusMeters != null && checkInRadiusMeters !== ''
            ? Number(checkInRadiusMeters)
            : null,
        assignedSalesmanId: assignedSalesmanId || null,
        ...(Number.isFinite(parsedLat) && Number.isFinite(parsedLng)
          ? { geoLocation: { lat: parsedLat, lng: parsedLng } }
          : {}),
        customerUserId: linkedUser ? linkedUser._id : null,
        linkStatus: linkedUser ? 'MANUAL_LINKED' : 'PORTAL_ONLY',
        matchConfidence: linkedUser ? 'MANUAL' : 'NONE',
        mappingStatus: linkedUser ? 'APPROVED' : 'AUTO_APPROVED',
        linkedBy: linkedUser ? req.user._id : null,
        linkedAt: linkedUser ? new Date() : null,
        approvedBy: linkedUser ? req.user._id : null,
        approvedAt: linkedUser ? new Date() : null,
      });

      let createdUser = null;
      if (wantAccount) {
        createdUser = await User.create({
          name: String(ownerName || name || resolvedShopName).trim(),
          email: resolvedAccountEmail,
          password: accountPassword,
          role: USER_ROLES.DEALER,
          tenant_id: tenantId,
          dealerId: dealer._id,
          shopDetails: {
            shopName: resolvedShopName,
            phone: phone || '',
            gstNumber: gstin || '',
            address: address || '',
          },
          createdBy: req.user._id,
        });

        dealer.customerUserId = createdUser._id;
        dealer.linkStatus = 'MANUAL_LINKED';
        dealer.matchConfidence = 'MANUAL';
        dealer.mappingStatus = 'APPROVED';
        dealer.linkedBy = req.user._id;
        dealer.linkedAt = new Date();
        dealer.approvedBy = req.user._id;
        dealer.approvedAt = new Date();
        dealer.sourceIds = {
          ...(dealer.sourceIds || {}),
          portalUserId: createdUser._id,
        };
        await dealer.save();
        linkedUser = createdUser;
      } else if (linkedUser) {
        await User.updateOne({ _id: linkedUser._id }, { $set: { dealerId: dealer._id } });
        dealer.sourceIds = {
          ...(dealer.sourceIds || {}),
          portalUserId: linkedUser._id,
        };
        await dealer.save();
      }

      await DealerMappingAudit.create({
        tenant_id: tenantId,
        dealerId: dealer._id,
        action: linkedUser ? 'MANUAL_LINKED' : 'CREATED',
        newCustomerUserId: linkedUser ? linkedUser._id : null,
        confidence: linkedUser ? 'MANUAL' : 'NONE',
        sourceSystem: 'setu',
        note: wantAccount
          ? `Dealer created with dedicated portal account (${resolvedAccountEmail})`
          : linkedUser
            ? `Dealer created and linked to user ${linkedUser.email}`
            : 'Dealer created via Unified Dealers directory',
        performedBy: req.user._id,
      });

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: wantAccount
          ? 'Dealer and portal login account created successfully'
          : 'Dealer created successfully',
        data: {
          dealer,
          ...(createdUser ? { user: createdUser.toPublicJSON() } : {}),
        },
      });
    } catch (error) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: error.message || 'Failed to create dealer',
      });
    }
  }
);

/**
 * GET /api/dealers/:id
 * Unified 360-degree dealer view: profile, order history, billing status, payments & visits.
 */
router.get('/:id', denyCustomer, async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const dealer = await Dealer.findById(req.params.id)
      .populate('customerUserId', 'name email shopDetails isActive')
      .populate('assignedSalesmanId', 'name email checkInRadiusMeters')
      .lean();

    if (!dealer) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'Dealer not found',
      });
    }
    if (!canAccessTenantDoc(req, dealer)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Forbidden: dealer belongs to another company',
      });
    }

    const summary = await buildDealerFinancialSummary(dealer, dealer.tenant_id || tenantId);
    res.json({
      success: true,
      data: {
        dealer,
        ...summary,
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to load dealer profile',
    });
  }
});

/**
 * PUT /api/dealers/:id
 * Update dealer settings (tier, credit limit, GPS radius override, assigned salesman, contact).
 */
router.put('/:id', isAdminOrManager, async (req, res) => {
  try {
    const dealer = await Dealer.findById(req.params.id);
    if (!dealer) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: 'Dealer not found',
      });
    }
    if (!canAccessTenantDoc(req, dealer)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'Forbidden: dealer belongs to another company',
      });
    }

    const allowedFields = [
      'name',
      'shopName',
      'ownerName',
      'email',
      'phone',
      'gstin',
      'address',
      'area',
      'city',
      'tier',
      'creditLimit',
      'assignedSalesmanId',
      'isActive',
    ];
    for (const f of allowedFields) {
      if (req.body[f] !== undefined) {
        dealer[f] = req.body[f];
      }
    }
    if (req.body.checkInRadiusMeters !== undefined) {
      const val = req.body.checkInRadiusMeters;
      if (val === null || val === '') {
        dealer.checkInRadiusMeters = null;
      } else {
        const num = Number(val);
        if (!Number.isFinite(num) || num < 10 || num > 50000) {
          return res.status(HTTP_STATUS.BAD_REQUEST).json({
            success: false,
            message: 'checkInRadiusMeters must be between 10 and 50000 meters (or null to clear override)',
          });
        }
        dealer.checkInRadiusMeters = num;
      }
    }

    await dealer.save();
    const populated = await Dealer.findById(dealer._id)
      .populate('customerUserId', 'name email shopDetails isActive')
      .populate('assignedSalesmanId', 'name email checkInRadiusMeters')
      .lean();

    res.json({
      success: true,
      message: 'Dealer updated successfully',
      data: { dealer: populated },
    });
  } catch (error) {
    res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message || 'Failed to update dealer',
    });
  }
});

/**
 * POST /api/dealers/:id/link-user
 * Manually link an unmatched ledger Dealer to a portal customer User.
 */
router.post(
  '/:id/link-user',
  isAdminOrManager,
  [body('customerUserId').notEmpty().withMessage('customerUserId is required')],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const dealer = await manualLinkDealerToUser({
        dealerId: req.params.id,
        customerUserId: req.body.customerUserId,
        tenantId,
        actorId: req.user._id,
        note: req.body.note || '',
      });

      res.json({
        success: true,
        message: 'Dealer manually linked to portal customer account',
        data: { dealer },
      });
    } catch (error) {
      res.status(error.status || HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: error.message || 'Failed to link dealer',
      });
    }
  }
);

/**
 * POST /api/dealers/:id/approve-mapping
 * Approve or reject a pending auto-matched mapping.
 */
router.post('/:id/approve-mapping', isAdminOrManager, async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const approve = req.body?.approve !== false;
    const dealer = await approveDealerMapping({
      dealerId: req.params.id,
      tenantId,
      actorId: req.user._id,
      approve,
      note: req.body?.note || '',
    });

    res.json({
      success: true,
      message: approve ? 'Dealer mapping approved' : 'Dealer auto-match rejected and unlinked',
      data: { dealer },
    });
  } catch (error) {
    res.status(error.status || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message || 'Failed to update mapping approval',
    });
  }
});

/**
 * POST /api/dealers/:id/resolve-conflict
 * Resolve conflicting dealer mappings or merge a duplicate Dealer record while preserving source IDs.
 */
router.post('/:id/resolve-conflict', isAdminOrManager, async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const dealer = await resolveDealerConflict({
      dealerId: req.params.id,
      tenantId,
      actorId: req.user._id,
      chosenCustomerUserId: req.body?.chosenCustomerUserId || null,
      mergeFromDealerId: req.body?.mergeFromDealerId || null,
      resolutionNote: req.body?.resolutionNote || '',
    });

    res.json({
      success: true,
      message: 'Dealer conflict resolved and logged in audit history',
      data: { dealer },
    });
  } catch (error) {
    res.status(error.status || HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: error.message || 'Failed to resolve dealer conflict',
    });
  }
});

/**
 * GET /api/dealers/:id/audit
 * Return immutable mapping & provenance audit history for a dealer.
 */
router.get('/:id/audit', denyCustomer, async (req, res) => {
  try {
    const dealer = await Dealer.findById(req.params.id).lean();
    if (!dealer) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Dealer not found' });
    }
    if (!canAccessTenantDoc(req, dealer)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
    }

    const logs = await DealerMappingAudit.find({
      tenant_id: dealer.tenant_id,
      dealerId: dealer._id,
    })
      .populate('performedBy', 'name email role')
      .populate('previousCustomerUserId', 'name email')
      .populate('newCustomerUserId', 'name email')
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      data: { audit: logs },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to fetch dealer mapping audit',
    });
  }
});

/**
 * PUT /api/dealers/:id/geofence
 * Set or clear a dealer-specific GPS check-in radius override (enforces company security cap).
 */
router.put('/:id/geofence', isAdminOrManager, async (req, res) => {
  try {
    const dealer = await Dealer.findById(req.params.id);
    if (!dealer) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Dealer not found' });
    }
    if (!canAccessTenantDoc(req, dealer)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });
    }

    const company = await Company.findOne({ tenant_id: dealer.tenant_id });
    const prevValue = dealer.checkInRadiusMeters ?? null;

    const raw = req.body.radiusMeters ?? req.body.checkInRadiusMeters;
    if (raw === null || raw === '') {
      dealer.checkInRadiusMeters = null;
    } else {
      const check = validateOverrideAgainstCompanyPolicy({ radiusMeters: raw, company });
      if (!check.ok) {
        return res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: check.message,
        });
      }
      dealer.checkInRadiusMeters = check.radiusMeters;
    }

    await dealer.save();
    let nextVersion = Number(company?.geofenceConfigVersion || 1);
    if (company) {
      nextVersion += 1;
      company.geofenceConfigVersion = nextVersion;
      await company.save();
    }

    await recordGeofenceAudit({
      tenant_id: dealer.tenant_id,
      eventType: 'CONFIG_CHANGE',
      action: dealer.checkInRadiusMeters ? 'DEALER_OVERRIDE_SET' : 'DEALER_OVERRIDE_CLEARED',
      configVersion: nextVersion,
      appliedLevel: 'DEALER',
      effectiveRadiusMeters: dealer.checkInRadiusMeters,
      companyMaxRadiusMeters: company?.maxCheckInRadiusMeters ?? null,
      companyMinRadiusMeters: company?.minCheckInRadiusMeters ?? null,
      previousValue: prevValue,
      newValue: dealer.checkInRadiusMeters,
      dealerId: dealer._id,
      shopId: dealer.tallyShopId || '',
      shopName: dealer.shopName || dealer.name,
      performedBy: req.user._id,
      note: req.body?.note || `Dealer override updated for ${dealer.shopName || dealer.name}`,
    });

    res.json({
      success: true,
      message: dealer.checkInRadiusMeters
        ? `Dealer check-in radius set to ${dealer.checkInRadiusMeters}m (v${nextVersion})`
        : `Dealer check-in radius override cleared (v${nextVersion})`,
      data: {
        dealerId: dealer._id,
        checkInRadiusMeters: dealer.checkInRadiusMeters,
        configVersion: nextVersion,
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message,
    });
  }
});

export default router;

