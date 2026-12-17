import { useState, useEffect, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  BarChart3,
  Download,
  TrendingUp,
  Users,
  Truck,
  Package,
  RefreshCw,
  ChevronDown,
  PieChart as PieChartIcon,
  Calendar,
  IndianRupee,
  ShoppingBag,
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
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart as RechartsPie,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { dashboardAPI } from '@/services/api/dashboardAPI';
import { logisticsAPI } from '@/services/api/logisticsAPI';
import { productAPI } from '@/services/api/productAPI';
import { crmAPI } from '@/services/api/crmAPI';
import reportAPI from '@/services/api/reportAPI';
import { salesmanAPI } from '@/services/api/salesmanAPI';
import { cn } from '@/utils/helpers';

const REPORT_TYPES = [
  {
    id: 'sales',
    title: 'Sales Report',
    subtitle: 'Revenue & orders',
    icon: TrendingUp,
    accent: 'text-indigo-500 bg-indigo-500/10 border-indigo-500/20',
  },
  {
    id: 'inventory',
    title: 'Inventory Report',
    subtitle: 'Stock levels & SKUs',
    icon: Package,
    accent: 'text-amber-500 bg-amber-500/10 border-amber-500/20',
  },
  {
    id: 'crm',
    title: 'CRM Report',
    subtitle: 'Accounts & roles',
    icon: Users,
    accent: 'text-cyan-500 bg-cyan-500/10 border-cyan-500/20',
  },
  {
    id: 'logistics',
    title: 'Logistics Report',
    subtitle: 'Shipments & dispatch',
    icon: Truck,
    accent: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20',
  },
  {
    id: 'repeat-orders',
    title: 'Repeat Orders',
    subtitle: 'Dealer & salesman repeats',
    icon: RefreshCw,
    accent: 'text-purple-500 bg-purple-500/10 border-purple-500/20',
  },
  {
    id: 'monthly-summary',
    title: 'Monthly Summary',
    subtitle: 'Salesman month-end KPIs',
    icon: Calendar,
    accent: 'text-rose-500 bg-rose-500/10 border-rose-500/20',
  },
];

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#06b6d4', '#8b5cf6', '#f43f5e'];

const formatINR = (val) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(val) || 0);

export const Reports = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedReport, setSelectedReport] = useState('sales');
  const [daysWindow, setDaysWindow] = useState(7);

  const [salesData, setSalesData] = useState([]);
  const [categoryData, setCategoryData] = useState([]);
  const [inventoryData, setInventoryData] = useState([]);
  const [crmAccounts, setCrmAccounts] = useState([]);
  const [logisticsData, setLogisticsData] = useState([]);
  const [repeatAnalytics, setRepeatAnalytics] = useState(null);
  const [monthlySummary, setMonthlySummary] = useState(null);
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  const fetchReportsData = useCallback(
    async (isManual = false) => {
      try {
        if (isManual) setRefreshing(true);
        else setLoading(true);

        if (selectedReport === 'sales') {
          const [activityRes, chartsRes] = await Promise.allSettled([
            dashboardAPI.getRecentActivity({ limit: 500 }),
            dashboardAPI.getCharts(),
          ]);

          if (activityRes.status === 'fulfilled') {
            const recentOrders = activityRes.value?.data?.data?.recentOrders || [];
            const buckets = [];
            for (let i = daysWindow - 1; i >= 0; i -= 1) {
              const start = new Date();
              start.setHours(0, 0, 0, 0);
              start.setDate(start.getDate() - i);
              const end = new Date(start);
              end.setDate(end.getDate() + 1);

              const dayOrders = recentOrders.filter((o) => {
                const t = new Date(o.createdAt || o.created_at || 0).getTime();
                return t >= start.getTime() && t < end.getTime();
              });
              buckets.push({
                name: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
                sales: dayOrders.reduce(
                  (sum, o) => sum + Number(o.totalAmount ?? o.total_amount ?? 0),
                  0
                ),
                orders: dayOrders.length,
              });
            }
            setSalesData(buckets);
          } else {
            setSalesData([]);
          }

          if (chartsRes.status === 'fulfilled') {
            const charts = chartsRes.value?.data?.data || chartsRes.value?.data || {};
            const inventory = charts.inventory || {};
            if (Array.isArray(inventory.labels) && inventory.labels.length > 0) {
              setCategoryData(
                inventory.labels
                  .map((label, idx) => ({
                    name: label,
                    value: Number(inventory.currentStock?.[idx] ?? 0),
                    color: COLORS[idx % COLORS.length],
                  }))
                  .filter((d) => d.value > 0)
              );
            } else {
              setCategoryData([]);
            }
          } else {
            setCategoryData([]);
          }
        } else if (selectedReport === 'inventory') {
          const res = await productAPI.getProducts({ limit: 200 });
          const raw = res.data?.data?.products || res.data?.products || [];
          setInventoryData(Array.isArray(raw) ? raw : []);
        } else if (selectedReport === 'crm') {
          const res = await crmAPI.getAccounts({ limit: 500 });
          const raw = res.data?.data?.users || res.data?.users || [];
          setCrmAccounts(Array.isArray(raw) ? raw : []);
        } else if (selectedReport === 'logistics') {
          const res = await logisticsAPI.getShipments();
          const raw = res.data?.data?.shipments || res.data?.shipments || [];
          setLogisticsData(Array.isArray(raw) ? raw : []);
        } else if (selectedReport === 'repeat-orders') {
          const res = await reportAPI.getRepeatOrders();
          setRepeatAnalytics(res.data?.data || null);
        } else if (selectedReport === 'monthly-summary') {
          const res = await salesmanAPI.adminGetMonthlySummary(selectedMonth);
          setMonthlySummary(res.data?.data || null);
        }

        if (isManual) {
          toast.success('Report metrics refreshed');
        }
      } catch (err) {
        toast.error(err.response?.data?.message || err.message || 'Failed to load report data');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedReport, daysWindow, selectedMonth]
  );

  useEffect(() => {
    fetchReportsData(false);
  }, [fetchReportsData]);

  const hasOrderActivity = useMemo(
    () => salesData.some((d) => d.sales > 0 || d.orders > 0),
    [salesData]
  );

  const handleExportCSV = () => {
    let headers = [];
    let rows = [];

    if (selectedReport === 'sales') {
      headers = ['Date', 'Sales (INR)', 'Orders'];
      rows = salesData.map((d) => [d.name, d.sales, d.orders]);
    } else if (selectedReport === 'inventory') {
      headers = ['Product', 'SKU', 'Category', 'Stock', 'Min Threshold', 'Selling Price'];
      rows = inventoryData.map((item) => [
        `"${(item.name || '').replace(/"/g, '""')}"`,
        item.sku || '',
        item.category || 'General',
        item.stockQuantity ?? 0,
        item.minThreshold ?? 10,
        item.sellingPrice ?? 0,
      ]);
    } else if (selectedReport === 'crm') {
      headers = ['Name', 'Email', 'Role', 'Status'];
      rows = crmAccounts.map((acc) => [
        `"${(acc.name || '').replace(/"/g, '""')}"`,
        acc.email || '',
        acc.role || 'customer',
        acc.isActive !== false ? 'Active' : 'Inactive',
      ]);
    } else if (selectedReport === 'logistics') {
      headers = ['Shipment ID', 'Order ID', 'Courier', 'Destination', 'Status'];
      rows = logisticsData.map((s) => [
        s.shipment_id || s._id || '',
        s.order_id || '',
        `"${(s.courier_name || '').replace(/"/g, '""')}"`,
        `"${(s.destination || '').replace(/"/g, '""')}"`,
        s.status || 'pending',
      ]);
    } else if (selectedReport === 'repeat-orders') {
      headers = ['Dealer', 'Total Orders', 'Repeat Orders', 'Repeat Rate %', 'Avg Days Between Orders', 'Repeat Value (INR)'];
      rows = (repeatAnalytics?.byDealer || []).map((d) => [
        `"${(d.dealerName || '').replace(/"/g, '""')}"`,
        d.totalOrders,
        d.repeatOrders,
        d.repeatRatePct,
        d.avgDaysBetweenOrders ?? '-',
        d.repeatValue,
      ]);
    } else if (selectedReport === 'monthly-summary') {
      headers = ['Salesman', 'Month', 'Total Sales (INR)', 'Collections (INR)', 'Orders', 'Visits', 'Unique Dealers'];
      rows = (monthlySummary?.salesmen || []).map((s) => [
        `"${(s.salesmanName || '').replace(/"/g, '""')}"`,
        monthlySummary?.monthKey || selectedMonth,
        s.totalSales,
        s.totalCollections,
        s.totalOrders,
        s.totalVisits,
        s.uniqueDealersVisited,
      ]);
    }

    if (rows.length === 0) {
      toast.error('No records in this report view to export');
      return;
    }

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `setu_${selectedReport}_report.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${selectedReport} report CSV`);
  };

  const totalSalesWindow = useMemo(
    () => salesData.reduce((sum, d) => sum + d.sales, 0),
    [salesData]
  );
  const totalOrdersWindow = useMemo(
    () => salesData.reduce((sum, d) => sum + d.orders, 0),
    [salesData]
  );

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              Reports & Analytics
            </h1>
            <Badge variant="primary" className="text-[11px] font-semibold capitalize">
              {selectedReport} View
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Inspect sales momentum, stock distribution, CRM growth, and fulfillment performance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {selectedReport === 'sales' && (
            <div className="relative">
              <select
                value={daysWindow}
                onChange={(e) => setDaysWindow(Number(e.target.value))}
                className="h-9 pl-3 pr-8 rounded-lg border border-input bg-background text-xs font-medium text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value={7}>Last 7 Days</option>
                <option value={14}>Last 14 Days</option>
                <option value={30}>Last 30 Days</option>
              </select>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          )}

          {selectedReport === 'monthly-summary' && (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="h-9 px-3 rounded-lg border border-input bg-background text-xs font-medium text-foreground"
            />
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchReportsData(true)}
            disabled={refreshing}
            className="gap-2"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            Refresh
          </Button>
          <Button size="sm" onClick={handleExportCSV} className="gap-2">
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* Report Type Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {REPORT_TYPES.map((rep) => {
          const Icon = rep.icon;
          const isSelected = selectedReport === rep.id;
          return (
            <button
              key={rep.id}
              type="button"
              onClick={() => setSelectedReport(rep.id)}
              className={cn(
                'text-left rounded-xl p-4 border transition-all duration-200 flex items-center justify-between gap-3',
                isSelected
                  ? 'border-primary bg-primary/10 shadow-sm'
                  : 'border-border bg-card hover:border-primary/40 hover:bg-muted/30'
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={cn(
                    'w-10 h-10 rounded-xl border flex items-center justify-center shrink-0',
                    rep.accent
                  )}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-sm text-foreground truncate">{rep.title}</h3>
                  <p className="text-xs text-muted-foreground truncate">{rep.subtitle}</p>
                </div>
              </div>
              {isSelected && (
                <Badge variant="primary" className="text-[10px] shrink-0">
                  Active
                </Badge>
              )}
            </button>
          );
        })}
      </div>

      {/* Report Body */}
      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-80 rounded-xl border border-border bg-card animate-pulse" />
          <div className="h-80 rounded-xl border border-border bg-card animate-pulse" />
        </div>
      ) : (
        <>
          {/* SALES REPORT */}
          {selectedReport === 'sales' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <MetricCard
                  title={`Revenue (${daysWindow}d)`}
                  value={formatINR(totalSalesWindow)}
                  icon={TrendingUp}
                  variant="primary"
                />
                <MetricCard
                  title={`Orders (${daysWindow}d)`}
                  value={totalOrdersWindow.toLocaleString()}
                  icon={Package}
                  variant="success"
                />
                <MetricCard
                  title="Categories Tracked"
                  value={categoryData.length.toLocaleString()}
                  icon={PieChartIcon}
                  variant="accent"
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader className="pb-3 border-b border-border/60">
                    <CardTitle className="text-base font-semibold">
                      Sales & Orders Trend
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-4">
                    {!hasOrderActivity ? (
                      <div className="h-[300px] flex flex-col items-center justify-center text-center px-6">
                        <BarChart3 className="h-8 w-8 text-muted-foreground mb-2 opacity-60" />
                        <p className="text-sm font-medium text-foreground">
                          No orders in the last {daysWindow} days
                        </p>
                        <p className="text-xs text-muted-foreground mt-1 max-w-xs">
                          Customer checkouts and salesman orders will plot here automatically.
                        </p>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={300}>
                        <LineChart data={salesData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                          <XAxis
                            dataKey="name"
                            stroke="hsl(var(--muted-foreground))"
                            fontSize={12}
                          />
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
                            dataKey="sales"
                            name="Revenue (INR)"
                            stroke="#6366f1"
                            strokeWidth={2}
                          />
                          <Line
                            type="monotone"
                            dataKey="orders"
                            name="Orders"
                            stroke="#10b981"
                            strokeWidth={2}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-3 border-b border-border/60">
                    <CardTitle className="text-base font-semibold">Stock by Category</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-4">
                    {categoryData.length === 0 ? (
                      <div className="h-[300px] flex flex-col items-center justify-center text-center px-6">
                        <PieChartIcon className="h-8 w-8 text-muted-foreground mb-2 opacity-60" />
                        <p className="text-sm font-medium text-foreground">
                          No category breakdown yet
                        </p>
                        <p className="text-xs text-muted-foreground mt-1 max-w-xs">
                          Add catalog SKUs with stock quantities to see category distribution.
                        </p>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={300}>
                        <RechartsPie>
                          <Pie
                            data={categoryData}
                            cx="50%"
                            cy="50%"
                            labelLine={false}
                            label={({ name, percent }) =>
                              `${name} ${(percent * 100).toFixed(0)}%`
                            }
                            outerRadius={90}
                            dataKey="value"
                          >
                            {categoryData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'hsl(var(--card))',
                              border: '1px solid hsl(var(--border))',
                              borderRadius: '0.5rem',
                            }}
                          />
                          <Legend />
                        </RechartsPie>
                      </ResponsiveContainer>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* INVENTORY REPORT */}
          {selectedReport === 'inventory' && (
            <Card>
              <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
                <CardTitle className="text-base font-semibold">Inventory Health Report</CardTitle>
                <span className="text-xs text-muted-foreground">
                  {inventoryData.length} SKU{inventoryData.length === 1 ? '' : 's'}
                </span>
              </CardHeader>
              <CardContent className="p-0">
                {inventoryData.length === 0 ? (
                  <div className="py-14 flex flex-col items-center justify-center text-center px-6">
                    <Package className="h-8 w-8 text-muted-foreground mb-2 opacity-60" />
                    <p className="text-sm font-medium text-foreground">No inventory items yet</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Products added in Product Catalog will appear in stock reports here.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Product</TableHead>
                          <TableHead>Category</TableHead>
                          <TableHead>Stock</TableHead>
                          <TableHead>Threshold</TableHead>
                          <TableHead>Selling Price</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {inventoryData.map((item, idx) => {
                          const stock = Number(item.stockQuantity ?? 0);
                          const threshold = Number(item.minThreshold ?? 10);
                          const status =
                            stock <= 0 ? 'Out of Stock' : stock < threshold ? 'Low Stock' : 'In Stock';
                          return (
                            <TableRow key={item._id || item.id || idx}>
                              <TableCell>
                                <div className="font-medium text-foreground">{item.name}</div>
                                <div className="text-xs font-mono text-muted-foreground">
                                  {item.sku}
                                </div>
                              </TableCell>
                              <TableCell>
                                <Badge variant="secondary">{item.category || 'Other'}</Badge>
                              </TableCell>
                              <TableCell className="font-medium">{stock}</TableCell>
                              <TableCell className="text-muted-foreground">{threshold}</TableCell>
                              <TableCell>{formatINR(item.sellingPrice)}</TableCell>
                              <TableCell>
                                <Badge
                                  variant={
                                    stock <= 0
                                      ? 'destructive'
                                      : stock < threshold
                                        ? 'warning'
                                        : 'success'
                                  }
                                >
                                  {status}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* CRM REPORT */}
          {selectedReport === 'crm' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <MetricCard
                  title="Total CRM Accounts"
                  value={crmAccounts.length.toLocaleString()}
                  icon={Users}
                  variant="primary"
                />
                <MetricCard
                  title="Customers"
                  value={crmAccounts
                    .filter((a) => (a.role || 'customer') === 'customer')
                    .length.toLocaleString()}
                  icon={TrendingUp}
                  variant="success"
                />
                <MetricCard
                  title="Staff & Salesmen"
                  value={crmAccounts
                    .filter((a) => (a.role || 'customer') !== 'customer')
                    .length.toLocaleString()}
                  icon={Users}
                  variant="purple"
                />
              </div>

              <Card>
                <CardHeader className="pb-3 border-b border-border/60">
                  <CardTitle className="text-base font-semibold">Tenant Accounts Summary</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {crmAccounts.length === 0 ? (
                    <div className="py-12 flex flex-col items-center justify-center text-center px-6">
                      <Users className="h-8 w-8 text-muted-foreground mb-2 opacity-60" />
                      <p className="text-sm font-medium text-foreground">No CRM accounts found</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Name</TableHead>
                            <TableHead>Email</TableHead>
                            <TableHead>Role</TableHead>
                            <TableHead>Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {crmAccounts.slice(0, 25).map((acc) => (
                            <TableRow key={acc._id || acc.id}>
                              <TableCell className="font-medium text-foreground">
                                {acc.name}
                              </TableCell>
                              <TableCell className="text-muted-foreground">{acc.email}</TableCell>
                              <TableCell>
                                <Badge variant="secondary" className="capitalize">
                                  {(acc.role || 'customer').replace('_', ' ')}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                <Badge variant={acc.isActive !== false ? 'success' : 'secondary'}>
                                  {acc.isActive !== false ? 'Active' : 'Inactive'}
                                </Badge>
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

          {/* LOGISTICS REPORT */}
          {selectedReport === 'logistics' && (
            <Card>
              <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
                <CardTitle className="text-base font-semibold">Logistics Performance</CardTitle>
                <span className="text-xs text-muted-foreground">
                  {logisticsData.length} Shipment{logisticsData.length === 1 ? '' : 's'}
                </span>
              </CardHeader>
              <CardContent className="p-0">
                {logisticsData.length === 0 ? (
                  <div className="py-14 flex flex-col items-center justify-center text-center px-6">
                    <Truck className="h-8 w-8 text-muted-foreground mb-2 opacity-60" />
                    <p className="text-sm font-medium text-foreground">No shipment history yet</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Dispatched shipments will appear here with transit and delivery metrics.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Shipment ID</TableHead>
                          <TableHead>Order</TableHead>
                          <TableHead>Courier</TableHead>
                          <TableHead>Destination</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {logisticsData.slice(0, 25).map((shipment, idx) => {
                          const s = String(shipment.status || 'pending').toLowerCase();
                          return (
                            <TableRow key={shipment._id || shipment.shipment_id || idx}>
                              <TableCell className="font-mono text-xs font-medium text-foreground">
                                {shipment.shipment_id || shipment._id || '—'}
                              </TableCell>
                              <TableCell className="font-mono text-xs text-muted-foreground">
                                {shipment.order_id || '—'}
                              </TableCell>
                              <TableCell>{shipment.courier_name || 'Standard Courier'}</TableCell>
                              <TableCell className="text-muted-foreground">
                                {shipment.destination || '—'}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant={
                                    s === 'delivered'
                                      ? 'success'
                                      : s.includes('transit') || s.includes('delivery')
                                        ? 'info'
                                        : 'warning'
                                  }
                                  className="capitalize"
                                >
                                  {s.replace(/_/g, ' ')}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* REPEAT-ORDER ANALYTICS */}
          {selectedReport === 'repeat-orders' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard
                  title="Repeat Dealers"
                  value={repeatAnalytics?.summary?.repeatDealers ?? 0}
                  subtitle={`Out of ${repeatAnalytics?.summary?.uniqueDealers ?? 0} active dealers`}
                  icon={Users}
                  variant="primary"
                />
                <MetricCard
                  title="Repeat Orders Count"
                  value={repeatAnalytics?.summary?.totalRepeatOrders ?? 0}
                  subtitle={`Out of ${repeatAnalytics?.summary?.totalOrders ?? 0} total orders`}
                  icon={RefreshCw}
                  variant="info"
                />
                <MetricCard
                  title="Repeat Order Value"
                  value={formatINR(repeatAnalytics?.summary?.totalRepeatValue || 0)}
                  icon={IndianRupee}
                  variant="success"
                />
                <MetricCard
                  title="Tracked Salesmen"
                  value={(repeatAnalytics?.bySalesman || []).length}
                  icon={TrendingUp}
                  variant="accent"
                />
              </div>

              {(repeatAnalytics?.trend || []).length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base font-semibold">First vs. Repeat Orders Over Time</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={repeatAnalytics.trend}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="month" />
                        <YAxis />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="firstOrdersCount" name="First Orders" fill="#6366f1" />
                        <Bar dataKey="repeatOrdersCount" name="Repeat Orders" fill="#10b981" />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base font-semibold">Repeat Orders by Dealer</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Dealer</TableHead>
                          <TableHead>Orders</TableHead>
                          <TableHead>Repeats</TableHead>
                          <TableHead>Avg Freq (Days)</TableHead>
                          <TableHead>Repeat Value</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(repeatAnalytics?.byDealer || []).map((d) => (
                          <TableRow key={d.dealerId}>
                            <TableCell className="font-semibold text-xs">{d.dealerName}</TableCell>
                            <TableCell className="text-xs">{d.totalOrders}</TableCell>
                            <TableCell className="text-xs font-semibold text-emerald-500">
                              {d.repeatOrders} ({d.repeatRatePct}%)
                            </TableCell>
                            <TableCell className="text-xs">
                              {d.avgDaysBetweenOrders !== null ? `${d.avgDaysBetweenOrders}d` : '—'}
                            </TableCell>
                            <TableCell className="text-xs font-semibold">{formatINR(d.repeatValue)}</TableCell>
                          </TableRow>
                        ))}
                        {(repeatAnalytics?.byDealer || []).length === 0 && (
                          <TableRow>
                            <TableCell colSpan={5} className="text-center py-6 text-xs text-muted-foreground">
                              No dealer orders recorded yet.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base font-semibold">Repeat Business by Salesman</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Salesman</TableHead>
                          <TableHead>Repeat Businesses</TableHead>
                          <TableHead>Repeat Orders</TableHead>
                          <TableHead>Avg Freq</TableHead>
                          <TableHead>Repeat Value</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(repeatAnalytics?.bySalesman || []).map((s) => (
                          <TableRow key={s.salesmanId}>
                            <TableCell className="font-semibold text-xs">{s.salesmanName}</TableCell>
                            <TableCell className="text-xs">
                              {s.repeatBusinesses}/{s.uniqueBusinesses}
                            </TableCell>
                            <TableCell className="text-xs font-semibold text-blue-500">
                              {s.repeatOrders} ({s.repeatRatePct}%)
                            </TableCell>
                            <TableCell className="text-xs">
                              {s.avgDaysBetweenRepeatOrders !== null ? `${s.avgDaysBetweenRepeatOrders}d` : '—'}
                            </TableCell>
                            <TableCell className="text-xs font-semibold">{formatINR(s.repeatValue)}</TableCell>
                          </TableRow>
                        ))}
                        {(repeatAnalytics?.bySalesman || []).length === 0 && (
                          <TableRow>
                            <TableCell colSpan={5} className="text-center py-6 text-xs text-muted-foreground">
                              No salesman-attributed orders recorded yet.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* MONTHLY BUSINESS SUMMARY */}
          {selectedReport === 'monthly-summary' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard
                  title="Total Sales"
                  value={formatINR(monthlySummary?.totals?.totalSales || 0)}
                  subtitle={`Month: ${monthlySummary?.monthKey || selectedMonth}`}
                  icon={IndianRupee}
                  variant="primary"
                />
                <MetricCard
                  title="Total Collections"
                  value={formatINR(monthlySummary?.totals?.totalCollections || 0)}
                  icon={TrendingUp}
                  variant="success"
                />
                <MetricCard
                  title="Total Orders"
                  value={monthlySummary?.totals?.totalOrders || 0}
                  icon={ShoppingBag}
                  variant="info"
                />
                <MetricCard
                  title="Total Visits"
                  value={monthlySummary?.totals?.totalVisits || 0}
                  icon={Users}
                  variant="accent"
                />
              </div>

              {(monthlySummary?.salesmen || []).length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base font-semibold">
                      Salesman Performance ({monthlySummary?.monthKey || selectedMonth})
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={monthlySummary.salesmen}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="salesmanName" />
                        <YAxis />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="totalSales" name="Total Sales (₹)" fill="#3b82f6" />
                        <Bar dataKey="totalCollections" name="Collections (₹)" fill="#10b981" />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="text-base font-semibold">Month-End Salesman Business Summary</CardTitle>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Salesman</TableHead>
                        <TableHead>Total Sales</TableHead>
                        <TableHead>Collections</TableHead>
                        <TableHead>Orders</TableHead>
                        <TableHead>Visits</TableHead>
                        <TableHead>Dealers Visited</TableHead>
                        <TableHead>MoM Growth</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(monthlySummary?.salesmen || []).map((s) => (
                        <TableRow key={s.salesmanId}>
                          <TableCell>
                            <p className="font-semibold text-xs">{s.salesmanName}</p>
                            <p className="text-[11px] text-muted-foreground">{s.salesmanEmail}</p>
                          </TableCell>
                          <TableCell className="font-semibold text-xs">{formatINR(s.totalSales)}</TableCell>
                          <TableCell className="text-xs text-emerald-500 font-semibold">{formatINR(s.totalCollections)}</TableCell>
                          <TableCell className="text-xs">{s.totalOrders}</TableCell>
                          <TableCell className="text-xs">{s.totalVisits}</TableCell>
                          <TableCell className="text-xs">{s.uniqueDealersVisited}</TableCell>
                          <TableCell>
                            <Badge variant={s.salesGrowthPct >= 0 ? 'success' : 'warning'}>
                              {s.salesGrowthPct >= 0 ? '+' : ''}{s.salesGrowthPct}%
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                      {(monthlySummary?.salesmen || []).length === 0 && (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center py-8 text-xs text-muted-foreground">
                            No salesmen found for this month.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default Reports;
