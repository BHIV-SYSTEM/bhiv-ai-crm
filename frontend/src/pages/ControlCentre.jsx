import { useState, useEffect, useCallback } from 'react';
import {
  Gauge,
  Building2,
  Users,
  Layers,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Play,
  Square,
  Plus,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Package,
  IndianRupee,
  ArrowUpRight,
  Send,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Card, { CardHeader, CardTitle, CardContent } from '../components/common/ui/Card';
import Button from '../components/common/ui/Button';
import Input from '../components/common/forms/Input';
import Badge from '../components/common/ui/Badge';
import { Modal, ModalFooter } from '../components/common/ui/Modal';
import { LoadingSpinner } from '../components/common/ui/Spinner';
import { controlCentreAPI } from '../services/api/controlCentreAPI';
import { useAuth } from '../context/MongoAuthContext';
import { formatINR } from '../utils/storeTransactionHelper';

const LEVEL_BADGE_META = {
  LEVEL_A: { label: 'Level A · President / Owner', variant: 'info', accent: 'from-indigo-600/15 via-card to-violet-600/5 border-indigo-500/30' },
  LEVEL_B: { label: 'Level B · CXO / Admin', variant: 'destructive', accent: 'from-rose-600/15 via-card to-indigo-600/5 border-rose-500/30' },
  LEVEL_C: { label: 'Level C · Dept Manager', variant: 'info', accent: 'from-cyan-600/15 via-card to-blue-600/5 border-cyan-500/30' },
  LEVEL_D: { label: 'Level D · Team Lead', variant: 'accent', accent: 'from-teal-600/15 via-card to-emerald-600/5 border-teal-500/30' },
  LEVEL_E: { label: 'Level E · Employee Workspace', variant: 'success', accent: 'from-emerald-600/15 via-card to-teal-600/5 border-emerald-500/30' },
};

const PRIORITY_VARIANT = {
  LOW: 'secondary',
  MEDIUM: 'info',
  HIGH: 'warning',
  CRITICAL: 'destructive',
};

const TASK_STATUS_VARIANT = {
  PENDING: 'secondary',
  IN_PROGRESS: 'info',
  SUBMITTED: 'warning',
  BLOCKED: 'destructive',
  ESCALATED: 'destructive',
  APPROVED: 'success',
  COMPLETED: 'success',
};

export const ControlCentre = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedLevel, setSelectedLevel] = useState('');
  const [data, setData] = useState(null);
  const [activeSection, setActiveSection] = useState('tasks');

  // Task creation modal
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    assignedTo: '',
    priority: 'MEDIUM',
    dueDate: '',
    dependencies: '',
  });

  // Submit / Blocker modal
  const [actionTask, setActionTask] = useState(null);
  const [actionType, setActionType] = useState('SUBMITTED');
  const [actionNote, setActionNote] = useState('');
  const [actionEvidenceRef, setActionEvidenceRef] = useState('');

  // Work session state (Employee workspace)
  const [workMode, setWorkMode] = useState('OFFICE');
  const [sessionNotes, setSessionNotes] = useState('');

  const loadOverview = useCallback(async (levelOverride = selectedLevel, silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await controlCentreAPI.getOverview(
        levelOverride ? { level: levelOverride } : {}
      );
      const payload = res?.data?.data || null;
      setData(payload);
      if (payload && !levelOverride) {
        setSelectedLevel(payload.level);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load Control Centre');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [selectedLevel]);

  useEffect(() => {
    loadOverview(selectedLevel);
  }, [loadOverview, selectedLevel]);

  const handleCreateTask = async (e) => {
    e.preventDefault();
    if (!taskForm.title.trim() || !taskForm.assignedTo) {
      toast.error('Provide task title and assignee.');
      return;
    }
    try {
      setSaving(true);
      await controlCentreAPI.createTask({
        title: taskForm.title.trim(),
        description: taskForm.description.trim(),
        assignedTo: taskForm.assignedTo,
        priority: taskForm.priority,
        dueDate: taskForm.dueDate || null,
        dependencies: taskForm.dependencies
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      toast.success('Task allocated successfully');
      setShowCreateTaskModal(false);
      setTaskForm({ title: '', description: '', assignedTo: '', priority: 'MEDIUM', dueDate: '', dependencies: '' });
      await loadOverview(selectedLevel, true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to allocate task');
    } finally {
      setSaving(false);
    }
  };

  const handleTaskStatusUpdate = async (taskId, status, extra = {}) => {
    try {
      setSaving(true);
      await controlCentreAPI.updateTask(taskId, { status, ...extra });
      toast.success(`Task marked as ${status}`);
      setActionTask(null);
      setActionNote('');
      setActionEvidenceRef('');
      await loadOverview(selectedLevel, true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update task');
    } finally {
      setSaving(false);
    }
  };

  const handleDecideRestock = async (id, decision) => {
    try {
      setSaving(true);
      await controlCentreAPI.decideRestock(id, { decision });
      toast.success(`Restock request ${decision === 'APPROVE' ? 'approved' : 'cancelled'}`);
      await loadOverview(selectedLevel, true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to process restock decision');
    } finally {
      setSaving(false);
    }
  };

  const handleDecideDealer = async (id, approve) => {
    try {
      setSaving(true);
      await controlCentreAPI.decideDealerMapping(id, { approve });
      toast.success(`Dealer mapping ${approve ? 'approved' : 'rejected'}`);
      await loadOverview(selectedLevel, true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to process dealer mapping');
    } finally {
      setSaving(false);
    }
  };

  const handleStartSession = async () => {
    try {
      setSaving(true);
      await controlCentreAPI.startWorkSession({ workMode, notes: sessionNotes.trim() });
      toast.success('Work session started');
      setSessionNotes('');
      await loadOverview(selectedLevel, true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to start work session');
    } finally {
      setSaving(false);
    }
  };

  const handleEndSession = async () => {
    try {
      setSaving(true);
      const res = await controlCentreAPI.endWorkSession({ notes: sessionNotes.trim() });
      toast.success(res?.data?.message || 'Work session ended');
      setSessionNotes('');
      await loadOverview(selectedLevel, true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to end work session');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  const level = data?.level || 'LEVEL_E';
  const meta = LEVEL_BADGE_META[level] || LEVEL_BADGE_META.LEVEL_E;
  const allowedLevels = data?.allowedLevels || [];
  const exec = data?.executiveMetrics;
  const taskStats = data?.taskStats || { total: 0, pending: 0, submitted: 0, blocked: 0, completed: 0 };
  const tasks = data?.tasks || [];
  const escalations = data?.escalations || [];
  const approvals = data?.approvals || {};
  const departmentsSummary = data?.departmentsSummary || [];
  const teams = data?.teams || [];
  const activeSessions = data?.activeSessions || [];
  const myActiveSession = data?.myActiveSession || null;
  const staffDirectory = data?.staffDirectory || [];

  const totalPendingApprovals =
    (approvals.restockRequests?.length || 0) +
    (approvals.pendingDealerMappings?.length || 0) +
    (approvals.submittedTasks?.length || 0);

  const canAllocateTasks = level !== 'LEVEL_E' && staffDirectory.length > 0;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Executive Header Banner */}
      <Card className={`bg-gradient-to-r ${meta.accent}`}>
        <CardContent className="p-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={meta.variant}>{meta.label}</Badge>
                {data?.scope?.department?.name && (
                  <Badge variant="outline" className="text-[11px]">
                    Dept: {data.scope.department.name}
                  </Badge>
                )}
                {data?.scope?.team?.name && (
                  <Badge variant="outline" className="text-[11px]">
                    Team: {data.scope.team.name}
                  </Badge>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight flex items-center gap-2.5">
                <Gauge className="h-6 w-6 text-primary shrink-0" />
                <span className="truncate">{data?.levelMeta?.title || 'Control Centre'}</span>
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground">
                {data?.levelMeta?.subtitle}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadOverview(selectedLevel, false)}
                disabled={loading}
                className="h-9 gap-1.5 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
              {canAllocateTasks && (
                <Button
                  size="sm"
                  onClick={() => {
                    setTaskForm((prev) => ({
                      ...prev,
                      assignedTo: staffDirectory[0]?._id || '',
                    }));
                    setShowCreateTaskModal(true);
                  }}
                  className="h-9 gap-1.5 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Allocate Task
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Level-Tailored KPI Strip */}
      {(level === 'LEVEL_A' || level === 'LEVEL_B') && exec ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => setActiveSection('tasks')}
            className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground">Active Revenue &amp; Orders</p>
              <p className="text-2xl font-bold font-heading mt-1.5">{formatINR(exec.totalRevenue)}</p>
              <p className="text-[11px] text-muted-foreground mt-1">{exec.totalOrders} orders · {exec.totalDealers} dealers</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center shrink-0">
              <TrendingUp className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('departments')}
            className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground">Stock Valuation</p>
              <p className="text-2xl font-bold font-heading mt-1.5">{formatINR(exec.stockValuation)}</p>
              <p className="text-[11px] text-amber-500 mt-1">{exec.lowStockCount} low/out-of-stock SKUs</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-500 flex items-center justify-center shrink-0">
              <Package className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('approvals')}
            className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground">Receivables &amp; Pipeline</p>
              <p className="text-2xl font-bold font-heading text-rose-500 mt-1.5">{formatINR(exec.totalOutstanding)}</p>
              <p className="text-[11px] text-muted-foreground mt-1">Pipeline: {formatINR(exec.openPipelineValue)}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-500 flex items-center justify-center shrink-0">
              <IndianRupee className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('approvals')}
            className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground">Approvals &amp; Escalations</p>
              <p className="text-2xl font-bold font-heading text-amber-500 mt-1.5">{totalPendingApprovals}</p>
              <p className="text-[11px] text-muted-foreground mt-1">{escalations.length} escalated / blocked</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </div>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => setActiveSection('tasks')}
            className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground">Scoped Tasks</p>
              <p className="text-2xl font-bold font-heading mt-1.5">{taskStats.total}</p>
              <p className="text-[11px] text-muted-foreground mt-1">{taskStats.pending} active / pending</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-500 flex items-center justify-center shrink-0">
              <Layers className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection(level !== 'LEVEL_E' ? 'approvals' : 'tasks')}
            className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground">Submissions Queue</p>
              <p className="text-2xl font-bold font-heading text-amber-500 mt-1.5">{taskStats.submitted}</p>
              <p className="text-[11px] text-muted-foreground mt-1">Awaiting review / sign-off</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center shrink-0">
              <Send className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('tasks')}
            className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground">Blockers &amp; Escalations</p>
              <p className="text-2xl font-bold font-heading text-rose-500 mt-1.5">{taskStats.blocked}</p>
              <p className="text-[11px] text-muted-foreground mt-1">Needs resolution</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-500 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('attendance')}
            className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground">
                {level === 'LEVEL_E' ? 'My Work Session' : 'Live Active Sessions'}
              </p>
              <p className="text-2xl font-bold font-heading text-emerald-500 mt-1.5">
                {level === 'LEVEL_E'
                  ? (myActiveSession ? 'ON DUTY' : 'OFF DUTY')
                  : activeSessions.length}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1">
                {level === 'LEVEL_E'
                  ? (myActiveSession ? `${myActiveSession.workMode} mode` : 'Ready to clock in')
                  : `${taskStats.completed} tasks completed`}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center shrink-0">
              <Clock className="h-4 w-4" />
            </div>
          </button>
        </div>
      )}

      {/* Level E: Live Attendance & Authorised Work Session Card */}
      {level === 'LEVEL_E' && (
        <Card className="border-emerald-500/25 bg-emerald-500/5">
          <CardContent className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${myActiveSession ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                <h3 className="text-sm font-bold">
                  {myActiveSession
                    ? `Active Work Session (${myActiveSession.workMode}) since ${new Date(myActiveSession.startedAt).toLocaleTimeString()}`
                    : 'Start Authorised Work Session'}
                </h3>
              </div>
              <p className="text-xs text-muted-foreground">
                Logs verified attendance &amp; active work mode for {user?.name}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!myActiveSession && (
                <select
                  value={workMode}
                  onChange={(e) => setWorkMode(e.target.value)}
                  className="h-9 px-3 rounded-lg border border-input bg-background text-xs font-semibold"
                >
                  <option value="OFFICE">Office Mode</option>
                  <option value="FIELD">Field Mode</option>
                  <option value="REMOTE">Remote Mode</option>
                </select>
              )}
              <input
                type="text"
                value={sessionNotes}
                onChange={(e) => setSessionNotes(e.target.value)}
                placeholder={myActiveSession ? 'End-of-session handover note...' : 'Session focus / shift note...'}
                className="h-9 w-56 px-3 rounded-lg border border-input bg-background text-xs"
              />
              {myActiveSession ? (
                <Button size="sm" variant="outline" onClick={handleEndSession} disabled={saving} className="gap-1.5 border-rose-500/40 text-rose-400 hover:bg-rose-500/10">
                  <Square className="h-3.5 w-3.5" />
                  Clock Out
                </Button>
              ) : (
                <Button size="sm" onClick={handleStartSession} disabled={saving} className="gap-1.5">
                  <Play className="h-3.5 w-3.5" />
                  Clock In
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Unified Dropdown Control Strip (No Pill Overflow) */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/90 bg-white dark:bg-slate-900/90 p-3 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className={`relative ${allowedLevels.length > 1 ? 'md:col-span-5' : 'md:col-span-8'}`}>
            <Layers className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={activeSection}
              onChange={(e) => setActiveSection(e.target.value)}
              className="h-10 w-full pl-8 pr-3 text-xs sm:text-sm font-semibold rounded-lg border border-input bg-background cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Select Control Centre view"
            >
              {[
                { id: 'tasks', label: `Tasks & Delivery (${tasks.length})` },
                ...(level !== 'LEVEL_E'
                  ? [{ id: 'approvals', label: `Approvals & Escalations (${totalPendingApprovals + escalations.length})` }]
                  : []),
                ...(level === 'LEVEL_A' || level === 'LEVEL_B' || level === 'LEVEL_C'
                  ? [{ id: 'departments', label: `Departments & Teams (${departmentsSummary.length})` }]
                  : []),
                { id: 'attendance', label: `Work Sessions (${activeSessions.length} live)` },
              ].map((sec) => (
                <option key={sec.id} value={sec.id}>
                  {sec.label}
                </option>
              ))}
            </select>
          </div>

          {allowedLevels.length > 1 && (
            <div className="relative md:col-span-4">
              <ShieldCheck className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={level}
                onChange={(e) => setSelectedLevel(e.target.value)}
                className="h-10 w-full pl-8 pr-3 text-xs sm:text-sm font-semibold rounded-lg border border-input bg-background cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Inspect Authorised Level"
              >
                {allowedLevels.map((lvl) => (
                  <option key={lvl.id} value={lvl.id}>
                    Inspect: {lvl.shortLabel}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={`${allowedLevels.length > 1 ? 'md:col-span-3' : 'md:col-span-4'} h-10 px-3 rounded-lg border border-border/80 bg-muted/30 flex items-center justify-between text-xs text-muted-foreground`}>
            <span>Live Sessions</span>
            <Badge variant={activeSessions.length > 0 ? 'success' : 'secondary'} className="text-[10px]">
              {activeSessions.length} active
            </Badge>
          </div>
        </div>
      </div>

      {/* SECTION: TASKS & DELIVERY */}
      {activeSection === 'tasks' && (
        <div className="space-y-3">
          {tasks.length === 0 ? (
            <Card>
              <CardContent className="p-10 text-center text-sm text-muted-foreground">
                No tasks in this Control Centre scope yet.
                {canAllocateTasks && ' Click "Allocate Task" above to assign daily work.'}
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {tasks.map((t) => (
                <Card key={t._id} className={t.status === 'BLOCKED' || t.status === 'ESCALATED' ? 'border-rose-500/40' : ''}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <Badge variant={PRIORITY_VARIANT[t.priority] || 'secondary'} className="text-[10px]">
                            {t.priority}
                          </Badge>
                          <Badge variant={TASK_STATUS_VARIANT[t.status] || 'secondary'} className="text-[10px]">
                            {t.status}
                          </Badge>
                          {t.escalatedToLevel && t.escalatedToLevel !== 'NONE' && (
                            <Badge variant="destructive" className="text-[10px]">
                              Escalated → {t.escalatedToLevel}
                            </Badge>
                          )}
                        </div>
                        <h3 className="font-semibold text-sm">{t.title}</h3>
                      </div>
                      {t.dueDate && (
                        <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                          Due {new Date(t.dueDate).toLocaleDateString()}
                        </span>
                      )}
                    </div>

                    {t.description && (
                      <p className="text-xs text-muted-foreground">{t.description}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>
                        Assignee: <strong className="text-foreground">{t.assignedTo?.name || '—'}</strong>
                        {t.teamId?.name ? ` · ${t.teamId.name}` : ''}
                      </span>
                      {t.departmentId?.name && <span>Dept: {t.departmentId.name}</span>}
                    </div>
                    {(t.traceId || t.evidenceRef) && (
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-muted-foreground">
                        {t.traceId && <span>Trace: {t.traceId}</span>}
                        {t.evidenceRef && <span className="text-emerald-400">Evidence: {t.evidenceRef}</span>}
                      </div>
                    )}

                    {t.dependencies?.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {t.dependencies.map((dep, idx) => (
                          <span key={idx} className="text-[10px] px-2 py-0.5 rounded bg-muted text-muted-foreground">
                            Dep: {dep}
                          </span>
                        ))}
                      </div>
                    )}

                    {t.blockerReason && (
                      <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
                        Blocker: {t.blockerReason}
                      </div>
                    )}
                    {t.submissionNote && (
                      <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300">
                        Submission: {t.submissionNote}
                      </div>
                    )}

                    {/* Action Bar */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/60">
                      {t.status === 'PENDING' && (
                        <Button size="sm" variant="outline" onClick={() => handleTaskStatusUpdate(t._id, 'IN_PROGRESS')} className="h-7 px-2.5 text-xs">
                          Start Work
                        </Button>
                      )}
                      {['PENDING', 'IN_PROGRESS', 'BLOCKED'].includes(t.status) && (
                        <Button
                          size="sm"
                          onClick={() => {
                            setActionTask(t);
                            setActionType('SUBMITTED');
                            setActionNote('');
                            setActionEvidenceRef(t.evidenceRef || '');
                          }}
                          className="h-7 px-2.5 text-xs"
                        >
                          Submit Completion
                        </Button>
                      )}
                      {['PENDING', 'IN_PROGRESS'].includes(t.status) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setActionTask(t);
                            setActionType('BLOCKED');
                            setActionNote('');
                          }}
                          className="h-7 px-2.5 text-xs border-rose-500/40 text-rose-400 hover:bg-rose-500/10"
                        >
                          Flag Blocker
                        </Button>
                      )}
                      {level !== 'LEVEL_E' && t.status === 'SUBMITTED' && (
                        <Button size="sm" onClick={() => handleTaskStatusUpdate(t._id, 'APPROVED')} className="h-7 px-2.5 text-xs">
                          Approve &amp; Close
                        </Button>
                      )}
                      {level !== 'LEVEL_E' && t.status === 'BLOCKED' && (
                        <Button size="sm" variant="outline" onClick={() => handleTaskStatusUpdate(t._id, 'ESCALATED')} className="h-7 px-2.5 text-xs">
                          <ArrowUpRight className="h-3 w-3 mr-1" />
                          Escalate Up
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION: APPROVALS & ESCALATIONS */}
      {activeSection === 'approvals' && level !== 'LEVEL_E' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pending Restock &amp; Dealer Mappings</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {(approvals.restockRequests || []).map((r) => (
                <div key={r._id} className="p-3 rounded-xl border border-border flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{r.productName} ({r.sku})</p>
                    <p className="text-muted-foreground">Requested +{r.requestedQuantity} units · Stock {r.currentStock}</p>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <Button size="sm" onClick={() => handleDecideRestock(r._id, 'APPROVE')} className="h-7 px-2.5 text-xs">Approve</Button>
                    <Button size="sm" variant="outline" onClick={() => handleDecideRestock(r._id, 'REJECT')} className="h-7 px-2.5 text-xs">Reject</Button>
                  </div>
                </div>
              ))}
              {(approvals.pendingDealerMappings || []).map((d) => (
                <div key={d._id} className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{d.shopName || d.name}</p>
                    <p className="text-muted-foreground">{d.mappingStatus} · {d.tallyShopCode || 'No code'}</p>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <Button size="sm" onClick={() => handleDecideDealer(d._id, true)} className="h-7 px-2.5 text-xs">Approve</Button>
                    <Button size="sm" variant="outline" onClick={() => handleDecideDealer(d._id, false)} className="h-7 px-2.5 text-xs">Reject</Button>
                  </div>
                </div>
              ))}
              {(approvals.restockRequests?.length || 0) === 0 && (approvals.pendingDealerMappings?.length || 0) === 0 && (
                <p className="text-xs text-muted-foreground py-6 text-center">No pending restock or dealer approvals.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Submitted Tasks &amp; Escalations</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {[...(approvals.submittedTasks || []), ...escalations].map((t) => (
                <div key={t._id} className="p-3 rounded-xl border border-border flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Badge variant={TASK_STATUS_VARIANT[t.status] || 'warning'} className="text-[10px]">{t.status}</Badge>
                      <span className="font-semibold truncate">{t.title}</span>
                    </div>
                    <p className="text-muted-foreground mt-0.5">
                      {t.assignedTo?.name} · {t.blockerReason || t.submissionNote || 'Awaiting decision'}
                    </p>
                  </div>
                  <Button size="sm" onClick={() => handleTaskStatusUpdate(t._id, 'APPROVED')} className="h-7 px-2.5 text-xs shrink-0">
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                    Approve
                  </Button>
                </div>
              ))}
              {(approvals.submittedTasks?.length || 0) === 0 && escalations.length === 0 && (
                <p className="text-xs text-muted-foreground py-6 text-center">No pending task reviews or escalations.</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* SECTION: DEPARTMENTS & TEAMS */}
      {activeSection === 'departments' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {departmentsSummary.map((d) => (
            <Card key={d._id}>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-base flex items-center gap-1.5">
                      <Building2 className="h-4 w-4 text-blue-500" />
                      {d.name}
                    </h3>
                    <p className="text-xs text-muted-foreground">{d.code} · {d.teamsCount || 0} teams</p>
                  </div>
                  {d.moduleKey && <Badge variant="info">{d.moduleKey.toUpperCase()}</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">
                  Manager: <strong className="text-foreground">{d.managerId?.name || 'Unassigned'}</strong>
                </p>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Task Completion</span>
                    <span className="font-semibold">{d.taskStats?.completionRate || 0}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full"
                      style={{ width: `${d.taskStats?.completionRate || 0}%` }}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-border/60 text-xs text-muted-foreground">
                  <span>Budget: {formatINR(d.budgetLimit || 0)}</span>
                  <span className={d.taskStats?.blocked > 0 ? 'text-rose-500 font-semibold' : ''}>
                    {d.taskStats?.blocked || 0} blocked
                  </span>
                </div>
              </CardContent>
            </Card>
          ))}
          {teams.length > 0 && departmentsSummary.length === 0 && teams.map((tm) => (
            <Card key={tm._id}>
              <CardContent className="p-4 space-y-1.5">
                <p className="font-semibold">{tm.name} ({tm.code})</p>
                <p className="text-xs text-muted-foreground">Lead: {tm.leadUserId?.name || '—'}</p>
                <p className="text-xs text-muted-foreground">Members: {(tm.memberIds || []).length}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* SECTION: WORK SESSIONS & ATTENDANCE */}
      {activeSection === 'attendance' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-500" />
              Active Work Sessions &amp; Attendance ({activeSessions.length} active)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {activeSessions.map((s) => (
              <div key={s._id} className="p-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold">{s.userId?.name || user?.name}</p>
                  <p className="text-muted-foreground">{s.userId?.role} · Started {new Date(s.startedAt).toLocaleTimeString()}</p>
                </div>
                <Badge variant="success">{s.workMode}</Badge>
              </div>
            ))}
            {activeSessions.length === 0 && (
              <p className="text-xs text-muted-foreground py-6 text-center">No active work sessions right now.</p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Allocate Task Modal — Spacious 2-Column Executive Modal */}
      <Modal
        isOpen={showCreateTaskModal}
        title="Allocate Work Task"
        description="Assign daily work inside your authorised department / team scope"
        size="lg"
        onClose={() => setShowCreateTaskModal(false)}
      >
        <form onSubmit={handleCreateTask} className="space-y-3">
          <Input
            label="Task Title *"
            value={taskForm.title}
            onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
            placeholder="e.g. Reconcile West Zone dealer ledger mismatches"
            required
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">Assign To *</label>
              <select
                value={taskForm.assignedTo}
                onChange={(e) => setTaskForm({ ...taskForm, assignedTo: e.target.value })}
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                required
              >
                {staffDirectory.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name} ({s.role})
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Due Date"
              type="date"
              min="2020-01-01"
              max="2099-12-31"
              className="dark:[color-scheme:dark]"
              value={taskForm.dueDate}
              onChange={(e) => {
                const raw = e.target.value;
                const parts = raw.split('-');
                if (parts[0] && parts[0].length > 4) {
                  parts[0] = parts[0].slice(0, 4);
                }
                setTaskForm({ ...taskForm, dueDate: parts.join('-') });
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">Priority</label>
              <select
                value={taskForm.priority}
                onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
            <Input
              label="Dependencies (comma-separated)"
              value={taskForm.dependencies}
              onChange={(e) => setTaskForm({ ...taskForm, dependencies: e.target.value })}
              placeholder="e.g. Tally sync, Stock audit"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5">
              Description / Acceptance Criteria
            </label>
            <textarea
              rows={2}
              value={taskForm.description}
              onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
              placeholder="Clear deliverables, verification evidence, or deadline notes..."
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
            />
          </div>

          <ModalFooter className="mt-3 pt-3">
            <Button type="button" variant="outline" onClick={() => setShowCreateTaskModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Allocating...' : 'Allocate Task'}
            </Button>
          </ModalFooter>
        </form>
      </Modal>

      {/* Submit Completion / Flag Blocker Modal */}
      {actionTask && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {actionType === 'SUBMITTED' ? 'Submit Task Completion' : 'Flag Blocker & Escalate'}
              </h3>
              <button type="button" onClick={() => setActionTask(null)} className="p-1 rounded-lg hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs font-semibold">{actionTask.title}</p>
              <Input
                label={actionType === 'SUBMITTED' ? 'Completion / Evidence Note' : 'Blocker Reason'}
                value={actionNote}
                onChange={(e) => setActionNote(e.target.value)}
                placeholder={actionType === 'SUBMITTED' ? 'Summary of work completed...' : 'Describe what is blocking delivery...'}
              />
              {actionType === 'SUBMITTED' && (
                <Input
                  label="Evidence Reference / Link (Optional)"
                  value={actionEvidenceRef}
                  onChange={(e) => setActionEvidenceRef(e.target.value)}
                  placeholder="e.g. bucket://evidence/doc-01 or PR link"
                />
              )}
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setActionTask(null)}>Cancel</Button>
                <Button
                  size="sm"
                  disabled={saving}
                  onClick={() =>
                    handleTaskStatusUpdate(
                      actionTask._id,
                      actionType,
                      actionType === 'SUBMITTED'
                        ? { submissionNote: actionNote, evidenceRef: actionEvidenceRef }
                        : { blockerReason: actionNote }
                    )
                  }
                >
                  {actionType === 'SUBMITTED' ? 'Submit for Review' : 'Flag Blocker'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ControlCentre;

