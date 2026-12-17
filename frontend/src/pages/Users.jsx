import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  UsersRound,
  Plus,
  Search,
  RefreshCw,
  Edit,
  Trash2,
  Shield,
  UserCheck,
  Mail,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Power,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  Briefcase,
  Building2,
  MapPin,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Card, { CardHeader, CardTitle, CardContent } from '../components/common/ui/Card';
import Button from '../components/common/ui/Button';
import Input from '../components/common/forms/Input';
import Badge from '../components/common/ui/Badge';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../components/common/ui/Table';
import { LoadingSpinner } from '../components/common/ui/Spinner';
import { Modal, ModalFooter } from '../components/common/ui/Modal';
import Select from '../components/common/forms/Select';
import { userAPI } from '../services/api/userAPI';
import { companyAPI } from '../services/api/companyAPI';
import { salesmanAPI } from '../services/api/salesmanAPI';
import { orgAPI } from '../services/api/orgAPI';
import SalesmanTerritoryPicker from '../components/salesman/SalesmanTerritoryPicker';
import { useAuth } from '../context/MongoAuthContext';

const ROLE_META = {
  super_admin: { label: 'Platform Super Admin', variant: 'info', avatarBg: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30', rank: 100 },
  tenant_owner: { label: 'Tenant Owner', variant: 'info', avatarBg: 'bg-violet-500/15 text-violet-400 border-violet-500/30', rank: 90 },
  cxo: { label: 'CXO / Executive', variant: 'destructive', avatarBg: 'bg-fuchsia-500/15 text-fuchsia-400 border-fuchsia-500/30', rank: 80 },
  admin: { label: 'Admin', variant: 'destructive', avatarBg: 'bg-rose-500/15 text-rose-400 border-rose-500/30', rank: 80 },
  dept_manager: { label: 'Dept Manager', variant: 'info', avatarBg: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30', rank: 60 },
  manager: { label: 'Manager', variant: 'info', avatarBg: 'bg-blue-500/15 text-blue-400 border-blue-500/30', rank: 60 },
  team_lead: { label: 'Team Lead', variant: 'accent', avatarBg: 'bg-teal-500/15 text-teal-400 border-teal-500/30', rank: 40 },
  employee: { label: 'Employee / Agent', variant: 'success', avatarBg: 'bg-lime-500/15 text-lime-400 border-lime-500/30', rank: 20 },
  salesman: { label: 'Salesman', variant: 'success', avatarBg: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30', rank: 20 },
  field_agent: { label: 'Field Agent', variant: 'warning', avatarBg: 'bg-amber-500/15 text-amber-400 border-amber-500/30', rank: 20 },
  seller: { label: 'Seller', variant: 'accent', avatarBg: 'bg-purple-500/15 text-purple-400 border-purple-500/30', rank: 20 },
  dealer: { label: 'Dealer', variant: 'primary', avatarBg: 'bg-sky-500/15 text-sky-400 border-sky-500/30', rank: 10 },
  customer: { label: 'Customer', variant: 'secondary', avatarBg: 'bg-slate-500/15 text-slate-300 border-slate-500/30', rank: 10 },
};

const BASE_ROLE_OPTIONS = [
  { value: 'tenant_owner', label: 'Tenant Owner / Company Super Admin' },
  { value: 'cxo', label: 'CXO / Executive Admin' },
  { value: 'admin', label: 'Admin (Company Administrator)' },
  { value: 'dept_manager', label: 'Department Manager' },
  { value: 'manager', label: 'Manager (Operations & Reviews)' },
  { value: 'team_lead', label: 'Team Lead' },
  { value: 'employee', label: 'Employee / Agent' },
  { value: 'salesman', label: 'Salesman (Field Sales & Geofence Check-In)' },
  { value: 'field_agent', label: 'Field Agent' },
  { value: 'seller', label: 'Seller (Shipping Partner)' },
  { value: 'dealer', label: 'Dealer (B2B Shop Account)' },
  { value: 'customer', label: 'Customer (Portal User)' },
];

function formatCompactDate(dateValue) {
  if (!dateValue) return '—';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function generateTempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let pwd = 'Setu@';
  for (let i = 0; i < 6; i++) {
    pwd += chars[Math.floor(Math.random() * chars.length)];
  }
  return pwd;
}

export const Users = () => {
  const { user: currentUser, isSuperAdmin } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState(null);

  const [users, setUsers] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [myCompany, setMyCompany] = useState(null);
  const [companyFilter, setCompanyFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [availableAreas, setAvailableAreas] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [teams, setTeams] = useState([]);

  const [userForm, setUserForm] = useState({
    username: '',
    email: '',
    password: '',
    role: 'salesman',
    tenant_id: '',
    departmentId: '',
    teamId: '',
    jobTitle: '',
    isActive: true,
    assignedAreas: [],
    territoryLocation: { label: '', lat: '', lng: '', radiusKm: 5 },
    shopDetails: { shopName: '', phone: '', gstNumber: '', address: '' },
  });

  const roleOptions = useMemo(() => {
    if (isSuperAdmin) {
      return [
        { value: 'super_admin', label: 'Platform Super Admin' },
        ...BASE_ROLE_OPTIONS,
      ];
    }
    const actorRank = ROLE_META[currentUser?.role]?.rank || 0;
    const allowed = BASE_ROLE_OPTIONS.filter((o) => {
      const targetRank = ROLE_META[o.value]?.rank || 0;
      if (selectedUser && o.value === selectedUser.role) return true;
      return targetRank < actorRank;
    });
    return allowed;
  }, [isSuperAdmin, currentUser?.role, selectedUser]);

  const fetchUsers = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);

      const [response, myCompRes, companiesRes, shopsRes, deptsRes, teamsRes] = await Promise.all([
        userAPI.getUsers({ limit: 500 }),
        companyAPI.getMyCompany().catch(() => null),
        isSuperAdmin ? companyAPI.getCompanies().catch(() => null) : Promise.resolve(null),
        salesmanAPI.adminGetShops().catch(() => null),
        orgAPI.getDepartments().catch(() => null),
        orgAPI.getTeams().catch(() => null),
      ]);

      if (deptsRes?.data?.data?.departments) {
        setDepartments(deptsRes.data.data.departments);
      }
      if (teamsRes?.data?.data?.teams) {
        setTeams(teamsRes.data.data.teams);
      }

      if (myCompRes?.data?.data?.company) {
        setMyCompany(myCompRes.data.data.company);
      }
      if (companiesRes?.data?.data?.companies) {
        setCompanies(companiesRes.data.data.companies);
      }
      if (Array.isArray(shopsRes?.data?.shops)) {
        const areaMap = new Map();
        for (const s of shopsRes.data.shops) {
          const area = String(s.area || '').trim();
          if (!area) continue;
          const prev = areaMap.get(area) || {
            area,
            count: 0,
            lat: s.geofence?.lat ?? '',
            lng: s.geofence?.lng ?? '',
          };
          prev.count += 1;
          areaMap.set(area, prev);
        }
        setAvailableAreas(Array.from(areaMap.values()).sort((a, b) => b.count - a.count));
      }

      const payload = response.data?.data || {};
      const usersData = Array.isArray(payload.users)
        ? payload.users
        : Array.isArray(response.data)
        ? response.data
        : [];

      setUsers(
        usersData.map((u) => ({
          id: u._id || u.user_id || u.id,
          username: u.name || u.username || u.email?.split('@')[0] || 'Unknown',
          email: u.email || '',
          role: u.role || 'customer',
          tenant_id: u.tenant_id || '',
          companyName: u.companyName || u.tenant_id || 'Workspace',
          departmentId: u.departmentId?._id || u.departmentId || '',
          departmentName: u.departmentId?.name || '',
          teamId: u.teamId?._id || u.teamId || '',
          teamName: u.teamId?.name || '',
          jobTitle: u.jobTitle || '',
          assignedAreas: Array.isArray(u.assignedAreas) ? u.assignedAreas : [],
          territoryLocation: u.territoryLocation || null,
          shopDetails: u.shopDetails || { shopName: '', phone: '', gstNumber: '', address: '' },
          status: u.isActive !== false ? 'active' : 'inactive',
          isActive: u.isActive !== false,
          lastLogin: u.lastLogin ? new Date(u.lastLogin) : null,
          createdAt: u.createdAt ? new Date(u.createdAt) : null,
        }))
      );
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          err.response?.data?.detail ||
          err.message ||
          'Failed to load users'
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    fetchUsers();
    const interval = setInterval(() => fetchUsers(true), 30000);
    return () => clearInterval(interval);
  }, [fetchUsers]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [searchQuery, roleFilter, statusFilter, companyFilter, pageSize]);

  const metrics = useMemo(() => {
    const total = users.length;
    const active = users.filter((u) => u.isActive).length;
    const superAdmins = users.filter((u) => u.role === 'super_admin').length;
    const tenantOwners = users.filter((u) => u.role === 'tenant_owner').length;
    const cxos = users.filter((u) => u.role === 'cxo').length;
    const admins = users.filter((u) => u.role === 'admin').length;
    const deptManagers = users.filter((u) => u.role === 'dept_manager').length;
    const managers = users.filter((u) => u.role === 'manager').length;
    const teamLeads = users.filter((u) => u.role === 'team_lead').length;
    const employees = users.filter((u) => u.role === 'employee').length;
    const salesmen = users.filter((u) => u.role === 'salesman').length;
    const fieldAgents = users.filter((u) => u.role === 'field_agent').length;
    const sellers = users.filter((u) => u.role === 'seller').length;
    const dealers = users.filter((u) => u.role === 'dealer').length;
    const customers = users.filter((u) => u.role === 'customer').length;
    return {
      total,
      active,
      superAdmins,
      tenantOwners,
      cxos,
      admins,
      deptManagers,
      managers,
      teamLeads,
      employees,
      salesmen,
      fieldAgents,
      sellers,
      dealers,
      customers,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      const matchesSearch =
        !q ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        (u.companyName || '').toLowerCase().includes(q);
      const matchesRole = roleFilter === 'all' || u.role === roleFilter;
      const matchesStatus = statusFilter === 'all' || u.status === statusFilter;
      const matchesCompany = companyFilter === 'all' || u.tenant_id === companyFilter;
      return matchesSearch && matchesRole && matchesStatus && matchesCompany;
    });
  }, [users, searchQuery, roleFilter, statusFilter, companyFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedUsers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, currentPage, pageSize]);

  const openAddModal = (defaultRole = 'manager') => {
    setShowPassword(false);
    const activeOverride = localStorage.getItem('setu_active_tenant');
    const defaultTenant =
      (activeOverride && activeOverride !== 'all' ? activeOverride : '') ||
      companies[0]?.tenant_id ||
      '';
    setUserForm({
      username: '',
      email: '',
      password: '',
      role: defaultRole,
      tenant_id: defaultTenant,
      departmentId: '',
      teamId: '',
      jobTitle: '',
      isActive: true,
      assignedAreas: [],
      territoryLocation: { label: '', lat: '', lng: '', radiusKm: 5 },
      shopDetails: { shopName: '', phone: '', gstNumber: '', address: '' },
    });
    setShowAddModal(true);
  };

  const handleCreateUser = async (e) => {
    if (e) e.preventDefault();
    if (!userForm.username.trim()) {
      toast.error('Full name is required.');
      return;
    }
    if (!userForm.email.trim()) {
      toast.error('Email address is required.');
      return;
    }
    if (userForm.password.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }

    try {
      setSaving(true);
      const payload = {
        name: userForm.username.trim(),
        email: userForm.email.trim(),
        password: userForm.password,
        role: userForm.role,
        departmentId: userForm.departmentId || null,
        teamId: userForm.teamId || null,
        jobTitle: userForm.jobTitle?.trim() || '',
        ...(isSuperAdmin && userForm.role !== 'super_admin' && userForm.tenant_id
          ? { tenant_id: userForm.tenant_id }
          : {}),
        ...(userForm.role === 'salesman'
          ? {
              assignedAreas: userForm.assignedAreas,
              territoryLocation: userForm.territoryLocation,
            }
          : {}),
        ...(userForm.role === 'customer' || userForm.role === 'dealer'
          ? {
              shopDetails: {
                shopName: userForm.shopDetails?.shopName?.trim() || '',
                phone: userForm.shopDetails?.phone?.trim() || '',
                gstNumber: userForm.shopDetails?.gstNumber?.trim().toUpperCase() || '',
                address: userForm.shopDetails?.address?.trim() || '',
              },
            }
          : {}),
      };
      await userAPI.createUser(payload);

      const roleLabel = ROLE_META[payload.role]?.label || payload.role;
      toast.success(`${roleLabel} "${payload.name}" (${payload.email}) created!`);
      setShowAddModal(false);
      await fetchUsers(true);
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.response?.data?.errors?.[0]?.message ||
        err.message ||
        'Failed to create user';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleEditUser = (user) => {
    setShowPassword(false);
    setSelectedUser(user);
    setUserForm({
      username: user.username,
      email: user.email,
      password: '',
      role: { operator: 'manager', user: 'customer' }[user.role] || user.role,
      tenant_id: user.tenant_id || '',
      departmentId: user.departmentId || '',
      teamId: user.teamId || '',
      jobTitle: user.jobTitle || '',
      isActive: user.isActive,
      assignedAreas: Array.isArray(user.assignedAreas) ? user.assignedAreas : [],
      territoryLocation: user.territoryLocation || { label: '', lat: '', lng: '', radiusKm: 5 },
      shopDetails: user.shopDetails || { shopName: '', phone: '', gstNumber: '', address: '' },
    });
    setShowEditModal(true);
  };

  const handleUpdateUser = async (e) => {
    if (e) e.preventDefault();
    if (!selectedUser) return;
    if (userForm.password && userForm.password.length < 6) {
      toast.error('New password must be at least 6 characters.');
      return;
    }
    try {
      setSaving(true);
      const payload = {
        ...(userForm.username.trim() && { name: userForm.username.trim() }),
        ...(userForm.email.trim() && { email: userForm.email.trim() }),
        ...(userForm.password && { password: userForm.password }),
        ...(userForm.role && { role: userForm.role }),
        departmentId: userForm.departmentId || null,
        teamId: userForm.teamId || null,
        jobTitle: userForm.jobTitle?.trim() || '',
        ...(isSuperAdmin && userForm.role !== 'super_admin' && userForm.tenant_id
          ? { tenant_id: userForm.tenant_id }
          : {}),
        ...(userForm.role === 'salesman'
          ? {
              assignedAreas: userForm.assignedAreas,
              territoryLocation: userForm.territoryLocation,
            }
          : {}),
        ...(userForm.role === 'customer' || userForm.role === 'dealer'
          ? {
              shopDetails: {
                shopName: userForm.shopDetails?.shopName?.trim() || '',
                phone: userForm.shopDetails?.phone?.trim() || '',
                gstNumber: userForm.shopDetails?.gstNumber?.trim().toUpperCase() || '',
                address: userForm.shopDetails?.address?.trim() || '',
              },
            }
          : {}),
        isActive: userForm.isActive,
      };
      await userAPI.updateUser(selectedUser.id, payload);
      toast.success(`Updated "${payload.name || selectedUser.username}" successfully!`);
      setShowEditModal(false);
      setSelectedUser(null);
      await fetchUsers(true);
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.response?.data?.errors?.[0]?.message ||
        err.message ||
        'Failed to update user';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (targetUser) => {
    if (String(targetUser.id) === String(currentUser?._id || currentUser?.id)) {
      toast.error('You cannot deactivate your own admin account.');
      return;
    }
    try {
      setTogglingId(targetUser.id);
      await userAPI.updateUser(targetUser.id, { isActive: !targetUser.isActive });
      toast.success(
        `${targetUser.username} is now ${!targetUser.isActive ? 'active' : 'inactive'}`
      );
      await fetchUsers(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update status');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteUser = async (targetUser) => {
    if (String(targetUser.id) === String(currentUser?._id || currentUser?.id)) {
      toast.error('You cannot delete your own logged-in account.');
      return;
    }
    if (!window.confirm(`Delete user "${targetUser.username}" (${targetUser.email})?`)) {
      return;
    }
    try {
      setSaving(true);
      await userAPI.deleteUser(targetUser.id);
      toast.success(`Deleted user "${targetUser.username}"`);
      await fetchUsers(true);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to delete user';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const copyText = async (text, label = 'Copied') => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label}: ${text}`);
    } catch {
      toast.error('Clipboard permission denied');
    }
  };

  const roleTabs = [
    { id: 'all', label: 'All', count: metrics.total },
    ...(isSuperAdmin
      ? [{ id: 'super_admin', label: 'Super Admin', count: metrics.superAdmins }]
      : []),
    ...(metrics.tenantOwners > 0 ? [{ id: 'tenant_owner', label: 'Tenant Owner', count: metrics.tenantOwners }] : []),
    ...(metrics.cxos > 0 ? [{ id: 'cxo', label: 'CXO', count: metrics.cxos }] : []),
    { id: 'admin', label: 'Admin', count: metrics.admins },
    ...(metrics.deptManagers > 0 ? [{ id: 'dept_manager', label: 'Dept Manager', count: metrics.deptManagers }] : []),
    { id: 'manager', label: 'Manager', count: metrics.managers },
    ...(metrics.teamLeads > 0 ? [{ id: 'team_lead', label: 'Team Lead', count: metrics.teamLeads }] : []),
    ...(metrics.employees > 0 ? [{ id: 'employee', label: 'Employee', count: metrics.employees }] : []),
    { id: 'salesman', label: 'Salesman', count: metrics.salesmen },
    { id: 'seller', label: 'Seller', count: metrics.sellers },
    { id: 'dealer', label: 'Dealer', count: metrics.dealers },
    { id: 'customer', label: 'Customer', count: metrics.customers },
  ];

  const hasActiveFilters =
    searchQuery || roleFilter !== 'all' || statusFilter !== 'all' || companyFilter !== 'all';

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight">
              User Management
            </h1>
            {myCompany?.name && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                <Building2 className="h-3.5 w-3.5" />
                {myCompany.name}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            {isSuperAdmin
              ? 'Manage users and Company Admins across all workspaces'
              : 'Manage users, roles, and portal access within your company only'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={() => fetchUsers()} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button size="sm" onClick={() => openAddModal(isSuperAdmin ? 'admin' : 'manager')}>
            <Plus className="h-4 w-4 mr-1.5" />
            Add User
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border/80">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Total Accounts
              </p>
              <p className="text-3xl font-bold font-heading mt-1.5">{metrics.total}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {metrics.dealers} dealers • {metrics.customers} customers • {metrics.sellers} sellers
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center text-blue-500 flex-shrink-0">
              <UsersRound className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Active Users
              </p>
              <p className="text-3xl font-bold font-heading mt-1.5 text-emerald-500">
                {metrics.active}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {metrics.total > 0
                  ? `${Math.round((metrics.active / metrics.total) * 100)}% enabled`
                  : '0% enabled'}
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-500 flex-shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Sales Team
              </p>
              <p className="text-3xl font-bold font-heading mt-1.5">
                {metrics.salesmen}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Active field salesmen
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/25 flex items-center justify-center text-amber-500 flex-shrink-0">
              <Briefcase className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Leadership &amp; Managers
              </p>
              <p className="text-3xl font-bold font-heading mt-1.5">
                {metrics.tenantOwners + metrics.cxos + metrics.admins + metrics.deptManagers + metrics.managers + metrics.teamLeads}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {metrics.tenantOwners + metrics.cxos + metrics.admins} execs · {metrics.deptManagers + metrics.managers + metrics.teamLeads} leads
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/25 flex items-center justify-center text-rose-500 flex-shrink-0">
              <Shield className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Role Tabs + Search & Status Filter Bar */}
      <Card className="border-border/80">
        <CardContent className="p-4 sm:p-5 space-y-4">
          {/* Role Quick Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {roleTabs.map((tab) => {
              const active = roleFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoleFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-bold ${
                      active
                        ? 'bg-white/25 text-white'
                        : 'bg-background/80 text-muted-foreground'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search & Status Dropdown Row */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search by name, email, or role..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-10 pl-9 pr-8 rounded-lg border border-input bg-background text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {isSuperAdmin && companies.length > 0 && (
              <div className="relative sm:w-52">
                <select
                  value={companyFilter}
                  onChange={(e) => setCompanyFilter(e.target.value)}
                  className="w-full h-10 appearance-none pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
                >
                  <option value="all">All Companies</option>
                  {companies.map((c) => (
                    <option key={c.tenant_id} value={c.tenant_id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}

            <div className="relative sm:w-44">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full h-10 appearance-none pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>
              <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setRoleFilter('all');
                  setStatusFilter('all');
                  setCompanyFilter('all');
                }}
                className="h-10 text-xs"
              >
                <X className="h-3.5 w-3.5 mr-1" />
                Clear
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Users Table Card */}
      <Card className="border-border/80 overflow-hidden">
        <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base font-heading font-bold">
              Users Directory ({filteredUsers.length})
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Showing {paginatedUsers.length} of {filteredUsers.length} matching accounts
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Rows:</span>
            <div className="relative">
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="h-8 appearance-none pl-2.5 pr-7 rounded-md border border-input bg-background text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="py-12">
              <LoadingSpinner text="Loading users..." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="pl-5">User</TableHead>
                    <TableHead>Email</TableHead>
                    {isSuperAdmin && <TableHead>Company</TableHead>}
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="whitespace-nowrap">Last Login</TableHead>
                    <TableHead className="whitespace-nowrap">Created</TableHead>
                    <TableHead className="text-right pr-5">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedUsers.map((u) => {
                    const meta = ROLE_META[u.role] || {
                      label: u.role,
                      variant: 'secondary',
                      avatarBg: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
                    };
                    const isSelf =
                      String(u.id) === String(currentUser?._id || currentUser?.id);

                    return (
                      <TableRow key={u.id} className="hover:bg-muted/20 transition-colors">
                        <TableCell className="pl-5">
                          <div className="flex items-center gap-3 min-w-[180px]">
                            <div
                              className={`w-9 h-9 rounded-full border flex items-center justify-center text-xs font-bold flex-shrink-0 ${meta.avatarBg}`}
                            >
                              {getInitials(u.username)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="font-semibold text-sm text-foreground truncate max-w-[190px]">
                                  {u.username}
                                </p>
                                {isSelf && (
                                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-primary/15 text-primary font-semibold">
                                    You
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="flex items-center gap-1.5 min-w-[200px]">
                            <Mail className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                            <span className="text-xs font-mono text-muted-foreground truncate max-w-[230px]">
                              {u.email}
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText(u.email, 'Email copied')}
                              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition"
                              title="Copy email"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                          </div>
                        </TableCell>

                        {isSuperAdmin && (
                          <TableCell className="whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground/90 bg-muted/50 px-2 py-0.5 rounded-md border border-border/60">
                              <Building2 className="h-3 w-3 text-blue-500" />
                              {u.companyName}
                            </span>
                          </TableCell>
                        )}

                        <TableCell className="whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant={meta.variant}>{meta.label}</Badge>
                            {(u.departmentName || u.teamName || u.jobTitle) && (
                              <span className="text-[10px] text-muted-foreground">
                                {[u.jobTitle, u.departmentName, u.teamName].filter(Boolean).join(' · ')}
                              </span>
                            )}
                            {u.role === 'salesman' && (u.assignedAreas?.length > 0 || u.territoryLocation?.label) && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-500">
                                <MapPin className="h-3 w-3 shrink-0" />
                                <span className="truncate max-w-[150px]">
                                  {u.assignedAreas?.length > 0
                                    ? u.assignedAreas.join(', ')
                                    : u.territoryLocation.label}
                                </span>
                              </span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="whitespace-nowrap">
                          <button
                            type="button"
                            disabled={togglingId === u.id || isSelf}
                            onClick={() => handleToggleActive(u)}
                            title={
                              isSelf
                                ? 'Current active session'
                                : 'Click to toggle active status'
                            }
                            className="disabled:opacity-70"
                          >
                            <Badge variant={u.isActive ? 'success' : 'muted'}>
                              <span
                                className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
                                  u.isActive ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                              />
                              {togglingId === u.id
                                ? 'Updating...'
                                : u.isActive
                                ? 'Active'
                                : 'Inactive'}
                            </Badge>
                          </button>
                        </TableCell>

                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                          {u.lastLogin ? formatCompactDate(u.lastLogin) : 'Never'}
                        </TableCell>

                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                          {formatCompactDate(u.createdAt)}
                        </TableCell>

                        <TableCell className="pr-5">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEditUser(u)}
                              title="Edit user"
                              className="h-8 w-8 p-0"
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={isSelf || togglingId === u.id}
                              onClick={() => handleToggleActive(u)}
                              title={u.isActive ? 'Deactivate user' : 'Activate user'}
                              className="h-8 w-8 p-0"
                            >
                              <Power
                                className={`h-4 w-4 ${
                                  u.isActive ? 'text-amber-500' : 'text-emerald-500'
                                }`}
                              />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={isSelf}
                              onClick={() => handleDeleteUser(u)}
                              title="Delete user"
                              className="h-8 w-8 p-0 hover:bg-rose-500/10"
                            >
                              <Trash2 className="h-4 w-4 text-rose-500" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}

                  {paginatedUsers.length === 0 && (
                    <TableRow>
                      <TableCell
                        colSpan={7}
                        className="text-center py-12 text-muted-foreground text-sm"
                      >
                        No users match your search or filters.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Pagination Footer */}
          {!loading && filteredUsers.length > 0 && (
            <div className="px-5 py-3.5 border-t border-border/70 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>
                Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong> (
                {filteredUsers.length} total users)
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-2.5"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 px-2.5"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add User Modal */}
      <Modal
        isOpen={showAddModal}
        title="Create User Account"
        description="Assign login credentials, role, and territory"
        size={userForm.role === 'salesman' ? 'lg' : 'default'}
        onClose={() => setShowAddModal(false)}
      >
        <form onSubmit={handleCreateUser} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
          <Input
            label="Full Name"
            value={userForm.username}
            onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
            placeholder="e.g. Rahul Patil"
            required
          />
          <Input
            label="Email Address"
            type="email"
            autoComplete="off"
            value={userForm.email}
            onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
            placeholder="e.g. rahul.sales@company.com"
            required
          />

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium">Password</label>
              <button
                type="button"
                onClick={() => {
                  const generated = generateTempPassword();
                  setUserForm({ ...userForm, password: generated });
                  setShowPassword(true);
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <KeyRound className="h-3 w-3" />
                Generate Password
              </button>
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                placeholder="Minimum 6 characters"
                required
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 pr-10 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <Select
            label="Role"
            value={userForm.role}
            onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
            options={roleOptions}
          />

          {userForm.role !== 'super_admin' && userForm.role !== 'customer' && userForm.role !== 'dealer' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Select
                label="Department (Optional)"
                value={userForm.departmentId}
                onChange={(e) => setUserForm({ ...userForm, departmentId: e.target.value, teamId: '' })}
                options={[
                  { value: '', label: 'Unassigned' },
                  ...departments.map((d) => ({ value: d._id, label: `${d.name} (${d.code})` })),
                ]}
              />
              <Select
                label="Team (Optional)"
                value={userForm.teamId}
                onChange={(e) => setUserForm({ ...userForm, teamId: e.target.value })}
                options={[
                  { value: '', label: 'Unassigned' },
                  ...teams
                    .filter((t) => !userForm.departmentId || String(t.departmentId?._id || t.departmentId) === String(userForm.departmentId))
                    .map((t) => ({ value: t._id, label: `${t.name} (${t.code})` })),
                ]}
              />
              <Input
                label="Job Title (Optional)"
                value={userForm.jobTitle}
                onChange={(e) => setUserForm({ ...userForm, jobTitle: e.target.value })}
                placeholder="e.g. Regional Head"
              />
            </div>
          )}

          {isSuperAdmin && userForm.role !== 'super_admin' && companies.length > 0 && (
            <Select
              label="Company Workspace"
              value={userForm.tenant_id}
              onChange={(e) => setUserForm({ ...userForm, tenant_id: e.target.value })}
              options={companies.map((c) => ({
                value: c.tenant_id,
                label: `${c.name} (${c.code})`,
              }))}
            />
          )}

          {(userForm.role === 'customer' || userForm.role === 'dealer') && (
            <div className="space-y-3 p-3.5 rounded-xl border border-border bg-muted/20">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Shop / Dealer Details (Used for Unified Dealer Matching)
              </p>
              <Input
                label="Shop Name"
                value={userForm.shopDetails?.shopName || ''}
                onChange={(e) =>
                  setUserForm((prev) => ({
                    ...prev,
                    shopDetails: { ...(prev.shopDetails || {}), shopName: e.target.value },
                  }))
                }
                placeholder="e.g. A1 COLLECTION VILEPARLE (EVM)"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Phone"
                  value={userForm.shopDetails?.phone || ''}
                  onChange={(e) =>
                    setUserForm((prev) => ({
                      ...prev,
                      shopDetails: { ...(prev.shopDetails || {}), phone: e.target.value },
                    }))
                  }
                  placeholder="e.g. +91 98201 00101"
                />
                <Input
                  label="GSTIN (Optional)"
                  value={userForm.shopDetails?.gstNumber || ''}
                  onChange={(e) =>
                    setUserForm((prev) => ({
                      ...prev,
                      shopDetails: { ...(prev.shopDetails || {}), gstNumber: e.target.value },
                    }))
                  }
                  placeholder="e.g. 27ABCDE1234F1Z5"
                />
              </div>
              <Input
                label="Shop Address (Optional)"
                value={userForm.shopDetails?.address || ''}
                onChange={(e) =>
                  setUserForm((prev) => ({
                    ...prev,
                    shopDetails: { ...(prev.shopDetails || {}), address: e.target.value },
                  }))
                }
                placeholder="Shop address"
              />
            </div>
          )}

          {userForm.role === 'salesman' && (
            <SalesmanTerritoryPicker
              compact
              assignedAreas={userForm.assignedAreas}
              territoryLocation={userForm.territoryLocation}
              availableAreas={availableAreas}
              onChange={({ assignedAreas, territoryLocation }) =>
                setUserForm((prev) => ({ ...prev, assignedAreas, territoryLocation }))
              }
            />
          )}

          <ModalFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAddModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Creating...' : 'Create User'}
            </Button>
          </ModalFooter>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        isOpen={showEditModal}
        title="Edit User Account"
        description={selectedUser ? `Updating ${selectedUser.email}` : ''}
        size={userForm.role === 'salesman' ? 'lg' : 'default'}
        onClose={() => {
          setShowEditModal(false);
          setSelectedUser(null);
        }}
      >
        <form onSubmit={handleUpdateUser} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
          <Input
            label="Full Name"
            value={userForm.username}
            onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
            placeholder="Enter full name"
            required
          />
          <Input
            label="Email Address"
            type="email"
            value={userForm.email}
            onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
            placeholder="Enter email"
            required
          />

          <div>
            <label className="block text-sm font-medium mb-2">
              Reset Password (leave blank to keep current)
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                placeholder="Enter new password (optional)"
                className="flex h-10 w-full rounded-lg border border-input bg-background px-3 pr-10 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <Select
            label="Role"
            value={userForm.role}
            onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
            options={roleOptions}
          />

          {userForm.role !== 'super_admin' && userForm.role !== 'customer' && userForm.role !== 'dealer' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Select
                label="Department (Optional)"
                value={userForm.departmentId}
                onChange={(e) => setUserForm({ ...userForm, departmentId: e.target.value, teamId: '' })}
                options={[
                  { value: '', label: 'Unassigned' },
                  ...departments.map((d) => ({ value: d._id, label: `${d.name} (${d.code})` })),
                ]}
              />
              <Select
                label="Team (Optional)"
                value={userForm.teamId}
                onChange={(e) => setUserForm({ ...userForm, teamId: e.target.value })}
                options={[
                  { value: '', label: 'Unassigned' },
                  ...teams
                    .filter((t) => !userForm.departmentId || String(t.departmentId?._id || t.departmentId) === String(userForm.departmentId))
                    .map((t) => ({ value: t._id, label: `${t.name} (${t.code})` })),
                ]}
              />
              <Input
                label="Job Title (Optional)"
                value={userForm.jobTitle}
                onChange={(e) => setUserForm({ ...userForm, jobTitle: e.target.value })}
                placeholder="e.g. Regional Head"
              />
            </div>
          )}

          {isSuperAdmin && userForm.role !== 'super_admin' && companies.length > 0 && (
            <Select
              label="Company Workspace"
              value={userForm.tenant_id}
              onChange={(e) => setUserForm({ ...userForm, tenant_id: e.target.value })}
              options={companies.map((c) => ({
                value: c.tenant_id,
                label: `${c.name} (${c.code})`,
              }))}
            />
          )}

          {(userForm.role === 'customer' || userForm.role === 'dealer') && (
            <div className="space-y-3 p-3.5 rounded-xl border border-border bg-muted/20">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Shop / Dealer Details
              </p>
              <Input
                label="Shop Name"
                value={userForm.shopDetails?.shopName || ''}
                onChange={(e) =>
                  setUserForm((prev) => ({
                    ...prev,
                    shopDetails: { ...(prev.shopDetails || {}), shopName: e.target.value },
                  }))
                }
                placeholder="Shop name"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Phone"
                  value={userForm.shopDetails?.phone || ''}
                  onChange={(e) =>
                    setUserForm((prev) => ({
                      ...prev,
                      shopDetails: { ...(prev.shopDetails || {}), phone: e.target.value },
                    }))
                  }
                  placeholder="+91 ..."
                />
                <Input
                  label="GSTIN"
                  value={userForm.shopDetails?.gstNumber || ''}
                  onChange={(e) =>
                    setUserForm((prev) => ({
                      ...prev,
                      shopDetails: { ...(prev.shopDetails || {}), gstNumber: e.target.value },
                    }))
                  }
                  placeholder="GSTIN"
                />
              </div>
              <Input
                label="Shop Address"
                value={userForm.shopDetails?.address || ''}
                onChange={(e) =>
                  setUserForm((prev) => ({
                    ...prev,
                    shopDetails: { ...(prev.shopDetails || {}), address: e.target.value },
                  }))
                }
                placeholder="Shop address"
              />
            </div>
          )}

          {userForm.role === 'salesman' && (
            <SalesmanTerritoryPicker
              compact
              assignedAreas={userForm.assignedAreas}
              territoryLocation={userForm.territoryLocation}
              availableAreas={availableAreas}
              onChange={({ assignedAreas, territoryLocation }) =>
                setUserForm((prev) => ({ ...prev, assignedAreas, territoryLocation }))
              }
            />
          )}

          <label className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/20 cursor-pointer">
            <div>
              <p className="text-sm font-medium">Account Active</p>
              <p className="text-xs text-muted-foreground">
                Inactive users cannot sign in to any portal
              </p>
            </div>
            <input
              type="checkbox"
              checked={userForm.isActive}
              onChange={(e) => setUserForm({ ...userForm, isActive: e.target.checked })}
              className="h-4 w-4 accent-emerald-500"
            />
          </label>

          <ModalFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setShowEditModal(false);
                setSelectedUser(null);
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

export default Users;
