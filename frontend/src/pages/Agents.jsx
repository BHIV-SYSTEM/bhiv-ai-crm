import React, { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  Bot,
  Play,
  Pause,
  RefreshCw,
  Settings,
  Activity,
  TrendingUp,
  Zap,
  CheckCircle,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import Card, { CardHeader, CardTitle, CardContent } from '@/components/common/ui/Card';
import MetricCard from '@/components/common/charts/MetricCard';
import Button from '@/components/common/ui/Button';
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
import { agentAPI } from '@/services/api/agentAPI';
import { logisticsAPI } from '@/services/api/logisticsAPI';
import { formatRelativeTime } from '@/utils/dateUtils';
import { cn } from '@/utils/helpers';

export const Agents = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [workingAgentId, setWorkingAgentId] = useState(null);
  const [agents, setAgents] = useState([]);
  const [agentLogs, setAgentLogs] = useState([]);
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [showGlobalSettingsModal, setShowGlobalSettingsModal] = useState(false);

  const [metrics, setMetrics] = useState({
    totalAgents: 0,
    activeAgents: 0,
    pausedAgents: 0,
    totalActions: 0,
    successRate: 0,
  });

  const fetchAgentData = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      const [agentsRes, logsRes, altLogsRes] = await Promise.allSettled([
        agentAPI.getAgents(),
        logisticsAPI.getAgentLogs({ limit: 100 }),
        agentAPI.getAgentLogs({ limit: 100 }),
      ]);

      if (agentsRes.status === 'fulfilled') {
        const rawAgents =
          agentsRes.value?.data?.data?.agents ||
          agentsRes.value?.data?.agents ||
          agentsRes.value?.data ||
          [];
        const list = Array.isArray(rawAgents) ? rawAgents : [];

        const normalized = list.map((agent, idx) => ({
          id: agent.id || agent.agent_id || `agent-${idx}`,
          name: agent.name || agent.agent_name || 'AI Agent',
          type: agent.type || agent.agent_type || 'general',
          status: agent.status || 'active',
          description: agent.description || agent.purpose || 'Autonomous workflow worker.',
          lastRun: agent.last_run ? new Date(agent.last_run) : null,
          actionsToday: Number(agent.actions_today || agent.actions_count || 0),
          successRate: parseFloat(agent.success_rate || 0) || 0,
          avgExecutionTime: agent.avg_execution_time || '—',
        }));

        setAgents(normalized);

        const activeCount = normalized.filter((a) => a.status === 'active').length;
        const pausedCount = normalized.filter((a) => a.status === 'paused').length;
        const totalActions = normalized.reduce((sum, a) => sum + a.actionsToday, 0);
        const avgSuccess =
          normalized.length > 0
            ? normalized.reduce((sum, a) => sum + a.successRate, 0) / normalized.length
            : 0;

        setMetrics({
          totalAgents: normalized.length,
          activeAgents: activeCount,
          pausedAgents: pausedCount,
          totalActions,
          successRate: Math.round(avgSuccess * 10) / 10,
        });
      }

      const logSource =
        logsRes.status === 'fulfilled'
          ? logsRes.value
          : altLogsRes.status === 'fulfilled'
            ? altLogsRes.value
            : null;

      if (logSource) {
        const rawLogs =
          logSource.data?.data?.logs ||
          logSource.data?.logs ||
          (Array.isArray(logSource.data) ? logSource.data : []);
        setAgentLogs(
          (Array.isArray(rawLogs) ? rawLogs : []).map((log, idx) => ({
            id: log.id || log.log_id || log._id || `log-${idx}`,
            agent: log.agent || log.agent_name || 'System Agent',
            action: log.action || log.message || 'Action executed',
            status: log.status || 'success',
            timestamp: log.timestamp ? new Date(log.timestamp) : new Date(),
          }))
        );
      }

      if (isManual) {
        toast.success('Agent telemetry synced');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to load AI agents');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAgentData(false);
  }, [fetchAgentData]);

  const handleRunAgent = async (agentId) => {
    try {
      setWorkingAgentId(agentId);
      await agentAPI.triggerAgent(agentId, {});
      toast.success('Agent execution triggered');
      await fetchAgentData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to trigger agent');
    } finally {
      setWorkingAgentId(null);
    }
  };

  const handlePauseAgent = async (agentId) => {
    try {
      setWorkingAgentId(agentId);
      await agentAPI.pauseAgent(agentId);
      toast.success('Agent paused');
      await fetchAgentData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to pause agent');
    } finally {
      setWorkingAgentId(null);
    }
  };

  const handleResumeAgent = async (agentId) => {
    try {
      setWorkingAgentId(agentId);
      await agentAPI.resumeAgent(agentId);
      toast.success('Agent resumed');
      await fetchAgentData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to resume agent');
    } finally {
      setWorkingAgentId(null);
    }
  };

  const getStatusVariant = (status) => {
    const s = String(status || '').toLowerCase();
    if (s === 'active') return 'success';
    if (s === 'paused') return 'warning';
    if (s === 'error') return 'destructive';
    return 'secondary';
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              AI Agents Control
            </h1>
            <Badge variant="primary" className="text-[11px] font-semibold">
              {metrics.activeAgents} Active
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Monitor autonomous logistics workers, trigger runs, and inspect execution activity.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchAgentData(true)}
            disabled={refreshing}
            className="gap-2"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => setShowGlobalSettingsModal(true)}
            className="gap-2"
          >
            <Settings className="h-4 w-4" />
            Agent Policy
          </Button>
        </div>
      </div>

      {/* KPI Metrics */}
      {loading && agents.length === 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((idx) => (
            <div key={idx} className="h-28 rounded-xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <MetricCard
              title="Total Agents"
              value={metrics.totalAgents.toLocaleString()}
              icon={Bot}
              variant="primary"
            />
            <MetricCard
              title="Active Agents"
              value={metrics.activeAgents.toLocaleString()}
              icon={Zap}
              variant="success"
            />
            <MetricCard
              title="Paused Agents"
              value={metrics.pausedAgents.toLocaleString()}
              icon={Pause}
              variant="accent"
            />
            <MetricCard
              title="Actions Today"
              value={metrics.totalActions.toLocaleString()}
              icon={Activity}
              variant="purple"
            />
            <MetricCard
              title="Success Rate"
              value={`${metrics.successRate}%`}
              icon={TrendingUp}
              variant="secondary"
            />
          </div>

          {/* Agent Cards */}
          {agents.length === 0 ? (
            <Card>
              <CardContent className="py-12 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-3">
                  <Bot className="h-6 w-6" />
                </div>
                <p className="text-sm font-medium text-foreground">No AI agents registered yet</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-md">
                  Configured automation workers for restock, dispatch, and monitoring appear here.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {agents.map((agent) => {
                const isBusy = workingAgentId === agent.id;
                return (
                  <Card
                    key={agent.id}
                    className="border-border/80 hover:border-primary/40 transition-colors flex flex-col justify-between"
                  >
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 text-primary">
                            <Bot className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <CardTitle className="text-base font-semibold truncate">
                              {agent.name}
                            </CardTitle>
                            <p className="text-xs font-mono text-muted-foreground truncate">
                              {agent.id}
                            </p>
                          </div>
                        </div>
                        <Badge variant={getStatusVariant(agent.status)} className="capitalize">
                          {agent.status}
                        </Badge>
                      </div>
                    </CardHeader>

                    <CardContent className="space-y-4">
                      <p className="text-xs text-muted-foreground line-clamp-2 min-h-[2rem]">
                        {agent.description}
                      </p>

                      <div className="space-y-2 p-3 rounded-xl bg-muted/30 border border-border/60 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Last Run</span>
                          <span className="font-medium text-foreground">
                            {agent.lastRun ? formatRelativeTime(agent.lastRun) : 'Never'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Actions Today</span>
                          <span className="font-medium text-foreground">{agent.actionsToday}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Success Rate</span>
                          <span className="font-medium text-foreground">{agent.successRate}%</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground">Avg Execution</span>
                          <span className="font-medium text-foreground">
                            {agent.avgExecutionTime}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        {agent.status === 'active' ? (
                          <>
                            <Button
                              size="sm"
                              className="flex-1 gap-1.5"
                              onClick={() => handleRunAgent(agent.id)}
                              disabled={isBusy}
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                              Run Now
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handlePauseAgent(agent.id)}
                              disabled={isBusy}
                              aria-label={`Pause ${agent.name}`}
                            >
                              <Pause className="h-4 w-4" />
                            </Button>
                          </>
                        ) : (
                          <Button
                            size="sm"
                            className="flex-1 gap-1.5"
                            onClick={() => handleResumeAgent(agent.id)}
                            disabled={isBusy}
                          >
                            <Play className="h-3.5 w-3.5" />
                            Resume
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedAgent(agent)}
                          aria-label={`Inspect ${agent.name}`}
                        >
                          <Settings className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Agent Activity Log */}
          <Card>
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-base font-semibold">Recent Agent Activity</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {agentLogs.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center text-center px-6">
                  <Activity className="h-8 w-8 text-muted-foreground mb-2 opacity-60" />
                  <p className="text-sm font-medium text-foreground">No recent agent executions</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Trigger an agent run above to capture telemetry and action logs.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Agent</TableHead>
                        <TableHead>Action</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Timestamp</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {agentLogs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="font-medium text-foreground">{log.agent}</TableCell>
                          <TableCell className="text-muted-foreground">{log.action}</TableCell>
                          <TableCell>
                            <Badge variant={log.status === 'success' ? 'success' : 'warning'}>
                              {log.status === 'success' ? (
                                <CheckCircle className="h-3 w-3 mr-1" />
                              ) : (
                                <AlertCircle className="h-3 w-3 mr-1" />
                              )}
                              {log.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatRelativeTime(log.timestamp)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Agent Inspection Modal */}
      <Modal
        isOpen={Boolean(selectedAgent)}
        onClose={() => setSelectedAgent(null)}
        title={selectedAgent?.name || 'Agent Profile'}
        description={selectedAgent ? `Worker ID: ${selectedAgent.id}` : ''}
        size="default"
      >
        {selectedAgent && (
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">{selectedAgent.description}</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60">
                <span className="text-xs text-muted-foreground">Type</span>
                <p className="font-semibold text-foreground capitalize mt-0.5">
                  {selectedAgent.type}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60">
                <span className="text-xs text-muted-foreground">Status</span>
                <div className="mt-1">
                  <Badge variant={getStatusVariant(selectedAgent.status)} className="capitalize">
                    {selectedAgent.status}
                  </Badge>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60">
                <span className="text-xs text-muted-foreground">Actions Today</span>
                <p className="font-semibold text-foreground mt-0.5">
                  {selectedAgent.actionsToday}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60">
                <span className="text-xs text-muted-foreground">Success Rate</span>
                <p className="font-semibold text-foreground mt-0.5">
                  {selectedAgent.successRate}%
                </p>
              </div>
            </div>
            <div className="flex justify-end pt-3 border-t border-border">
              <Button variant="outline" onClick={() => setSelectedAgent(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Global Agent Policy Modal */}
      <Modal
        isOpen={showGlobalSettingsModal}
        onClose={() => setShowGlobalSettingsModal(false)}
        title="Global Agent Policy"
        description="Orchestration safeguards for autonomous workspace agents."
        size="default"
      >
        <div className="space-y-4 text-sm">
          <div className="p-3.5 rounded-xl bg-muted/30 border border-border/60 flex items-center justify-between">
            <div>
              <p className="font-medium text-foreground">Tenant Isolation Enforcement</p>
              <p className="text-xs text-muted-foreground">
                Agents only read and act on the active company workspace.
              </p>
            </div>
            <Badge variant="success">Enforced</Badge>
          </div>
          <div className="p-3.5 rounded-xl bg-muted/30 border border-border/60 flex items-center justify-between">
            <div>
              <p className="font-medium text-foreground">Execution Telemetry</p>
              <p className="text-xs text-muted-foreground">
                Audit logs record every run status and execution latency.
              </p>
            </div>
            <Badge variant="primary">Active</Badge>
          </div>
          <div className="flex justify-end pt-3 border-t border-border">
            <Button onClick={() => setShowGlobalSettingsModal(false)}>Done</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Agents;
