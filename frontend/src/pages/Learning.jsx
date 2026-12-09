import React, { useState, useEffect, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  GraduationCap,
  TrendingUp,
  TrendingDown,
  Award,
  Play,
  Save,
  RefreshCw,
  BarChart3,
  Target,
  Zap,
  ChevronDown,
  SlidersHorizontal,
  ShieldCheck,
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
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { rlAPI } from '@/services/api/rlAPI';
import { cn } from '@/utils/helpers';

export const Learning = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [runningWorkflow, setRunningWorkflow] = useState(false);
  const [savingData, setSavingData] = useState(false);
  const [resettingData, setResettingData] = useState(false);
  const [submittingAction, setSubmittingAction] = useState(false);
  const [submittingOutcome, setSubmittingOutcome] = useState(false);

  const [activeTab, setActiveTab] = useState('analytics');
  const [agentRankings, setAgentRankings] = useState([]);
  const [rewardHistory, setRewardHistory] = useState([]);
  const [selectedAgentName, setSelectedAgentName] = useState('');
  const [metrics, setMetrics] = useState({
    totalActions: 0,
    averageReward: 0,
    learningStatus: 'idle',
    progressRate: 0,
  });

  const [actionForm, setActionForm] = useState({
    agentName: '',
    actionType: 'restock_decision',
    confidenceScore: 0.75,
    expectedCost: 1000,
    paramsJson: '{"priority": "high"}',
  });

  const [outcomeForm, setOutcomeForm] = useState({
    actionId: '',
    success: true,
    actualCost: 950,
    actualTimeHours: 12,
    satisfaction: 4.5,
    businessImpact: 6.0,
  });

  const fetchRLData = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      const [rankingsRes, analyticsRes] = await Promise.allSettled([
        rlAPI.getAgentRankings(),
        rlAPI.getAnalytics(),
      ]);

      let nextRankings = [];
      if (rankingsRes.status === 'fulfilled') {
        const rawRankings =
          rankingsRes.value?.data?.data?.rankings ||
          rankingsRes.value?.data?.rankings ||
          (Array.isArray(rankingsRes.value?.data) ? rankingsRes.value.data : []);
        nextRankings = (Array.isArray(rawRankings) ? rawRankings : []).map((agent, index) => ({
          rank: index + 1,
          agentName: agent.agent_name || agent.name || 'Unnamed Agent',
          avgReward: parseFloat(agent.avg_reward || agent.average_reward || 0) || 0,
          totalActions: Number(agent.total_actions || 0),
          trend: parseFloat(agent.trend || 0) || 0,
        }));
        setAgentRankings(nextRankings);
        if (nextRankings.length > 0) {
          setSelectedAgentName((prev) => prev || nextRankings[0].agentName);
        }
      }

      if (analyticsRes.status === 'fulfilled') {
        const analytics = analyticsRes.value?.data?.data || analyticsRes.value?.data || {};
        setMetrics({
          totalActions: Number(analytics.totalActions ?? analytics.total_actions ?? 0),
          averageReward:
            parseFloat(
              analytics.averageReward ?? analytics.average_reward ?? analytics.avg_reward ?? 0
            ) || 0,
          learningStatus:
            analytics.learningStatus ||
            analytics.learning_status ||
            analytics.status ||
            (nextRankings.length > 0 ? 'active' : 'idle'),
          progressRate:
            parseFloat(analytics.learningProgress ?? analytics.progress_rate ?? 0) || 0,
        });

        const rawHistory =
          analytics.reward_history || analytics.recentActions || analytics.performanceTrend;
        if (Array.isArray(rawHistory) && rawHistory.length > 0) {
          setRewardHistory(
            rawHistory.map((item, index) => ({
              action: `#${index + 1}`,
              reward: parseFloat(item.reward ?? item.score ?? item) || 0,
            }))
          );
        } else {
          setRewardHistory([]);
        }
      } else {
        const totalActions = nextRankings.reduce((sum, a) => sum + a.totalActions, 0);
        const avgReward =
          nextRankings.length > 0
            ? nextRankings.reduce((sum, a) => sum + a.avgReward, 0) / nextRankings.length
            : 0;
        setMetrics({
          totalActions,
          averageReward: Math.round(avgReward * 10) / 10,
          learningStatus: totalActions > 0 ? 'active' : 'idle',
          progressRate: 0,
        });
        setRewardHistory([]);
      }

      if (isManual) {
        toast.success('RL metrics refreshed');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to load RL data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchRLData(false);
  }, [fetchRLData]);

  const selectedAgentStats = useMemo(() => {
    if (!agentRankings.length) return null;
    return (
      agentRankings.find((a) => a.agentName === selectedAgentName) || agentRankings[0]
    );
  }, [agentRankings, selectedAgentName]);

  const handleRunRLWorkflow = async () => {
    try {
      setRunningWorkflow(true);
      await rlAPI.runRLWorkflow({});
      toast.success('RL learning cycle triggered');
      await fetchRLData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to run RL workflow');
    } finally {
      setRunningWorkflow(false);
    }
  };

  const handleRecordAction = async (e) => {
    e.preventDefault();
    if (!actionForm.agentName.trim()) {
      toast.error('Please enter an agent name');
      return;
    }

    let parsedParams = {};
    try {
      parsedParams = actionForm.paramsJson.trim() ? JSON.parse(actionForm.paramsJson) : {};
    } catch {
      toast.error('Parameters must be valid JSON');
      return;
    }

    try {
      setSubmittingAction(true);
      const res = await rlAPI.recordAction({
        agent_name: actionForm.agentName.trim(),
        action_type: actionForm.actionType,
        confidence_score: Number(actionForm.confidenceScore) || 0.7,
        expected_cost: Number(actionForm.expectedCost) || 0,
        parameters: parsedParams,
      });
      const createdId = res.data?.data?.id || res.data?.action_id || '';
      if (createdId) {
        setOutcomeForm((prev) => ({ ...prev, actionId: createdId }));
      }
      toast.success('RL action recorded');
      await fetchRLData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record RL action');
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleRecordOutcome = async (e) => {
    e.preventDefault();
    const targetId = outcomeForm.actionId.trim() || 'latest';
    try {
      setSubmittingOutcome(true);
      await rlAPI.recordOutcome(targetId, {
        success: outcomeForm.success,
        actual_cost: Number(outcomeForm.actualCost) || 0,
        actual_time_hours: Number(outcomeForm.actualTimeHours) || 0,
        customer_satisfaction: Number(outcomeForm.satisfaction) || 0,
        business_impact: Number(outcomeForm.businessImpact) || 0,
      });
      toast.success('Action outcome recorded and reward updated');
      await fetchRLData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record action outcome');
    } finally {
      setSubmittingOutcome(false);
    }
  };

  const handleSaveLearningData = async () => {
    try {
      setSavingData(true);
      await rlAPI.saveLearningData();
      toast.success('RL learning state checkpointed');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save learning state');
    } finally {
      setSavingData(false);
    }
  };

  const handleResetLearningData = async () => {
    try {
      setResettingData(true);
      await rlAPI.resetLearningData();
      toast.success('RL metrics reset for this workspace');
      await fetchRLData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reset learning state');
    } finally {
      setResettingData(false);
    }
  };

  const tabs = [
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'performance', label: 'Agent Performance', icon: Award },
    { id: 'control', label: 'Learning Control', icon: SlidersHorizontal },
    { id: 'insights', label: 'Insights & Health', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              RL Learning System
            </h1>
            <Badge
              variant={metrics.learningStatus === 'active' ? 'success' : 'secondary'}
              className="text-[11px] font-semibold capitalize"
            >
              {metrics.learningStatus}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Reinforcement learning reward loops, agent rankings, and continuous policy optimization.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchRLData(true)}
            disabled={refreshing}
            className="gap-2"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={handleRunRLWorkflow}
            disabled={runningWorkflow}
            className="gap-2"
          >
            <Play className="h-4 w-4" />
            {runningWorkflow ? 'Running...' : 'Run RL Workflow'}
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
      {loading && agentRankings.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="h-28 rounded-xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <MetricCard
            title="Total Actions"
            value={metrics.totalActions.toLocaleString()}
            icon={Zap}
            variant="primary"
          />
          <MetricCard
            title="Average Reward"
            value={metrics.averageReward.toFixed(1)}
            icon={TrendingUp}
            variant="success"
          />
          <MetricCard
            title="Learning Status"
            value={metrics.learningStatus.toUpperCase()}
            icon={GraduationCap}
            variant="accent"
          />
          <MetricCard
            title="Progress Rate"
            value={`${metrics.progressRate}%`}
            icon={Target}
            variant="secondary"
          />
        </div>
      )}

      {/* Analytics Tab */}
      {activeTab === 'analytics' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-semibold">Learning Progress</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              {rewardHistory.length === 0 ? (
                <div className="h-[300px] flex flex-col items-center justify-center text-center px-6">
                  <div className="w-12 h-12 rounded-2xl bg-muted/60 border border-border/60 flex items-center justify-center mb-3 text-muted-foreground">
                    <BarChart3 className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-medium text-foreground">No reward history yet</p>
                  <p className="text-xs text-muted-foreground mt-1 max-w-xs">
                    Run an RL workflow or record an agent action outcome to plot reward progression.
                  </p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={rewardHistory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="action" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                    <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'hsl(var(--card))',
                        border: '1px solid hsl(var(--border))',
                        borderRadius: '0.5rem',
                      }}
                    />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="reward"
                      name="Reward Score"
                      stroke="#3b82f6"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-semibold">Agent Performance Rankings</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {agentRankings.length === 0 ? (
                <div className="h-[330px] flex flex-col items-center justify-center text-center px-6">
                  <div className="w-12 h-12 rounded-2xl bg-muted/60 border border-border/60 flex items-center justify-center mb-3 text-muted-foreground">
                    <Award className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-medium text-foreground">No agent rankings yet</p>
                  <p className="text-xs text-muted-foreground mt-1 max-w-xs">
                    Agents will appear ranked here after recording action outcomes.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Rank</TableHead>
                        <TableHead>Agent</TableHead>
                        <TableHead>Avg Reward</TableHead>
                        <TableHead>Actions</TableHead>
                        <TableHead>Trend</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {agentRankings.map((agent) => (
                        <TableRow key={agent.rank}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              {agent.rank <= 3 && <Award className="h-4 w-4 text-amber-500" />}
                              <span className="font-bold text-foreground">#{agent.rank}</span>
                            </div>
                          </TableCell>
                          <TableCell className="font-medium text-foreground">
                            {agent.agentName}
                          </TableCell>
                          <TableCell>{agent.avgReward.toFixed(1)}</TableCell>
                          <TableCell>{agent.totalActions}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1">
                              {agent.trend >= 0 ? (
                                <TrendingUp className="h-4 w-4 text-emerald-500" />
                              ) : (
                                <TrendingDown className="h-4 w-4 text-rose-500" />
                              )}
                              <span
                                className={
                                  agent.trend >= 0 ? 'text-emerald-500' : 'text-rose-500'
                                }
                              >
                                {agent.trend >= 0 ? '+' : ''}
                                {agent.trend.toFixed(1)}%
                              </span>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Performance Tab */}
      {activeTab === 'performance' && (
        <Card>
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-semibold">Individual Agent Performance</CardTitle>
          </CardHeader>
          <CardContent className="pt-5 space-y-5">
            {agentRankings.length === 0 ? (
              <div className="py-10 flex flex-col items-center justify-center text-center">
                <Award className="h-9 w-9 text-muted-foreground mb-2 opacity-60" />
                <p className="text-sm font-medium text-foreground">No RL agent history recorded</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-md">
                  Trigger the RL workflow or record an agent action in Learning Control to view real performance breakdown.
                </p>
              </div>
            ) : (
              <>
                <div className="max-w-sm">
                  <label className="block text-sm font-medium mb-2 text-foreground">
                    Select Agent
                  </label>
                  <div className="relative">
                    <select
                      value={selectedAgentStats?.agentName || ''}
                      onChange={(e) => setSelectedAgentName(e.target.value)}
                      className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      {agentRankings.map((agent) => (
                        <option key={agent.agentName} value={agent.agentName}>
                          {agent.agentName}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {selectedAgentStats && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 rounded-xl border border-border/80 bg-muted/30">
                      <span className="text-xs text-muted-foreground">Total Actions</span>
                      <p className="text-2xl font-bold text-foreground mt-1">
                        {selectedAgentStats.totalActions.toLocaleString()}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-border/80 bg-muted/30">
                      <span className="text-xs text-muted-foreground">Average Reward</span>
                      <p className="text-2xl font-bold text-foreground mt-1">
                        {selectedAgentStats.avgReward.toFixed(1)}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-border/80 bg-muted/30">
                      <span className="text-xs text-muted-foreground">Improvement Trend</span>
                      <p
                        className={cn(
                          'text-2xl font-bold mt-1',
                          selectedAgentStats.trend >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        )}
                      >
                        {selectedAgentStats.trend >= 0 ? '+' : ''}
                        {selectedAgentStats.trend.toFixed(1)}%
                      </p>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Control Tab */}
      {activeTab === 'control' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-semibold">Record Manual Action</CardTitle>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={handleRecordAction} className="space-y-4">
                <Input
                  label="Agent Name *"
                  placeholder="e.g., restock_agent"
                  value={actionForm.agentName}
                  onChange={(e) => setActionForm({ ...actionForm, agentName: e.target.value })}
                  required
                />
                <div>
                  <label className="block text-sm font-medium mb-2 text-foreground">
                    Action Type
                  </label>
                  <div className="relative">
                    <select
                      value={actionForm.actionType}
                      onChange={(e) => setActionForm({ ...actionForm, actionType: e.target.value })}
                      className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      <option value="restock_decision">Restock Decision</option>
                      <option value="procurement_order">Procurement Order</option>
                      <option value="delivery_routing">Delivery Routing</option>
                      <option value="inventory_allocation">Inventory Allocation</option>
                      <option value="supplier_selection">Supplier Selection</option>
                    </select>
                    <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    label="Confidence Score"
                    type="number"
                    step="0.01"
                    min={0}
                    max={1}
                    value={actionForm.confidenceScore}
                    onChange={(e) =>
                      setActionForm({ ...actionForm, confidenceScore: e.target.value })
                    }
                  />
                  <Input
                    label="Expected Cost (INR)"
                    type="number"
                    value={actionForm.expectedCost}
                    onChange={(e) => setActionForm({ ...actionForm, expectedCost: e.target.value })}
                  />
                </div>
                <Input
                  label="Parameters (JSON)"
                  placeholder='{"priority": "high"}'
                  value={actionForm.paramsJson}
                  onChange={(e) => setActionForm({ ...actionForm, paramsJson: e.target.value })}
                />
                <Button type="submit" disabled={submittingAction} className="w-full">
                  {submittingAction ? 'Recording...' : 'Record Action'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-semibold">Record Action Outcome</CardTitle>
            </CardHeader>
            <CardContent className="pt-5">
              <form onSubmit={handleRecordOutcome} className="space-y-4">
                <Input
                  label="Action ID (Optional)"
                  placeholder="Leave empty for latest action"
                  value={outcomeForm.actionId}
                  onChange={(e) => setOutcomeForm({ ...outcomeForm, actionId: e.target.value })}
                />
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={outcomeForm.success}
                    onChange={(e) =>
                      setOutcomeForm({ ...outcomeForm, success: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  <span className="text-sm font-medium text-foreground">Action Successful</span>
                </label>
                <div className="grid grid-cols-2 gap-4">
                  <Input
                    label="Actual Cost (INR)"
                    type="number"
                    value={outcomeForm.actualCost}
                    onChange={(e) => setOutcomeForm({ ...outcomeForm, actualCost: e.target.value })}
                  />
                  <Input
                    label="Actual Time (hours)"
                    type="number"
                    value={outcomeForm.actualTimeHours}
                    onChange={(e) =>
                      setOutcomeForm({ ...outcomeForm, actualTimeHours: e.target.value })
                    }
                  />
                  <Input
                    label="Satisfaction (0 - 5)"
                    type="number"
                    step="0.1"
                    min={0}
                    max={5}
                    value={outcomeForm.satisfaction}
                    onChange={(e) =>
                      setOutcomeForm({ ...outcomeForm, satisfaction: e.target.value })
                    }
                  />
                  <Input
                    label="Business Impact"
                    type="number"
                    step="0.1"
                    value={outcomeForm.businessImpact}
                    onChange={(e) =>
                      setOutcomeForm({ ...outcomeForm, businessImpact: e.target.value })
                    }
                  />
                </div>
                <Button type="submit" disabled={submittingOutcome} className="w-full">
                  {submittingOutcome ? 'Submitting...' : 'Record Outcome'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Insights & Health Tab */}
      {activeTab === 'insights' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-semibold">System Health Summary</CardTitle>
            </CardHeader>
            <CardContent className="pt-5 space-y-3">
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-muted/40 border border-border/60">
                <span className="text-sm font-medium text-foreground">Actions Recorded</span>
                <Badge variant="success">{metrics.totalActions.toLocaleString()}</Badge>
              </div>
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-muted/40 border border-border/60">
                <span className="text-sm font-medium text-foreground">Average Reward Score</span>
                <Badge variant="primary">{metrics.averageReward.toFixed(1)}</Badge>
              </div>
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-muted/40 border border-border/60">
                <span className="text-sm font-medium text-foreground">Agents Tracked</span>
                <Badge variant="accent">{agentRankings.length}</Badge>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-semibold">Live Recommendations</CardTitle>
            </CardHeader>
            <CardContent className="pt-5 space-y-3 text-sm text-muted-foreground">
              {metrics.totalActions === 0 ? (
                <div className="p-4 rounded-xl bg-muted/40 border border-border/60">
                  Run your first RL workflow or record action outcomes to generate calibration insights.
                </div>
              ) : (
                <>
                  <div className="p-3.5 rounded-xl bg-muted/40 border border-border/60">
                    • Review actions with negative reward trends before increasing auto-execution thresholds.
                  </div>
                  <div className="p-3.5 rounded-xl bg-muted/40 border border-border/60">
                    • Checkpoint policy state after batch simulations to preserve updated weights.
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-base font-semibold">Policy Checkpoint Management</CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Persist or clear reinforcement learning weights for this tenant.
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSaveLearningData}
                  disabled={savingData}
                  className="gap-2"
                >
                  <Save className="h-4 w-4" />
                  {savingData ? 'Saving...' : 'Save Checkpoint'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetLearningData}
                  disabled={resettingData}
                  className="gap-2 text-rose-500 hover:text-rose-600"
                >
                  <RefreshCw className={cn('h-4 w-4', resettingData && 'animate-spin')} />
                  {resettingData ? 'Resetting...' : 'Reset Learning Data'}
                </Button>
              </div>
            </CardHeader>
          </Card>
        </div>
      )}
    </div>
  );
};

export default Learning;
