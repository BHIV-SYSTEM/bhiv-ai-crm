import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Building2,
  Plus,
  Search,
  RefreshCw,
  Edit,
  Trash2,
  ShieldCheck,
  Users,
  ShoppingCart,
  Package,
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
import { useAuth } from '../context/MongoAuthContext';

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
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [showAdminPassword, setShowAdminPassword] = useState(false);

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
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight">
              Company Workspaces
            </h1>
            <Badge variant="info">Super Admin</Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Create isolated company tenants, onboard company admins, and switch workspaces
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchCompanies()}
            disabled={loading}
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button onClick={openCreateModal} size="sm" className="gap-1.5">
            <Plus className="h-4 w-4" />
            Create Company
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="hover:border-blue-500/30 transition-colors">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Total Companies
              </p>
              <p className="text-3xl font-bold mt-1.5">{metrics.total}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Isolated tenant workspaces
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
              <Building2 className="h-5 w-5 text-blue-500" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:border-emerald-500/30 transition-colors">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Active Workspaces
              </p>
              <p className="text-3xl font-bold text-emerald-500 mt-1.5">{metrics.active}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {metrics.total - metrics.active} suspended
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
              <CheckCircle className="h-5 w-5 text-emerald-500" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:border-rose-500/30 transition-colors">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Company Admins
              </p>
              <p className="text-3xl font-bold mt-1.5">{metrics.totalAdmins}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Across all companies
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center">
              <ShieldCheck className="h-5 w-5 text-rose-500" />
            </div>
          </CardContent>
        </Card>

        <Card className="hover:border-purple-500/30 transition-colors">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Total Tenant Users
              </p>
              <p className="text-3xl font-bold mt-1.5">{metrics.totalUsers}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Staff, salesmen & customers
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center">
              <Users className="h-5 w-5 text-purple-500" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search company name, code, tenant ID, or email..."
              className="w-full h-10 pl-10 pr-4 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <div className="relative w-full sm:w-44">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-border bg-background text-sm appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Suspended Only</option>
            </select>
            <ChevronDown className="h-4 w-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
          </div>
        </CardContent>
      </Card>

      {/* Companies Grid */}
      {loading ? (
        <div className="py-16 flex justify-center">
          <LoadingSpinner />
        </div>
      ) : filteredCompanies.length === 0 ? (
        <Card>
          <CardContent className="py-14 text-center space-y-3">
            <Building2 className="h-10 w-10 text-muted-foreground mx-auto opacity-50" />
            <p className="text-sm text-muted-foreground">No companies match your search.</p>
            <Button size="sm" onClick={openCreateModal} className="gap-1.5">
              <Plus className="h-4 w-4" />
              Create First Company
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCompanies.map((c) => (
            <Card
              key={c._id}
              className="flex flex-col justify-between hover:border-primary/40 transition-all"
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-blue-600/20 to-indigo-600/20 border border-blue-500/30 flex items-center justify-center flex-shrink-0">
                      <Building2 className="h-5 w-5 text-blue-500" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="text-base truncate">{c.name}</CardTitle>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                          {c.code}
                        </span>
                        <span className="text-[11px] text-muted-foreground truncate">
                          {c.industry || 'Logistics'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <Badge variant={c.isActive ? 'success' : 'destructive'}>
                    {c.isActive ? 'Active' : 'Suspended'}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="text-xs text-muted-foreground space-y-1">
                  <p className="font-mono text-[11px] truncate">
                    Tenant: <span className="text-foreground">{c.tenant_id}</span>
                  </p>
                  {c.email && (
                    <p className="flex items-center gap-1.5 truncate">
                      <Mail className="h-3 w-3 flex-shrink-0" />
                      {c.email}
                    </p>
                  )}
                  {c.phone && (
                    <p className="flex items-center gap-1.5 truncate">
                      <Phone className="h-3 w-3 flex-shrink-0" />
                      {c.phone}
                    </p>
                  )}
                  {c.address && (
                    <p className="flex items-center gap-1.5 truncate">
                      <MapPin className="h-3 w-3 flex-shrink-0" />
                      {c.address}
                    </p>
                  )}
                </div>

                {/* Stats Grid */}
                <div className="grid grid-cols-4 gap-2 pt-2 border-t border-border/60 text-center">
                  <div className="p-2 rounded-lg bg-muted/30">
                    <p className="text-[10px] uppercase text-muted-foreground">Admins</p>
                    <p className="text-sm font-bold">{c.stats?.adminCount || 0}</p>
                  </div>
                  <div className="p-2 rounded-lg bg-muted/30">
                    <p className="text-[10px] uppercase text-muted-foreground">Users</p>
                    <p className="text-sm font-bold">{c.stats?.totalUsers || 0}</p>
                  </div>
                  <div className="p-2 rounded-lg bg-muted/30">
                    <p className="text-[10px] uppercase text-muted-foreground">Salesmen</p>
                    <p className="text-sm font-bold text-emerald-500">
                      {c.stats?.salesmanCount || 0}
                    </p>
                  </div>
                  <div className="p-2 rounded-lg bg-muted/30">
                    <p className="text-[10px] uppercase text-muted-foreground">Orders</p>
                    <p className="text-sm font-bold">{c.stats?.totalOrders || 0}</p>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleEnterWorkspace(c)}
                    className="gap-1.5 text-xs flex-1"
                  >
                    Enter Workspace
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>

                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openEditModal(c)}
                      title="Edit company"
                      className="h-8 w-8 p-0"
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleToggleActive(c)}
                      title={c.isActive ? 'Suspend company' : 'Activate company'}
                      className="h-8 w-8 p-0"
                    >
                      <Power
                        className={`h-4 w-4 ${c.isActive ? 'text-amber-500' : 'text-emerald-500'}`}
                      />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDeleteCompany(c)}
                      title="Delete company"
                      className="h-8 w-8 p-0 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-4 w-4 text-rose-500" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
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
    </div>
  );
};

export default Companies;

