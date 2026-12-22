import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Building2,
  Plus,
  Mail,
  Phone,
  MapPin,
  Clock,
  Star,
  Edit3,
  Trash2,
  BarChart3,
  ListChecks,
  CheckCircle2,
  XCircle,
  Search,
  RefreshCw,
  ArrowRightCircle,
  ChevronDown,
  TrendingUp,
} from 'lucide-react';
import apiClient from '@/services/api/baseAPI';
import Card, { CardHeader, CardTitle, CardContent } from '@/components/common/ui/Card';
import Button from '@/components/common/ui/Button';
import Badge from '@/components/common/ui/Badge';
import Modal from '@/components/common/ui/Modal';
import Input from '@/components/common/forms/Input';
import MetricCard from '@/components/common/charts/MetricCard';
import LineChart from '@/components/common/charts/LineChart';
import PieChart from '@/components/common/charts/PieChart';
import BarChart from '@/components/common/charts/BarChart';
import { cn } from '@/utils/helpers';

const INITIAL_FORM_DATA = {
  name: '',
  contact_email: '',
  contact_phone: '',
  address: '',
  lead_time_days: 7,
  rating: 4.5,
  isActive: true,
};

const EmptyChartCard = ({ title, message, icon: Icon = BarChart3 }) => (
  <Card>
    <CardHeader className="pb-3 border-b border-border/60">
      <CardTitle className="text-sm font-bold tracking-tight">{title}</CardTitle>
    </CardHeader>
    <CardContent>
      <div className="h-[300px] flex flex-col items-center justify-center text-center px-6">
        <div className="w-12 h-12 rounded-2xl bg-muted/60 border border-border/60 flex items-center justify-center mb-3 text-muted-foreground">
          <Icon className="h-5 w-5" />
        </div>
        <p className="text-sm font-medium text-foreground">No supplier analytics yet</p>
        <p className="text-xs text-muted-foreground mt-1 max-w-xs">{message}</p>
      </div>
    </CardContent>
  </Card>
);

const SupplierFormFields = ({ data, setData, activeLabel }) => (
  <>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Input
        label="Supplier Name *"
        value={data.name}
        onChange={(e) => setData({ ...data, name: e.target.value })}
        placeholder="e.g., Apex Logistics Partners"
        required
      />
      <Input
        label="Contact Email"
        type="email"
        value={data.contact_email}
        onChange={(e) => setData({ ...data, contact_email: e.target.value })}
        placeholder="orders@supplier.com"
      />
      <Input
        label="Contact Phone"
        value={data.contact_phone}
        onChange={(e) => setData({ ...data, contact_phone: e.target.value })}
        placeholder="+91 98765 43210"
      />
      <Input
        label="Business Address"
        value={data.address}
        onChange={(e) => setData({ ...data, address: e.target.value })}
        placeholder="Warehouse 12, Industrial Estate, Mumbai"
      />

      <div className="w-full">
        <label className="block text-sm font-medium mb-2 text-foreground">
          Lead Time (days)
        </label>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={365}
            value={data.lead_time_days}
            onChange={(e) =>
              setData({
                ...data,
                lead_time_days: Math.max(1, Math.min(365, Number(e.target.value) || 1)),
              })
            }
            className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() =>
              setData((f) => ({
                ...f,
                lead_time_days: Math.max(1, Number(f.lead_time_days) - 1),
              }))
            }
            aria-label="Decrease lead time"
          >
            -
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() =>
              setData((f) => ({
                ...f,
                lead_time_days: Math.min(365, Number(f.lead_time_days) + 1),
              }))
            }
            aria-label="Increase lead time"
          >
            +
          </Button>
        </div>
      </div>

      <div className="w-full">
        <label className="block text-sm font-medium mb-2 text-foreground">
          Rating (0 - 5)
        </label>
        <input
          type="number"
          min={0}
          max={5}
          step={0.1}
          value={data.rating}
          onChange={(e) =>
            setData({
              ...data,
              rating: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
            })
          }
          className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
    </div>

    <label className="inline-flex items-center gap-2.5 cursor-pointer select-none pt-1">
      <input
        type="checkbox"
        checked={data.isActive}
        onChange={(e) => setData({ ...data, isActive: e.target.checked })}
        className="w-4 h-4 rounded border-input accent-primary"
      />
      <span className="text-sm font-medium text-foreground">{activeLabel}</span>
    </label>
  </>
);

export const Suppliers = () => {
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [showAddModal, setShowAddModal] = useState(false);
  const [formData, setFormData] = useState(INITIAL_FORM_DATA);

  const [editingSupplier, setEditingSupplier] = useState(null);
  const [editFormData, setEditFormData] = useState({
    name: '',
    contact_email: '',
    contact_phone: '',
    address: '',
    lead_time_days: 7,
    rating: 4.5,
    isActive: true,
  });

  const [supplierToDelete, setSupplierToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const normalizeSupplier = (s) => ({
    ...s,
    id: s.id || s._id,
    contact_email: s.contact_email ?? s.email ?? '',
    contact_phone: s.contact_phone ?? s.phone ?? '',
    leadTimeDays: Number(s.leadTimeDays ?? s.lead_time_days) || 7,
    rating: s.rating !== undefined && s.rating !== null ? Number(s.rating) : 4.5,
    isActive: s.isActive !== undefined ? Boolean(s.isActive) : true,
  });

  const fetchSuppliers = async (isManualRefresh = false) => {
    try {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      const response = await apiClient.get('/api/suppliers');
      const rawList = response.data?.data?.suppliers || response.data?.suppliers || [];
      setSuppliers(rawList.map(normalizeSupplier));

      if (isManualRefresh) {
        toast.success('Supplier directory refreshed');
      }
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Failed to load suppliers';
      toast.error(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchSuppliers(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOpenEdit = (supplier) => {
    setEditingSupplier(supplier);
    setEditFormData({
      name: supplier.name || '',
      contact_email: supplier.contact_email || '',
      contact_phone: supplier.contact_phone || '',
      address: supplier.address || '',
      lead_time_days: Number(supplier.leadTimeDays ?? 7),
      rating: Number(supplier.rating ?? 4.5),
      isActive: supplier.isActive !== undefined ? Boolean(supplier.isActive) : true,
    });
  };

  const handleCreateSupplier = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error('Supplier name is required');
      return;
    }

    try {
      setSubmitting(true);
      await apiClient.post('/api/suppliers', {
        name: formData.name.trim(),
        email: formData.contact_email.trim(),
        phone: formData.contact_phone.trim(),
        address: formData.address.trim(),
        leadTimeDays: Number(formData.lead_time_days) || 7,
        rating: Number(formData.rating) || 4.5,
        isActive: formData.isActive,
      });

      toast.success(`Supplier "${formData.name.trim()}" created`);
      setFormData(INITIAL_FORM_DATA);
      setShowAddModal(false);
      await fetchSuppliers(false);
      setActiveTab('list');
    } catch (err) {
      toast.error(err.response?.data?.error || err.message || 'Failed to create supplier');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateSupplier = async (e) => {
    e.preventDefault();
    if (!editingSupplier) return;

    if (!editFormData.name.trim()) {
      toast.error('Supplier name is required');
      return;
    }

    try {
      setSubmitting(true);
      await apiClient.put(`/api/suppliers/${editingSupplier.id}`, {
        name: editFormData.name.trim(),
        email: editFormData.contact_email.trim(),
        phone: editFormData.contact_phone.trim(),
        address: editFormData.address.trim(),
        leadTimeDays: Number(editFormData.lead_time_days) || 7,
        rating: Number(editFormData.rating) || 4.5,
        isActive: editFormData.isActive,
      });

      toast.success(`Supplier "${editFormData.name.trim()}" updated`);
      setEditingSupplier(null);
      await fetchSuppliers(false);
    } catch (err) {
      toast.error(err.response?.data?.error || err.message || 'Failed to update supplier');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConvertLegacySupplier = async (supplier) => {
    try {
      await apiClient.post('/api/suppliers', {
        name: supplier.name,
        email: supplier.contact_email || `${supplier.name.toLowerCase().replace(/[^a-z0-9]/g, '')}@supplier.com`,
        phone: supplier.contact_phone || '',
        address: supplier.address || '',
        leadTimeDays: supplier.leadTimeDays || 7,
        rating: supplier.rating || 4.5,
        isActive: true,
      });
      toast.success(`Supplier "${supplier.name}" converted to managed supplier`);
      await fetchSuppliers(false);
    } catch (err) {
      toast.error(err.response?.data?.error || err.message || 'Failed to convert legacy supplier');
    }
  };

  const handleConfirmDelete = async () => {
    if (!supplierToDelete) return;
    try {
      setDeleting(true);
      await apiClient.delete(`/api/suppliers/${supplierToDelete.id}`);
      toast.success(`Supplier "${supplierToDelete.name}" deleted`);
      setSupplierToDelete(null);
      await fetchSuppliers(false);
    } catch (err) {
      toast.error(err.response?.data?.error || err.message || 'Failed to delete supplier');
    } finally {
      setDeleting(false);
    }
  };

  const overview = useMemo(() => {
    const total = suppliers.length;
    const active = suppliers.filter((s) => s.isActive).length;
    const inactive = Math.max(0, total - active);
    const withEmail = suppliers.filter((s) => Boolean(s.contact_email)).length;

    const avgLeadTime =
      total > 0
        ? (
            suppliers.reduce((sum, s) => sum + (Number(s.leadTimeDays) || 7), 0) / total
          ).toFixed(1)
        : '0';

    const avgRating =
      total > 0
        ? (
            suppliers.reduce((sum, s) => sum + (Number(s.rating) || 4.5), 0) / total
          ).toFixed(1)
        : '—';

    const statusData =
      total > 0
        ? [
            { name: 'Active', value: active },
            { name: 'Inactive', value: inactive },
          ].filter((item) => item.value > 0)
        : [];

    // Group actual supplier records by creation month rather than synthesizing mock curve data
    const monthCounts = new Map();
    suppliers.forEach((s) => {
      const dt = s.createdAt ? new Date(s.createdAt) : new Date();
      const key = Number.isNaN(dt.getTime())
        ? 'Current'
        : dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      monthCounts.set(key, (monthCounts.get(key) || 0) + 1);
    });

    let cumulative = 0;
    const trendData = Array.from(monthCounts.entries()).map(([month, added]) => {
      cumulative += added;
      return { month, added, total: cumulative };
    });

    const leadTimeBars = suppliers
      .slice(0, 8)
      .map((s) => ({
        name: s.name.length > 16 ? `${s.name.slice(0, 14)}...` : s.name,
        days: Number(s.leadTimeDays) || 7,
      }));

    return {
      total,
      active,
      inactive,
      withEmail,
      avgLeadTime,
      avgRating,
      statusData,
      trendData,
      leadTimeBars,
    };
  }, [suppliers]);

  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (statusFilter === 'active' && !s.isActive) return false;
      if (statusFilter === 'inactive' && s.isActive) return false;
      if (!q) return true;
      return (
        s.name?.toLowerCase().includes(q) ||
        s.contact_email?.toLowerCase().includes(q) ||
        s.contact_phone?.toLowerCase().includes(q) ||
        s.address?.toLowerCase().includes(q)
      );
    });
  }, [suppliers, searchQuery, statusFilter]);

  const tabs = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'list', label: `Supplier Directory (${suppliers.length})`, icon: ListChecks },
  ];

  const openAddModal = () => {
    setFormData(INITIAL_FORM_DATA);
    setShowAddModal(true);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              Supplier Management
            </h1>
            <Badge variant="primary" className="text-[11px] font-semibold">
              {overview.total} {overview.total === 1 ? 'Partner' : 'Partners'}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Manage procurement partners, lead times, contact channels, and reliability metrics.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchSuppliers(true)}
            disabled={refreshing}
            className="gap-2"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={openAddModal}
            className="gap-2"
          >
            <Plus className="h-4 w-4" />
            Add Supplier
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

      {/* Loading Skeleton */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-28 rounded-xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                <MetricCard
                  title="Total Suppliers"
                  value={overview.total}
                  icon={Building2}
                  variant="primary"
                />
                <MetricCard
                  title="Active Suppliers"
                  value={overview.active}
                  icon={CheckCircle2}
                  variant="success"
                />
                <MetricCard
                  title="Avg Lead Time"
                  value={`${overview.avgLeadTime} days`}
                  icon={Clock}
                  variant="secondary"
                />
                <MetricCard
                  title="Contacts Available"
                  value={`${overview.withEmail}/${overview.total}`}
                  icon={Mail}
                  variant="accent"
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {overview.statusData.length > 0 ? (
                  <PieChart title="Active vs Inactive" data={overview.statusData} height={300} />
                ) : (
                  <EmptyChartCard
                    title="Active vs Inactive"
                    icon={Building2}
                    message="Add your first supplier to visualize active and inactive vendor distribution."
                  />
                )}

                {overview.trendData.length > 0 ? (
                  <LineChart
                    title="Supplier Onboarding Trend"
                    data={overview.trendData}
                    lines={[
                      { dataKey: 'total', name: 'Cumulative Suppliers', color: '#3b82f6' },
                      { dataKey: 'added', name: 'Added in Month', color: '#10b981' },
                    ]}
                    height={300}
                  />
                ) : (
                  <EmptyChartCard
                    title="Supplier Onboarding Trend"
                    icon={TrendingUp}
                    message="Onboarding history appears automatically once suppliers are registered."
                  />
                )}
              </div>

              {overview.leadTimeBars.length > 0 ? (
                <BarChart
                  title="Lead Times by Supplier (days)"
                  data={overview.leadTimeBars}
                  bars={[{ dataKey: 'days', name: 'Lead Time (days)', color: 'hsl(var(--primary))' }]}
                  height={280}
                />
              ) : (
                <EmptyChartCard
                  title="Lead Times by Supplier (days)"
                  icon={Clock}
                  message="Supplier fulfillment lead times will compare here after vendors are added."
                />
              )}
            </div>
          )}

          {/* DIRECTORY TAB */}
          {activeTab === 'list' && (
            <div className="space-y-5">
              {/* Filter Bar */}
              <Card>
                <CardContent className="p-4">
                  <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
                    <div className="relative flex-1">
                      <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by supplier name, email, phone, or address..."
                        className="w-full h-10 pl-9 pr-4 rounded-lg border border-input bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </div>

                    <div className="relative w-full md:w-48">
                      <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                      >
                        <option value="all">All Statuses</option>
                        <option value="active">Active Only</option>
                        <option value="inactive">Inactive Only</option>
                      </select>
                      <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>

                    <span className="text-xs text-muted-foreground whitespace-nowrap self-center px-1">
                      Showing {filteredSuppliers.length} of {suppliers.length}
                    </span>
                  </div>
                </CardContent>
              </Card>

              {/* Empty Directory State */}
              {filteredSuppliers.length === 0 ? (
                <Card>
                  <CardContent className="py-14 flex flex-col items-center justify-center text-center">
                    <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-4">
                      <Building2 className="h-7 w-7" />
                    </div>
                    <h3 className="text-lg font-semibold text-foreground">
                      {suppliers.length === 0 ? 'No suppliers registered yet' : 'No matching suppliers'}
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1 max-w-md">
                      {suppliers.length === 0
                        ? 'Create your first procurement partner to track lead times, ratings, and restock contacts.'
                        : 'Try clearing your search term or switching the status filter.'}
                    </p>
                    <div className="mt-5 flex items-center gap-2.5">
                      {suppliers.length === 0 ? (
                        <Button onClick={openAddModal} className="gap-2">
                          <Plus className="h-4 w-4" />
                          Add First Supplier
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          onClick={() => {
                            setSearchQuery('');
                            setStatusFilter('all');
                          }}
                        >
                          Clear Filters
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredSuppliers.map((supplier) => {
                    const isLegacy = supplier.source === 'products_legacy';
                    return (
                      <Card
                        key={supplier.id}
                        className="hover:border-primary/40 transition-all duration-200 flex flex-col justify-between"
                      >
                        <CardContent className="p-5 space-y-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0 font-bold text-sm">
                                {supplier.name?.slice(0, 2).toUpperCase() || 'SP'}
                              </div>
                              <div className="min-w-0">
                                <h3 className="text-base font-semibold text-foreground truncate">
                                  {supplier.name}
                                </h3>
                                <div className="flex flex-wrap items-center gap-2 mt-1">
                                  <Badge variant={supplier.isActive ? 'success' : 'secondary'}>
                                    {supplier.isActive ? (
                                      <span className="inline-flex items-center gap-1">
                                        <CheckCircle2 className="h-3 w-3" /> Active
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1">
                                        <XCircle className="h-3 w-3" /> Inactive
                                      </span>
                                    )}
                                  </Badge>
                                  {isLegacy && (
                                    <Badge variant="warning">Legacy Record</Badge>
                                  )}
                                  <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-500">
                                    <Star className="h-3.5 w-3.5 fill-amber-500" />
                                    {Number(supplier.rating ?? 4.5).toFixed(1)}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {isLegacy && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleConvertLegacySupplier(supplier)}
                                  title="Convert legacy record to managed supplier"
                                  className="gap-1.5 text-xs"
                                >
                                  <ArrowRightCircle className="h-3.5 w-3.5" />
                                  Convert
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleOpenEdit(supplier)}
                                className="gap-1.5 text-xs"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Edit
                              </Button>
                              {!isLegacy && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setSupplierToDelete(supplier)}
                                  className="text-red-500 hover:text-red-600 hover:bg-red-500/10 px-2"
                                  aria-label={`Delete ${supplier.name}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-border/60 text-xs text-muted-foreground">
                            <div className="flex items-center gap-2 min-w-0">
                              <Mail className="h-3.5 w-3.5 shrink-0 text-primary/70" />
                              <span className="truncate">
                                {supplier.contact_email || 'No email listed'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 min-w-0">
                              <Phone className="h-3.5 w-3.5 shrink-0 text-primary/70" />
                              <span className="truncate">
                                {supplier.contact_phone || 'No phone listed'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 min-w-0">
                              <Clock className="h-3.5 w-3.5 shrink-0 text-primary/70" />
                              <span>{supplier.leadTimeDays} day lead time</span>
                            </div>
                            <div className="flex items-center gap-2 min-w-0">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-primary/70" />
                              <span className="truncate">
                                {supplier.address || 'No address listed'}
                              </span>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Add Supplier Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => !submitting && setShowAddModal(false)}
        title="Add New Supplier"
        description="Register a procurement partner with contact details, fulfillment lead time, and rating."
        size="lg"
      >
        <form onSubmit={handleCreateSupplier} className="space-y-4">
          <SupplierFormFields
            data={formData}
            setData={setFormData}
            activeLabel="Mark supplier as active upon creation"
          />
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAddModal(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="gap-2">
              <Plus className="h-4 w-4" />
              {submitting ? 'Creating...' : 'Create Supplier'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Supplier Modal */}
      <Modal
        isOpen={Boolean(editingSupplier)}
        onClose={() => !submitting && setEditingSupplier(null)}
        title="Edit Supplier"
        description={editingSupplier ? `Update details for ${editingSupplier.name}` : ''}
        size="lg"
      >
        <form onSubmit={handleUpdateSupplier} className="space-y-4">
          <SupplierFormFields
            data={editFormData}
            setData={setEditFormData}
            activeLabel="Active Supplier"
          />
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingSupplier(null)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Updating...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(supplierToDelete)}
        onClose={() => setSupplierToDelete(null)}
        title="Delete Supplier"
        description="This action permanently removes the vendor from this company."
        size="sm"
      >
        <div className="space-y-5">
          <div className="flex items-center gap-3 p-3.5 rounded-xl bg-red-500/10 border border-red-500/20">
            <div className="w-10 h-10 rounded-full bg-red-500/15 flex items-center justify-center text-red-500 shrink-0">
              <Trash2 className="h-5 w-5" />
            </div>
            <p className="text-sm text-foreground">
              Are you sure you want to delete{' '}
              <strong className="font-semibold">{supplierToDelete?.name}</strong>?
            </p>
          </div>

          <div className="flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSupplierToDelete(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="gap-2"
            >
              <Trash2 className="h-4 w-4" />
              {deleting ? 'Deleting...' : 'Delete Supplier'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Suppliers;
