import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Boxes,
  IndianRupee,
  Package,
  RefreshCw,
  TrendingUp,
  Users,
  Warehouse,
  Plus,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Search,
  Filter,
  X,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Card, { CardHeader, CardTitle, CardContent } from '@/components/common/ui/Card';
import Button from '@/components/common/ui/Button';
import Badge from '@/components/common/ui/Badge';
import Input from '@/components/common/forms/Input';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/common/ui/Table';
import { LoadingSpinner } from '@/components/common/ui/Spinner';
import bosAPI from '@/services/api/bosAPI';
import godownAPI from '@/services/api/godownAPI';
import { orderAPI } from '@/services/api/orderAPI';
import { useRealtimeEvent } from '@/services/realtimeClient';
import { formatINR } from '@/utils/storeTransactionHelper';

export const BOSDashboard = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bos, setBos] = useState(null);
  const [activeTab, setActiveTab] = useState('overview'); // overview | articles | godowns | outstanding | allocation
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState('ALL');
  const [outPage, setOutPage] = useState(1);
  const [outPageSize, setOutPageSize] = useState(15);

  // Godown modals
  const [showGodownModal, setShowGodownModal] = useState(false);
  const [savingGodown, setSavingGodown] = useState(false);
  const [godownForm, setGodownForm] = useState({
    name: '',
    code: '',
    city: '',
    address: '',
    isDefault: false,
  });
  const [showStockModal, setShowStockModal] = useState(false);
  const [savingStock, setSavingStock] = useState(false);
  const [stockForm, setStockForm] = useState({
    productId: '',
    godownId: '',
    quantity: '',
    mode: 'SET',
  });

  // Allocation policy & booking check
  const [allocationMode, setAllocationMode] = useState('FCFS');
  const [allowPartial, setAllowPartial] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [checkProductId, setCheckProductId] = useState('');
  const [checkQty, setCheckQty] = useState(1);
  const [checkingAvail, setCheckingAvail] = useState(false);
  const [availPreview, setAvailPreview] = useState(null);

  const loadBOS = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const [bosRes, compRes] = await Promise.all([
        bosAPI.getSummary(),
        bosAPI.getCompanySettings().catch(() => null),
      ]);
      setBos(bosRes.data?.data || null);
      const comp = compRes?.data?.data?.company || null;
      if (comp) {
        setAllocationMode(comp.allocationPolicy?.mode || 'FCFS');
        setAllowPartial(comp.allocationPolicy?.allowPartialFulfillment ?? true);
      }
    } catch (err) {
      if (!silent) {
        toast.error(err.response?.data?.message || 'Failed to load BOS dashboard');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadBOS(false);
  }, [loadBOS]);

  useRealtimeEvent(
    ['bos:updated', 'stock:updated', 'order:created', 'order:status_changed', 'order:allocated'],
    useCallback(() => {
      loadBOS(true);
    }, [loadBOS])
  );

  useEffect(() => {
    setOutPage(1);
  }, [search, tierFilter, outPageSize]);

  const handleCreateGodown = async (e) => {
    e.preventDefault();
    try {
      setSavingGodown(true);
      await godownAPI.create(godownForm);
      toast.success('Godown created');
      setShowGodownModal(false);
      setGodownForm({ name: '', code: '', city: '', address: '', isDefault: false });
      loadBOS(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create godown');
    } finally {
      setSavingGodown(false);
    }
  };

  const handleUpdateGodownStock = async (e) => {
    e.preventDefault();
    try {
      setSavingStock(true);
      await godownAPI.updateStock({
        ...stockForm,
        quantity: Number(stockForm.quantity),
      });
      toast.success('Godown stock updated');
      setShowStockModal(false);
      setStockForm({ productId: '', godownId: '', quantity: '', mode: 'SET' });
      loadBOS(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update godown stock');
    } finally {
      setSavingStock(false);
    }
  };

  const handleSavePolicy = async () => {
    setSavingPolicy(true);
    try {
      await bosAPI.updateCompanySettings({
        allocationPolicy: {
          mode: allocationMode,
          allowPartialFulfillment: allowPartial,
        },
      });
      toast.success(`Allocation rule saved (${allocationMode})`);
      loadBOS(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save allocation policy');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCheckStock = async () => {
    if (!checkProductId) {
      toast.error('Select a product to check stock availability');
      return;
    }
    try {
      setCheckingAvail(true);
      const res = await orderAPI.checkAvailability([
        { productId: checkProductId, quantity: Number(checkQty || 1) },
      ]);
      setAvailPreview(res.data?.data || null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Availability check failed');
    } finally {
      setCheckingAvail(false);
    }
  };

  const ts = bos?.totalStocks || {};
  const sf = bos?.salesFigures || {};
  const ot = bos?.outstandingTotals || {};

  const allArticles = useMemo(() => bos?.articleWiseStocks || [], [bos]);
  const allGodowns = useMemo(() => bos?.godownWiseStocks || [], [bos]);
  const allOutstanding = useMemo(() => bos?.customerWiseOutstanding || [], [bos]);

  const articles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allArticles.filter(
      (a) =>
        !q ||
        String(a.name || '').toLowerCase().includes(q) ||
        String(a.sku || '').toLowerCase().includes(q) ||
        String(a.category || '').toLowerCase().includes(q)
    );
  }, [allArticles, search]);

  const godowns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allGodowns.filter(
      (g) =>
        !q ||
        String(g.name || '').toLowerCase().includes(q) ||
        String(g.code || '').toLowerCase().includes(q) ||
        String(g.city || '').toLowerCase().includes(q)
    );
  }, [allGodowns, search]);

  const outstandingRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allOutstanding.filter((c) => {
      const matchesTier = tierFilter === 'ALL' || (c.tier || 'STANDARD') === tierFilter;
      const matchesQuery =
        !q ||
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.tallyShopCode || '').toLowerCase().includes(q) ||
        String(c.phone || '').toLowerCase().includes(q);
      return matchesTier && matchesQuery;
    });
  }, [allOutstanding, search, tierFilter]);

  const totalOutPages = Math.max(1, Math.ceil(outstandingRows.length / outPageSize));
  const safeOutPage = Math.min(outPage, totalOutPages);
  const paginatedOutstanding = useMemo(() => {
    const start = (safeOutPage - 1) * outPageSize;
    return outstandingRows.slice(start, start + outPageSize);
  }, [outstandingRows, safeOutPage, outPageSize]);

  const topOutstandingPreview = useMemo(() => allOutstanding.slice(0, 5), [allOutstanding]);
  const lowStockArticles = useMemo(() => allArticles.filter((a) => a.isLowStock).slice(0, 5), [allArticles]);

  const viewOptions = [
    { id: 'overview', label: 'BOS Executive Summary' },
    { id: 'articles', label: `Article-Wise Stock (${allArticles.length})` },
    { id: 'godowns', label: `Godown-Wise Stock (${allGodowns.length})` },
    { id: 'outstanding', label: `Customer-Wise Outstanding (${allOutstanding.length})` },
    { id: 'allocation', label: 'Allocation Rule & Pre-Check' },
  ];

  const kpiCards = [
    {
      label: 'Available Stock',
      value: (ts.totalAvailable ?? 0).toLocaleString(),
      sub: `On Hand: ${(ts.totalOnHand ?? 0).toLocaleString()} · Resv: ${(ts.totalReserved ?? 0).toLocaleString()}`,
      icon: Boxes,
      iconBg: 'bg-blue-500/15 border-blue-500/30 text-blue-500',
      accent: 'text-foreground',
      onClick: () => setActiveTab('articles'),
    },
    {
      label: 'Stock Value',
      value: formatINR(ts.totalSellingValue || 0),
      sub: `Cost Value: ${formatINR(ts.totalCostValue || 0)}`,
      icon: Package,
      iconBg: 'bg-indigo-500/15 border-indigo-500/30 text-indigo-400',
      accent: 'text-foreground',
      onClick: () => setActiveTab('godowns'),
    },
    {
      label: 'Month-To-Date Sales',
      value: formatINR(sf.monthToDate?.value || 0),
      sub: `Today: ${formatINR(sf.today?.value || 0)} (${sf.today?.ordersCount || 0} orders)`,
      icon: TrendingUp,
      iconBg: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-500',
      accent: 'text-emerald-500',
      onClick: () => setActiveTab('overview'),
    },
    {
      label: 'Total Collections',
      value: formatINR(sf.allTime?.totalPaymentsCollected || 0),
      sub: `All-time Orders: ${(sf.allTime?.ordersCount || 0).toLocaleString()}`,
      icon: IndianRupee,
      iconBg: 'bg-amber-500/15 border-amber-500/30 text-amber-500',
      accent: 'text-amber-500',
      onClick: () => setActiveTab('outstanding'),
    },
    {
      label: 'Customer Outstanding',
      value: formatINR(ot.totalLiveOutstanding || 0),
      sub: `Overdue: ${formatINR(ot.totalOverdue || 0)}`,
      icon: Users,
      iconBg: 'bg-rose-500/15 border-rose-500/30 text-rose-500',
      accent: 'text-rose-500',
      onClick: () => setActiveTab('outstanding'),
    },
  ];

  if (loading && !bos) {
    return (
      <div className="flex items-center justify-center min-h-[420px]">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Executive Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-4 border-b border-border/80">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight">
              Business Operating System (BOS)
            </h1>
            <Badge variant="success" className="text-[11px] font-semibold gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live Sync
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Unified command view of total stock, godown-wise inventory, sales figures, and auto-synced customer outstanding.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowGodownModal(true)}
            className="h-9 gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Godown
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowStockModal(true)}
            className="h-9 gap-1.5 whitespace-nowrap"
          >
            <Warehouse className="w-3.5 h-3.5" />
            Assign Godown Stock
          </Button>
          <Button
            size="sm"
            onClick={() => loadBOS(true)}
            disabled={refreshing}
            className="h-9 gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Executive KPI Row — Non-truncating titles + visible subtitles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="group text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground leading-snug">
                  {card.label}
                </span>
                <div className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${card.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div>
                <p className={`text-xl sm:text-2xl font-bold font-heading tracking-tight ${card.accent}`}>
                  {card.value}
                </p>
                <p className="text-[11px] text-muted-foreground mt-1 truncate" title={card.sub}>
                  {card.sub}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Unified Filter & View Dropdown Bar (Replaces Pills) */}
      <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/90 bg-white dark:bg-slate-900/90 p-3 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="relative md:col-span-5">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder={
                activeTab === 'outstanding'
                  ? 'Search dealer name, Tally code, or phone...'
                  : activeTab === 'godowns'
                    ? 'Search godown name, code, or city...'
                    : 'Search SKU, article name, godown, or dealer...'
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 w-full pl-9 pr-8 text-xs sm:text-sm rounded-lg border border-input bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="relative md:col-span-4">
            <Filter className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value)}
              className="h-10 w-full pl-8 pr-3 text-xs sm:text-sm font-semibold rounded-lg border border-input bg-background cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Select BOS view"
            >
              {viewOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex items-center justify-end gap-2">
            {activeTab === 'outstanding' ? (
              <select
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value)}
                className="h-10 w-full px-3 text-xs font-semibold rounded-lg border border-input bg-background cursor-pointer"
                aria-label="Filter by dealer tier"
              >
                <option value="ALL">All Tiers ({allOutstanding.length})</option>
                <option value="PLATINUM">Platinum</option>
                <option value="GOLD">Gold</option>
                <option value="SILVER">Silver</option>
                <option value="STANDARD">Standard</option>
              </select>
            ) : (
              <div className="h-10 w-full px-3 rounded-lg border border-border/80 bg-muted/30 flex items-center justify-between text-xs text-muted-foreground">
                <span>Active Policy</span>
                <Badge variant={allocationMode === 'PRIORITY' ? 'info' : 'secondary'} className="text-[10px]">
                  {allocationMode}
                </Badge>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* VIEW 1: BOS EXECUTIVE SUMMARY */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Godown Snapshot */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Warehouse className="w-4 h-4 text-blue-500" />
                    Godown-Wise Stock Snapshot
                  </CardTitle>
                  <button
                    type="button"
                    onClick={() => setActiveTab('godowns')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    View All ({allGodowns.length})
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {godowns.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-6 text-center">No matching godowns found.</p>
                ) : (
                  godowns.map((g) => {
                    const total = Math.max(1, Number(g.totalUnits || 0));
                    const availPct = Math.min(100, Math.round((Number(g.availableUnits || 0) / total) * 100));
                    return (
                      <div key={g.godownId} className="p-3.5 rounded-xl border border-border/80 bg-muted/20 space-y-2.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-semibold truncate">{g.name}</p>
                              <Badge variant="outline" className="text-[10px] font-mono">
                                {g.code}
                              </Badge>
                              {g.isDefault && (
                                <Badge variant="info" className="text-[10px]">
                                  DEFAULT
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">
                              {g.skuCount} SKUs · On Hand: {(g.totalUnits ?? 0).toLocaleString()} · Reserved:{' '}
                              <span className="text-amber-500 font-medium">{(g.reservedUnits ?? 0).toLocaleString()}</span>
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-bold text-emerald-500">
                              {(g.availableUnits ?? 0).toLocaleString()} avail
                            </p>
                            <p className="text-xs text-muted-foreground">{formatINR(g.stockValueSelling)}</p>
                          </div>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all"
                            style={{ width: `${availPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {/* Sales & Receivables Summary */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-500" />
                    Sales &amp; Receivables Summary
                  </CardTitle>
                  <Badge variant="outline" className="text-[10px]">
                    Tally + Portal Synced
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl border border-border/80 bg-muted/20">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Today</p>
                    <p className="text-lg font-bold mt-1">{formatINR(sf.today?.value || 0)}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{sf.today?.ordersCount || 0} orders</p>
                  </div>
                  <div className="p-3.5 rounded-xl border border-border/80 bg-muted/20">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">This Month</p>
                    <p className="text-lg font-bold text-emerald-500 mt-1">{formatINR(sf.monthToDate?.value || 0)}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{sf.monthToDate?.ordersCount || 0} orders</p>
                  </div>
                  <div className="p-3.5 rounded-xl border border-border/80 bg-muted/20">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Year-To-Date</p>
                    <p className="text-lg font-bold mt-1">{formatINR(sf.yearToDate?.value || 0)}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{sf.yearToDate?.ordersCount || 0} orders</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl border border-border/80 flex flex-col justify-between bg-background/40">
                    <span className="text-muted-foreground">Low-Stock SKUs</span>
                    <span className="text-base font-bold mt-1">{ts.lowStockCount || 0}</span>
                  </div>
                  <div className="p-3 rounded-xl border border-border/80 flex flex-col justify-between bg-background/40">
                    <span className="text-muted-foreground">Restock Requests</span>
                    <span className="text-base font-bold mt-1">{ts.openRestockCount || 0}</span>
                  </div>
                  <div className="p-3 rounded-xl border border-border/80 flex flex-col justify-between bg-background/40">
                    <span className="text-muted-foreground">On-Hold Orders</span>
                    <span className="text-base font-bold text-amber-500 mt-1">{sf.allTime?.onHoldCount || 0}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Bottom Summary Strip: Top Outstanding Dealers + Low Stock Watch */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Users className="w-4 h-4 text-rose-500" />
                    Top Dealer Receivables
                  </CardTitle>
                  <button
                    type="button"
                    onClick={() => setActiveTab('outstanding')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    Full Ledger ({allOutstanding.length})
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {topOutstandingPreview.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">No dealer balances available.</p>
                ) : (
                  topOutstandingPreview.map((d) => (
                    <div key={d.dealerId} className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-border/60 bg-muted/15 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{d.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {d.tallyShopCode || d.linkStatus} · {d.ordersCount} orders
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-bold text-rose-500">{formatINR(d.liveOutstanding)}</p>
                        <p className="text-[11px] text-muted-foreground">Avail Credit: {formatINR(d.availableCredit)}</p>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500" />
                    Low-Stock Watchlist
                  </CardTitle>
                  <button
                    type="button"
                    onClick={() => setActiveTab('articles')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    All Articles ({allArticles.length})
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {lowStockArticles.length === 0 ? (
                  <div className="p-4 rounded-xl border border-emerald-500/25 bg-emerald-500/5 text-xs text-emerald-500 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    All {allArticles.length} active SKUs are currently above minimum threshold.
                  </div>
                ) : (
                  lowStockArticles.map((a) => (
                    <div key={a.productId} className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-amber-500/25 bg-amber-500/5 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{a.name}</p>
                        <p className="text-[11px] text-muted-foreground">{a.sku} · {a.category}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-bold text-amber-500">{a.available} avail</p>
                        <p className="text-[11px] text-muted-foreground">
                          {a.openRestockRequest ? `Restock: ${a.openRestockRequest.status}` : 'Restock recommended'}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* VIEW 2: ARTICLE-WISE STOCKS */}
      {activeTab === 'articles' && (
        <Card className="!p-0 overflow-hidden">
          <CardHeader className="border-b border-border/60 py-3.5 px-5 !mb-0 !pb-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <CardTitle className="text-base flex items-center gap-2">
                <Package className="w-4 h-4 text-primary" />
                Article-Wise Live Inventory ({articles.length})
              </CardTitle>
              <span className="text-xs text-muted-foreground">
                Real-time On Hand, Reserved &amp; Available stock across godowns
              </span>
            </div>
          </CardHeader>
          <CardContent className="!p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Article / SKU</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>On Hand</TableHead>
                  <TableHead>Reserved</TableHead>
                  <TableHead>Available</TableHead>
                  <TableHead>Godowns</TableHead>
                  <TableHead>Selling Value</TableHead>
                  <TableHead className="pr-5">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {articles.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-xs text-muted-foreground">
                      No matching articles found.
                    </TableCell>
                  </TableRow>
                ) : (
                  articles.map((a) => (
                    <TableRow key={a.productId}>
                      <TableCell className="pl-5">
                        <p className="font-semibold text-xs">{a.name}</p>
                        <p className="text-[11px] text-muted-foreground font-mono">{a.sku}</p>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{a.category}</TableCell>
                      <TableCell className="text-xs font-semibold">{a.onHand}</TableCell>
                      <TableCell className="text-xs text-amber-500 font-semibold">{a.reserved}</TableCell>
                      <TableCell className="text-xs text-emerald-500 font-bold">{a.available}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {a.godownBreakdown.length === 0 ? (
                            <span className="text-[11px] text-muted-foreground">Default</span>
                          ) : (
                            a.godownBreakdown.map((gb) => (
                              <Badge key={gb.godownId} variant="outline" className="text-[10px]">
                                {gb.godownCode || gb.godownName}: {gb.availableQuantity}/{gb.quantity}
                              </Badge>
                            ))
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs font-semibold">{formatINR(a.sellingValue)}</TableCell>
                      <TableCell className="pr-5">
                        {a.isLowStock ? (
                          <Badge variant="warning">
                            Low Stock {a.openRestockRequest ? `(${a.openRestockRequest.status})` : ''}
                          </Badge>
                        ) : (
                          <Badge variant="success">Healthy</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* VIEW 3: GODOWN-WISE STOCKS */}
      {activeTab === 'godowns' && (
        <Card className="!p-0 overflow-hidden">
          <CardHeader className="border-b border-border/60 py-3.5 px-5 !mb-0 !pb-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <CardTitle className="text-base flex items-center gap-2">
                <Warehouse className="w-4 h-4 text-primary" />
                Godown-Wise Stock Breakdown ({godowns.length})
              </CardTitle>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setShowGodownModal(true)} className="h-8 gap-1">
                  <Plus className="w-3.5 h-3.5" /> New Godown
                </Button>
                <Button size="sm" onClick={() => setShowStockModal(true)} className="h-8 gap-1">
                  <Warehouse className="w-3.5 h-3.5" /> Assign Stock
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="!p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Godown</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>SKUs</TableHead>
                  <TableHead>On Hand</TableHead>
                  <TableHead>Reserved</TableHead>
                  <TableHead>Available</TableHead>
                  <TableHead>Cost Valuation</TableHead>
                  <TableHead className="pr-5">Selling Valuation</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {godowns.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-xs text-muted-foreground">
                      No godowns found matching filter.
                    </TableCell>
                  </TableRow>
                ) : (
                  godowns.map((g) => (
                    <TableRow key={g.godownId}>
                      <TableCell className="pl-5 font-semibold text-xs">
                        <div className="flex items-center gap-2">
                          <span>{g.name}</span>
                          {g.isDefault && <Badge variant="info" className="text-[10px]">Default</Badge>}
                        </div>
                        {g.city && <p className="text-[11px] text-muted-foreground font-normal">{g.city}</p>}
                      </TableCell>
                      <TableCell className="text-xs font-mono">{g.code}</TableCell>
                      <TableCell className="text-xs">{g.skuCount}</TableCell>
                      <TableCell className="text-xs font-semibold">{g.totalUnits}</TableCell>
                      <TableCell className="text-xs text-amber-500 font-semibold">{g.reservedUnits}</TableCell>
                      <TableCell className="text-xs text-emerald-500 font-bold">{g.availableUnits}</TableCell>
                      <TableCell className="text-xs">{formatINR(g.stockValueCost)}</TableCell>
                      <TableCell className="pr-5 text-xs font-semibold">{formatINR(g.stockValueSelling)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* VIEW 4: CUSTOMER-WISE OUTSTANDING (Paginated) */}
      {activeTab === 'outstanding' && (
        <Card className="!p-0 overflow-hidden">
          <CardHeader className="border-b border-border/60 py-3.5 px-5 !mb-0 !pb-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                Customer-Wise Live Outstanding ({outstandingRows.length})
              </CardTitle>
              <div className="flex items-center gap-3">
                <span className="text-[11px] text-muted-foreground hidden sm:inline">
                  Auto-synced with Tally receivables &amp; collections
                </span>
                <select
                  value={outPageSize}
                  onChange={(e) => setOutPageSize(Number(e.target.value))}
                  className="h-8 px-2.5 text-xs rounded-lg border border-input bg-background"
                  aria-label="Rows per page"
                >
                  <option value={15}>15 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="!p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Customer / Dealer</TableHead>
                  <TableHead>Tier</TableHead>
                  <TableHead>Orders</TableHead>
                  <TableHead>Initial Due</TableHead>
                  <TableHead>Orders Value</TableHead>
                  <TableHead>Collected</TableHead>
                  <TableHead>Live Outstanding</TableHead>
                  <TableHead className="pr-5">Available Credit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedOutstanding.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-xs text-muted-foreground">
                      No matching customer outstanding rows.
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedOutstanding.map((c) => (
                    <TableRow key={c.dealerId}>
                      <TableCell className="pl-5">
                        <p className="font-semibold text-xs">{c.name}</p>
                        <p className="text-[11px] text-muted-foreground font-mono">
                          {c.tallyShopCode || c.linkStatus}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px]">
                          {c.tier || 'STANDARD'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">{c.ordersCount}</TableCell>
                      <TableCell className="text-xs">{formatINR(c.initialOutstanding)}</TableCell>
                      <TableCell className="text-xs">{formatINR(c.activeOrdersValue)}</TableCell>
                      <TableCell className="text-xs text-emerald-500 font-semibold">
                        {formatINR(c.paymentsCollected)}
                      </TableCell>
                      <TableCell className="text-xs text-rose-500 font-bold">
                        {formatINR(c.liveOutstanding)}
                      </TableCell>
                      <TableCell className="pr-5 text-xs">
                        <span className="font-medium">{formatINR(c.availableCredit)}</span>
                        <span className="block text-[10px] text-muted-foreground">
                          Limit: {formatINR(c.creditLimit || 500000)}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>

            {outstandingRows.length > outPageSize && (
              <div className="px-5 py-3 border-t border-border/60 flex items-center justify-between gap-2 text-xs text-muted-foreground bg-muted/15">
                <span>
                  Showing {(safeOutPage - 1) * outPageSize + 1}–
                  {Math.min(safeOutPage * outPageSize, outstandingRows.length)} of {outstandingRows.length} dealers
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safeOutPage <= 1}
                    onClick={() => setOutPage((p) => Math.max(1, p - 1))}
                    className="h-8 px-2.5"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </Button>
                  <span className="px-2 font-semibold text-foreground">
                    Page {safeOutPage} / {totalOutPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safeOutPage >= totalOutPages}
                    onClick={() => setOutPage((p) => Math.min(totalOutPages, p + 1))}
                    className="h-8 px-2.5"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* VIEW 5: INVENTORY-AWARE ALLOCATION POLICY & PRE-CHECK */}
      {activeTab === 'allocation' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-500" />
                Configurable Stock Contention Rule
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div>
                <label className="font-semibold block mb-2">
                  Allocation Mode (When multiple dealers book simultaneously)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    {
                      id: 'FCFS',
                      label: 'First Booking First (FCFS)',
                      desc: 'Earliest timestamp gets priority reservation',
                    },
                    {
                      id: 'PRIORITY',
                      label: 'Priority Score',
                      desc: 'Dealer Tier → Order Value → Credit Standing',
                    },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAllocationMode(opt.id)}
                      className={`p-3.5 rounded-xl border text-left transition ${
                        allocationMode === opt.id
                          ? 'bg-blue-600/15 border-blue-500 text-blue-400'
                          : 'border-border text-muted-foreground hover:border-border/80'
                      }`}
                    >
                      <p className="font-bold">{opt.label}</p>
                      <p className="text-[11px] opacity-80 mt-0.5">{opt.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer p-3 rounded-xl border border-border/70 bg-muted/20">
                <input
                  type="checkbox"
                  checked={allowPartial}
                  onChange={(e) => setAllowPartial(e.target.checked)}
                  className="h-4 w-4 rounded accent-primary"
                />
                <span>Allow partial fulfillment &amp; link remainder to restock requests</span>
              </label>

              <Button onClick={handleSavePolicy} disabled={savingPolicy}>
                {savingPolicy ? 'Saving...' : 'Save Allocation Policy'}
              </Button>
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Boxes className="w-4 h-4 text-emerald-500" />
                Instant Booking Availability Checker
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="space-y-3">
                <div>
                  <label className="font-semibold block mb-1.5">
                    Article / Product SKU
                  </label>
                  <select
                    value={checkProductId}
                    onChange={(e) => setCheckProductId(e.target.value)}
                    className="w-full min-w-0 h-10 px-3 rounded-lg border border-input bg-background truncate"
                  >
                    <option value="">Select product / SKU...</option>
                    {allArticles.map((p) => (
                      <option key={p.productId} value={p.productId}>
                        {p.name} ({p.sku}) — Avail: {p.available}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-12 gap-2.5 items-end">
                  <div className="col-span-4">
                    <label className="font-semibold block mb-1.5">Order Qty</label>
                    <input
                      type="number"
                      min={1}
                      value={checkQty}
                      onChange={(e) => setCheckQty(Number(e.target.value || 1))}
                      className="w-full h-10 px-3 rounded-lg border border-input bg-background text-center font-semibold"
                    />
                  </div>
                  <div className="col-span-8">
                    <Button
                      onClick={handleCheckStock}
                      disabled={checkingAvail}
                      className="w-full h-10"
                    >
                      {checkingAvail ? 'Checking Inventory...' : 'Check Availability'}
                    </Button>
                  </div>
                </div>
              </div>

              {availPreview ? (
                <div className="p-4 rounded-xl border border-border bg-muted/20 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 font-bold">
                      {availPreview.overallStatus === 'FULL' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-500" />
                      )}
                      <span>Status: {availPreview.overallStatus}</span>
                    </div>
                    <Badge variant={availPreview.overallStatus === 'FULL' ? 'success' : 'warning'}>
                      {availPreview.recommendation}
                    </Badge>
                  </div>
                  {availPreview.lines.map((l) => (
                    <div
                      key={l.productId}
                      className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 border-t border-border/60"
                    >
                      <span>On Hand: <strong className="text-foreground">{l.onHand}</strong></span>
                      <span>Reserved: <strong className="text-amber-500">{l.reserved}</strong></span>
                      <span>Available: <strong className="text-emerald-500">{l.available}</strong></span>
                      <span>Allocatable: <strong className="text-foreground">{l.allocatableQuantity}</strong></span>
                      {l.openRestockRequest && (
                        <Badge variant="outline" className="text-[10px]">
                          Restock: {l.openRestockRequest.status}
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3.5 rounded-xl border border-dashed border-border/80 bg-muted/10 text-[11px] text-muted-foreground">
                  Pre-check whether an incoming order can be fulfilled <strong className="text-foreground">Fully</strong>,{' '}
                  <strong className="text-foreground">Partly</strong>, or needs a{' '}
                  <strong className="text-foreground">Restock Request</strong> using live available units (On Hand − Reserved).
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Create Godown Modal */}
      {showGodownModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-muted/30">
              <div className="flex items-center gap-2">
                <Warehouse className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold">Create New Godown</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGodownModal(false)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateGodown} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="font-semibold block mb-1">Godown Name *</label>
                <Input
                  required
                  placeholder="e.g. Bhiwandi Hub"
                  value={godownForm.name}
                  onChange={(e) => setGodownForm({ ...godownForm, name: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Godown Code *</label>
                  <Input
                    required
                    placeholder="e.g. GD-BWD"
                    value={godownForm.code}
                    onChange={(e) => setGodownForm({ ...godownForm, code: e.target.value.toUpperCase() })}
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">City</label>
                  <Input
                    placeholder="e.g. Mumbai"
                    value={godownForm.city}
                    onChange={(e) => setGodownForm({ ...godownForm, city: e.target.value })}
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={godownForm.isDefault}
                  onChange={(e) => setGodownForm({ ...godownForm, isDefault: e.target.checked })}
                  className="h-4 w-4 rounded accent-primary"
                />
                <span>Set as default company godown</span>
              </label>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowGodownModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={savingGodown}>
                  {savingGodown ? 'Creating...' : 'Create Godown'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Godown Stock Modal */}
      {showStockModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-muted/30">
              <div className="flex items-center gap-2">
                <Boxes className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold">Assign Stock to Godown</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowStockModal(false)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateGodownStock} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="font-semibold block mb-1">Article / Product *</label>
                <select
                  required
                  value={stockForm.productId}
                  onChange={(e) => setStockForm({ ...stockForm, productId: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-input bg-background"
                >
                  <option value="">Select Product...</option>
                  {allArticles.map((p) => (
                    <option key={p.productId} value={p.productId}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold block mb-1">Target Godown *</label>
                <select
                  required
                  value={stockForm.godownId}
                  onChange={(e) => setStockForm({ ...stockForm, godownId: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-input bg-background"
                >
                  <option value="">Select Godown...</option>
                  {allGodowns
                    .filter((g) => g.godownId !== 'unassigned')
                    .map((g) => (
                      <option key={g.godownId} value={g.godownId}>
                        {g.name} ({g.code})
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold block mb-1">Update Mode</label>
                  <select
                    value={stockForm.mode}
                    onChange={(e) => setStockForm({ ...stockForm, mode: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-input bg-background"
                  >
                    <option value="SET">Set Exact Qty</option>
                    <option value="ADD">Add Qty</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Quantity *</label>
                  <Input
                    type="number"
                    min="0"
                    required
                    placeholder="0"
                    value={stockForm.quantity}
                    onChange={(e) => setStockForm({ ...stockForm, quantity: e.target.value })}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-border">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowStockModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={savingStock}>
                  {savingStock ? 'Saving...' : 'Save Stock'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default BOSDashboard;
