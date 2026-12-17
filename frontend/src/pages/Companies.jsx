import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Building2,
  Plus,
  Search,
  RefreshCw,
  Edit,
  Trash2,
  ShieldCheck,
  Users,
  KeyRound,
  Power,
  Eye,
  EyeOff,
  CheckCircle,
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  MapPin,
  Mail,
  Phone,
  Sliders,
  UserCheck,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import Card, { CardHeader, CardTitle, CardContent } from '../components/common/ui/Card';
import Button from '../components/common/ui/Button';
import Input from '../components/common/forms/Input';
import Badge from '../components/common/ui/Badge';
import Alert from '../components/common/ui/Alert';
import { Modal, ModalFooter } from '../components/common/ui/Modal';
import { LoadingSpinner } from '../components/common/ui/Spinner';
import { companyAPI } from '../services/api/companyAPI';
import { userAPI } from '../services/api/userAPI';
import { useAuth } from '../context/MongoAuthContext';

const TENANT_MODULES_META = [
  { key: 'crm', label: 'CRM & Dealers', desc: 'Unified dealers, opportunities & conversations' },
  { key: 'sales', label: 'Sales & Field', desc: 'Salesmen, visits, targets & repeat analytics' },
  { key: 'logistics', label: 'Logistics & Godowns', desc: 'Warehouse stock, dispatch & delivery' },
  { key: 'inventory', label: 'Inventory & Allocation', desc: 'Live reservations & restock requests' },
  { key: 'bos', label: 'BOS Executive View', desc: 'Unified stocks, godowns & outstanding summary' },
  { key: 'artha', label: 'ARTHA Finance', desc: 'Ledgers, receivables, payables & Tally sync' },
  { key: 'sampada', label: 'SAMPADA HR', desc: 'Workforce lifecycle, recruitment & onboarding' },
  { key: 'niyantran', label: 'NIYANTRAN Ops', desc: 'Workforce attendance, sessions & productivity' },
  { key: 'parikshak', label: 'PARIKSHAK QA', desc: 'Task assessment, verification & acceptance' },
  { key: 'marketing', label: 'Marketing', desc: 'Campaigns, outreach & lead generation' },
  { key: 'pmc', label: 'SETU PMC', desc: 'Milestones, dependencies & project orchestration' },
  { key: 'ai_agents', label: 'AI Agent Accounts', desc: 'Role-scoped AI analysis & recommendations' },
];

const DEFAULT_MODULES_STATE = Object.fromEntries(TENANT_MODULES_META.map((m) => [m.key, true]));

function generateTempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let pwd = 'Admin@';
  for (let i = 0; i < 6; i++) {
    pwd += chars[Math.floor(Math.random() * chars.length)];
  }
  return pwd;
}

export const Companies = () => {
  const { isSuperAdmin } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [companies, setCompanies] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showGovernanceModal, setShowGovernanceModal] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [tenantUsers, setTenantUsers] = useState([]);
  const [modulesForm, setModulesForm] = useState({ ...DEFAULT_MODULES_STATE });
  const [policiesForm, setPoliciesForm] = useState({
    maxUsers: 500,
    allowAuthorityDelegation: true,
    requireMappingApproval: true,
    enforceDepartmentIsolation: false,
  });
  const [ownerForm, setOwnerForm] = useState({
    mode: 'create',
    userId: '',
    name: '',
    email: '',
    password: '',
  });

  const [form, setForm] = useState({
    name: '',
    code: '',
    industry: '',
    email: '',
    phone: '',
    gstNumber: '',
    address: '',
    createAdmin: true,
    adminName: '',
    adminEmail: '',
    adminPassword: '',
  });

  const [editForm, setEditForm] = useState({
    name: '',
    industry: '',
    email: '',
    phone: '',
    gstNumber: '',
    address: '',
    isActive: true,
  });

  const fetchCompanies = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await companyAPI.getCompanies();
      setCompanies(res.data?.data?.companies || []);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to load companies');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSuperAdmin) {
      fetchCompanies();
    } else {
      setLoading(false);
    }
  }, [isSuperAdmin, fetchCompanies]);

  const metrics = useMemo(() => {
    const total = companies.length;
    const active = companies.filter((c) => c.isActive).length;
    const totalAdmins = companies.reduce((s, c) => s + (c.stats?.adminCount || 0), 0);
    const totalUsers = companies.reduce((s, c) => s + (c.stats?.totalUsers || 0), 0);
    return { total, active, totalAdmins, totalUsers };
  }, [companies]);

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return companies.filter((c) => {
      const matchesSearch =
        !q ||
        c.name?.toLowerCase().includes(q) ||
        c.code?.toLowerCase().includes(q) ||
        c.tenant_id?.toLowerCase().includes(q) ||
        c.email?.toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && c.isActive) ||
        (statusFilter === 'inactive' && !c.isActive);
      return matchesSearch && matchesStatus;
    });
  }, [companies, searchQuery, statusFilter]);

  const openCreateModal = () => {
    setShowAdminPassword(false);
    setForm({
      name: '',
      code: '',
      industry: '',
      email: '',
      phone: '',
      gstNumber: '',
      address: '',
      createAdmin: true,
      adminName: '',
      adminEmail: '',
      adminPassword: generateTempPassword(),
    });
    setShowCreateModal(true);
  };

  const handleCreateCompany = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Company name is required.');
      return;
    }
    if (form.createAdmin) {
      if (!form.adminName.trim() || !form.adminEmail.trim() || form.adminPassword.length < 6) {
        toast.error('Provide Admin Name, Email, and a Password (min 6 chars).');
        return;
      }
    }

    try {
      setSaving(true);
      const payload = {
        name: form.name.trim(),
        ...(form.code.trim() && { code: form.code.trim().toUpperCase() }),
        industry: form.industry.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        gstNumber: form.gstNumber.trim(),
        address: form.address.trim(),
        ...(form.createAdmin && {
          adminName: form.adminName.trim(),
          adminEmail: form.adminEmail.trim(),
          adminPassword: form.adminPassword,
        }),
      };

      const res = await companyAPI.createCompany(payload);
      const created = res.data?.data?.company;
      const adminUser = res.data?.data?.adminUser;

      toast.success(
        adminUser
          ? `Company "${created?.name}" (${created?.code}) and Admin "${adminUser.email}" created!`
          : `Company "${created?.name}" (${created?.code}) created!`
      );
      setShowCreateModal(false);
      await fetchCompanies(true);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to create company';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (company) => {
    setSelectedCompany(company);
    setEditForm({
      name: company.name || '',
      industry: company.industry || '',
      email: company.email || '',
      phone: company.phone || '',
      gstNumber: company.gstNumber || '',
      address: company.address || '',
      isActive: company.isActive !== false,
    });
    setShowEditModal(true);
  };

  const handleUpdateCompany = async (e) => {
    e.preventDefault();
    if (!selectedCompany) return;
    try {
      setSaving(true);
      await companyAPI.updateCompany(selectedCompany._id, editForm);
      toast.success(`Company "${editForm.name}" updated!`);
      setShowEditModal(false);
      setSelectedCompany(null);
      await fetchCompanies(true);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to update company';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (company) => {
    try {
      await companyAPI.updateCompany(company._id, { isActive: !company.isActive });
      toast.success(
        `${company.name} ${company.isActive ? 'suspended' : 'activated'}`
      );
      await fetchCompanies(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Status update failed');
    }
  };

  const handleDeleteCompany = async (company) => {
    if (!window.confirm(`Delete company "${company.name}"? Only empty companies can be deleted.`)) {
      return;
    }
    try {
      await companyAPI.deleteCompany(company._id);
      toast.success(`Company "${company.name}" deleted`);
      await fetchCompanies(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Delete failed');
    }
  };

  const handleEnterWorkspace = (company) => {
    localStorage.setItem('setu_active_tenant', company.tenant_id);
    window.dispatchEvent(new CustomEvent('setu:tenant-changed', { detail: company.tenant_id }));
    toast.success(`Switched workspace to ${company.name}`);
    navigate('/');
    window.location.reload();
  };

  const openGovernanceModal = async (company) => {
    setSelectedCompany(company);
    setModulesForm({ ...DEFAULT_MODULES_STATE, ...(company.enabledModules || {}) });
    setPoliciesForm({
      maxUsers: company.tenantPolicies?.maxUsers ?? 500,
      allowAuthorityDelegation: company.tenantPolicies?.allowAuthorityDelegation !== false,
      requireMappingApproval: company.tenantPolicies?.requireMappingApproval !== false,
      enforceDepartmentIsolation: Boolean(company.tenantPolicies?.enforceDepartmentIsolation),
    });
    setOwnerForm({
      mode: 'create',
      userId: company.ownerUserId?._id || '',
      name: '',
      email: '',
      password: generateTempPassword(),
    });
    setShowGovernanceModal(true);
    try {
      const usersRes = await userAPI.getUsers({ limit: 500 });
      const allUsers = usersRes?.data?.data?.users || [];
      setTenantUsers(allUsers.filter((u) => u.tenant_id === company.tenant_id && u.role !== 'super_admin'));
    } catch {
      setTenantUsers([]);
    }
  };

  const handleSaveModulesAndPolicies = async (e) => {
    e.preventDefault();
    if (!selectedCompany) return;
    try {
      setSaving(true);
      await companyAPI.updateModules(selectedCompany._id, {
        enabledModules: modulesForm,
        tenantPolicies: {
          ...policiesForm,
          maxUsers: Number(policiesForm.maxUsers || 500),
        },
      });
      toast.success(`Updated modules & policies for "${selectedCompany.name}"`);
      await fetchCompanies(true);
      setShowGovernanceModal(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update modules');
    } finally {
      setSaving(false);
    }
  };

  const handleAppointOwner = async () => {
    if (!selectedCompany) return;
    try {
      setSaving(true);
      const payload =
        ownerForm.mode === 'promote'
          ? { userId: ownerForm.userId }
          : {
              name: ownerForm.name.trim(),
              email: ownerForm.email.trim(),
              password: ownerForm.password,
            };
      const res = await companyAPI.appointOwner(selectedCompany._id, payload);
      toast.success(res?.data?.message || 'Tenant Owner appointed');
      await fetchCompanies(true);
      setSelectedCompany((prev) =>
        prev ? { ...prev, ownerUserId: res?.data?.data?.owner || prev.ownerUserId } : prev
      );
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to appoint Tenant Owner');
    } finally {
      setSaving(false);
    }
  };

  if (!isSuperAdmin) {
    return (
      <div className="max-w-xl mx-auto mt-12">
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <span>Super Admin access required to manage platform companies.</span>
        </Alert>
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
              <Building2 className="h-5 w-5" />
            </div>
            Company Workspaces
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            Provision isolated company tenants, configure module access &amp; policies, and switch workspaces
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchCompanies()}
            disabled={loading}
            className="gap-1.5 h-9"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button onClick={openCreateModal} size="sm" className="gap-1.5 h-9">
            <Plus className="h-4 w-4" />
            Create Company
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border/70 bg-card/80">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Total Companies
              </p>
              <p className="text-2xl font-bold mt-1 tabular-nums">{metrics.total}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Isolated tenant workspaces
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/70 bg-card/80">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Active Workspaces
              </p>
              <p className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">{metrics.active}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {metrics.total - metrics.active} suspended
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
              <CheckCircle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/70 bg-card/80">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Company Admins
              </p>
              <p className="text-2xl font-bold mt-1 tabular-nums">{metrics.totalAdmins}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Across all companies
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400 shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/70 bg-card/80">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Total Tenant Users
              </p>
              <p className="text-2xl font-bold mt-1 tabular-nums">{metrics.totalUsers}</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Staff, salesmen &amp; dealers
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 shrink-0">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="border-border/70 bg-card/80">
        <CardContent className="p-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search company name, code, tenant ID, or email..."
              className="w-full h-10 pl-10 pr-4 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative w-full sm:w-44">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter companies by status"
                className="w-full h-10 pl-3.5 pr-9 rounded-xl border border-border bg-background text-sm appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Suspended Only</option>
              </select>
              <ChevronDown className="h-4 w-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
            </div>

            <Badge variant="outline" className="text-xs px-2.5 py-1.5 whitespace-nowrap hidden md:inline-flex">
              {filteredCompanies.length} of {companies.length}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* Companies Grid */}
      {loading ? (
        <div className="py-16 flex justify-center">
          <LoadingSpinner />
        </div>
      ) : filteredCompanies.length === 0 ? (
        <Card className="border-dashed border-border/70 bg-card/40">
          <CardContent className="py-14 text-center space-y-3">
            <Building2 className="h-10 w-10 text-muted-foreground mx-auto opacity-50" />
            <p className="text-sm font-medium">No companies match your search.</p>
            <Button size="sm" onClick={openCreateModal} className="gap-1.5">
              <Plus className="h-4 w-4" />
              Create Company
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCompanies.map((c) => {
            const activeMods = TENANT_MODULES_META.filter((m) => c.enabledModules?.[m.key] !== false).length;
            return (
              <Card
                key={c._id}
                className="border-border/70 bg-card/80 flex flex-col justify-between overflow-hidden hover:border-blue-500/40 transition-colors"
              >
                <CardHeader className="pb-3 border-b border-border/50">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/25 flex items-center justify-center flex-shrink-0">
                        <Building2 className="h-5 w-5 text-blue-400" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <CardTitle className="text-base truncate" title={c.name}>{c.name}</CardTitle>
                        <div className="flex items-center gap-1.5 mt-1 min-w-0">
                          {c.code && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted/70 text-foreground/80 border border-border/60 shrink-0">
                              {c.code}
                            </span>
                          )}
                          <span className="text-[11px] text-muted-foreground truncate">
                            {c.industry || 'Logistics'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <Badge variant={c.isActive ? 'success' : 'destructive'} className="shrink-0">
                      {c.isActive ? 'Active' : 'Suspended'}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="p-4 flex flex-col justify-between flex-1 gap-4">
                  <div className="space-y-3">
                    <div className="p-3 rounded-xl bg-muted/25 border border-border/50 text-xs text-muted-foreground space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span>Tenant ID</span>
                        <span className="font-mono text-[11px] text-foreground truncate max-w-[170px]">{c.tenant_id}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          <UserCheck className="h-3 w-3 text-indigo-400" /> Owner
                        </span>
                        <span className={`font-medium truncate max-w-[170px] ${c.ownerUserId?.name ? 'text-foreground' : 'text-amber-400'}`}>
                          {c.ownerUserId?.name || 'Not appointed'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5">
                          <Sliders className="h-3 w-3 text-emerald-400" /> Modules
                        </span>
                        <span className="text-foreground font-medium tabular-nums">
                          {activeMods}/{TENANT_MODULES_META.length} · Max {c.tenantPolicies?.maxUsers ?? 500}
                        </span>
                      </div>
                    </div>

                    {(c.email || c.phone || c.address) && (
                      <div className="text-[11px] text-muted-foreground space-y-1 px-0.5">
                        {c.email && (
                          <p className="flex items-center gap-1.5 truncate">
                            <Mail className="h-3 w-3 flex-shrink-0 text-muted-foreground/80" />
                            {c.email}
                          </p>
                        )}
                        {c.phone && (
                          <p className="flex items-center gap-1.5 truncate">
                            <Phone className="h-3 w-3 flex-shrink-0 text-muted-foreground/80" />
                            {c.phone}
                          </p>
                        )}
                        {c.address && (
                          <p className="flex items-center gap-1.5 truncate">
                            <MapPin className="h-3 w-3 flex-shrink-0 text-muted-foreground/80" />
                            {c.address}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    {/* Stats Grid */}
                    <div className="grid grid-cols-4 gap-2 pt-3 border-t border-border/60 text-center">
                      <div className="p-2 rounded-lg bg-muted/25 border border-border/40">
                        <p className="text-[10px] uppercase text-muted-foreground">Admins</p>
                        <p className="text-sm font-bold tabular-nums mt-0.5">{c.stats?.adminCount || 0}</p>
                      </div>
                      <div className="p-2 rounded-lg bg-muted/25 border border-border/40">
                        <p className="text-[10px] uppercase text-muted-foreground">Users</p>
                        <p className="text-sm font-bold tabular-nums mt-0.5">{c.stats?.totalUsers || 0}</p>
                      </div>
                      <div className="p-2 rounded-lg bg-muted/25 border border-border/40">
                        <p className="text-[10px] uppercase text-muted-foreground">Sales</p>
                        <p className="text-sm font-bold text-emerald-400 tabular-nums mt-0.5">
                          {c.stats?.salesmanCount || 0}
                        </p>
                      </div>
                      <div className="p-2 rounded-lg bg-muted/25 border border-border/40">
                        <p className="text-[10px] uppercase text-muted-foreground">Orders</p>
                        <p className="text-sm font-bold tabular-nums mt-0.5">{c.stats?.totalOrders || 0}</p>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="space-y-2.5 pt-2.5 border-t border-border/60">
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleEnterWorkspace(c)}
                          className="gap-1.5 text-xs h-8 w-full"
                        >
                          Enter
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openGovernanceModal(c)}
                          title="Configure modules, policies & appoint Tenant Owner"
                          className="gap-1.5 text-xs h-8 w-full border-indigo-500/35 text-indigo-400 hover:bg-indigo-500/10"
                        >
                          <Sliders className="h-3.5 w-3.5" />
                          Governance
                        </Button>
                      </div>

                      <div className="flex items-center justify-between pt-1.5 border-t border-border/40">
                        <span className="text-[11px] text-muted-foreground">Manage Tenant</span>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditModal(c)}
                            title="Edit company"
                            className="h-7 px-2 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                          >
                            <Edit className="h-3 w-3" />
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleToggleActive(c)}
                            title={c.isActive ? 'Suspend company' : 'Activate company'}
                            className={`h-7 px-2 text-[11px] gap-1 ${
                              c.isActive ? 'text-amber-400 hover:text-amber-300' : 'text-emerald-400 hover:text-emerald-300'
                            }`}
                          >
                            <Power className="h-3 w-3" />
                            {c.isActive ? 'Pause' : 'Active'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteCompany(c)}
                            title="Delete company"
                            className="h-7 w-7 p-0 text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Company Modal */}
      <Modal
        isOpen={showCreateModal}
        title="Create Company Workspace"
        description="Provision an isolated company tenant and optionally its first Admin"
        onClose={() => setShowCreateModal(false)}
      >
        <form onSubmit={handleCreateCompany} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Company Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Enter company name"
              required
            />
            <Input
              label="Company Code (Optional)"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              placeholder="Auto-generated if blank"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Industry (Optional)"
              value={form.industry}
              onChange={(e) => setForm({ ...form, industry: e.target.value })}
              placeholder="e.g. Logistics, FMCG, Retail"
            />
            <Input
              label="GST Number (Optional)"
              value={form.gstNumber}
              onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
              placeholder="e.g. 27AABCU9603R1ZM"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Contact Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="e.g. contact@company.com"
            />
            <Input
              label="Contact Phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="e.g. +91 98765 43210"
            />
          </div>

          <Input
            label="Address (Optional)"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="Enter head office address or city"
          />

          <div className="rounded-xl border border-border p-3.5 bg-muted/20 space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <div>
                <p className="text-sm font-semibold">Create Initial Company Admin</p>
                <p className="text-xs text-muted-foreground">
                  Admin manages users & data inside this company only
                </p>
              </div>
              <input
                type="checkbox"
                checked={form.createAdmin}
                onChange={(e) => setForm({ ...form, createAdmin: e.target.checked })}
                className="h-4 w-4 accent-blue-600"
              />
            </label>

            {form.createAdmin && (
              <div className="space-y-3 pt-2 border-t border-border/60">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Admin Full Name"
                    value={form.adminName}
                    onChange={(e) => setForm({ ...form, adminName: e.target.value })}
                    placeholder="Enter admin full name"
                    required={form.createAdmin}
                  />
                  <Input
                    label="Admin Email"
                    type="email"
                    value={form.adminEmail}
                    onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
                    placeholder="e.g. admin@company.com"
                    required={form.createAdmin}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-sm font-medium">Admin Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setForm({ ...form, adminPassword: generateTempPassword() });
                        setShowAdminPassword(true);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      <KeyRound className="h-3 w-3" />
                      Regenerate
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showAdminPassword ? 'text' : 'password'}
                      value={form.adminPassword}
                      onChange={(e) => setForm({ ...form, adminPassword: e.target.value })}
                      placeholder="Minimum 6 characters"
                      className="flex h-10 w-full rounded-lg border border-input bg-background px-3 pr-10 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      required={form.createAdmin}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showAdminPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <ModalFooter>
            <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Creating...' : 'Create Company'}
            </Button>
          </ModalFooter>
        </form>
      </Modal>

      {/* Edit Company Modal */}
      <Modal
        isOpen={showEditModal}
        title="Edit Company"
        description={selectedCompany ? `${selectedCompany.code} • ${selectedCompany.tenant_id}` : ''}
        onClose={() => {
          setShowEditModal(false);
          setSelectedCompany(null);
        }}
      >
        <form onSubmit={handleUpdateCompany} className="space-y-4">
          <Input
            label="Company Name"
            value={editForm.name}
            onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
            placeholder="Enter company name"
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Industry"
              value={editForm.industry}
              onChange={(e) => setEditForm({ ...editForm, industry: e.target.value })}
              placeholder="e.g. Logistics, FMCG, Retail"
            />
            <Input
              label="GST Number"
              value={editForm.gstNumber}
              onChange={(e) => setEditForm({ ...editForm, gstNumber: e.target.value })}
              placeholder="e.g. 27AABCU9603R1ZM"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Contact Email"
              type="email"
              value={editForm.email}
              onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
              placeholder="e.g. contact@company.com"
            />
            <Input
              label="Contact Phone"
              value={editForm.phone}
              onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              placeholder="e.g. +91 98765 43210"
            />
          </div>
          <Input
            label="Address"
            value={editForm.address}
            onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
            placeholder="Enter head office address or city"
          />

          <label className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/20 cursor-pointer">
            <div>
              <p className="text-sm font-medium">Company Workspace Active</p>
              <p className="text-xs text-muted-foreground">
                Suspended companies prevent their users from logging in
              </p>
            </div>
            <input
              type="checkbox"
              checked={editForm.isActive}
              onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
              className="h-4 w-4 accent-emerald-500"
            />
          </label>

          <ModalFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setShowEditModal(false);
                setSelectedCompany(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </ModalFooter>
        </form>
      </Modal>

      {/* Tenant Modules, Policies & Owner Modal */}
      <Modal
        isOpen={showGovernanceModal}
        title={selectedCompany ? `Tenant Governance — ${selectedCompany.name}` : 'Tenant Governance'}
        description="Activate/deactivate SETU modules, set tenant guardrails, and appoint the Tenant Owner"
        size="lg"
        onClose={() => {
          setShowGovernanceModal(false);
          setSelectedCompany(null);
        }}
      >
        <form onSubmit={handleSaveModulesAndPolicies} className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
          {/* Appoint Tenant Owner */}
          <div className="p-3.5 rounded-xl border border-indigo-500/30 bg-indigo-500/5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-sm font-semibold flex items-center gap-1.5">
                  <UserCheck className="h-4 w-4 text-indigo-400" />
                  Appoint Tenant Owner / Super Admin
                </p>
                <p className="text-xs text-muted-foreground">
                  Current Owner:{' '}
                  {selectedCompany?.ownerUserId?.name
                    ? `${selectedCompany.ownerUserId.name} (${selectedCompany.ownerUserId.email})`
                    : 'None appointed'}
                </p>
              </div>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={ownerForm.mode === 'create' ? 'default' : 'outline'}
                  onClick={() => setOwnerForm((p) => ({ ...p, mode: 'create' }))}
                >
                  Create New
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={ownerForm.mode === 'promote' ? 'default' : 'outline'}
                  onClick={() => setOwnerForm((p) => ({ ...p, mode: 'promote' }))}
                >
                  Promote Existing
                </Button>
              </div>
            </div>

            {ownerForm.mode === 'promote' ? (
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={ownerForm.userId}
                  onChange={(e) => setOwnerForm((p) => ({ ...p, userId: e.target.value }))}
                  className="flex-1 h-9 rounded-lg border border-input bg-background px-3 text-sm"
                >
                  <option value="">Select user in {selectedCompany?.name}...</option>
                  {tenantUsers.map((u) => (
                    <option key={u._id || u.id} value={u._id || u.id}>
                      {u.name} ({u.email}) — {u.role}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  disabled={saving || !ownerForm.userId}
                  onClick={handleAppointOwner}
                >
                  Appoint Owner
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                <Input
                  label="Owner Name"
                  value={ownerForm.name}
                  onChange={(e) => setOwnerForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Rajesh Shah"
                />
                <Input
                  label="Owner Email"
                  type="email"
                  value={ownerForm.email}
                  onChange={(e) => setOwnerForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="owner@company.com"
                />
                <div className="flex gap-2 items-end">
                  <Input
                    label="Temp Password"
                    value={ownerForm.password}
                    onChange={(e) => setOwnerForm((p) => ({ ...p, password: e.target.value }))}
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving || !ownerForm.name || !ownerForm.email || ownerForm.password.length < 6}
                    onClick={handleAppointOwner}
                    className="h-10 shrink-0"
                  >
                    Appoint
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Module Toggles */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Active Modules ({TENANT_MODULES_META.filter((m) => modulesForm[m.key]).length}/
                {TENANT_MODULES_META.length})
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setModulesForm({ ...DEFAULT_MODULES_STATE })}
                  className="text-xs font-semibold text-emerald-400 hover:underline"
                >
                  Enable All
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setModulesForm({
                      ...Object.fromEntries(TENANT_MODULES_META.map((m) => [m.key, false])),
                      crm: true,
                      sales: true,
                      logistics: true,
                      inventory: true,
                    })
                  }
                  className="text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline"
                >
                  Core Only
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {TENANT_MODULES_META.map((mod) => (
                <label
                  key={mod.key}
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                    modulesForm[mod.key]
                      ? 'border-emerald-500/30 bg-emerald-500/5'
                      : 'border-border bg-muted/20 opacity-75'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(modulesForm[mod.key])}
                    onChange={(e) =>
                      setModulesForm((prev) => ({ ...prev, [mod.key]: e.target.checked }))
                    }
                    className="mt-1 h-4 w-4 accent-emerald-500"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">{mod.label}</p>
                    <p className="text-[11px] text-muted-foreground leading-tight">{mod.desc}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Tenant Policies */}
          <div className="space-y-2.5 p-3.5 rounded-xl border border-border bg-muted/20">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Tenant Guardrails & Policies
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Max Users Allowed"
                type="number"
                min={1}
                max={100000}
                value={policiesForm.maxUsers}
                onChange={(e) =>
                  setPoliciesForm((p) => ({ ...p, maxUsers: Number(e.target.value || 1) }))
                }
              />
              <label className="flex items-center gap-2 pt-6 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={policiesForm.allowAuthorityDelegation}
                  onChange={(e) =>
                    setPoliciesForm((p) => ({ ...p, allowAuthorityDelegation: e.target.checked }))
                  }
                  className="h-4 w-4 accent-blue-500"
                />
                <span>Allow Tenant Owner to delegate authority</span>
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={policiesForm.requireMappingApproval}
                  onChange={(e) =>
                    setPoliciesForm((p) => ({ ...p, requireMappingApproval: e.target.checked }))
                  }
                  className="h-4 w-4 accent-blue-500"
                />
                <span>Require admin approval for dealer mappings</span>
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={policiesForm.enforceDepartmentIsolation}
                  onChange={(e) =>
                    setPoliciesForm((p) => ({
                      ...p,
                      enforceDepartmentIsolation: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-blue-500"
                />
                <span>Enforce strict department data boundaries</span>
              </label>
            </div>
          </div>

          <ModalFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setShowGovernanceModal(false);
                setSelectedCompany(null);
              }}
            >
              Close
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Modules & Policies'}
            </Button>
          </ModalFooter>
        </form>
      </Modal>
    </div>
  );
};

export default Companies;

