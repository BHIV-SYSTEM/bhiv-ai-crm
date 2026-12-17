import { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Building2,
  Users,
  Layers,
  Plus,
  RefreshCw,
  CheckCircle2,
  KeyRound,
  Save,
  Search,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Card, { CardHeader, CardTitle, CardContent } from '../components/common/ui/Card';
import Button from '../components/common/ui/Button';
import Input from '../components/common/forms/Input';
import Badge from '../components/common/ui/Badge';
import Alert from '../components/common/ui/Alert';
import { Modal, ModalFooter } from '../components/common/ui/Modal';
import { LoadingSpinner } from '../components/common/ui/Spinner';
import { orgAPI } from '../services/api/orgAPI';
import { useAuth } from '../context/MongoAuthContext';

const EDITABLE_ROLES = [
  'tenant_owner',
  'cxo',
  'admin',
  'dept_manager',
  'manager',
  'team_lead',
  'employee',
  'salesman',
  'field_agent',
  'seller',
  'dealer',
  'customer',
];

const ROLE_LABELS = {
  tenant_owner: 'Tenant Owner',
  cxo: 'CXO / Executive',
  admin: 'Admin',
  dept_manager: 'Dept Manager',
  manager: 'Manager',
  team_lead: 'Team Lead',
  employee: 'Employee / Agent',
  salesman: 'Salesman',
  field_agent: 'Field Agent',
  seller: 'Seller',
  dealer: 'Dealer',
  customer: 'Customer',
};

const MODULE_OPTIONS = [
  '',
  'crm',
  'sales',
  'logistics',
  'inventory',
  'bos',
  'artha',
  'sampada',
  'niyantran',
  'parikshak',
  'marketing',
  'pmc',
  'ai_agents',
];

export const OrgGovernance = () => {
  const { isAdmin, isSuperAdmin, isTenantOwner, refreshPermissions } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState('departments');

  const [departments, setDepartments] = useState([]);
  const [teams, setTeams] = useState([]);
  const [staffUsers, setStaffUsers] = useState([]);
  const [matrixData, setMatrixData] = useState(null);
  const [selectedRole, setSelectedRole] = useState('dept_manager');
  const [matrixSearch, setMatrixSearch] = useState('');
  const [matrixDraft, setMatrixDraft] = useState({});
  const [policiesDraft, setPoliciesDraft] = useState({});
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [showDelegateModal, setShowDelegateModal] = useState(false);

  const [deptForm, setDeptForm] = useState({
    name: '',
    code: '',
    moduleKey: '',
    managerId: '',
    budgetLimit: '',
    targetSummary: '',
  });

  const [teamForm, setTeamForm] = useState({
    departmentId: '',
    name: '',
    code: '',
    leadUserId: '',
    memberIds: [],
  });

  const [delegationForm, setDelegationForm] = useState({
    userId: '',
    delegatedAuthorities: '',
    capability: 'approvals',
    actions: ['view', 'approve'],
  });

  const loadAll = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [deptRes, teamRes, matrixRes] = await Promise.all([
        orgAPI.getDepartments(),
        orgAPI.getTeams(),
        orgAPI.getRbacMatrix(),
      ]);
      const dData = deptRes?.data?.data || {};
      const tData = teamRes?.data?.data || {};
      const mData = matrixRes?.data?.data || null;

      setDepartments(dData.departments || []);
      setStaffUsers(dData.staffUsers || []);
      setTeams(tData.teams || []);
      setMatrixData(mData);

      if (mData) {
        const defaults = mData.defaultRoleCapabilities || {};
        const overrides = mData.rolePermissionMatrix || {};
        const merged = {};
        for (const r of EDITABLE_ROLES) {
          merged[r] = { ...(defaults[r] || {}), ...(overrides[r] || {}) };
        }
        setMatrixDraft(merged);
        setPoliciesDraft(mData.company?.tenantPolicies || {});
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load org & RBAC data');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) {
      loadAll();
    } else {
      setLoading(false);
    }
  }, [isAdmin, loadAll]);

  const handleCreateDepartment = async (e) => {
    e.preventDefault();
    if (!deptForm.name.trim() || !deptForm.code.trim()) {
      toast.error('Department name and code are required.');
      return;
    }
    try {
      setSaving(true);
      await orgAPI.createDepartment({
        name: deptForm.name.trim(),
        code: deptForm.code.trim().toUpperCase(),
        moduleKey: deptForm.moduleKey,
        managerId: deptForm.managerId || null,
        budgetLimit: Number(deptForm.budgetLimit || 0),
        targetSummary: deptForm.targetSummary.trim(),
      });
      toast.success(`Department "${deptForm.name}" created`);
      setDeptForm({ name: '', code: '', moduleKey: '', managerId: '', budgetLimit: '', targetSummary: '' });
      setShowDeptModal(false);
      await loadAll(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create department');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateTeam = async (e) => {
    e.preventDefault();
    if (!teamForm.departmentId || !teamForm.name.trim() || !teamForm.code.trim()) {
      toast.error('Department, team name, and team code are required.');
      return;
    }
    try {
      setSaving(true);
      await orgAPI.createTeam({
        departmentId: teamForm.departmentId,
        name: teamForm.name.trim(),
        code: teamForm.code.trim().toUpperCase(),
        leadUserId: teamForm.leadUserId || null,
        memberIds: teamForm.memberIds,
      });
      toast.success(`Team "${teamForm.name}" created`);
      setTeamForm({ departmentId: '', name: '', code: '', leadUserId: '', memberIds: [] });
      setShowTeamModal(false);
      await loadAll(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create team');
    } finally {
      setSaving(false);
    }
  };

  const toggleMatrixAction = (role, capability, action) => {
    setMatrixDraft((prev) => {
      const roleCaps = prev[role] || {};
      const list = Array.isArray(roleCaps[capability]) ? roleCaps[capability] : [];
      const nextList = list.includes(action)
        ? list.filter((a) => a !== action)
        : [...list, action];
      return {
        ...prev,
        [role]: {
          ...roleCaps,
          [capability]: nextList,
        },
      };
    });
  };

  const toggleMatrixRow = (role, capability, allActions) => {
    setMatrixDraft((prev) => {
      const roleCaps = prev[role] || {};
      const current = Array.isArray(roleCaps[capability]) ? roleCaps[capability] : [];
      const nextList = current.length === allActions.length ? [] : [...allActions];
      return {
        ...prev,
        [role]: {
          ...roleCaps,
          [capability]: nextList,
        },
      };
    });
  };

  const handleSaveMatrix = async () => {
    try {
      setSaving(true);
      await orgAPI.updateRbacMatrix({
        rolePermissionMatrix: matrixDraft,
        tenantPolicies: policiesDraft,
      });
      toast.success('Tenant RBAC permission matrix saved & enforced');
      await refreshPermissions();
      await loadAll(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save permission matrix');
    } finally {
      setSaving(false);
    }
  };

  const handleDelegateAuthority = async (e) => {
    e.preventDefault();
    if (!delegationForm.userId) {
      toast.error('Select a user first.');
      return;
    }
    try {
      setSaving(true);
      const authorities = delegationForm.delegatedAuthorities
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const customPermissions = [
        { capability: delegationForm.capability, actions: delegationForm.actions },
      ];
      if (isTenantOwner || isSuperAdmin) {
        await orgAPI.delegateAuthority({
          userId: delegationForm.userId,
          delegatedAuthorities: authorities,
          customPermissions,
        });
      } else {
        await orgAPI.updateUserAssignment(delegationForm.userId, {
          delegatedAuthorities: authorities,
          customPermissions,
        });
      }
      toast.success('Delegated permissions applied to user');
      setShowDelegateModal(false);
      await loadAll(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delegate authority');
    } finally {
      setSaving(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto mt-12">
        <Alert variant="destructive">
          <span>Admin, CXO, or Tenant Owner access required for Org & RBAC Governance.</span>
        </Alert>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  const capabilities = matrixData?.capabilities || [];
  const actions = matrixData?.actions || [];
  const activeModules = Object.entries(matrixData?.company?.enabledModules || {})
    .filter(([, enabled]) => enabled !== false)
    .map(([k]) => k);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-border/80">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight">
              Tenant Organization &amp; RBAC
            </h1>
            <Badge variant="info">
              {matrixData?.company?.name || 'Active Tenant'}
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Configure departments, teams, role-capability permissions, and delegated authorities within your tenant
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => loadAll(false)}
          disabled={loading}
          className="h-9 gap-1.5 shrink-0 self-start sm:self-auto whitespace-nowrap"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('departments')}
          className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-[11px] text-muted-foreground uppercase font-bold tracking-wider">Departments</p>
            <p className="text-2xl font-bold font-heading mt-1">{departments.length}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Active org units</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-500 flex items-center justify-center shrink-0">
            <Building2 className="h-4 w-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('teams')}
          className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-[11px] text-muted-foreground uppercase font-bold tracking-wider">Teams</p>
            <p className="text-2xl font-bold font-heading mt-1">{teams.length}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Department pods</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center shrink-0">
            <Layers className="h-4 w-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('delegation')}
          className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-[11px] text-muted-foreground uppercase font-bold tracking-wider">Tenant Staff</p>
            <p className="text-2xl font-bold font-heading mt-1">{staffUsers.length}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Assignable accounts</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center shrink-0">
            <Users className="h-4 w-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('rbac')}
          className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex items-center justify-between gap-3"
        >
          <div>
            <p className="text-[11px] text-muted-foreground uppercase font-bold tracking-wider">Active Modules</p>
            <p className="text-2xl font-bold font-heading mt-1">{activeModules.length}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">RBAC enforced</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="h-4 w-4" />
          </div>
        </button>
      </div>

      {/* Unified Dropdown Section Switcher */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/90 bg-white dark:bg-slate-900/90 p-3 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="relative md:col-span-5">
            <Layers className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value)}
              className="h-10 w-full pl-8 pr-3 text-xs sm:text-sm font-semibold rounded-lg border border-input bg-background cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Select Governance section"
            >
              <option value="departments">Departments ({departments.length})</option>
              <option value="teams">Teams &amp; Reporting ({teams.length})</option>
              <option value="rbac">RBAC Permission Matrix ({capabilities.length})</option>
              <option value="delegation">Authority Delegation</option>
            </select>
          </div>

          <div className="md:col-span-7 flex flex-wrap items-center justify-end gap-2">
            <div className="h-10 px-3.5 rounded-lg border border-border/80 bg-muted/30 flex items-center gap-2.5 text-xs text-muted-foreground">
              <span>Tenant</span>
              <Badge variant="outline" className="text-[10px]">
                {matrixData?.company?.name || 'Active Tenant'}
              </Badge>
            </div>
            {activeTab === 'departments' && (
              <Button size="sm" onClick={() => setShowDeptModal(true)} className="h-10 gap-1.5 whitespace-nowrap">
                <Plus className="h-4 w-4" />
                Create Department
              </Button>
            )}
            {activeTab === 'teams' && (
              <Button size="sm" onClick={() => setShowTeamModal(true)} className="h-10 gap-1.5 whitespace-nowrap">
                <Plus className="h-4 w-4" />
                Create Team
              </Button>
            )}
            {activeTab === 'delegation' && (
              <Button size="sm" onClick={() => setShowDelegateModal(true)} className="h-10 gap-1.5 whitespace-nowrap">
                <KeyRound className="h-4 w-4" />
                Delegate Authority
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Departments Tab — Full-Width Cards */}
      {activeTab === 'departments' && (
        <div>
          {departments.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-12 px-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-500/30 text-blue-500 flex items-center justify-center mx-auto">
                  <Building2 className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-semibold text-base">No departments created yet</p>
                  <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                    Organize your company tenant into functional departments (e.g., Sales, Logistics, Finance) with dedicated managers and budgets.
                  </p>
                </div>
                <Button size="sm" onClick={() => setShowDeptModal(true)} className="gap-1.5">
                  <Plus className="h-4 w-4" />
                  Create First Department
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {departments.map((d) => (
                <Card key={d._id} className="hover:border-primary/40 transition-colors">
                  <CardContent className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-base truncate">{d.name}</p>
                        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                          <Badge variant="outline" className="text-[10px] font-mono">{d.code}</Badge>
                          {d.moduleKey && <Badge variant="info" className="text-[10px]">{d.moduleKey.toUpperCase()}</Badge>}
                        </div>
                      </div>
                      <Badge variant={d.isActive !== false ? 'success' : 'destructive'}>
                        {d.isActive !== false ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Manager:{' '}
                      <span className="text-foreground font-medium">
                        {d.managerId?.name ? `${d.managerId.name} (${ROLE_LABELS[d.managerId.role] || d.managerId.role})` : 'Unassigned'}
                      </span>
                    </p>
                    {d.targetSummary && (
                      <p className="text-xs text-muted-foreground line-clamp-2">Target: {d.targetSummary}</p>
                    )}
                    <div className="flex items-center justify-between pt-2.5 border-t border-border/60 text-xs text-muted-foreground">
                      <span>Teams: <strong className="text-foreground">{d.teamsCount || 0}</strong></span>
                      <span>Members: <strong className="text-foreground">{d.memberCount || 0}</strong></span>
                      <span>Budget: <strong className="text-foreground">₹{Number(d.budgetLimit || 0).toLocaleString('en-IN')}</strong></span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Teams Tab — Full-Width Cards */}
      {activeTab === 'teams' && (
        <div>
          {teams.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-12 px-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center mx-auto">
                  <Layers className="h-6 w-6" />
                </div>
                <div>
                  <p className="font-semibold text-base">No teams created yet</p>
                  <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                    Group field reps and staff into focused pods under your departments with assigned Team Leads.
                  </p>
                </div>
                <Button size="sm" onClick={() => setShowTeamModal(true)} className="gap-1.5">
                  <Plus className="h-4 w-4" />
                  Create First Team
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {teams.map((t) => (
                <Card key={t._id} className="hover:border-primary/40 transition-colors">
                  <CardContent className="p-5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-base truncate">{t.name}</p>
                        <p className="text-xs text-muted-foreground mt-0.5 truncate">
                          {t.departmentId?.name || 'Department'} · <span className="font-mono">{t.code}</span>
                        </p>
                      </div>
                      <Badge variant="outline">{(t.memberIds || []).length} members</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground pt-2 border-t border-border/60">
                      Team Lead:{' '}
                      <span className="text-foreground font-medium">
                        {t.leadUserId?.name || 'Unassigned'}
                      </span>
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* RBAC Matrix Tab */}
      {activeTab === 'rbac' && (
        <Card className="!p-0 overflow-hidden">
          <CardHeader className="px-5 py-3.5 border-b border-border/60 !mb-0 !pb-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <CardTitle className="text-base">Role Capability &amp; Action Matrix</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Configure backend-enforced permissions per role inside this tenant
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Filter capability..."
                  value={matrixSearch}
                  onChange={(e) => setMatrixSearch(e.target.value)}
                  className="h-9 w-44 pl-8 pr-2.5 rounded-lg border border-input bg-background text-xs"
                />
              </div>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                className="h-9 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm font-medium"
              >
                {EDITABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r] || r}
                  </option>
                ))}
              </select>
              <Button size="sm" onClick={handleSaveMatrix} disabled={saving} className="h-9 gap-1.5 whitespace-nowrap">
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save Matrix'}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="!p-0">
            <div className="px-5 py-2.5 border-b border-border/60 bg-muted/20 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">
                Configuring permissions for role:{' '}
                <strong className="text-foreground">{ROLE_LABELS[selectedRole] || selectedRole}</strong>
              </span>
              <span className="text-[11px] text-muted-foreground">
                Green check = Allowed · Blank = Blocked by backend (403)
              </span>
            </div>
            <div className="max-h-[480px] overflow-y-auto">
              <table className="table-fixed w-full text-xs sm:text-sm border-collapse">
                <thead className="sticky top-0 z-10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm shadow-xs">
                  <tr className="border-b border-border text-left text-[11px] uppercase text-muted-foreground">
                    <th className="py-3 pl-5 pr-4 w-[30%]">Module / Capability</th>
                    {actions.map((act) => (
                      <th key={act} className="py-3 px-2 text-center font-bold">
                        {act}
                      </th>
                    ))}
                    <th className="py-3 pr-5 text-right w-[12%]">Quick</th>
                  </tr>
                </thead>
                <tbody>
                  {capabilities
                    .filter((cap) => !matrixSearch.trim() || cap.toLowerCase().includes(matrixSearch.trim().toLowerCase()))
                    .map((cap) => {
                      const activeActs = matrixDraft?.[selectedRole]?.[cap] || [];
                      const allSelected = actions.length > 0 && activeActs.length === actions.length;
                      return (
                        <tr key={cap} className="border-b border-border/50 hover:bg-muted/20 transition-colors">
                          <td className="py-2.5 pl-5 pr-4 font-semibold text-xs capitalize truncate">
                            {cap.replace(/_/g, ' ')}
                          </td>
                          {actions.map((act) => {
                            const checked = activeActs.includes(act);
                            return (
                              <td key={act} className="py-2 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => toggleMatrixAction(selectedRole, cap, act)}
                                  title={`${cap.replace(/_/g, ' ')} — ${act}: ${checked ? 'Allowed' : 'Blocked'}`}
                                  aria-label={`${cap} ${act}`}
                                  className={`inline-flex items-center justify-center w-6 h-6 rounded-md border transition-all ${
                                    checked
                                      ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-400 hover:bg-emerald-500/30'
                                      : 'bg-muted/20 border-border/80 text-transparent hover:border-slate-500'
                                  }`}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            );
                          })}
                          <td className="py-2.5 pr-5 text-right">
                            <button
                              type="button"
                              onClick={() => toggleMatrixRow(selectedRole, cap, actions)}
                              className="text-[11px] font-semibold text-blue-400 hover:underline"
                            >
                              {allSelected ? 'Clear' : 'All'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Delegation Tab — Full-Width Staff Authority Directory + Quick Delegate */}
      {activeTab === 'delegation' && (
        <Card className="!p-0 overflow-hidden">
          <CardHeader className="px-5 py-3.5 border-b border-border/60 !mb-0 !pb-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-amber-400" />
                Executive &amp; Manager Authority Delegation ({staffUsers.length})
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Grant scoped capabilities and custom operational authorities to any staff user
              </p>
            </div>
            <Button size="sm" onClick={() => setShowDelegateModal(true)} className="h-9 gap-1.5 self-start sm:self-auto whitespace-nowrap">
              <Plus className="h-3.5 w-3.5" />
              Delegate Authority
            </Button>
          </CardHeader>
          <CardContent className="!p-0">
            <table className="table-fixed w-full text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-border bg-muted/30 text-left text-[11px] uppercase text-muted-foreground">
                  <th className="py-3 pl-5 w-[32%]">Staff Member</th>
                  <th className="py-3 px-3 w-[18%]">Role</th>
                  <th className="py-3 px-3 w-[20%]">Department</th>
                  <th className="py-3 px-3 w-[16%]">Job Title</th>
                  <th className="py-3 pr-5 text-right w-[14%]">Action</th>
                </tr>
              </thead>
              <tbody>
                {staffUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-8 text-xs text-muted-foreground">
                      No staff users available in this tenant.
                    </td>
                  </tr>
                ) : (
                  staffUsers.map((u) => (
                    <tr key={u._id} className="border-b border-border/50 hover:bg-muted/20 transition-colors">
                      <td className="py-2.5 pl-5">
                        <p className="font-semibold text-xs truncate">{u.name}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{u.email}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge variant="outline" className="text-[10px]">
                          {ROLE_LABELS[u.role] || u.role}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-muted-foreground truncate">
                        {u.departmentId?.name || 'Unassigned'}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-muted-foreground truncate">
                        {u.jobTitle || '—'}
                      </td>
                      <td className="py-2.5 pr-5 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setDelegationForm((prev) => ({ ...prev, userId: u._id }));
                            setShowDelegateModal(true);
                          }}
                          className="h-7 px-2.5 text-xs gap-1"
                        >
                          <KeyRound className="h-3 w-3" />
                          Delegate
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Create Department Modal */}
      <Modal
        isOpen={showDeptModal}
        title="Create Department"
        description="Set up a new functional department inside this tenant workspace"
        size="lg"
        onClose={() => setShowDeptModal(false)}
      >
        <form onSubmit={handleCreateDepartment} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Department Name *"
              value={deptForm.name}
              onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
              placeholder="e.g. Field Sales West"
              required
            />
            <Input
              label="Department Code *"
              value={deptForm.code}
              onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value.toUpperCase() })}
              placeholder="e.g. SALES-W"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">Linked Module</label>
              <select
                value={deptForm.moduleKey}
                onChange={(e) => setDeptForm({ ...deptForm, moduleKey: e.target.value })}
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm"
              >
                {MODULE_OPTIONS.map((m) => (
                  <option key={m || 'none'} value={m}>
                    {m ? m.toUpperCase() : 'General / Cross-Module'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">Department Manager</label>
              <select
                value={deptForm.managerId}
                onChange={(e) => setDeptForm({ ...deptForm, managerId: e.target.value })}
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm"
              >
                <option value="">Assign later</option>
                {staffUsers.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Budget Limit (₹)"
              type="number"
              min={0}
              value={deptForm.budgetLimit}
              onChange={(e) => setDeptForm({ ...deptForm, budgetLimit: e.target.value })}
              placeholder="e.g. 500000"
            />
            <Input
              label="Target Summary"
              value={deptForm.targetSummary}
              onChange={(e) => setDeptForm({ ...deptForm, targetSummary: e.target.value })}
              placeholder="e.g. 120 dealer onboarding / quarter"
            />
          </div>

          <ModalFooter>
            <Button type="button" variant="outline" onClick={() => setShowDeptModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Creating...' : 'Create Department'}
            </Button>
          </ModalFooter>
        </form>
      </Modal>

      {/* Create Team Modal */}
      <Modal
        isOpen={showTeamModal}
        title="Create Team"
        description="Assign a pod under an existing department and appoint a Team Lead"
        size="lg"
        onClose={() => setShowTeamModal(false)}
      >
        <form onSubmit={handleCreateTeam} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">Department *</label>
              <select
                value={teamForm.departmentId}
                onChange={(e) => setTeamForm({ ...teamForm, departmentId: e.target.value })}
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm"
                required
              >
                <option value="">Select department...</option>
                {departments.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">Team Lead</label>
              <select
                value={teamForm.leadUserId}
                onChange={(e) => setTeamForm({ ...teamForm, leadUserId: e.target.value })}
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm"
              >
                <option value="">Select Team Lead...</option>
                {staffUsers.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Team Name *"
              value={teamForm.name}
              onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
              placeholder="e.g. Andheri Pod"
              required
            />
            <Input
              label="Team Code *"
              value={teamForm.code}
              onChange={(e) => setTeamForm({ ...teamForm, code: e.target.value.toUpperCase() })}
              placeholder="e.g. ANDH-01"
              required
            />
          </div>

          <ModalFooter>
            <Button type="button" variant="outline" onClick={() => setShowTeamModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Creating...' : 'Create Team'}
            </Button>
          </ModalFooter>
        </form>
      </Modal>

      {/* Delegate Authority Modal */}
      <Modal
        isOpen={showDelegateModal}
        title="Delegate Administrative Authority"
        description="Grant extra backend-enforced capabilities & custom authorities to a staff member"
        size="lg"
        onClose={() => setShowDelegateModal(false)}
      >
        <form onSubmit={handleDelegateAuthority} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-foreground mb-1.5">
              Target Executive / Manager *
            </label>
            <select
              value={delegationForm.userId}
              onChange={(e) => setDelegationForm({ ...delegationForm, userId: e.target.value })}
              className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm"
              required
            >
              <option value="">Select staff user...</option>
              {staffUsers.map((u) => (
                <option key={u._id} value={u._id}>
                  {u.name} ({u.email}) — {ROLE_LABELS[u.role] || u.role}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">Extra Capability</label>
              <select
                value={delegationForm.capability}
                onChange={(e) =>
                  setDelegationForm({ ...delegationForm, capability: e.target.value })
                }
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-xs sm:text-sm"
              >
                {capabilities.map((cap) => (
                  <option key={cap} value={cap}>
                    {cap.replace(/_/g, ' ').toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Delegated Authorities (comma-separated)"
              value={delegationForm.delegatedAuthorities}
              onChange={(e) =>
                setDelegationForm({ ...delegationForm, delegatedAuthorities: e.target.value })
              }
              placeholder="e.g. approve_high_value_orders, manage_geofence"
            />
          </div>

          <div>
            <p className="text-xs font-semibold uppercase text-muted-foreground mb-2">
              Granted Actions on Selected Capability
            </p>
            <div className="flex flex-wrap gap-3 p-3 rounded-xl border border-border bg-muted/20">
              {actions.map((act) => (
                <label key={act} className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={delegationForm.actions.includes(act)}
                    onChange={(e) =>
                      setDelegationForm((prev) => ({
                        ...prev,
                        actions: e.target.checked
                          ? [...prev.actions, act]
                          : prev.actions.filter((a) => a !== act),
                      }))
                    }
                    className="h-4 w-4 accent-emerald-500"
                  />
                  <span className="capitalize">{act}</span>
                </label>
              ))}
            </div>
          </div>

          <ModalFooter>
            <Button type="button" variant="outline" onClick={() => setShowDelegateModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving} className="gap-1.5">
              <CheckCircle2 className="h-4 w-4" />
              {saving ? 'Applying...' : 'Apply Delegated Authority'}
            </Button>
          </ModalFooter>
        </form>
      </Modal>
    </div>
  );
};

export default OrgGovernance;

