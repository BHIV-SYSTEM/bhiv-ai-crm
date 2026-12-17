import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Cpu,
  Megaphone,
  FolderKanban,
  ClipboardCheck,
  Bot,
  Server,
  ExternalLink,
  RefreshCw,
  Plus,
  Play,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Layers,
  Activity,
  ChevronDown,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Card, { CardHeader, CardTitle, CardContent } from '../components/common/ui/Card';
import Button from '../components/common/ui/Button';
import Input from '../components/common/forms/Input';
import Badge from '../components/common/ui/Badge';
import { Modal } from '../components/common/ui/Modal';
import { LoadingSpinner } from '../components/common/ui/Spinner';
import { capabilitiesAPI } from '../services/api/capabilitiesAPI';
import { formatINR } from '../utils/storeTransactionHelper';

const STATUS_META = {
  ACTIVE: { variant: 'success', label: 'Live in SETU' },
  IMPLEMENTED_IN_SETU: { variant: 'success', label: 'Built in SETU' },
  CONNECTED: { variant: 'success', label: 'Connected' },
  LOCAL_ADAPTER_ACTIVE: { variant: 'info', label: 'Local Adapter' },
  LOCAL_QA_ACTIVE: { variant: 'info', label: 'Local QA Engine' },
  LOCAL_TELEMETRY_ACTIVE: { variant: 'info', label: 'Local Telemetry' },
  LOCAL_EXECUTOR_ACTIVE: { variant: 'info', label: 'Local Executor' },
  LOCAL_JWT_FALLBACK: { variant: 'info', label: 'Local Auth Active' },
  CONFIGURED: { variant: 'info', label: 'Configured' },
  NOT_CONFIGURED: { variant: 'warning', label: 'External URL Unlinked' },
  UNREACHABLE: { variant: 'destructive', label: 'Unreachable' },
  UNHEALTHY: { variant: 'destructive', label: 'Unhealthy' },
};

const getStatusMeta = (status) =>
  STATUS_META[status] || { variant: 'secondary', label: String(status || 'UNKNOWN').replace(/_/g, ' ') };

const clampYearValue = (raw) => {
  if (!raw) return '';
  const parts = String(raw).split('-');
  if (parts[0] && parts[0].length > 4) parts[0] = parts[0].slice(0, 4);
  return parts.join('-');
};

export const CapabilitiesHub = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'registry';

  const [activeTab, setActiveTab] = useState(initialTab);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [registry, setRegistry] = useState({ departmentalCapabilities: [], sharedInfrastructure: [], counts: {} });
  const [campaigns, setCampaigns] = useState([]);
  const [wonOpportunities, setWonOpportunities] = useState(0);
  const [projects, setProjects] = useState([]);
  const [pmcIntelligence, setPmcIntelligence] = useState(null);
  const [agents, setAgents] = useState([]);
  const [agentAnalysis, setAgentAnalysis] = useState(null);
  const [parikshakQueue, setParikshakQueue] = useState({ submittedTasks: [], fieldProofTasks: [] });

  const [showCampaignModal, setShowCampaignModal] = useState(false);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [showAgentModal, setShowAgentModal] = useState(false);

  const [campaignForm, setCampaignForm] = useState({
    name: '',
    channel: 'DEALER_SCHEME',
    targetArea: '',
    budget: '',
    outreachCount: '',
    leadsGenerated: '',
  });
  const [projectForm, setProjectForm] = useState({
    name: '',
    portfolioName: 'Core Delivery',
    description: '',
    dueDate: '',
    evidenceRef: '',
  });
  const [milestoneDrafts, setMilestoneDrafts] = useState({});
  const [agentForm, setAgentForm] = useState({
    name: '',
    agentType: 'INVENTORY_PLANNER',
    roleScope: 'dept_manager',
    executionMode: 'ADVISORY_ONLY',
  });

  const loadData = useCallback(async (probe = false) => {
    try {
      setLoading(true);
      const [regRes, campRes, pmcRes, agRes, qaRes] = await Promise.all([
        capabilitiesAPI.getRegistry(probe ? { probe: 'true' } : {}),
        capabilitiesAPI.getCampaigns().catch(() => null),
        capabilitiesAPI.getProjects().catch(() => null),
        capabilitiesAPI.getAiAgents().catch(() => null),
        capabilitiesAPI.getParikshakQueue().catch(() => null),
      ]);
      if (regRes?.data?.data) setRegistry(regRes.data.data);
      if (campRes?.data?.data) {
        setCampaigns(campRes.data.data.campaigns || []);
        setWonOpportunities(campRes.data.data.wonOpportunities || 0);
      }
      if (pmcRes?.data?.data) {
        setProjects(pmcRes.data.data.projects || []);
        setPmcIntelligence(pmcRes.data.data.intelligence || null);
      }
      if (agRes?.data?.data) setAgents(agRes.data.data.agents || []);
      if (qaRes?.data?.data) setParikshakQueue(qaRes.data.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load Capabilities Hub');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const handleCreateCampaign = async (e) => {
    e.preventDefault();
    if (!campaignForm.name.trim()) return;
    try {
      setSaving(true);
      await capabilitiesAPI.createCampaign({
        ...campaignForm,
        budget: Number(campaignForm.budget || 0),
        outreachCount: Number(campaignForm.outreachCount || 0),
        leadsGenerated: Number(campaignForm.leadsGenerated || 0),
      });
      toast.success('Marketing campaign created');
      setCampaignForm({ name: '', channel: 'DEALER_SCHEME', targetArea: '', budget: '', outreachCount: '', leadsGenerated: '' });
      setShowCampaignModal(false);
      await loadData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create campaign');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateProject = async (e) => {
    e.preventDefault();
    if (!projectForm.name.trim()) return;
    try {
      setSaving(true);
      await capabilitiesAPI.createProject(projectForm);
      toast.success('PMC project created');
      setProjectForm({ name: '', portfolioName: 'Core Delivery', description: '', dueDate: '', evidenceRef: '' });
      setShowProjectModal(false);
      await loadData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create project');
    } finally {
      setSaving(false);
    }
  };

  const handleAddMilestone = async (projectId) => {
    const name = String(milestoneDrafts[projectId] || '').trim();
    if (!name) return;
    try {
      setSaving(true);
      await capabilitiesAPI.addMilestone(projectId, { name });
      toast.success('Milestone added');
      setMilestoneDrafts((p) => ({ ...p, [projectId]: '' }));
      await loadData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add milestone');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMilestone = async (ms) => {
    try {
      const next = ms.status === 'COMPLETED' ? 'IN_PROGRESS' : 'COMPLETED';
      await capabilitiesAPI.updateMilestone(ms.id, { status: next });
      await loadData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update milestone');
    }
  };

  const handleCreateAgent = async (e) => {
    e.preventDefault();
    if (!agentForm.name.trim()) return;
    try {
      setSaving(true);
      await capabilitiesAPI.createAiAgent(agentForm);
      toast.success('Role-scoped AI Agent created');
      setAgentForm({ name: '', agentType: 'INVENTORY_PLANNER', roleScope: 'dept_manager', executionMode: 'ADVISORY_ONLY' });
      setShowAgentModal(false);
      await loadData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create AI Agent');
    } finally {
      setSaving(false);
    }
  };

  const handleRunAgent = async (agentId) => {
    try {
      setSaving(true);
      const res = await capabilitiesAPI.runAiAgentAnalysis(agentId);
      setAgentAnalysis(res?.data?.data || null);
      toast.success('Live tenant analysis completed');
      await loadData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Agent execution denied or failed');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyTask = async (taskId, decision) => {
    try {
      setSaving(true);
      await capabilitiesAPI.verifyParikshakTask(taskId, { decision });
      toast.success(`Task ${decision === 'VERIFIED' ? 'verified & accepted' : 'rejected for rework'}`);
      await loadData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Verification failed');
    } finally {
      setSaving(false);
    }
  };

  const summaryStats = useMemo(() => {
    const deptCaps = registry.departmentalCapabilities || [];
    const infra = registry.sharedInfrastructure || [];
    const enabledCount = deptCaps.filter((c) => c.moduleEnabled).length;
    const qaPending = (parikshakQueue.submittedTasks?.length || 0) + (parikshakQueue.fieldProofTasks?.length || 0);
    const liveInfra = infra.filter((i) => ['CONNECTED', 'ACTIVE', 'CONFIGURED', 'IMPLEMENTED_IN_SETU'].includes(i.status)).length;
    return {
      totalCaps: deptCaps.length,
      enabledCount,
      totalInfra: infra.length,
      liveInfra,
      qaPending,
    };
  }, [registry, parikshakQueue]);

  const tabOptions = [
    { id: 'registry', label: `BHIV Modules & Shared Infra (${summaryStats.totalCaps})` },
    { id: 'marketing', label: `Marketing Campaigns (${campaigns.length})` },
    { id: 'pmc', label: `SETU PMC & Delivery (${projects.length})` },
    { id: 'parikshak', label: `PARIKSHAK QA Queue (${summaryStats.qaPending})` },
    { id: 'ai_agents', label: `Role-Scoped AI Agents (${agents.length})` },
  ];

  if (loading && registry.departmentalCapabilities.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <Cpu className="h-5 w-5" />
            </div>
            Capabilities &amp; BHIV Hub
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            Check live BHIV integrations, run Marketing schemes, track SETU PMC delivery, verify PARIKSHAK QA, and launch AI Agents
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => loadData(true)} disabled={loading} className="gap-1.5 h-9">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Live Health Probe
          </Button>
          {activeTab === 'marketing' && (
            <Button size="sm" onClick={() => setShowCampaignModal(true)} className="gap-1.5 h-9">
              <Plus className="h-4 w-4" />
              New Campaign
            </Button>
          )}
          {activeTab === 'pmc' && (
            <Button size="sm" onClick={() => setShowProjectModal(true)} className="gap-1.5 h-9">
              <Plus className="h-4 w-4" />
              New PMC Project
            </Button>
          )}
          {activeTab === 'ai_agents' && (
            <Button size="sm" onClick={() => setShowAgentModal(true)} className="gap-1.5 h-9">
              <Plus className="h-4 w-4" />
              Provision AI Agent
            </Button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border/70 bg-card/80">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Enabled Modules</p>
              <p className="text-2xl font-bold mt-1">
                {summaryStats.enabledCount}
                <span className="text-sm font-normal text-muted-foreground"> / {summaryStats.totalCaps}</span>
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">{summaryStats.totalInfra} shared BHIV services</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Layers className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/70 bg-card/80">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">SETU PMC Projects</p>
              <p className="text-2xl font-bold mt-1">{projects.length}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {pmcIntelligence?.actualHistorical?.deliveryRatePct ?? 0}% delivery rate
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
              <FolderKanban className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/70 bg-card/80">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">PARIKSHAK QA Queue</p>
              <p className="text-2xl font-bold mt-1 text-amber-400">{summaryStats.qaPending}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">Pending review &amp; sign-off</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <ClipboardCheck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/70 bg-card/80">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Marketing &amp; AI</p>
              <p className="text-2xl font-bold mt-1 text-emerald-400">{campaigns.length + agents.length}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {campaigns.length} campaigns · {agents.length} AI agents
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Activity className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Control Bar (Dropdown Workspace Selector) */}
      <Card className="border-border/70 bg-card/80">
        <CardContent className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground shrink-0">Workspace</span>
            <div className="relative flex-1 max-w-md">
              <select
                value={activeTab}
                onChange={(e) => switchTab(e.target.value)}
                aria-label="Capabilities workspace selector"
                className="w-full h-10 appearance-none rounded-xl border border-border bg-background pl-3.5 pr-9 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              >
                {tabOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="h-4 w-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {activeTab === 'registry' && (
              <span className="text-xs text-muted-foreground">
                Showing each module&apos;s authoritative system &amp; live adapter status
              </span>
            )}
            {activeTab === 'marketing' && (
              <Badge variant="success" className="text-xs px-2.5 py-1">
                CRM Attribution: {wonOpportunities} Won Deals
              </Badge>
            )}
            {activeTab === 'pmc' && (
              <Button size="sm" variant="outline" onClick={() => setShowProjectModal(true)} className="h-8 gap-1.5 text-xs">
                <Plus className="h-3.5 w-3.5" /> Add PMC Project
              </Button>
            )}
            {activeTab === 'parikshak' && (
              <Button size="sm" variant="outline" onClick={() => navigate('/field-reviews')} className="h-8 gap-1.5 text-xs">
                Open Field Reviews <ExternalLink className="h-3 w-3" />
              </Button>
            )}
            {activeTab === 'ai_agents' && (
              <Button size="sm" variant="outline" onClick={() => setShowAgentModal(true)} className="h-8 gap-1.5 text-xs">
                <Plus className="h-3.5 w-3.5" /> New AI Agent
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* TAB 1: BHIV PRODUCTS & INFRA */}
      {activeTab === 'registry' && (
        <div className="space-y-6">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                <Server className="h-4 w-4 text-blue-400" />
                Departmental Modules ({registry.departmentalCapabilities.length})
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {registry.departmentalCapabilities.map((cap) => {
                const statusInfo = getStatusMeta(cap.integrationStatus);
                return (
                  <Card
                    key={cap.key}
                    className={`border-border/70 bg-card/80 flex flex-col justify-between transition-colors hover:border-border ${
                      !cap.moduleEnabled ? 'opacity-65' : ''
                    }`}
                  >
                    <CardContent className="p-4 flex flex-col justify-between h-full gap-4">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2.5">
                          <h3 className="font-semibold text-sm leading-snug text-foreground">{cap.name}</h3>
                          <Badge variant={statusInfo.variant} className="text-[10px] shrink-0 whitespace-nowrap">
                            {statusInfo.label}
                          </Badge>
                        </div>

                        <div className="px-2.5 py-2 rounded-lg bg-muted/35 border border-border/50 text-[11px] text-muted-foreground">
                          <span className="font-semibold text-foreground/90">Owner: </span>
                          {cap.authorityOwner}
                        </div>

                        <p className="text-xs text-muted-foreground leading-relaxed">{cap.details}</p>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-border/60">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                            cap.moduleEnabled ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${cap.moduleEnabled ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                          {cap.moduleEnabled ? 'Enabled for Tenant' : 'Module Disabled'}
                        </span>

                        {cap.route ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              if (cap.route.startsWith('/capabilities?tab=')) {
                                switchTab(cap.route.split('tab=')[1]);
                              } else {
                                navigate(cap.route);
                              }
                            }}
                            className="h-7 px-2.5 text-xs gap-1"
                          >
                            Open
                            <ExternalLink className="h-3 w-3" />
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">Embedded</span>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>

          <Card className="border-border/70 bg-card/80">
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base flex items-center justify-between flex-wrap gap-2">
                <span className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-indigo-400" />
                  Shared BHIV Platform Infrastructure ({registry.sharedInfrastructure.length})
                </span>
                <span className="text-xs font-normal text-muted-foreground">
                  Core auth, governance, provenance &amp; telemetry bridges
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {registry.sharedInfrastructure.map((infra) => {
                const statusInfo = getStatusMeta(infra.status);
                return (
                  <div
                    key={infra.key}
                    className="p-3.5 rounded-xl border border-border/70 bg-muted/20 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-sm text-foreground">{infra.name}</span>
                      <Badge variant={statusInfo.variant} className="text-[10px] shrink-0 whitespace-nowrap">
                        {statusInfo.label}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-foreground/80 font-medium">{infra.responsibility}</p>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">{infra.detail}</p>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: MARKETING */}
      {activeTab === 'marketing' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-emerald-500/25 bg-emerald-500/5">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-400">
                <Megaphone className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold">Dealer &amp; Trade Marketing Campaigns</p>
                <p className="text-xs text-muted-foreground">Track campaign outreach and generated leads against CRM Won Deals</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="success" className="text-xs">{wonOpportunities} CRM Won Opportunities</Badge>
              <Button size="sm" onClick={() => setShowCampaignModal(true)} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" /> Launch Campaign
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {campaigns.map((c) => (
              <Card key={c._id} className="border-border/70 bg-card/80">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">{c.name}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {c.channel?.replace(/_/g, ' ')} {c.targetArea ? `· ${c.targetArea}` : ''}
                      </p>
                    </div>
                    <Badge variant={c.status === 'ACTIVE' ? 'success' : 'secondary'} className="shrink-0">
                      {c.status}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-border/60 text-xs">
                    <div className="p-2 rounded-lg bg-muted/25">
                      <p className="text-[10px] text-muted-foreground uppercase">Budget</p>
                      <p className="font-semibold mt-0.5">{formatINR(c.budget)}</p>
                    </div>
                    <div className="p-2 rounded-lg bg-muted/25">
                      <p className="text-[10px] text-muted-foreground uppercase">Outreach</p>
                      <p className="font-semibold mt-0.5">{c.outreachCount}</p>
                    </div>
                    <div className="p-2 rounded-lg bg-muted/25">
                      <p className="text-[10px] text-muted-foreground uppercase">Leads</p>
                      <p className="font-semibold text-emerald-400 mt-0.5">{c.leadsGenerated}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}

            {campaigns.length === 0 && (
              <Card className="md:col-span-2 xl:col-span-3 border-dashed border-border/70 bg-card/40">
                <CardContent className="p-10 text-center space-y-3">
                  <Megaphone className="h-8 w-8 text-muted-foreground mx-auto opacity-60" />
                  <div>
                    <p className="text-sm font-semibold">No marketing campaigns created yet</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Create your first dealer scheme or WhatsApp outreach campaign to track budget and lead conversion.
                    </p>
                  </div>
                  <Button size="sm" onClick={() => setShowCampaignModal(true)} className="gap-1.5">
                    <Plus className="h-4 w-4" /> Launch First Campaign
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SETU PMC */}
      {activeTab === 'pmc' && (
        <div className="space-y-5">
          {pmcIntelligence && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Card className="border-border/70 bg-card/80">
                <CardHeader className="py-3 px-4 border-b border-border/60">
                  <CardTitle className="text-sm flex items-center justify-between">
                    <span>Actual &amp; Historical Delivery Intelligence</span>
                    <Badge variant="outline" className="text-[10px]">
                      Synced: {new Date(pmcIntelligence.actualHistorical?.sourceFreshness).toLocaleTimeString()}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-2.5 rounded-lg bg-muted/30 border border-border/40">
                    <p className="text-[10px] text-muted-foreground uppercase">Delivered</p>
                    <p className="text-lg font-bold mt-0.5">
                      {pmcIntelligence.actualHistorical?.deliveredCount}/{pmcIntelligence.actualHistorical?.assignedCount}
                    </p>
                    <p className="text-[10px] text-muted-foreground">{pmcIntelligence.actualHistorical?.deliveryRatePct}% closed</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/30 border border-border/40">
                    <p className="text-[10px] text-muted-foreground uppercase">On-Time / Late</p>
                    <p className="text-lg font-bold mt-0.5">
                      {pmcIntelligence.actualHistorical?.onTimeCount} / {pmcIntelligence.actualHistorical?.lateCount}
                    </p>
                    <p className="text-[10px] text-muted-foreground">{pmcIntelligence.actualHistorical?.reopenedCount} reopened</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/30 border border-border/40">
                    <p className="text-[10px] text-muted-foreground uppercase">Blocker Avg</p>
                    <p className="text-lg font-bold text-rose-400 mt-0.5">{pmcIntelligence.actualHistorical?.avgBlockerHours}h</p>
                    <p className="text-[10px] text-muted-foreground">{pmcIntelligence.actualHistorical?.blockedCount} blocked</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-muted/30 border border-border/40">
                    <p className="text-[10px] text-muted-foreground uppercase">Evidence %</p>
                    <p className="text-lg font-bold text-emerald-400 mt-0.5">{pmcIntelligence.actualHistorical?.evidenceCompletenessPct}%</p>
                    <p className="text-[10px] text-muted-foreground">Submitted w/ ref</p>
                  </div>
                </CardContent>
              </Card>

              <Card
                className={
                  pmcIntelligence.predictiveForecast?.status === 'INSUFFICIENT_DATA'
                    ? 'border-amber-500/30 bg-amber-500/5'
                    : 'border-blue-500/30 bg-blue-500/5'
                }
              >
                <CardHeader className="py-3 px-4 border-b border-border/60">
                  <CardTitle className="text-sm flex items-center justify-between">
                    <span>Predictive Delivery Forecast</span>
                    <Badge
                      variant={pmcIntelligence.predictiveForecast?.status === 'INSUFFICIENT_DATA' ? 'warning' : 'info'}
                      className="text-[10px]"
                    >
                      {pmcIntelligence.predictiveForecast?.status}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 text-xs space-y-2">
                  <p className="text-foreground font-medium">{pmcIntelligence.predictiveForecast?.reason}</p>
                  {pmcIntelligence.predictiveForecast?.status !== 'INSUFFICIENT_DATA' && (
                    <div className="flex flex-wrap gap-4 pt-1">
                      <span>Horizon: <strong>{pmcIntelligence.predictiveForecast?.horizon}</strong></span>
                      <span>Confidence: <strong>{pmcIntelligence.predictiveForecast?.confidence}</strong></span>
                      <span>Window: <strong>{pmcIntelligence.predictiveForecast?.dataWindow}</strong></span>
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Assumptions: {(pmcIntelligence.predictiveForecast?.assumptions || []).join(' · ')}
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {projects.map((p) => {
              const fresh = p.freshness?.state || p.freshnessState || 'UNKNOWN';
              const freshVariant =
                fresh === 'LIVE'
                  ? 'success'
                  : fresh === 'STALE'
                  ? 'warning'
                  : fresh === 'BLOCKED' || fresh === 'MISSING'
                  ? 'destructive'
                  : 'secondary';
              return (
                <Card key={p.id} className="border-border/70 bg-card/80">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                          <Badge variant="outline" className="text-[10px]">{p.portfolioName || 'Core Delivery'}</Badge>
                          <Badge variant={freshVariant} className="text-[10px]">{fresh}</Badge>
                          {p.traceId && <span className="text-[10px] font-mono text-muted-foreground">{p.traceId}</span>}
                        </div>
                        <h3 className="font-semibold text-base">{p.name}</h3>
                        {p.description && <p className="text-xs text-muted-foreground mt-0.5">{p.description}</p>}
                        <p className="text-[11px] text-muted-foreground mt-1.5">
                          Owner: <strong>{p.ownerId?.name || '—'}</strong> · Reviewer: <strong>{p.reviewerId?.name || 'Independent QA'}</strong>
                          {p.evidenceRef ? ` · Evidence: ${p.evidenceRef}` : ''}
                        </p>
                        {p.freshness?.reason && (
                          <p className="text-[10px] text-muted-foreground mt-0.5">{p.freshness.reason}</p>
                        )}
                      </div>
                      <Badge variant="info">{p.status}</Badge>
                    </div>

                    <div className="space-y-1.5">
                      {(p.milestones || []).map((ms) => (
                        <label
                          key={ms.id}
                          className="flex items-center justify-between p-2.5 rounded-lg border border-border/60 text-xs cursor-pointer hover:bg-muted/20"
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={ms.status === 'COMPLETED'}
                              onChange={() => handleToggleMilestone(ms)}
                              className="h-4 w-4 accent-emerald-500"
                            />
                            <span className={ms.status === 'COMPLETED' ? 'line-through text-muted-foreground' : 'font-medium'}>
                              {ms.name}
                            </span>
                          </div>
                          <Badge variant={ms.status === 'COMPLETED' ? 'success' : 'secondary'} className="text-[10px]">
                            {ms.status}
                          </Badge>
                        </label>
                      ))}
                    </div>

                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        value={milestoneDrafts[p.id] || ''}
                        onChange={(e) => setMilestoneDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                        placeholder="Add project milestone..."
                        className="flex-1 h-9 px-3 rounded-lg border border-border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                      />
                      <Button size="sm" variant="outline" onClick={() => handleAddMilestone(p.id)} className="h-9 text-xs">
                        Add Milestone
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}

            {projects.length === 0 && (
              <Card className="lg:col-span-2 border-dashed border-border/70 bg-card/40">
                <CardContent className="p-10 text-center space-y-3">
                  <FolderKanban className="h-8 w-8 text-muted-foreground mx-auto opacity-60" />
                  <div>
                    <p className="text-sm font-semibold">No SETU PMC projects created yet</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Create an execution project with portfolio ownership, spec evidence, and trackable milestones.
                    </p>
                  </div>
                  <Button size="sm" onClick={() => setShowProjectModal(true)} className="gap-1.5">
                    <Plus className="h-4 w-4" /> Create PMC Project
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: PARIKSHAK QA */}
      {activeTab === 'parikshak' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="border-border/70 bg-card/80">
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base">
                Submitted Work Tasks ({parikshakQueue.submittedTasks?.length || 0})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-2.5">
              {(parikshakQueue.submittedTasks || []).map((t) => (
                <div key={t._id} className="p-3 rounded-xl border border-border/70 bg-muted/20 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{t.title}</p>
                    <p className="text-muted-foreground mt-0.5">
                      {t.assignedTo?.name || 'Assignee'} · {t.submissionNote || 'Submitted for independent QA'}
                    </p>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <Button size="sm" onClick={() => handleVerifyTask(t._id, 'VERIFIED')} className="h-7 px-2.5 text-xs gap-1">
                      <CheckCircle2 className="h-3 w-3" /> Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleVerifyTask(t._id, 'REJECTED')}
                      className="h-7 px-2.5 text-xs gap-1 text-rose-400"
                    >
                      <XCircle className="h-3 w-3" /> Rework
                    </Button>
                  </div>
                </div>
              ))}
              {(parikshakQueue.submittedTasks || []).length === 0 && (
                <div className="py-10 text-center space-y-2">
                  <ClipboardCheck className="h-7 w-7 text-muted-foreground mx-auto opacity-60" />
                  <p className="text-xs font-medium">No submitted tasks awaiting QA</p>
                  <p className="text-[11px] text-muted-foreground">
                    Tasks submitted for review in Control Centre appear here for independent acceptance or rework.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-border/70 bg-card/80">
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base">
                Field Proof Verification Queue ({parikshakQueue.fieldProofTasks?.length || 0})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-2.5">
              {(parikshakQueue.fieldProofTasks || []).map((ft) => (
                <div key={ft._id} className="p-3 rounded-xl border border-border/70 bg-muted/20 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{ft.title}</p>
                    <p className="text-muted-foreground mt-0.5">{ft.dealerName || ft.area} · Status: {ft.status}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => navigate('/field-reviews')} className="h-7 px-2.5 text-xs shrink-0">
                    Review Proof
                  </Button>
                </div>
              ))}
              {(parikshakQueue.fieldProofTasks || []).length === 0 && (
                <div className="py-10 text-center space-y-2">
                  <ShieldCheck className="h-7 w-7 text-muted-foreground mx-auto opacity-60" />
                  <p className="text-xs font-medium">No field proof tasks pending review</p>
                  <p className="text-[11px] text-muted-foreground">
                    Field visit proof photos &amp; check-ins requiring QA sign-off will appear here.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 5: ROLE-SCOPED AI AGENT ACCOUNTS */}
      {activeTab === 'ai_agents' && (
        <div className="space-y-4">
          {agentAnalysis && (
            <Card className="border-emerald-500/35 bg-emerald-500/5">
              <CardContent className="p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold text-sm flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    Live Analysis: {agentAnalysis.agent?.name}
                  </span>
                  <Badge variant="success">Role-Scoped Real Query</Badge>
                </div>
                <p className="text-foreground font-medium">{agentAnalysis.summary}</p>
                <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                  {(agentAnalysis.recommendations || []).map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {agents.map((ag) => (
              <Card key={ag._id} className="border-border/70 bg-card/80 flex flex-col justify-between">
                <CardContent className="p-4 flex flex-col justify-between h-full gap-3">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm">{ag.name}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {ag.agentType?.replace(/_/g, ' ')} · Scope: {ag.roleScope}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px] shrink-0">{ag.executionMode}</Badge>
                    </div>
                    {ag.lastSummary && (
                      <p className="text-xs text-muted-foreground leading-relaxed">{ag.lastSummary}</p>
                    )}
                  </div>
                  <Button size="sm" onClick={() => handleRunAgent(ag._id)} disabled={saving} className="w-full gap-1.5">
                    <Play className="h-3.5 w-3.5" />
                    Run Live Tenant Analysis
                  </Button>
                </CardContent>
              </Card>
            ))}

            {agents.length === 0 && (
              <Card className="md:col-span-2 xl:col-span-3 border-dashed border-border/70 bg-card/40">
                <CardContent className="p-10 text-center space-y-3">
                  <Bot className="h-8 w-8 text-muted-foreground mx-auto opacity-60" />
                  <div>
                    <p className="text-sm font-semibold">No role-scoped AI Agent accounts provisioned yet</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Provision an advisory agent scoped to Inventory, Finance, Sales, or Operations and run live tenant insights.
                    </p>
                  </div>
                  <Button size="sm" onClick={() => setShowAgentModal(true)} className="gap-1.5">
                    <Plus className="h-4 w-4" /> Provision AI Agent
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Modal: New Marketing Campaign */}
      <Modal
        isOpen={showCampaignModal}
        onClose={() => setShowCampaignModal(false)}
        title="Launch Marketing Campaign"
        description="Track scheme outreach, budget, and dealer leads against CRM pipeline conversions"
        size="lg"
      >
        <form onSubmit={handleCreateCampaign} className="space-y-4">
          <Input
            label="Campaign Name *"
            value={campaignForm.name}
            onChange={(e) => setCampaignForm({ ...campaignForm, name: e.target.value })}
            placeholder="e.g. Diwali Dealer Restock Scheme"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Channel</label>
              <select
                value={campaignForm.channel}
                onChange={(e) => setCampaignForm({ ...campaignForm, channel: e.target.value })}
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="DEALER_SCHEME">Dealer Scheme</option>
                <option value="FIELD_OUTREACH">Field Outreach</option>
                <option value="WHATSAPP">WhatsApp</option>
                <option value="EMAIL">Email</option>
                <option value="TRADE_SHOW">Trade Show</option>
                <option value="DIGITAL">Digital</option>
              </select>
            </div>
            <Input
              label="Target Area / Segment"
              value={campaignForm.targetArea}
              onChange={(e) => setCampaignForm({ ...campaignForm, targetArea: e.target.value })}
              placeholder="e.g. Mumbai Western Suburbs"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Budget (₹)"
              type="number"
              value={campaignForm.budget}
              onChange={(e) => setCampaignForm({ ...campaignForm, budget: e.target.value })}
            />
            <Input
              label="Outreach"
              type="number"
              value={campaignForm.outreachCount}
              onChange={(e) => setCampaignForm({ ...campaignForm, outreachCount: e.target.value })}
            />
            <Input
              label="Leads"
              type="number"
              value={campaignForm.leadsGenerated}
              onChange={(e) => setCampaignForm({ ...campaignForm, leadsGenerated: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setShowCampaignModal(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Create Campaign'}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal: New SETU PMC Project */}
      <Modal
        isOpen={showProjectModal}
        onClose={() => setShowProjectModal(false)}
        title="Create SETU PMC Project"
        description="Track execution milestones, freshness state, and verifiable evidence links"
        size="lg"
      >
        <form onSubmit={handleCreateProject} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Portfolio"
              value={projectForm.portfolioName}
              onChange={(e) => setProjectForm({ ...projectForm, portfolioName: e.target.value })}
              placeholder="e.g. Core Delivery, West Expansion"
            />
            <Input
              label="Target Date"
              type="date"
              min="2020-01-01"
              max="2099-12-31"
              className="[color-scheme:dark]"
              value={projectForm.dueDate}
              onChange={(e) => setProjectForm({ ...projectForm, dueDate: clampYearValue(e.target.value) })}
            />
          </div>
          <Input
            label="Project Name *"
            value={projectForm.name}
            onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })}
            placeholder="e.g. West Zone Godown Expansion"
            required
          />
          <Input
            label="Description"
            value={projectForm.description}
            onChange={(e) => setProjectForm({ ...projectForm, description: e.target.value })}
            placeholder="Scope & milestone objective"
          />
          <Input
            label="Evidence / Spec Link (Optional)"
            value={projectForm.evidenceRef}
            onChange={(e) => setProjectForm({ ...projectForm, evidenceRef: e.target.value })}
            placeholder="e.g. bucket://pmc/spec-01"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setShowProjectModal(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Creating...' : 'Create Project'}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Provision Role-Scoped AI Agent */}
      <Modal
        isOpen={showAgentModal}
        onClose={() => setShowAgentModal(false)}
        title="Provision Role-Scoped AI Agent"
        description="Advisory AI agents query real tenant data strictly within their assigned role authority"
        size="lg"
      >
        <form onSubmit={handleCreateAgent} className="space-y-4">
          <Input
            label="Agent Account Name *"
            value={agentForm.name}
            onChange={(e) => setAgentForm({ ...agentForm, name: e.target.value })}
            placeholder="e.g. West Zone Stock Advisor"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Domain Type</label>
              <select
                value={agentForm.agentType}
                onChange={(e) => setAgentForm({ ...agentForm, agentType: e.target.value })}
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="INVENTORY_PLANNER">Inventory &amp; Restock Planner</option>
                <option value="FINANCE_ANALYST">Finance &amp; Reconciliation Analyst</option>
                <option value="SALES_COACH">Sales Pipeline Coach</option>
                <option value="MARKETING_OPTIMIZER">Marketing Attribution Optimizer</option>
                <option value="OPS_VERIFIER">Operations Escalation Verifier</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Minimum Authority Scope</label>
              <select
                value={agentForm.roleScope}
                onChange={(e) => setAgentForm({ ...agentForm, roleScope: e.target.value })}
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="employee">Employee &amp; above</option>
                <option value="team_lead">Team Lead &amp; above</option>
                <option value="dept_manager">Dept Manager &amp; above</option>
                <option value="cxo">CXO / Admin &amp; above</option>
                <option value="tenant_owner">Tenant Owner only</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setShowAgentModal(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Provisioning...' : 'Create AI Agent'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default CapabilitiesHub;
