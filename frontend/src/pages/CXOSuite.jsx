import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  BarChart3,
  RefreshCw,
  Send,
  Download,
  UploadCloud,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Database,
  Code2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Activity,
  Briefcase,
  Lock,
  Layers,
  Truck,
  Megaphone,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Card, { CardHeader, CardTitle, CardContent } from '../components/common/ui/Card';
import Button from '../components/common/ui/Button';
import Input from '../components/common/forms/Input';
import Badge from '../components/common/ui/Badge';
import Alert from '../components/common/ui/Alert';
import { Modal, ModalFooter } from '../components/common/ui/Modal';
import { LoadingSpinner } from '../components/common/ui/Spinner';
import { cxoBiqosAPI } from '../services/api/cxoBiqosAPI';
import { useAuth } from '../context/MongoAuthContext';

const SEVERITY_VARIANT = {
  HIGH: 'destructive',
  MEDIUM: 'warning',
  INFO: 'info',
  OK: 'success',
};

const PERSONA_SUBTITLES = {
  CEO: 'Strategy & Organisation Visibility',
  CFO: 'ARTHA Finance & Receivables',
  CHRO: 'SAMPADA HR & Workforce',
  COO: 'NIYANTRAN Operations & Delivery',
  CTO: 'Infrastructure, APIs & Telemetry',
  CMO: 'Marketing, Leads & Growth',
  CLO: 'Compliance, GSTIN & Governance',
  CISO: 'RBAC, Tenant Isolation & Security',
  PMC: 'Project Milestones & SLA Delivery',
};

const KPI_ACCENTS = [
  { wrap: 'bg-blue-500/10 border-blue-500/20 text-blue-400', Icon: TrendingUp },
  { wrap: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400', Icon: Activity },
  { wrap: 'bg-indigo-500/10 border-indigo-500/20 text-indigo-400', Icon: Briefcase },
  { wrap: 'bg-amber-500/10 border-amber-500/20 text-amber-400', Icon: AlertTriangle },
];

export const CXOSuite = () => {
  const { hasCapability } = useAuth();
  const canView = hasCapability('cxo_suite', 'view');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [personas, setPersonas] = useState([]);
  const [selectedPersona, setSelectedPersona] = useState('CEO');
  const [briefing, setBriefing] = useState(null);
  const [biqosFeed, setBiqosFeed] = useState(null);
  const [pushResult, setPushResult] = useState(null);
  const [showRawJson, setShowRawJson] = useState(false);

  const [showDispatchModal, setShowDispatchModal] = useState(false);
  const [actionForm, setActionForm] = useState({
    title: '',
    description: '',
    priority: 'HIGH',
  });

  const loadData = useCallback(async (personaId = selectedPersona) => {
    try {
      setLoading(true);
      const [perRes, briefRes, feedRes] = await Promise.all([
        cxoBiqosAPI.getPersonas(),
        cxoBiqosAPI.getBriefing(personaId),
        cxoBiqosAPI.getBiqosFeed(),
      ]);
      setPersonas(perRes?.data?.data?.personas || []);
      setBriefing(briefRes?.data?.data || null);
      setBiqosFeed(feedRes?.data?.data || null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load CXO Suite & BIQOS intelligence');
    } finally {
      setLoading(false);
    }
  }, [selectedPersona]);

  useEffect(() => {
    if (canView) {
      loadData(selectedPersona);
    } else {
      setLoading(false);
    }
  }, [canView, selectedPersona, loadData]);

  const handleDispatchAction = async (e) => {
    e.preventDefault();
    if (!actionForm.title.trim()) return;
    try {
      setSaving(true);
      const res = await cxoBiqosAPI.dispatchAction({
        persona: selectedPersona,
        title: actionForm.title.trim(),
        description: actionForm.description.trim(),
        priority: actionForm.priority,
      });
      toast.success(res?.data?.message || 'Executive action dispatched to Control Centre');
      setShowDispatchModal(false);
      setActionForm({ title: '', description: '', priority: 'HIGH' });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to dispatch action');
    } finally {
      setSaving(false);
    }
  };

  const handlePushBiqos = async () => {
    try {
      setSaving(true);
      const res = await cxoBiqosAPI.pushBiqosFeed();
      const result = res?.data?.data?.pushResult || null;
      setPushResult(result);
      if (res?.data?.data?.feed) setBiqosFeed(res.data.data.feed);
      if (result?.pushed) {
        toast.success(result.message || 'Feed delivered to BIQOS');
      } else {
        toast(result?.message || 'BIQOS push endpoint not configured', { icon: 'ℹ️' });
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'BIQOS push failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadJson = () => {
    if (!biqosFeed) return;
    const blob = new Blob([JSON.stringify(biqosFeed, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `setu-biqos-feed-${biqosFeed.tenant?.code || 'tenant'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const personaIndex = useMemo(
    () => personas.findIndex((p) => p.id === selectedPersona),
    [personas, selectedPersona]
  );

  const cyclePersona = (dir) => {
    if (!personas.length) return;
    const current = personaIndex >= 0 ? personaIndex : 0;
    const next = (current + dir + personas.length) % personas.length;
    setSelectedPersona(personas[next].id);
  };

  if (!canView) {
    return (
      <div className="max-w-xl mx-auto mt-12">
        <Alert variant="destructive">
          <span>Your role does not have `cxo_suite:view` capability in this tenant.</span>
        </Alert>
      </div>
    );
  }

  if (loading && !briefing) {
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
              <BarChart3 className="h-5 w-5" />
            </div>
            BHIV CXO Suite &amp; BIQOS Hub
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            Role-tailored executive intelligence across 9 CXO personas and consolidated BIQOS reporting
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => loadData(selectedPersona)} disabled={loading} className="gap-1.5 h-9">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button size="sm" onClick={() => setShowDispatchModal(true)} className="gap-1.5 h-9">
            <Send className="h-4 w-4" />
            Dispatch Action
          </Button>
        </div>
      </div>

      {/* Control Bar: Executive Lens Dropdown + Quick Stepper */}
      <Card className="border-border/70 bg-card/80">
        <CardContent className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground shrink-0">
              Executive Lens
            </span>
            <div className="relative flex-1 max-w-md">
              <select
                value={selectedPersona}
                onChange={(e) => setSelectedPersona(e.target.value)}
                aria-label="Select CXO Persona"
                className="w-full h-10 appearance-none rounded-xl border border-border bg-background pl-3.5 pr-9 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              >
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id} — {PERSONA_SUBTITLES[p.id] || p.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="h-4 w-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => cyclePersona(-1)}
                title="Previous CXO Persona"
                className="h-10 w-9 p-0"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => cyclePersona(1)}
                title="Next CXO Persona"
                className="h-10 w-9 p-0"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="info" className="text-xs px-2.5 py-1">
              {briefing?.tenant?.name || 'Active Tenant'}
            </Badge>
            {briefing?.persona?.bhivProduct && (
              <Badge variant="outline" className="text-xs px-2.5 py-1">
                Owner: {briefing.persona.bhivProduct}
              </Badge>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Active CXO Briefing */}
      {briefing && (
        <div className="space-y-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(briefing.kpis || []).map((kpi, idx) => {
              const accent = KPI_ACCENTS[idx % KPI_ACCENTS.length];
              const Icon = accent.Icon;
              return (
                <Card key={kpi.label} className="border-border/70 bg-card/80">
                  <CardContent className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                        {kpi.label}
                      </p>
                      <p className="text-2xl font-bold mt-1 tabular-nums">{kpi.value}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{kpi.sub}</p>
                    </div>
                    <div className={`h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 ${accent.wrap}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Briefing Details + Live Signals */}
          <Card className="border-border/70 bg-card/80">
            <CardHeader className="border-b border-border/60 py-4 px-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-lg">{briefing.persona?.title}</CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">{briefing.persona?.focus}</p>
                </div>
                <Badge variant="outline" className="text-[11px]">
                  <Layers className="h-3 w-3 mr-1 text-blue-400" />
                  {briefing.persona?.bhivProduct}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="p-5 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Live Executive Signals &amp; Risks
              </p>
              <div className="space-y-2.5">
                {(briefing.signals || []).map((sig, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl border border-border/70 bg-muted/20 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {sig.severity === 'HIGH' || sig.severity === 'MEDIUM' ? (
                        <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                      )}
                      <span className="leading-relaxed">{sig.text}</span>
                    </div>
                    <Badge variant={SEVERITY_VARIANT[sig.severity] || 'secondary'} className="text-[10px] shrink-0">
                      {sig.severity}
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* BIQOS Consolidated Feed & Interface Console */}
      {biqosFeed && (
        <Card className="border-border/70 bg-card/80">
          <CardHeader className="border-b border-border/60 py-4 px-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2 flex-wrap">
                <Database className="h-4 w-4 text-indigo-400" />
                BIQOS Consolidated Intelligence Feed
                <Badge variant="outline" className="text-[10px] font-mono">
                  {biqosFeed.schemaVersion}
                </Badge>
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Pull endpoint: <code className="px-1.5 py-0.5 rounded bg-muted/50 text-foreground">GET /api/biqos/feed</code> (JWT or X-SETU-API-Key)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={biqosFeed.biqosConnection?.configured ? 'success' : 'warning'} className="text-xs px-2.5 py-1">
                {biqosFeed.biqosConnection?.configured ? 'BIQOS Push Configured' : 'Pull Ready · Push Unlinked'}
              </Badge>
              <Button size="sm" variant="outline" onClick={() => setShowRawJson((s) => !s)} className="gap-1.5 h-8">
                <Code2 className="h-3.5 w-3.5" />
                {showRawJson ? 'Hide JSON' : 'Inspect JSON'}
              </Button>
              <Button size="sm" variant="outline" onClick={handleDownloadJson} className="gap-1.5 h-8">
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </Button>
              <Button size="sm" onClick={handlePushBiqos} disabled={saving} className="gap-1.5 h-8">
                <UploadCloud className="h-3.5 w-3.5" />
                {saving ? 'Pushing...' : 'Test BIQOS Push'}
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-5 space-y-4">
            {pushResult && (
              <div className="p-3 rounded-xl border border-border/70 bg-muted/25 text-xs flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-blue-400 shrink-0" />
                  {pushResult.message}
                </span>
                <Badge variant={pushResult.pushed ? 'success' : 'warning'}>{pushResult.status}</Badge>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-xl border border-border/70 bg-muted/20 space-y-2.5">
                <p className="font-semibold uppercase text-[11px] tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Truck className="h-3.5 w-3.5 text-blue-400" />
                  Operations &amp; Logistics
                </p>
                <div className="space-y-1.5 pt-1 border-t border-border/50">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Total Orders (On Hold)</span>
                    <strong className="tabular-nums">{biqosFeed.operations?.orders} ({biqosFeed.operations?.onHoldOrders})</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Low Stock (Restocks)</span>
                    <strong className="tabular-nums">{biqosFeed.operations?.lowStockCount} ({biqosFeed.operations?.pendingRestocks})</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Departments / Teams</span>
                    <strong className="tabular-nums">{biqosFeed.operations?.departments} / {biqosFeed.operations?.teams}</strong>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-border/70 bg-muted/20 space-y-2.5">
                <p className="font-semibold uppercase text-[11px] tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Megaphone className="h-3.5 w-3.5 text-emerald-400" />
                  Sales &amp; Marketing
                </p>
                <div className="space-y-1.5 pt-1 border-t border-border/50">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Open Opportunities</span>
                    <strong className="tabular-nums">{biqosFeed.salesAndMarketing?.openOpportunities}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Won Deals</span>
                    <strong className="tabular-nums text-emerald-400">{biqosFeed.salesAndMarketing?.wonOpportunities}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Active Campaigns / Leads</span>
                    <strong className="tabular-nums">
                      {biqosFeed.salesAndMarketing?.activeCampaigns} / {biqosFeed.salesAndMarketing?.totalLeadsGenerated}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-border/70 bg-muted/20 space-y-2.5">
                <p className="font-semibold uppercase text-[11px] tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-amber-400" />
                  Governance &amp; Security
                </p>
                <div className="space-y-1.5 pt-1 border-t border-border/50">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Dealers w/ GSTIN</span>
                    <strong className="tabular-nums">
                      {biqosFeed.governanceAndSecurity?.dealersWithGstin}/{biqosFeed.governanceAndSecurity?.dealers}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Open Mapping Conflicts</span>
                    <strong className="tabular-nums">{biqosFeed.governanceAndSecurity?.dealerConflicts}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Geofence Clamps / Rejects</span>
                    <strong className="tabular-nums">
                      {biqosFeed.governanceAndSecurity?.geofenceClampedOverrides} / {biqosFeed.governanceAndSecurity?.geofenceRejectedCheckins}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {showRawJson && (
              <pre className="p-4 rounded-xl bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto max-h-80 border border-slate-800">
                {JSON.stringify(biqosFeed, null, 2)}
              </pre>
            )}
          </CardContent>
        </Card>
      )}

      {/* Dispatch Executive Action Modal */}
      <Modal
        isOpen={showDispatchModal}
        title={`Dispatch Executive Action (${selectedPersona})`}
        description="Creates a governed Control Centre task directly from this CXO briefing"
        onClose={() => setShowDispatchModal(false)}
      >
        <form onSubmit={handleDispatchAction} className="space-y-4">
          <Input
            label="Action Directive *"
            value={actionForm.title}
            onChange={(e) => setActionForm({ ...actionForm, title: e.target.value })}
            placeholder="e.g. Resolve remaining Tally dealer identity conflicts"
            required
          />
          <Input
            label="Context / Instructions"
            value={actionForm.description}
            onChange={(e) => setActionForm({ ...actionForm, description: e.target.value })}
            placeholder="Target SLA & owner expectations"
          />
          <div>
            <label className="block text-sm font-medium mb-1">Priority</label>
            <select
              value={actionForm.priority}
              onChange={(e) => setActionForm({ ...actionForm, priority: e.target.value })}
              className="w-full h-10 rounded-lg border border-border bg-background px-3 text-sm"
            >
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </div>
          <ModalFooter>
            <Button type="button" variant="outline" onClick={() => setShowDispatchModal(false)}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Dispatching...' : 'Dispatch Action'}</Button>
          </ModalFooter>
        </form>
      </Modal>
    </div>
  );
};

export default CXOSuite;
