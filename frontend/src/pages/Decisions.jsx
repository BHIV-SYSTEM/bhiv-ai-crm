import React, { useState, useEffect, useMemo, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  Brain,
  Zap,
  TrendingUp,
  Target,
  Play,
  Settings,
  Route,
  Package,
  BarChart3,
  Clock,
  CheckCircle2,
  Save,
  Rocket,
  RefreshCw,
  ChevronRight,
  ChevronDown,
  Eye,
  SlidersHorizontal,
} from 'lucide-react';
import Card, { CardHeader, CardTitle, CardContent } from '@/components/common/ui/Card';
import MetricCard from '@/components/common/charts/MetricCard';
import Button from '@/components/common/ui/Button';
import Input from '@/components/common/forms/Input';
import Badge from '@/components/common/ui/Badge';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/common/ui/Table';
import { Modal } from '@/components/common/ui/Modal';
import { aiDecisionsAPI } from '@/services/api/aiDecisionsAPI';
import { formatRelativeTime } from '@/utils/dateUtils';
import { cn } from '@/utils/helpers';

const DECISION_CARDS = [
  {
    id: 'route_optimization',
    title: 'Route Optimization',
    subtitle: 'Optimize multi-stop dispatch routing and vehicle load balancing.',
    icon: Route,
    accent: 'bg-indigo-500/10 text-indigo-500 border-indigo-500/20',
  },
  {
    id: 'procurement_decision',
    title: 'Procurement Decision',
    subtitle: 'Evaluate vendor replenishment quantities against stock demand.',
    icon: Package,
    accent: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
  },
  {
    id: 'inventory_forecast',
    title: 'Inventory Forecast',
    subtitle: 'Project SKU depletion windows and recommend safety stock targets.',
    icon: BarChart3,
    accent: 'bg-cyan-500/10 text-cyan-500 border-cyan-500/20',
  },
  {
    id: 'delay_assessment',
    title: 'Delay Assessment',
    subtitle: 'Assess transit bottleneck probabilities and SLA delay exposure.',
    icon: Clock,
    accent: 'bg-rose-500/10 text-rose-500 border-rose-500/20',
  },
  {
    id: 'supplier_selection',
    title: 'Supplier Selection',
    subtitle: 'Score eligible suppliers by lead time, unit pricing, and rating.',
    icon: CheckCircle2,
    accent: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20',
  },
];

export const Decisions = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [executingDecision, setExecutingDecision] = useState(false);
  const [startingWorkflow, setStartingWorkflow] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const [activeTab, setActiveTab] = useState('make');
  const [decisionHistory, setDecisionHistory] = useState([]);
  const [selectedHistoryItem, setSelectedHistoryItem] = useState(null);
  const [showDecisionModal, setShowDecisionModal] = useState(false);
  const [decisionType, setDecisionType] = useState('route_optimization');

  const [metrics, setMetrics] = useState({
    totalDecisions: 0,
    avgConfidence: 0,
    successRate: 0,
    avgExecutionTime: '—',
  });

  const [decisionParams, setDecisionParams] = useState({
    orderCount: 5,
    vehicleCapacity: 100,
    highPriorityCount: 2,
    sku: '',
    historicalDays: 30,
    forecastDays: 14,
    demandScore: 75,
    routeRegion: 'Mumbai West',
  });

  const [workflowForm, setWorkflowForm] = useState({
    workflowType: 'order_processing',
    orderId: '',
    customerEmail: '',
    priority: 'high',
    orderValue: 500,
    inventoryJson: '{"SKU-001": 25, "SKU-002": 10}',
    salesJson: '[{"sku": "SKU-001", "weekly_units": [18, 22, 20]}]',
  });

  const [capabilities, setCapabilities] = useState({
    routeOptimization: true,
    procurementDecisions: true,
    inventoryForecasting: true,
    delayRiskAssessment: true,
    supplierSelection: true,
  });
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.7);
  const [riskTolerance, setRiskTolerance] = useState(0.5);
  const [autoExecuteHighConfidence, setAutoExecuteHighConfidence] = useState(false);
  const [enableDecisionNotifications, setEnableDecisionNotifications] = useState(true);

  const fetchDecisionData = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      const [historyRes, analyticsRes, settingsRes] = await Promise.allSettled([
        aiDecisionsAPI.getDecisionHistory({ limit: 100 }),
        aiDecisionsAPI.getDecisionAnalytics(),
        aiDecisionsAPI.getSettings(),
      ]);

      let nextHistory = [];
      if (historyRes.status === 'fulfilled') {
        const rawHistory =
          historyRes.value?.data?.data?.decisions ||
          historyRes.value?.data?.decisions ||
          (Array.isArray(historyRes.value?.data) ? historyRes.value.data : []);
        nextHistory = (Array.isArray(rawHistory) ? rawHistory : []).map((decision, idx) => {
          const rawConf = parseFloat(decision.confidence ?? decision.confidence_score ?? 0) || 0;
          const pct = rawConf <= 1 ? rawConf * 100 : rawConf;
          return {
            id: decision.id || decision.decision_id || decision._id || `dec-${idx}`,
            type: decision.decision_type || decision.type || 'Decision',
            confidence: Math.min(100, Math.max(0, Math.round(pct * 10) / 10)),
            status: decision.status || 'success',
            summary: decision.recommendation || decision.summary || decision.outcome || null,
            timestamp: decision.timestamp ? new Date(decision.timestamp) : new Date(),
          };
        });
        setDecisionHistory(nextHistory);
      }

      if (analyticsRes.status === 'fulfilled') {
        const analytics = analyticsRes.value?.data?.data || analyticsRes.value?.data || {};
        setMetrics({
          totalDecisions: Number(analytics.totalDecisions ?? analytics.total_decisions ?? 0),
          avgConfidence:
            Math.round(
              (parseFloat(analytics.averageConfidence ?? analytics.avg_confidence ?? 0) || 0) * 10
            ) / 10,
          successRate:
            Math.round(
              (parseFloat(analytics.successRate ?? analytics.success_rate ?? 0) || 0) * 10
            ) / 10,
          avgExecutionTime: analytics.avgExecution
            ? `${analytics.avgExecution}s`
            : analytics.avg_execution_time ?? '—',
        });
      } else {
        const avgConf =
          nextHistory.length > 0
            ? nextHistory.reduce((sum, d) => sum + d.confidence, 0) / nextHistory.length
            : 0;
        const okCount = nextHistory.filter((d) => d.status === 'success').length;
        setMetrics({
          totalDecisions: nextHistory.length,
          avgConfidence: Math.round(avgConf * 10) / 10,
          successRate:
            nextHistory.length > 0
              ? Math.round((okCount / nextHistory.length) * 1000) / 10
              : 0,
          avgExecutionTime: '—',
        });
      }

      if (settingsRes.status === 'fulfilled') {
        const cfg = settingsRes.value?.data?.data || settingsRes.value?.data;
        if (cfg) {
          if (typeof cfg.confidenceThreshold === 'number') {
            setConfidenceThreshold(cfg.confidenceThreshold);
          }
          if (typeof cfg.riskTolerance === 'number') {
            setRiskTolerance(cfg.riskTolerance);
          }
          if (typeof cfg.autoExecuteHighConfidence === 'boolean') {
            setAutoExecuteHighConfidence(cfg.autoExecuteHighConfidence);
          }
          if (typeof cfg.enableDecisionNotifications === 'boolean') {
            setEnableDecisionNotifications(cfg.enableDecisionNotifications);
          }
        }
      }

      if (isManual) {
        toast.success('Decision engine synced');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to load decision engine');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDecisionData(false);
  }, [fetchDecisionData]);

  const orderValueControls = useMemo(
    () => ({
      dec: () =>
        setWorkflowForm((p) => ({
          ...p,
          orderValue: Math.max(0, Number(p.orderValue || 0) - 50),
        })),
      inc: () =>
        setWorkflowForm((p) => ({
          ...p,
          orderValue: Number(p.orderValue || 0) + 50,
        })),
    }),
    []
  );

  const handleMakeDecision = async (e) => {
    e.preventDefault();
    try {
      setExecutingDecision(true);
      await aiDecisionsAPI.makeDecision(decisionType, decisionParams);
      toast.success(
        `${decisionType.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())} completed`
      );
      setShowDecisionModal(false);
      await fetchDecisionData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Decision execution failed');
    } finally {
      setExecutingDecision(false);
    }
  };

  const handleStartWorkflow = async () => {
    try {
      setStartingWorkflow(true);
      await aiDecisionsAPI.executeWorkflow(workflowForm.workflowType, workflowForm);
      toast.success('AI workflow initiated');
      await fetchDecisionData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to execute workflow');
    } finally {
      setStartingWorkflow(false);
    }
  };

  const handleSaveSettings = async () => {
    try {
      setSavingSettings(true);
      await aiDecisionsAPI.updateSettings({
        capabilities,
        confidenceThreshold,
        riskTolerance,
        autoExecuteHighConfidence,
        enableDecisionNotifications,
      });
      toast.success('AI decision settings saved');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save AI decision settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const tabs = [
    { id: 'make', label: 'Make Decisions', icon: Brain },
    { id: 'workflows', label: 'Workflows', icon: Rocket },
    { id: 'analytics', label: `Decision History (${decisionHistory.length})`, icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              AI Decision Engine
            </h1>
            <Badge variant="success" className="text-[11px] font-semibold">
              Engine Online
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Run route optimization, procurement evaluation, demand forecasting, and SLA risk checks.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchDecisionData(true)}
            disabled={refreshing}
            className="gap-2"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setDecisionType('route_optimization');
              setShowDecisionModal(true);
            }}
            className="gap-2"
          >
            <Play className="h-4 w-4" />
            Make Decision
          </Button>
        </div>
      </div>

      {/* Unified Tab Bar */}
      <div className="border-b border-border overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap',
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
                )}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Metrics */}
      {loading && decisionHistory.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="h-28 rounded-xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <MetricCard
            title="Total Decisions"
            value={metrics.totalDecisions.toLocaleString()}
            icon={Brain}
            variant="primary"
          />
          <MetricCard
            title="Avg Confidence"
            value={`${metrics.avgConfidence}%`}
            icon={Target}
            variant="success"
          />
          <MetricCard
            title="Success Rate"
            value={`${metrics.successRate}%`}
            icon={TrendingUp}
            variant="accent"
          />
          <MetricCard
            title="Avg Execution"
            value={metrics.avgExecutionTime}
            icon={Clock}
            variant="secondary"
          />
        </div>
      )}

      {/* Make Decisions Tab */}
      {activeTab === 'make' && (
        <Card>
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-semibold">Decision Models</CardTitle>
          </CardHeader>
          <CardContent className="pt-5">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {DECISION_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => {
                      setDecisionType(card.id);
                      setShowDecisionModal(true);
                    }}
                    className="text-left p-5 rounded-xl border border-border/80 bg-card hover:border-primary/50 hover:bg-muted/30 transition-all group"
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={cn(
                          'w-10 h-10 rounded-xl border flex items-center justify-center shrink-0',
                          card.accent
                        )}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-semibold text-base text-foreground group-hover:text-primary transition-colors">
                            {card.title}
                          </h3>
                          <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform shrink-0" />
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">{card.subtitle}</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Workflows Tab */}
      {activeTab === 'workflows' && (
        <Card className="max-w-4xl">
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-semibold">Automated Workflow Runner</CardTitle>
          </CardHeader>
          <CardContent className="pt-5 space-y-5">
            <div className="max-w-sm">
              <label className="block text-sm font-medium mb-2 text-foreground">
                Workflow Type
              </label>
              <div className="relative">
                <select
                  value={workflowForm.workflowType}
                  onChange={(e) =>
                    setWorkflowForm({ ...workflowForm, workflowType: e.target.value })
                  }
                  className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="order_processing">Order Processing</option>
                  <option value="inventory_optimization">Inventory Optimization</option>
                </select>
                <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {workflowForm.workflowType === 'order_processing' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Order ID"
                  placeholder="e.g., ORD-1001"
                  value={workflowForm.orderId}
                  onChange={(e) => setWorkflowForm({ ...workflowForm, orderId: e.target.value })}
                />
                <Input
                  label="Customer Email"
                  type="email"
                  placeholder="buyer@company.com"
                  value={workflowForm.customerEmail}
                  onChange={(e) =>
                    setWorkflowForm({ ...workflowForm, customerEmail: e.target.value })
                  }
                />
                <div>
                  <label className="block text-sm font-medium mb-2 text-foreground">Priority</label>
                  <div className="relative">
                    <select
                      value={workflowForm.priority}
                      onChange={(e) =>
                        setWorkflowForm({ ...workflowForm, priority: e.target.value })
                      }
                      className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                    <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2 text-foreground">
                    Order Value (INR)
                  </label>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={orderValueControls.dec}
                    >
                      -
                    </Button>
                    <input
                      type="number"
                      step="0.01"
                      value={workflowForm.orderValue}
                      onChange={(e) =>
                        setWorkflowForm({
                          ...workflowForm,
                          orderValue: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={orderValueControls.inc}
                    >
                      +
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-2 text-foreground">
                    Inventory Data (JSON)
                  </label>
                  <textarea
                    value={workflowForm.inventoryJson}
                    onChange={(e) =>
                      setWorkflowForm({ ...workflowForm, inventoryJson: e.target.value })
                    }
                    rows={4}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2 text-foreground">
                    Historical Sales Data (JSON)
                  </label>
                  <textarea
                    value={workflowForm.salesJson}
                    onChange={(e) =>
                      setWorkflowForm({ ...workflowForm, salesJson: e.target.value })
                    }
                    rows={4}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-border/60 flex justify-end">
              <Button onClick={handleStartWorkflow} disabled={startingWorkflow} className="gap-2">
                <Rocket className="h-4 w-4" />
                {startingWorkflow
                  ? 'Executing...'
                  : workflowForm.workflowType === 'order_processing'
                    ? 'Start Order Workflow'
                    : 'Start Inventory Workflow'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Decision History Tab */}
      {activeTab === 'analytics' && (
        <Card>
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-semibold">Decision Execution History</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {decisionHistory.length === 0 ? (
              <div className="py-14 flex flex-col items-center justify-center text-center px-6">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-3">
                  <Brain className="h-6 w-6" />
                </div>
                <p className="text-sm font-medium text-foreground">No decisions logged yet</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-md">
                  Trigger any decision model or workflow to populate confidence scores and execution history.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Decision Type</TableHead>
                      <TableHead>Confidence</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Timestamp</TableHead>
                      <TableHead className="text-right">Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {decisionHistory.map((decision) => (
                      <TableRow key={decision.id}>
                        <TableCell className="font-medium text-foreground capitalize">
                          {String(decision.type).replace(/_/g, ' ')}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <div className="w-24 bg-muted rounded-full h-2 overflow-hidden">
                              <div
                                className="bg-primary h-2 rounded-full"
                                style={{ width: `${decision.confidence}%` }}
                              />
                            </div>
                            <span className="text-xs font-medium text-foreground">
                              {decision.confidence}%
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={decision.status === 'success' ? 'success' : 'secondary'}
                          >
                            {decision.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatRelativeTime(decision.timestamp)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedHistoryItem(decision)}
                            className="gap-1.5 text-xs"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Settings Tab */}
      {activeTab === 'settings' && (
        <div className="space-y-6 max-w-4xl">
          <Card>
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-semibold">Enabled Capabilities</CardTitle>
            </CardHeader>
            <CardContent className="pt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { key: 'routeOptimization', label: 'Route Optimization' },
                { key: 'procurementDecisions', label: 'Procurement Decisions' },
                { key: 'inventoryForecasting', label: 'Inventory Forecasting' },
                { key: 'delayRiskAssessment', label: 'Delay Risk Assessment' },
                { key: 'supplierSelection', label: 'Supplier Selection' },
              ].map((cap) => (
                <label
                  key={cap.key}
                  className={cn(
                    'flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer select-none transition-colors',
                    capabilities[cap.key]
                      ? 'border-emerald-500/30 bg-emerald-500/10'
                      : 'border-border bg-muted/20'
                  )}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(capabilities[cap.key])}
                    onChange={(e) =>
                      setCapabilities((p) => ({ ...p, [cap.key]: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  <span className="text-sm font-medium text-foreground">{cap.label}</span>
                </label>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-semibold">Thresholds & Automation</CardTitle>
            </CardHeader>
            <CardContent className="pt-5 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-sm font-medium text-foreground">
                      Confidence Threshold
                    </label>
                    <Badge variant="primary">{confidenceThreshold.toFixed(2)}</Badge>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={confidenceThreshold}
                    onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
                    className="w-full accent-primary"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-sm font-medium text-foreground">Risk Tolerance</label>
                    <Badge variant="accent">{riskTolerance.toFixed(2)}</Badge>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={riskTolerance}
                    onChange={(e) => setRiskTolerance(Number(e.target.value))}
                    className="w-full accent-primary"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-2">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoExecuteHighConfidence}
                    onChange={(e) => setAutoExecuteHighConfidence(e.target.checked)}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  <span className="text-sm font-medium text-foreground">
                    Auto-execute high confidence decisions
                  </span>
                </label>

                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={enableDecisionNotifications}
                    onChange={(e) => setEnableDecisionNotifications(e.target.checked)}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  <span className="text-sm font-medium text-foreground">
                    Enable decision notifications
                  </span>
                </label>
              </div>

              <div className="pt-3 border-t border-border/60 flex justify-end">
                <Button onClick={handleSaveSettings} disabled={savingSettings} className="gap-2">
                  <Save className="h-4 w-4" />
                  {savingSettings ? 'Saving...' : 'Save Settings'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Make Decision Modal */}
      <Modal
        isOpen={showDecisionModal}
        title={`Run ${decisionType.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}`}
        description="Configure parameters and run the AI evaluation model."
        onClose={() => !executingDecision && setShowDecisionModal(false)}
        size="lg"
      >
        <form onSubmit={handleMakeDecision} className="space-y-4">
          {decisionType === 'route_optimization' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="Orders Count"
                type="number"
                value={decisionParams.orderCount}
                onChange={(e) =>
                  setDecisionParams({ ...decisionParams, orderCount: Number(e.target.value) || 0 })
                }
              />
              <Input
                label="Vehicle Capacity (units)"
                type="number"
                value={decisionParams.vehicleCapacity}
                onChange={(e) =>
                  setDecisionParams({
                    ...decisionParams,
                    vehicleCapacity: Number(e.target.value) || 0,
                  })
                }
              />
              <Input
                label="High Priority Stops"
                type="number"
                value={decisionParams.highPriorityCount}
                onChange={(e) =>
                  setDecisionParams({
                    ...decisionParams,
                    highPriorityCount: Number(e.target.value) || 0,
                  })
                }
              />
              <Input
                label="Target Region"
                value={decisionParams.routeRegion}
                onChange={(e) =>
                  setDecisionParams({ ...decisionParams, routeRegion: e.target.value })
                }
              />
            </div>
          )}

          {(decisionType === 'inventory_forecast' || decisionType === 'procurement_decision') && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Input
                label="Target SKU"
                placeholder="PROD-001"
                value={decisionParams.sku}
                onChange={(e) => setDecisionParams({ ...decisionParams, sku: e.target.value })}
              />
              <Input
                label="Historical Window (days)"
                type="number"
                value={decisionParams.historicalDays}
                onChange={(e) =>
                  setDecisionParams({
                    ...decisionParams,
                    historicalDays: Number(e.target.value) || 30,
                  })
                }
              />
              <Input
                label="Forecast Horizon (days)"
                type="number"
                value={decisionParams.forecastDays}
                onChange={(e) =>
                  setDecisionParams({
                    ...decisionParams,
                    forecastDays: Number(e.target.value) || 14,
                  })
                }
              />
            </div>
          )}

          {(decisionType === 'delay_assessment' || decisionType === 'supplier_selection') && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="Region / Corridor"
                value={decisionParams.routeRegion}
                onChange={(e) =>
                  setDecisionParams({ ...decisionParams, routeRegion: e.target.value })
                }
              />
              <Input
                label="Demand Weight (0-100)"
                type="number"
                value={decisionParams.demandScore}
                onChange={(e) =>
                  setDecisionParams({
                    ...decisionParams,
                    demandScore: Number(e.target.value) || 0,
                  })
                }
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowDecisionModal(false)}
              disabled={executingDecision}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={executingDecision} className="gap-2">
              <Zap className="h-4 w-4" />
              {executingDecision ? 'Running...' : 'Execute Decision'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Decision Detail Modal */}
      <Modal
        isOpen={Boolean(selectedHistoryItem)}
        onClose={() => setSelectedHistoryItem(null)}
        title="Decision Details"
        description={selectedHistoryItem ? `Decision ID: ${selectedHistoryItem.id}` : ''}
        size="default"
      >
        {selectedHistoryItem && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60">
                <span className="text-xs text-muted-foreground">Type</span>
                <p className="font-semibold text-foreground capitalize mt-0.5">
                  {String(selectedHistoryItem.type).replace(/_/g, ' ')}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60">
                <span className="text-xs text-muted-foreground">Confidence</span>
                <p className="font-semibold text-foreground mt-0.5">
                  {selectedHistoryItem.confidence}%
                </p>
              </div>
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60">
                <span className="text-xs text-muted-foreground">Status</span>
                <div className="mt-1">
                  <Badge variant={selectedHistoryItem.status === 'success' ? 'success' : 'secondary'}>
                    {selectedHistoryItem.status}
                  </Badge>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60">
                <span className="text-xs text-muted-foreground">Executed</span>
                <p className="font-semibold text-foreground text-xs mt-1">
                  {formatRelativeTime(selectedHistoryItem.timestamp)}
                </p>
              </div>
            </div>
            {selectedHistoryItem.summary && (
              <div className="p-3.5 rounded-lg bg-muted/30 border border-border/60 text-sm text-foreground">
                {typeof selectedHistoryItem.summary === 'string'
                  ? selectedHistoryItem.summary
                  : JSON.stringify(selectedHistoryItem.summary)}
              </div>
            )}
            <div className="flex justify-end pt-3 border-t border-border">
              <Button variant="outline" onClick={() => setSelectedHistoryItem(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default Decisions;
