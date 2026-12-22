import Company from '../models/Company.js';
import Department from '../models/Department.js';
import Team from '../models/Team.js';
import User from '../models/User.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Dealer from '../models/Dealer.js';
import DealerMappingAudit from '../models/DealerMappingAudit.js';
import Opportunity from '../models/Opportunity.js';
import RestockRequest from '../models/RestockRequest.js';
import ControlTask from '../models/ControlTask.js';
import WorkSession from '../models/WorkSession.js';
import GeofenceAuditLog from '../models/GeofenceAuditLog.js';
import MarketingCampaign from '../models/MarketingCampaign.js';
import SalesmanVisit from '../models/SalesmanVisit.js';
import { Project, Milestone } from '../models/Project.js';
import { ORDER_ALLOCATION_STATUS, ORDER_STATUS, RESTOCK_STATUS, USER_ROLES } from '../config/constants.js';
import { buildDepartmentalAndInfraRegistry } from './bhivRegistryService.js';
import { computePmcHistoricalAndForecast } from './pmcService.js';

export const CXO_PERSONAS = {
  CEO: {
    id: 'CEO',
    label: 'CEO',
    title: 'CEO — Strategy & Organisation Visibility',
    bhivProduct: 'SETU Executive Suite',
    focus: 'Enterprise growth, cross-department delivery, revenue & strategic risks',
  },
  CFO: {
    id: 'CFO',
    label: 'CFO / ARTHA',
    title: 'CFO / ARTHA — Finance & Receivables Intelligence',
    bhivProduct: 'ARTHA + Tally Authoritative Ledger',
    focus: 'Billing, receivables, collections, stock valuation & department budgets',
  },
  CHRO: {
    id: 'CHRO',
    label: 'CHRO / SAMPADA',
    title: 'CHRO / SAMPADA — Workforce & Attendance',
    bhivProduct: 'SAMPADA HR Lifecycle',
    focus: 'Organisational headcount, active teams, attendance & work sessions',
  },
  COO: {
    id: 'COO',
    label: 'COO / NIYANTRAN',
    title: 'COO / NIYANTRAN — Operations & Fulfilment',
    bhivProduct: 'NIYANTRAN Workforce Ops',
    focus: 'Order allocation, restock pressure, field visits & execution blockers',
  },
  CTO: {
    id: 'CTO',
    label: 'CTO',
    title: 'CTO — Infrastructure, Adapters & Telemetry',
    bhivProduct: 'BHIV Infrastructure Mesh',
    focus: 'Bridge readiness, Bucket/TANTRA/ARTHA/InsightFlow connectivity & system posture',
  },
  CMO: {
    id: 'CMO',
    label: 'CMO',
    title: 'CMO — Marketing Campaigns & Pipeline Growth',
    bhivProduct: 'SETU Marketing & CRM Growth',
    focus: 'Campaign outreach, lead generation, opportunity pipeline & won conversion',
  },
  CLO: {
    id: 'CLO',
    label: 'CLO',
    title: 'CLO — Compliance, Provenance & Audit',
    bhivProduct: 'MDU Provenance & Audit',
    focus: 'GSTIN coverage, dealer identity reconciliation, immutable mapping & geofence logs',
  },
  CISO: {
    id: 'CISO',
    label: 'CISO',
    title: 'CISO — Security, RBAC & Access Governance',
    bhivProduct: 'GC SHAKTI & Blackhole-Auth',
    focus: 'Tenant isolation, RBAC policy overrides, mandatory GPS clamps & suspended accounts',
  },
  PMC: {
    id: 'PMC',
    label: 'PMC / SETU',
    title: 'PMC / SETU — Project Orchestration & Milestones',
    bhivProduct: 'SETU PMC',
    focus: 'Active projects, milestone completion, dependencies & escalated blockers',
  },
};

function formatCurrency(val) {
  return `₹${Math.round(Number(val || 0)).toLocaleString('en-IN')}`;
}

export async function gatherTenantIntelligenceSnapshot({ tenantId, company = null }) {
  const companyDoc = company || (await Company.findOne({ tenant_id: tenantId }).lean());

  const [
    departments,
    teams,
    users,
    orders,
    products,
    dealers,
    auditEventsCount,
    opportunities,
    pendingRestocks,
    tasks,
    activeSessions,
    geofenceLogs,
    campaigns,
    visitsToday,
    projects,
    milestones,
    registry,
  ] = await Promise.all([
    Department.find({ tenant_id: tenantId }).select('name code budgetLimit targetSummary isActive').lean(),
    Team.find({ tenant_id: tenantId }).select('name code isActive').lean(),
    User.find({ tenant_id: tenantId, role: { $ne: USER_ROLES.SUPER_ADMIN } }).select('role isActive departmentId').lean(),
    Order.find({ tenant_id: tenantId, status: { $ne: ORDER_STATUS.CANCELLED } })
      .select('totalAmount paymentStatus allocationStatus status')
      .lean(),
    Product.find({ tenant_id: tenantId, isActive: true })
      .select('stockQuantity reservedQuantity minThreshold costPrice sellingPrice')
      .lean(),
    Dealer.find({ tenant_id: tenantId })
      .select('initialOutstanding gstin mappingStatus linkStatus conflictDetails')
      .lean(),
    DealerMappingAudit.countDocuments({ tenant_id: tenantId }),
    Opportunity.find({ tenant_id: tenantId }).select('stage expectedValue').lean(),
    RestockRequest.countDocuments({ tenant_id: tenantId, status: RESTOCK_STATUS.PENDING }),
    ControlTask.find({ tenant_id: tenantId })
      .select('status priority title dueDate approvedAt submittedAt updatedAt reopenedCount blockedSince evidenceRef traceId')
      .lean(),
    WorkSession.countDocuments({ tenant_id: tenantId, status: 'ACTIVE' }),
    GeofenceAuditLog.find({ tenant_id: tenantId })
      .select('eventType allowed cappedByCompanyRestriction')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    MarketingCampaign.find({ tenant_id: tenantId }).select('status budget spent outreachCount leadsGenerated').lean(),
    SalesmanVisit.countDocuments({
      tenant_id: tenantId,
      createdAt: { $gte: new Date(new Date().setHours(0, 0, 0, 0)) },
    }),
    Project.find({ tenant_id: tenantId }).select('status name').lean(),
    Milestone.find({ tenant_id: tenantId }).select('status').lean(),
    buildDepartmentalAndInfraRegistry({ company: companyDoc, liveProbe: false }),
  ]);

  const totalRevenue = orders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
  const paymentsCollected = orders
    .filter((o) => o.paymentStatus === 'PAID')
    .reduce((s, o) => s + Number(o.totalAmount || 0), 0);
  const onHoldOrders = orders.filter((o) => o.status === ORDER_STATUS.ON_HOLD).length;
  const partialOrders = orders.filter((o) => o.allocationStatus === ORDER_ALLOCATION_STATUS.PARTIAL).length;

  const stockValuation = products.reduce(
    (s, p) => s + Number(p.stockQuantity || 0) * Number(p.costPrice || p.sellingPrice || 0),
    0
  );
  const lowStockCount = products.filter(
    (p) => Number(p.stockQuantity || 0) - Number(p.reservedQuantity || 0) <= Number(p.minThreshold || 0)
  ).length;

  const totalOutstanding = dealers.reduce((s, d) => s + Number(d.initialOutstanding || 0), 0);
  const dealersWithGstin = dealers.filter((d) => Boolean(d.gstin && String(d.gstin).trim())).length;
  const dealerConflicts = dealers.filter(
    (d) => d.mappingStatus === 'CONFLICT' || d.conflictDetails?.hasConflict
  ).length;
  const pendingDealerApprovals = dealers.filter((d) => d.mappingStatus === 'PENDING_APPROVAL').length;

  const openOpportunities = opportunities.filter((o) => !['WON', 'LOST'].includes(o.stage));
  const wonOpportunities = opportunities.filter((o) => o.stage === 'WON');
  const openPipelineValue = openOpportunities.reduce((s, o) => s + Number(o.expectedValue || 0), 0);

  const blockedTasks = tasks.filter((t) => ['BLOCKED', 'ESCALATED'].includes(t.status)).length;
  const completedTasks = tasks.filter((t) => ['APPROVED', 'COMPLETED'].includes(t.status)).length;

  const activeUsers = users.filter((u) => u.isActive !== false).length;
  const suspendedUsers = users.filter((u) => u.isActive === false).length;

  const geofenceRejected = geofenceLogs.filter(
    (g) => g.eventType === 'CHECKIN_EVALUATION' && g.allowed === false
  ).length;
  const geofenceClamped = geofenceLogs.filter((g) => Boolean(g.cappedByCompanyRestriction)).length;

  const activeCampaigns = campaigns.filter((c) => c.status === 'ACTIVE').length;
  const totalLeadsGenerated = campaigns.reduce((s, c) => s + Number(c.leadsGenerated || 0), 0);
  const totalCampaignBudget = campaigns.reduce((s, c) => s + Number(c.budget || 0), 0);

  const completedMilestones = milestones.filter((m) => m.status === 'COMPLETED').length;
  const totalDepartmentBudget = departments.reduce((s, d) => s + Number(d.budgetLimit || 0), 0);
  const pmcIntelligence = computePmcHistoricalAndForecast({ projects, milestones, tasks });

  return {
    company: companyDoc,
    pmcIntelligence,
    counts: {
      departments: departments.length,
      teams: teams.length,
      users: users.length,
      activeUsers,
      suspendedUsers,
      orders: orders.length,
      onHoldOrders,
      partialOrders,
      products: products.length,
      lowStockCount,
      dealers: dealers.length,
      dealersWithGstin,
      dealerConflicts,
      pendingDealerApprovals,
      auditEventsCount,
      openOpportunities: openOpportunities.length,
      wonOpportunities: wonOpportunities.length,
      pendingRestocks,
      tasks: tasks.length,
      blockedTasks,
      completedTasks,
      activeSessions,
      geofenceRejected,
      geofenceClamped,
      activeCampaigns,
      totalLeadsGenerated,
      visitsToday,
      projects: projects.length,
      milestones: milestones.length,
      completedMilestones,
    },
    financials: {
      totalRevenue,
      paymentsCollected,
      totalOutstanding,
      stockValuation,
      openPipelineValue,
      totalDepartmentBudget,
      totalCampaignBudget,
    },
    registry,
  };
}

export async function buildCxoBriefing({ tenantId, persona = 'CEO', company = null }) {
  const key = String(persona || 'CEO').toUpperCase().trim();
  const meta = CXO_PERSONAS[key];
  if (!meta) {
    return null;
  }

  const snap = await gatherTenantIntelligenceSnapshot({ tenantId, company });
  const { counts, financials, registry } = snap;

  let kpis = [];
  const signals = [];

  switch (key) {
    case 'CEO':
      kpis = [
        { label: 'Active Revenue', value: formatCurrency(financials.totalRevenue), sub: `${counts.orders} active orders` },
        { label: 'Org Delivery Rate', value: counts.tasks > 0 ? `${Math.round((counts.completedTasks / counts.tasks) * 100)}%` : '0%', sub: `${counts.completedTasks}/${counts.tasks} tasks` },
        { label: 'Open Pipeline', value: formatCurrency(financials.openPipelineValue), sub: `${counts.wonOpportunities} won deals` },
        { label: 'Executive Risks', value: String(counts.blockedTasks + counts.dealerConflicts + counts.lowStockCount), sub: `${counts.blockedTasks} blocked · ${counts.lowStockCount} low stock` },
      ];
      if (counts.blockedTasks > 0) signals.push({ severity: 'HIGH', text: `${counts.blockedTasks} task(s) are blocked or escalated across departments.` });
      if (counts.onHoldOrders > 0) signals.push({ severity: 'MEDIUM', text: `${counts.onHoldOrders} order(s) currently on hold awaiting inventory allocation.` });
      break;

    case 'CFO':
      kpis = [
        { label: 'Authoritative Receivables', value: formatCurrency(financials.totalOutstanding), sub: 'Tally-authoritative ledger' },
        { label: 'Payments Collected', value: formatCurrency(financials.paymentsCollected), sub: `vs ${formatCurrency(financials.totalRevenue)} booked` },
        { label: 'Inventory Valuation', value: formatCurrency(financials.stockValuation), sub: `${counts.products} active SKUs` },
        { label: 'Department Budgets', value: formatCurrency(financials.totalDepartmentBudget), sub: `${counts.departments} departments` },
      ];
      if (counts.dealerConflicts > 0) signals.push({ severity: 'HIGH', text: `${counts.dealerConflicts} dealer identity conflict(s) impact receivables reconciliation.` });
      if (counts.pendingRestocks > 0) signals.push({ severity: 'MEDIUM', text: `${counts.pendingRestocks} pending restock request(s) require procurement budget review.` });
      break;

    case 'CHRO':
      kpis = [
        { label: 'Active Workforce', value: String(counts.activeUsers), sub: `${counts.suspendedUsers} suspended accounts` },
        { label: 'Org Units', value: `${counts.departments} / ${counts.teams}`, sub: 'Departments / Teams' },
        { label: 'Live Work Sessions', value: String(counts.activeSessions), sub: 'Currently clocked in' },
        { label: 'Field Visits Today', value: String(counts.visitsToday), sub: 'GPS verified visits' },
      ];
      signals.push({ severity: 'INFO', text: 'SAMPADA owns HR onboarding & employee lifecycle; SETU syncs tenant roles & active attendance.' });
      break;

    case 'COO':
      kpis = [
        { label: 'Low Stock Risks', value: String(counts.lowStockCount), sub: `${counts.pendingRestocks} restock requests open` },
        { label: 'Allocation Bottlenecks', value: String(counts.onHoldOrders + counts.partialOrders), sub: `${counts.onHoldOrders} on hold · ${counts.partialOrders} partial` },
        { label: 'Execution Blockers', value: String(counts.blockedTasks), sub: `Out of ${counts.tasks} tasks` },
        { label: 'Live Field Activity', value: String(counts.visitsToday), sub: `${counts.activeSessions} active work sessions` },
      ];
      if (counts.lowStockCount > 0) signals.push({ severity: 'HIGH', text: `${counts.lowStockCount} SKU(s) hit safety threshold after active reservations.` });
      break;

    case 'CTO': {
      const configuredInfra = registry.sharedInfrastructure.filter(
        (i) => i.status === 'CONFIGURED' || i.status === 'CONNECTED' || i.status === 'IMPLEMENTED_IN_SETU'
      ).length;
      const unconfiguredInfra = registry.sharedInfrastructure.filter((i) => i.status === 'NOT_CONFIGURED').length;
      kpis = [
        { label: 'Shared Infra Ready', value: `${configuredInfra}/${registry.sharedInfrastructure.length}`, sub: 'Active / Implemented in SETU' },
        { label: 'External Env Pending', value: String(unconfiguredInfra), sub: 'Requires BHIV service URLs' },
        { label: 'Active Modules', value: `${registry.departmentalCapabilities.filter((c) => c.moduleEnabled).length}/11`, sub: 'Tenant module switches' },
        { label: 'Realtime & APIs', value: 'ONLINE', sub: 'Socket.IO + REST mounted' },
      ];
      if (unconfiguredInfra > 0) {
        signals.push({ severity: 'INFO', text: `${unconfiguredInfra} external BHIV integration endpoint(s) are unconfigured in environment and honestly marked NOT_CONFIGURED.` });
      }
      break;
    }

    case 'CMO':
      kpis = [
        { label: 'Active Campaigns', value: String(counts.activeCampaigns), sub: `Budget ${formatCurrency(financials.totalCampaignBudget)}` },
        { label: 'Leads Generated', value: String(counts.totalLeadsGenerated), sub: 'Attributed outreach' },
        { label: 'Open Sales Pipeline', value: formatCurrency(financials.openPipelineValue), sub: `${counts.openOpportunities} open deals` },
        { label: 'Won Deals', value: String(counts.wonOpportunities), sub: 'Closed-won opportunities' },
      ];
      break;

    case 'CLO':
      kpis = [
        { label: 'GSTIN Coverage', value: counts.dealers > 0 ? `${Math.round((counts.dealersWithGstin / counts.dealers) * 100)}%` : '0%', sub: `${counts.dealersWithGstin}/${counts.dealers} dealers` },
        { label: 'Pending Approvals', value: String(counts.pendingDealerApprovals), sub: `${counts.dealerConflicts} conflicts open` },
        { label: 'Mapping Audit Events', value: String(counts.auditEventsCount), sub: 'Immutable provenance logs' },
        { label: 'Policy Guardrails', value: snap.company?.tenantPolicies?.requireMappingApproval !== false ? 'ENFORCED' : 'RELAXED', sub: 'Dealer approval gate' },
      ];
      if (counts.dealerConflicts > 0) signals.push({ severity: 'HIGH', text: `${counts.dealerConflicts} unresolved dealer duplicate/conflict record(s) require legal/admin sign-off.` });
      break;

    case 'CISO':
      kpis = [
        { label: 'Active vs Suspended', value: `${counts.activeUsers} / ${counts.suspendedUsers}`, sub: 'Tenant user access' },
        { label: 'Geofence Rejections', value: String(counts.geofenceRejected), sub: 'Last 100 check-in audits' },
        { label: 'Mandatory Cap Clamps', value: String(counts.geofenceClamped), sub: 'Blocked override bypass attempts' },
        { label: 'Custom RBAC Roles', value: String(Object.keys(snap.company?.rolePermissionMatrix || {}).length), sub: 'Tenant matrix overrides' },
      ];
      if (counts.geofenceRejected > 0) signals.push({ severity: 'MEDIUM', text: `${counts.geofenceRejected} out-of-radius GPS check-in attempt(s) were rejected & logged.` });
      break;

    case 'PMC':
      kpis = [
        { label: 'Active Projects', value: String(counts.projects), sub: 'Tenant-isolated PMC' },
        { label: 'Milestones Completed', value: `${counts.completedMilestones}/${counts.milestones}`, sub: 'Across all projects' },
        { label: 'Total Work Tasks', value: String(counts.tasks), sub: `${counts.completedTasks} closed · ${snap.pmcIntelligence?.actualHistorical?.deliveryRatePct ?? 0}% rate` },
        { label: 'Blocked / Escalated', value: String(counts.blockedTasks), sub: `Evidence ${snap.pmcIntelligence?.actualHistorical?.evidenceCompletenessPct ?? 0}% · ${snap.pmcIntelligence?.predictiveForecast?.status || 'UNKNOWN'}` },
      ];
      if (counts.blockedTasks > 0) {
        signals.push({
          severity: 'HIGH',
          text: `${counts.blockedTasks} task(s) are currently BLOCKED or ESCALATED and require PMC/CXO unblocking.`,
        });
      }
      break;

    default:
      break;
  }

  if (signals.length === 0) {
    signals.push({ severity: 'OK', text: `No critical alerts currently flagged for ${meta.label} in this tenant.` });
  }

  return {
    persona: meta,
    tenant: {
      tenant_id: tenantId,
      name: snap.company?.name || tenantId,
      code: snap.company?.code || '',
    },
    kpis,
    signals,
    generatedAt: new Date().toISOString(),
  };
}

export async function buildBiqosConsolidatedFeed({ tenantId, company = null }) {
  const snap = await gatherTenantIntelligenceSnapshot({ tenantId, company });
  const ingestUrl = process.env.BIQOS_INGEST_URL || null;

  return {
    schemaVersion: 'biqos.setu.v1',
    generatedAt: new Date().toISOString(),
    tenant: {
      tenant_id: tenantId,
      name: snap.company?.name || tenantId,
      code: snap.company?.code || '',
      gstNumber: snap.company?.gstNumber || '',
    },
    authority: {
      financialAuthority: snap.company?.financialAuthority || 'TALLY_AUTHORITATIVE',
      identityAuthority: 'SETU_CANONICAL_DEALER',
    },
    financials: snap.financials,
    operations: {
      departments: snap.counts.departments,
      teams: snap.counts.teams,
      orders: snap.counts.orders,
      onHoldOrders: snap.counts.onHoldOrders,
      partialOrders: snap.counts.partialOrders,
      lowStockCount: snap.counts.lowStockCount,
      pendingRestocks: snap.counts.pendingRestocks,
      tasks: snap.counts.tasks,
      completedTasks: snap.counts.completedTasks,
      blockedTasks: snap.counts.blockedTasks,
      activeWorkSessions: snap.counts.activeSessions,
      visitsToday: snap.counts.visitsToday,
    },
    salesAndMarketing: {
      openOpportunities: snap.counts.openOpportunities,
      wonOpportunities: snap.counts.wonOpportunities,
      activeCampaigns: snap.counts.activeCampaigns,
      totalLeadsGenerated: snap.counts.totalLeadsGenerated,
    },
    governanceAndSecurity: {
      activeUsers: snap.counts.activeUsers,
      suspendedUsers: snap.counts.suspendedUsers,
      dealers: snap.counts.dealers,
      dealersWithGstin: snap.counts.dealersWithGstin,
      dealerConflicts: snap.counts.dealerConflicts,
      pendingDealerApprovals: snap.counts.pendingDealerApprovals,
      geofenceRejectedCheckins: snap.counts.geofenceRejected,
      geofenceClampedOverrides: snap.counts.geofenceClamped,
    },
    pmc: snap.pmcIntelligence,
    biqosConnection: {
      configured: Boolean(ingestUrl),
      ingestUrl,
      mode: ingestUrl ? 'LIVE_HTTP_PUSH_AND_PULL' : 'PULL_ONLY_EXTERNAL_PUSH_NOT_CONFIGURED',
    },
  };
}

export async function pushBiqosFeedToRemote({ feed, timeoutMs = 4000 }) {
  const ingestUrl = process.env.BIQOS_INGEST_URL || '';
  if (!ingestUrl) {
    return {
      pushed: false,
      status: 'NOT_CONFIGURED',
      message:
        'BIQOS_INGEST_URL is not configured in environment. Consolidated feed generated cleanly for external pull or preview.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = { 'Content-Type': 'application/json', 'x-source': 'bhiv-setu' };
    if (process.env.BIQOS_API_KEY) {
      headers['x-biqos-api-key'] = process.env.BIQOS_API_KEY;
    }
    const res = await fetch(ingestUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(feed),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return {
      pushed: res.ok,
      status: res.ok ? 'PUSHED' : 'FAILED',
      httpStatus: res.status,
      message: res.ok ? `Feed delivered to BIQOS (HTTP ${res.status})` : `BIQOS returned HTTP ${res.status}`,
    };
  } catch (err) {
    clearTimeout(timer);
    return {
      pushed: false,
      status: 'UNREACHABLE',
      message: err.name === 'AbortError' ? 'BIQOS endpoint timed out' : err.message,
    };
  }
}

