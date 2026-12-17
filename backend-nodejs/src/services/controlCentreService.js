import Department from '../models/Department.js';
import Team from '../models/Team.js';
import User from '../models/User.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Dealer from '../models/Dealer.js';
import Opportunity from '../models/Opportunity.js';
import RestockRequest from '../models/RestockRequest.js';
import ControlTask from '../models/ControlTask.js';
import WorkSession from '../models/WorkSession.js';
import { ORDER_STATUS, RESTOCK_STATUS, USER_ROLES } from '../config/constants.js';
import { getRoleRank } from './rbacService.js';

export const CONTROL_CENTRE_LEVELS = {
  LEVEL_A: 'LEVEL_A',
  LEVEL_B: 'LEVEL_B',
  LEVEL_C: 'LEVEL_C',
  LEVEL_D: 'LEVEL_D',
  LEVEL_E: 'LEVEL_E',
};

export const CONTROL_CENTRE_META = {
  LEVEL_A: {
    id: 'LEVEL_A',
    shortLabel: 'Super Admin / Owner',
    title: 'President / MD / Tenant Owner Control Centre',
    subtitle: 'Organisation-wide financials, departmental performance, executive approvals & risks',
    minRank: 90,
  },
  LEVEL_B: {
    id: 'LEVEL_B',
    shortLabel: 'CXO / Admin',
    title: 'CXO / Admin Control Centre',
    subtitle: 'Department budgets, resource allocation, operational workflows & escalations',
    minRank: 80,
  },
  LEVEL_C: {
    id: 'LEVEL_C',
    shortLabel: 'Dept Manager',
    title: 'Department Manager Control Centre',
    subtitle: 'Department assignments, team workload, dependencies & dept approvals',
    minRank: 60,
  },
  LEVEL_D: {
    id: 'LEVEL_D',
    shortLabel: 'Team Lead',
    title: 'Team Lead Control Centre',
    subtitle: 'Daily task allocation, submissions review, blockers & deadline accountability',
    minRank: 40,
  },
  LEVEL_E: {
    id: 'LEVEL_E',
    shortLabel: 'Employee Workspace',
    title: 'Employee / Agent Workspace',
    subtitle: 'My assigned tasks, live work session attendance, submissions & approvals',
    minRank: 20,
  },
};

export function resolveControlCentreAccess({ actorRole, requestedLevel = null }) {
  const rank = getRoleRank(actorRole);
  const ordered = ['LEVEL_A', 'LEVEL_B', 'LEVEL_C', 'LEVEL_D', 'LEVEL_E'];
  const allowedLevels = ordered.filter((lvl) => rank >= CONTROL_CENTRE_META[lvl].minRank);

  if (allowedLevels.length === 0) {
    return {
      allowed: false,
      reason: `Role '${actorRole}' does not have access to Organisational Control Centres.`,
      effectiveLevel: null,
      actorDefaultLevel: null,
      allowedLevels: [],
    };
  }

  const actorDefaultLevel = allowedLevels[0];
  if (requestedLevel) {
    if (!CONTROL_CENTRE_META[requestedLevel]) {
      return {
        allowed: false,
        reason: `Unknown Control Centre level '${requestedLevel}'.`,
        effectiveLevel: null,
        actorDefaultLevel,
        allowedLevels,
      };
    }
    if (!allowedLevels.includes(requestedLevel)) {
      return {
        allowed: false,
        reason: `Insufficient authority rank for ${CONTROL_CENTRE_META[requestedLevel].title}.`,
        effectiveLevel: null,
        actorDefaultLevel,
        allowedLevels,
      };
    }
    return {
      allowed: true,
      effectiveLevel: requestedLevel,
      actorDefaultLevel,
      allowedLevels,
    };
  }

  return {
    allowed: true,
    effectiveLevel: actorDefaultLevel,
    actorDefaultLevel,
    allowedLevels,
  };
}

export async function resolveUserOrgScope({ user, tenantId }) {
  let department = null;
  let team = null;

  if (user.departmentId) {
    department = await Department.findOne({ _id: user.departmentId, tenant_id: tenantId })
      .populate('managerId', 'name email role')
      .lean();
  }
  if (!department) {
    department = await Department.findOne({ tenant_id: tenantId, managerId: user._id })
      .populate('managerId', 'name email role')
      .lean();
  }

  if (user.teamId) {
    team = await Team.findOne({ _id: user.teamId, tenant_id: tenantId })
      .populate('leadUserId', 'name email role')
      .populate('departmentId', 'name code')
      .lean();
  }
  if (!team) {
    team = await Team.findOne({ tenant_id: tenantId, leadUserId: user._id })
      .populate('leadUserId', 'name email role')
      .populate('departmentId', 'name code')
      .lean();
  }

  if (!department && team?.departmentId?._id) {
    department = await Department.findById(team.departmentId._id)
      .populate('managerId', 'name email role')
      .lean();
  }

  return { department, team };
}

export async function buildControlCentreOverview({ reqUser, tenantId, level }) {
  const { department, team } = await resolveUserOrgScope({ user: reqUser, tenantId });
  const levelMeta = CONTROL_CENTRE_META[level];

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  // Determine task & team filters strictly by Control Centre level
  const taskFilter = { tenant_id: tenantId };
  const staffFilter = {
    tenant_id: tenantId,
    isActive: true,
    role: { $nin: [USER_ROLES.CUSTOMER, USER_ROLES.DEALER, USER_ROLES.SUPER_ADMIN] },
  };
  const sessionFilter = { tenant_id: tenantId, status: 'ACTIVE' };

  if (level === 'LEVEL_C') {
    if (department?._id) {
      taskFilter.departmentId = department._id;
      staffFilter.departmentId = department._id;
      sessionFilter.departmentId = department._id;
    } else {
      // Manager without an assigned department only sees tasks they created or own
      taskFilter.$or = [{ assignedTo: reqUser._id }, { assignedBy: reqUser._id }];
      staffFilter._id = reqUser._id;
      sessionFilter.userId = reqUser._id;
    }
  } else if (level === 'LEVEL_D') {
    if (team?._id) {
      taskFilter.teamId = team._id;
      const memberIds = Array.from(
        new Set([...(team.memberIds || []).map(String), String(reqUser._id)])
      );
      staffFilter._id = { $in: memberIds };
      sessionFilter.userId = { $in: memberIds };
    } else {
      taskFilter.$or = [{ assignedTo: reqUser._id }, { assignedBy: reqUser._id }];
      staffFilter._id = reqUser._id;
      sessionFilter.userId = reqUser._id;
    }
  } else if (level === 'LEVEL_E') {
    taskFilter.assignedTo = reqUser._id;
    staffFilter._id = reqUser._id;
    sessionFilter.userId = reqUser._id;
  }

  const [
    departments,
    teams,
    staffDirectory,
    tasks,
    activeSessions,
    myRecentSessions,
  ] = await Promise.all([
    level === 'LEVEL_A' || level === 'LEVEL_B'
      ? Department.find({ tenant_id: tenantId })
          .populate('managerId', 'name email role')
          .sort({ name: 1 })
          .lean()
      : level === 'LEVEL_C' && department
        ? Promise.resolve([department])
        : Promise.resolve([]),
    level === 'LEVEL_A' || level === 'LEVEL_B'
      ? Team.find({ tenant_id: tenantId })
          .populate('departmentId', 'name code')
          .populate('leadUserId', 'name email role')
          .sort({ name: 1 })
          .lean()
      : level === 'LEVEL_C' && department
        ? Team.find({ tenant_id: tenantId, departmentId: department._id })
            .populate('departmentId', 'name code')
            .populate('leadUserId', 'name email role')
            .sort({ name: 1 })
            .lean()
        : level === 'LEVEL_D' && team
          ? Promise.resolve([team])
          : Promise.resolve([]),
    User.find(staffFilter)
      .select('name email role jobTitle departmentId teamId')
      .sort({ name: 1 })
      .lean(),
    ControlTask.find(taskFilter)
      .populate('assignedTo', 'name email role jobTitle')
      .populate('assignedBy', 'name email role')
      .populate('departmentId', 'name code')
      .populate('teamId', 'name code')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    WorkSession.find(sessionFilter)
      .populate('userId', 'name email role jobTitle')
      .sort({ startedAt: -1 })
      .lean(),
    WorkSession.find({ tenant_id: tenantId, userId: reqUser._id })
      .sort({ startedAt: -1 })
      .limit(10)
      .lean(),
  ]);

  const myActiveSession = myRecentSessions.find((s) => s.status === 'ACTIVE') || null;

  // Executive / CXO financial & operational telemetry (ONLY queried for LEVEL_A and LEVEL_B!)
  let executiveMetrics = null;
  let approvals = {
    restockRequests: [],
    pendingDealerMappings: [],
    onHoldOrders: [],
    submittedTasks: tasks.filter((t) => t.status === 'SUBMITTED'),
  };

  if (level === 'LEVEL_A' || level === 'LEVEL_B') {
    const [orders, products, dealers, opportunities, pendingRestocks, pendingDealers, onHoldOrders] =
      await Promise.all([
        Order.find({ tenant_id: tenantId, status: { $ne: ORDER_STATUS.CANCELLED } })
          .select('totalAmount status allocationStatus')
          .lean(),
        Product.find({ tenant_id: tenantId, isActive: true })
          .select('stockQuantity reservedQuantity minThreshold costPrice sellingPrice')
          .lean(),
        Dealer.find({ tenant_id: tenantId })
          .select('initialOutstanding mappingStatus conflictDetails')
          .lean(),
        Opportunity.find({ tenant_id: tenantId })
          .select('stage expectedValue')
          .lean(),
        RestockRequest.find({ tenant_id: tenantId, status: RESTOCK_STATUS.PENDING })
          .sort({ createdAt: -1 })
          .limit(20)
          .lean(),
        Dealer.find({
          tenant_id: tenantId,
          $or: [{ mappingStatus: 'PENDING_APPROVAL' }, { mappingStatus: 'CONFLICT' }],
        })
          .select('shopName name tallyShopCode mappingStatus matchConfidence conflictDetails')
          .limit(20)
          .lean(),
        Order.find({ tenant_id: tenantId, status: ORDER_STATUS.ON_HOLD })
          .select('orderNumber totalAmount allocationStatus createdAt')
          .sort({ createdAt: -1 })
          .limit(15)
          .lean(),
      ]);

    const totalRevenue = orders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
    const stockValuation = products.reduce(
      (s, p) => s + Number(p.stockQuantity || 0) * Number(p.costPrice || p.sellingPrice || 0),
      0
    );
    const lowStockCount = products.filter(
      (p) => Number(p.stockQuantity || 0) <= Number(p.minThreshold || 0)
    ).length;
    const totalOutstanding = dealers.reduce(
      (s, d) => s + Number(d.initialOutstanding || 0),
      0
    );
    const openPipelineValue = opportunities
      .filter((o) => !['WON', 'LOST'].includes(o.stage))
      .reduce((s, o) => s + Number(o.expectedValue || 0), 0);

    executiveMetrics = {
      totalRevenue,
      totalOrders: orders.length,
      stockValuation,
      lowStockCount,
      totalOutstanding,
      openPipelineValue,
      totalDealers: dealers.length,
      totalBudget: departments.reduce((s, d) => s + Number(d.budgetLimit || 0), 0),
    };

    approvals = {
      ...approvals,
      restockRequests: pendingRestocks,
      pendingDealerMappings: pendingDealers,
      onHoldOrders,
    };
  }

  // Enrich department summaries with task completion metrics
  const allTenantTasks =
    level === 'LEVEL_A' || level === 'LEVEL_B' ? tasks : tasks;
  const departmentsSummary = departments.map((dept) => {
    const deptIdStr = String(dept._id);
    const deptTasks = allTenantTasks.filter((t) => String(t.departmentId?._id || t.departmentId) === deptIdStr);
    const deptTeams = teams.filter((tm) => String(tm.departmentId?._id || tm.departmentId) === deptIdStr);
    const doneTasks = deptTasks.filter((t) => ['APPROVED', 'COMPLETED'].includes(t.status)).length;
    const blockedTasks = deptTasks.filter((t) => ['BLOCKED', 'ESCALATED'].includes(t.status)).length;
    return {
      ...dept,
      teamsCount: deptTeams.length,
      taskStats: {
        total: deptTasks.length,
        completed: doneTasks,
        blocked: blockedTasks,
        completionRate: deptTasks.length > 0 ? Math.round((doneTasks / deptTasks.length) * 100) : 0,
      },
    };
  });

  const taskStats = {
    total: tasks.length,
    pending: tasks.filter((t) => t.status === 'PENDING' || t.status === 'IN_PROGRESS').length,
    submitted: tasks.filter((t) => t.status === 'SUBMITTED').length,
    blocked: tasks.filter((t) => t.status === 'BLOCKED' || t.status === 'ESCALATED').length,
    completed: tasks.filter((t) => ['APPROVED', 'COMPLETED'].includes(t.status)).length,
  };

  const escalations = tasks.filter(
    (t) => t.status === 'BLOCKED' || t.status === 'ESCALATED'
  );

  return {
    level,
    levelMeta,
    scope: {
      tenantId,
      department,
      team,
    },
    taskStats,
    executiveMetrics,
    departmentsSummary,
    teams,
    tasks,
    escalations,
    approvals,
    activeSessions,
    myActiveSession,
    myRecentSessions,
    staffDirectory,
  };
}

