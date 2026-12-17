import express from 'express';
import { body } from 'express-validator';
import Company from '../models/Company.js';
import Department from '../models/Department.js';
import Team from '../models/Team.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { isAdmin, isAdminOrManager, isTenantOwnerOrAbove } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import {
  CAPABILITY_KEYS,
  HTTP_STATUS,
  PERMISSION_ACTIONS,
  TENANT_MODULE_KEYS,
  USER_ROLES,
} from '../config/constants.js';
import {
  DEFAULT_ROLE_CAPABILITIES,
  getDefaultEnabledModules,
  getRoleRank,
  resolveEffectivePermissions,
} from '../services/rbacService.js';
import { canAccessTenantDoc, resolveRequestTenantId } from '../utils/tenantScope.js';

const router = express.Router();
router.use(protect);

/**
 * GET /api/org/permissions/me
 * Returns the authenticated user's hierarchy rank, department, team, enabled tenant modules,
 * and resolved effective capability permissions.
 */
router.get('/permissions/me', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const [company, department, team] = await Promise.all([
      req.user.role === USER_ROLES.SUPER_ADMIN
        ? Promise.resolve(null)
        : Company.findOne({ tenant_id: tenantId }).lean(),
      req.user.departmentId
        ? Department.findById(req.user.departmentId).select('name code moduleKey managerId').lean()
        : Promise.resolve(null),
      req.user.teamId
        ? Team.findById(req.user.teamId).select('name code departmentId leadUserId').lean()
        : Promise.resolve(null),
    ]);

    const enabledModules =
      req.user.role === USER_ROLES.SUPER_ADMIN
        ? getDefaultEnabledModules()
        : { ...getDefaultEnabledModules(), ...(company?.enabledModules || {}) };

    const effectivePermissions = resolveEffectivePermissions({ user: req.user, company });

    res.json({
      success: true,
      data: {
        userId: req.user._id,
        role: req.user.role,
        rank: getRoleRank(req.user.role),
        tenantId,
        department,
        team,
        enabledModules,
        tenantPolicies: company?.tenantPolicies || {},
        effectivePermissions,
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to resolve user permissions',
    });
  }
});

/**
 * GET /api/org/departments
 * List all departments in the tenant with manager info and team counts.
 */
router.get('/departments', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const [departments, teams, users] = await Promise.all([
      Department.find({ tenant_id: tenantId })
        .populate('managerId', 'name email role')
        .sort({ name: 1 })
        .lean(),
      Team.find({ tenant_id: tenantId }).select('departmentId name code leadUserId memberIds').lean(),
      User.find({ tenant_id: tenantId, role: { $nin: [USER_ROLES.CUSTOMER, USER_ROLES.DEALER] } })
        .select('name email role departmentId teamId jobTitle')
        .sort({ name: 1 })
        .lean(),
    ]);

    const enriched = departments.map((dept) => {
      const deptTeams = teams.filter((t) => String(t.departmentId) === String(dept._id));
      const memberCount = users.filter((u) => String(u.departmentId) === String(dept._id)).length;
      return {
        ...dept,
        teamsCount: deptTeams.length,
        memberCount,
      };
    });

    res.json({
      success: true,
      data: {
        departments: enriched,
        staffUsers: users,
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message || 'Failed to fetch departments',
    });
  }
});

/**
 * POST /api/org/departments
 */
router.post(
  '/departments',
  isAdmin,
  [
    body('name').trim().notEmpty().withMessage('Department name is required'),
    body('code').trim().notEmpty().withMessage('Department code is required'),
  ],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const { name, code, description = '', moduleKey = '', managerId = null, budgetLimit = 0, targetSummary = '' } = req.body;

      const dept = await Department.create({
        tenant_id: tenantId,
        name: name.trim(),
        code: code.trim().toUpperCase(),
        description,
        moduleKey,
        managerId: managerId || null,
        budgetLimit: Number(budgetLimit || 0),
        targetSummary,
        createdBy: req.user._id,
      });

      if (managerId) {
        await User.updateOne({ _id: managerId, tenant_id: tenantId }, { $set: { departmentId: dept._id } });
      }

      const populated = await Department.findById(dept._id)
        .populate('managerId', 'name email role')
        .lean();

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: `Department "${dept.name}" created`,
        data: { department: populated },
      });
    } catch (error) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: error.code === 11000 ? 'Department code already exists in this company' : error.message,
      });
    }
  }
);

/**
 * PUT /api/org/departments/:id
 */
router.put('/departments/:id', isAdmin, async (req, res) => {
  try {
    const dept = await Department.findById(req.params.id);
    if (!dept) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Department not found' });
    if (!canAccessTenantDoc(req, dept)) return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });

    const fields = ['name', 'description', 'moduleKey', 'managerId', 'budgetLimit', 'targetSummary', 'isActive'];
    for (const f of fields) {
      if (req.body[f] !== undefined) dept[f] = req.body[f];
    }
    await dept.save();

    if (req.body.managerId) {
      await User.updateOne({ _id: req.body.managerId, tenant_id: dept.tenant_id }, { $set: { departmentId: dept._id } });
    }

    const populated = await Department.findById(dept._id).populate('managerId', 'name email role').lean();
    res.json({ success: true, message: 'Department updated', data: { department: populated } });
  } catch (error) {
    res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
  }
});

/**
 * GET /api/org/teams
 */
router.get('/teams', async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const { departmentId } = req.query;
    const query = { tenant_id: tenantId };
    if (departmentId) query.departmentId = departmentId;

    const teams = await Team.find(query)
      .populate('departmentId', 'name code')
      .populate('leadUserId', 'name email role')
      .populate('memberIds', 'name email role jobTitle')
      .sort({ name: 1 })
      .lean();

    res.json({ success: true, data: { teams } });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
  }
});

/**
 * POST /api/org/teams
 */
router.post(
  '/teams',
  isAdminOrManager,
  [
    body('departmentId').notEmpty().withMessage('Department ID is required'),
    body('name').trim().notEmpty().withMessage('Team name is required'),
    body('code').trim().notEmpty().withMessage('Team code is required'),
  ],
  validate,
  async (req, res) => {
    try {
      const tenantId = resolveRequestTenantId(req);
      const { departmentId, name, code, leadUserId = null, memberIds = [] } = req.body;

      const dept = await Department.findOne({ _id: departmentId, tenant_id: tenantId });
      if (!dept) {
        return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Department not found in this company' });
      }

      const uniqueMembers = Array.from(
        new Set([...(Array.isArray(memberIds) ? memberIds : []), ...(leadUserId ? [leadUserId] : [])].map(String))
      );

      const team = await Team.create({
        tenant_id: tenantId,
        departmentId: dept._id,
        name: name.trim(),
        code: code.trim().toUpperCase(),
        leadUserId: leadUserId || null,
        memberIds: uniqueMembers,
        createdBy: req.user._id,
      });

      if (uniqueMembers.length > 0) {
        await User.updateMany(
          { _id: { $in: uniqueMembers }, tenant_id: tenantId },
          { $set: { departmentId: dept._id, teamId: team._id } }
        );
      }

      const populated = await Team.findById(team._id)
        .populate('departmentId', 'name code')
        .populate('leadUserId', 'name email role')
        .populate('memberIds', 'name email role')
        .lean();

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: `Team "${team.name}" created`,
        data: { team: populated },
      });
    } catch (error) {
      res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: error.code === 11000 ? 'Team code already exists in this company' : error.message,
      });
    }
  }
);

/**
 * PUT /api/org/teams/:id
 */
router.put('/teams/:id', isAdminOrManager, async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);
    if (!team) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Team not found' });
    if (!canAccessTenantDoc(req, team)) return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden' });

    const { name, leadUserId, memberIds, isActive } = req.body;
    if (name !== undefined) team.name = String(name).trim();
    if (leadUserId !== undefined) team.leadUserId = leadUserId || null;
    if (Array.isArray(memberIds)) {
      team.memberIds = Array.from(
        new Set([...memberIds, ...(team.leadUserId ? [team.leadUserId] : [])].map(String))
      );
    }
    if (typeof isActive === 'boolean') team.isActive = isActive;
    await team.save();

    if (Array.isArray(team.memberIds) && team.memberIds.length > 0) {
      await User.updateMany(
        { _id: { $in: team.memberIds }, tenant_id: team.tenant_id },
        { $set: { departmentId: team.departmentId, teamId: team._id } }
      );
    }

    const populated = await Team.findById(team._id)
      .populate('departmentId', 'name code')
      .populate('leadUserId', 'name email role')
      .populate('memberIds', 'name email role')
      .lean();

    res.json({ success: true, message: 'Team updated', data: { team: populated } });
  } catch (error) {
    res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
  }
});

/**
 * GET /api/org/rbac-matrix
 * View configurable capability/action permission matrix & module states for the tenant.
 */
router.get('/rbac-matrix', isAdmin, async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const company = await Company.findOne({ tenant_id: tenantId })
      .select('name code tenant_id enabledModules tenantPolicies rolePermissionMatrix ownerUserId')
      .populate('ownerUserId', 'name email role')
      .lean();

    res.json({
      success: true,
      data: {
        company,
        moduleKeys: TENANT_MODULE_KEYS,
        capabilities: CAPABILITY_KEYS,
        actions: PERMISSION_ACTIONS,
        defaultRoleCapabilities: DEFAULT_ROLE_CAPABILITIES,
        rolePermissionMatrix: company?.rolePermissionMatrix || {},
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({ success: false, message: error.message });
  }
});

/**
 * PUT /api/org/rbac-matrix
 * Tenant Owner / Admin / Super Admin configures capability/action permissions per role in this tenant.
 */
router.put('/rbac-matrix', isAdmin, async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const company = await Company.findOne({ tenant_id: tenantId });
    if (!company) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'Company not found' });
    }

    const { rolePermissionMatrix, tenantPolicies } = req.body;
    if (rolePermissionMatrix && typeof rolePermissionMatrix === 'object') {
      const sanitized = {};
      for (const [role, caps] of Object.entries(rolePermissionMatrix)) {
        if (!Object.values(USER_ROLES).includes(role) || role === USER_ROLES.SUPER_ADMIN) continue;
        if (!caps || typeof caps !== 'object') continue;
        sanitized[role] = {};
        for (const [cap, acts] of Object.entries(caps)) {
          if (!CAPABILITY_KEYS.includes(cap) || !Array.isArray(acts)) continue;
          sanitized[role][cap] = acts.filter((a) => PERMISSION_ACTIONS.includes(a));
        }
      }
      company.rolePermissionMatrix = sanitized;
      company.markModified('rolePermissionMatrix');
    }

    if (tenantPolicies && typeof tenantPolicies === 'object') {
      if (typeof tenantPolicies.allowAuthorityDelegation === 'boolean') {
        company.tenantPolicies.allowAuthorityDelegation = tenantPolicies.allowAuthorityDelegation;
      }
      if (typeof tenantPolicies.requireMappingApproval === 'boolean') {
        company.tenantPolicies.requireMappingApproval = tenantPolicies.requireMappingApproval;
      }
      if (typeof tenantPolicies.enforceDepartmentIsolation === 'boolean') {
        company.tenantPolicies.enforceDepartmentIsolation = tenantPolicies.enforceDepartmentIsolation;
      }
    }

    await company.save();
    res.json({
      success: true,
      message: 'Tenant RBAC permission matrix updated',
      data: {
        rolePermissionMatrix: company.rolePermissionMatrix,
        tenantPolicies: company.tenantPolicies,
      },
    });
  } catch (error) {
    res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
  }
});

/**
 * PUT /api/org/users/:userId/assignment
 * Assign department, team, reporting manager, job title, and delegated custom permissions to a user.
 */
router.put('/users/:userId/assignment', isAdmin, async (req, res) => {
  try {
    const target = await User.findById(req.params.userId);
    if (!target) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'User not found' });
    if (!canAccessTenantDoc(req, target)) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: 'Forbidden: cross-tenant user' });
    }

    const { departmentId, teamId, reportsTo, jobTitle, customPermissions, delegatedAuthorities } = req.body;
    if (departmentId !== undefined) target.departmentId = departmentId || null;
    if (teamId !== undefined) target.teamId = teamId || null;
    if (reportsTo !== undefined) target.reportsTo = reportsTo || null;
    if (jobTitle !== undefined) target.jobTitle = String(jobTitle || '').trim();
    if (Array.isArray(customPermissions)) {
      target.customPermissions = customPermissions
        .filter((p) => p && CAPABILITY_KEYS.includes(p.capability))
        .map((p) => ({
          capability: p.capability,
          actions: Array.isArray(p.actions)
            ? p.actions.filter((a) => PERMISSION_ACTIONS.includes(a))
            : [],
        }));
    }
    if (Array.isArray(delegatedAuthorities)) {
      target.delegatedAuthorities = delegatedAuthorities.map((a) => String(a).trim()).filter(Boolean);
    }

    await target.save();
    const updated = await User.findById(target._id)
      .select('-password')
      .populate('departmentId', 'name code')
      .populate('teamId', 'name code')
      .populate('reportsTo', 'name email role')
      .lean();

    res.json({
      success: true,
      message: `Updated org & permission assignment for ${target.name}`,
      data: { user: updated },
    });
  } catch (error) {
    res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
  }
});

/**
 * PUT /api/org/delegate-authority
 * Tenant Owner / Super Admin delegates administrative authority to a CXO or Department Manager.
 */
router.put('/delegate-authority', isTenantOwnerOrAbove, async (req, res) => {
  try {
    const tenantId = resolveRequestTenantId(req);
    const { userId, customPermissions = [], delegatedAuthorities = [] } = req.body;
    const target = await User.findOne({ _id: userId, tenant_id: tenantId });
    if (!target) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: 'User not found in company' });
    }

    target.customPermissions = customPermissions;
    target.delegatedAuthorities = delegatedAuthorities;
    await target.save();

    res.json({
      success: true,
      message: `Delegated authority updated for ${target.name}`,
      data: { user: target.toPublicJSON() },
    });
  } catch (error) {
    res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: error.message });
  }
});

export default router;

