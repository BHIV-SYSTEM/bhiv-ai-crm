import { BucketClient } from './bucketClient.js';
import { getArthaBaseUrl, parseClientMap } from './arthaBridge.service.js';

/**
 * Evaluates honest integration & capability status for:
 *  - All 11 Departmental & Business Capabilities (Point 5)
 *  - All 9 Shared BHIV Infrastructure Systems (Point 7)
 * Never returns fabricated green statuses for unconfigured external dependencies.
 */

export async function probeHttpHealth(url, timeoutMs = 1800) {
  if (!url) return { configured: false, reachable: false, status: 'NOT_CONFIGURED' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    return {
      configured: true,
      reachable: res.ok,
      httpStatus: res.status,
      status: res.ok ? 'CONNECTED' : 'UNHEALTHY',
    };
  } catch (err) {
    clearTimeout(timer);
    return {
      configured: true,
      reachable: false,
      error: err.name === 'AbortError' ? 'timeout' : err.message,
      status: 'UNREACHABLE',
    };
  }
}

export async function buildDepartmentalAndInfraRegistry({ company = null, liveProbe = false } = {}) {
  const enabledModules = company?.enabledModules || {};
  const isModEnabled = (k) => enabledModules[k] !== false;

  const arthaConfigured = Boolean(process.env.ARTHA_API_URL && process.env.ARTHA_JWT_SECRET);
  const arthaMapCount = Object.keys(parseClientMap() || {}).length;
  const sampadaUrl = process.env.SAMPADA_API_URL || '';
  const niyantranUrl = process.env.NIYANTRAN_API_URL || '';
  const parikshakUrl = process.env.PARIKSHAK_API_URL || '';
  const blackholeAuthUrl = process.env.BLACKHOLE_AUTH_URL || '';
  const tantraUrl = process.env.TANTRA_BASE_URL || '';
  const insightFlowUrl = process.env.INSIGHTFLOW_URL || '';
  const pranaUrl = process.env.PRANA_URL || '';
  const karmaUrl = process.env.KARMA_URL || '';
  const workflowExecutorUrl = process.env.WORKFLOW_EXECUTOR_URL || '';
  const bucketConfigured = Boolean(process.env.BUCKET_BASE_URL);

  let bucketHealth = { configured: bucketConfigured, status: bucketConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED' };
  let arthaHealth = { configured: arthaConfigured, status: arthaConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED' };

  if (liveProbe) {
    if (bucketConfigured) {
      const b = await BucketClient.checkHealth();
      bucketHealth = { configured: true, reachable: b.ok, status: b.ok ? 'CONNECTED' : 'UNREACHABLE' };
    }
    if (arthaConfigured) {
      arthaHealth = await probeHttpHealth(`${getArthaBaseUrl()}/health`);
    }
  }

  const departmentalCapabilities = [
    {
      key: 'artha',
      name: 'ARTHA (Finance, Ledgers, Receivables & Payables)',
      authorityOwner: 'ARTHA + Tally Authoritative Ledger (No duplicate accounting ledger in SETU)',
      implementationState: arthaConfigured ? 'Implemented (Bridged)' : 'Partial (Bridge Ready · ARTHA env unconfigured)',
      moduleEnabled: isModEnabled('artha'),
      route: '/ai-artha',
      secondaryRoute: '/bright-connection',
      integrationStatus: arthaHealth.status,
      details: `Mapped clients: ${arthaMapCount}. Tally PDF & ledger ingestion active via Bright Connection.`,
    },
    {
      key: 'sampada',
      name: 'SAMPADA (HR, Recruitment & Employee Lifecycle)',
      authorityOwner: 'SAMPADA HR Suite (Embedded & federated boundary)',
      implementationState: sampadaUrl ? 'Implemented (Bridged)' : 'Partial (UI Embed Ready · SAMPADA_API_URL not set)',
      moduleEnabled: isModEnabled('sampada'),
      route: '/sampada',
      integrationStatus: sampadaUrl ? 'CONFIGURED' : 'NOT_CONFIGURED',
      details: 'HR onboarding & lifecycle owned by SAMPADA; SETU manages tenant org hierarchy & staff accounts.',
    },
    {
      key: 'niyantran',
      name: 'NIYANTRAN (Workforce Attendance, Productivity & Delivery)',
      authorityOwner: 'NIYANTRAN + SETU Control Centre Work Sessions',
      implementationState: niyantranUrl ? 'Implemented (Bridged)' : 'Implemented (Local Adapter + Work Sessions)',
      moduleEnabled: isModEnabled('niyantran'),
      route: '/infiverse',
      secondaryRoute: '/control-centre',
      integrationStatus: niyantranUrl ? 'CONFIGURED' : 'LOCAL_ADAPTER_ACTIVE',
      details: 'Consumes task & submission visibility via NiyantranAdapter + Control Centre live sessions.',
    },
    {
      key: 'parikshak',
      name: 'PARIKSHAK (Task Assessment, Verification & Acceptance)',
      authorityOwner: 'PARIKSHAK + SETU Field Proof & QA Verification',
      implementationState: parikshakUrl ? 'Implemented (Bridged)' : 'Implemented (Local QA Workflow)',
      moduleEnabled: isModEnabled('parikshak'),
      route: '/field-reviews',
      secondaryRoute: '/capabilities',
      integrationStatus: parikshakUrl ? 'CONFIGURED' : 'LOCAL_QA_ACTIVE',
      details: 'Proof verification, field task acceptance & ControlTask QA sign-off.',
    },
    {
      key: 'crm',
      name: 'CRM (Unified Dealers, Conversations & Follow-Ups)',
      authorityOwner: 'SETU Canonical Dealer & Continuity Engine',
      implementationState: 'Implemented',
      moduleEnabled: isModEnabled('crm'),
      route: '/crm',
      integrationStatus: 'ACTIVE',
      details: 'Unified Tally+Portal dealer profiles, provenance audit, and continuous salesman threads.',
    },
    {
      key: 'sales',
      name: 'Sales (Pipeline, Orders, Geofence Visits & Collections)',
      authorityOwner: 'SETU Sales & Field Engine',
      implementationState: 'Implemented',
      moduleEnabled: isModEnabled('sales'),
      route: '/salesman-tracking',
      secondaryRoute: '/bos',
      integrationStatus: 'ACTIVE',
      details: 'Opportunities pipeline, Uber/Rapido stock allocation, dynamic GPS geofence & daily/monthly reports.',
    },
    {
      key: 'marketing',
      name: 'Marketing (Campaigns, Outreach & Lead Attribution)',
      authorityOwner: 'SETU Marketing Campaigns Module',
      implementationState: 'Implemented',
      moduleEnabled: isModEnabled('marketing'),
      route: '/capabilities?tab=marketing',
      integrationStatus: 'ACTIVE',
      details: 'Tenant-scoped campaigns, outreach tracking, and conversion attribution.',
    },
    {
      key: 'operations',
      name: 'Operations (Workflows, Approvals & Escalations)',
      authorityOwner: 'SETU 5-Level Control Centres',
      implementationState: 'Implemented',
      moduleEnabled: true,
      route: '/control-centre',
      integrationStatus: 'ACTIVE',
      details: '5-tier Control Centres, blocker escalation, and approval queues.',
    },
    {
      key: 'logistics',
      name: 'Logistics, Procurement & Warehouse (Godowns & Suppliers)',
      authorityOwner: 'SETU Inventory, Godowns & Procurement Engine',
      implementationState: 'Implemented',
      moduleEnabled: isModEnabled('logistics'),
      route: '/logistics',
      secondaryRoute: '/suppliers',
      integrationStatus: 'ACTIVE',
      details: 'Multi-godown stock tracking, atomic order reservations, restock alerts & supplier procurement.',
    },
    {
      key: 'pmc',
      name: 'Project Management / SETU PMC (Milestones & Dependencies)',
      authorityOwner: 'SETU PMC Orchestration',
      implementationState: 'Implemented',
      moduleEnabled: isModEnabled('pmc'),
      route: '/capabilities?tab=pmc',
      integrationStatus: 'ACTIVE',
      details: 'Tenant-isolated Projects, Milestones, Dependencies & Task Ownership.',
    },
    {
      key: 'ai_agents',
      name: 'AI Agent Accounts (Role-Scoped Analysis & Actions)',
      authorityOwner: 'SETU Role-Scoped AI Agents',
      implementationState: 'Implemented',
      moduleEnabled: isModEnabled('ai_agents'),
      route: '/capabilities?tab=ai_agents',
      integrationStatus: 'ACTIVE',
      details: 'Role-bounded advisory agents computing live tenant insights without privilege bypass.',
    },
  ];

  const sharedInfrastructure = [
    {
      key: 'blackhole_auth',
      name: 'Blackhole-Auth / Single Auth',
      responsibility: 'Identity & authentication',
      status: blackholeAuthUrl ? 'CONFIGURED' : 'LOCAL_JWT_FALLBACK',
      detail: blackholeAuthUrl ? `Configured: ${blackholeAuthUrl}` : 'Local SETU JWT active; BLACKHOLE_AUTH_URL not configured.',
    },
    {
      key: 'tantra',
      name: 'TANTRA',
      responsibility: 'Governed runtime integration & orchestration',
      status: tantraUrl ? 'CONFIGURED' : 'NOT_CONFIGURED',
      detail: tantraUrl ? `Configured: ${tantraUrl}` : 'TANTRA_BASE_URL not configured in environment.',
    },
    {
      key: 'mdu',
      name: 'MDU',
      responsibility: 'Canonical schemas, identifiers & provenance',
      status: 'IMPLEMENTED_IN_SETU',
      detail: 'Dealer canonical sourceIds, Tally provenance & BucketLineageAdapter schemas active.',
    },
    {
      key: 'gc_shakti',
      name: 'GC SHAKTI',
      responsibility: 'Governance & policy enforcement',
      status: 'IMPLEMENTED_IN_SETU',
      detail: 'SovereignRoutingAdapter gated-bridge + Tenant RBAC Matrix + Geofence policy clamps active.',
    },
    {
      key: 'bucket',
      name: 'Bucket',
      responsibility: 'Evidence & provenance store',
      status: bucketHealth.status,
      detail: bucketConfigured ? `Bucket URL: ${BucketClient.getBaseUrl()}` : 'BUCKET_BASE_URL not set; local audit models active.',
    },
    {
      key: 'insightflow',
      name: 'InsightFlow',
      responsibility: 'Telemetry & observability',
      status: insightFlowUrl ? 'CONFIGURED' : 'LOCAL_TELEMETRY_ACTIVE',
      detail: insightFlowUrl ? `Configured: ${insightFlowUrl}` : 'TelemetryService records locally; INSIGHTFLOW_URL not set.',
    },
    {
      key: 'prana',
      name: 'PRANA',
      responsibility: 'Approved workforce telemetry',
      status: pranaUrl ? 'CONFIGURED' : 'NOT_CONFIGURED',
      detail: pranaUrl ? `Configured: ${pranaUrl}` : 'PRANA_URL not configured; WorkSession tracks attendance locally.',
    },
    {
      key: 'karma',
      name: 'KARMA',
      responsibility: 'Governed behavior & karma records',
      status: karmaUrl ? 'CONFIGURED' : 'NOT_CONFIGURED',
      detail: karmaUrl ? `Configured: ${karmaUrl}` : 'KARMA_URL not configured in environment.',
    },
    {
      key: 'workflow_executor',
      name: 'Workflow Executor',
      responsibility: 'Authorised real-world execution engine',
      status: workflowExecutorUrl ? 'CONFIGURED' : 'LOCAL_EXECUTOR_ACTIVE',
      detail: workflowExecutorUrl ? `Configured: ${workflowExecutorUrl}` : 'Governed task & allocation execution runs locally.',
    },
  ];

  return { departmentalCapabilities, sharedInfrastructure };
}

