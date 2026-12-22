import { useEffect, useState, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  ShoppingCart,
  Activity,
  UserCheck,
  Boxes,
  Truck,
  Briefcase,
  Mail,
  Zap,
  Workflow,
  RefreshCw,
  Store,
  CheckCircle2,
  AlertTriangle,
  BarChart3,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import MetricCard from '@/components/common/charts/MetricCard';
import LineChart from '@/components/common/charts/LineChart';
import BarChart from '@/components/common/charts/BarChart';
import Card, { CardHeader, CardTitle, CardContent } from '@/components/common/ui/Card';
import Badge from '@/components/common/ui/Badge';
import Button from '@/components/common/ui/Button';
import { formatRelativeTime } from '@/utils/dateUtils';
import { cn } from '@/utils/helpers';
import { dashboardAPI } from '@/services/api/dashboardAPI';
import { productAPI } from '@/services/api/productAPI';
import { rlAPI } from '@/services/api/rlAPI';
import { aiDecisionsAPI } from '@/services/api/aiDecisionsAPI';
import { emsAPI } from '@/services/api/emsAPI';

const EmptyDashboardChart = ({ title, subtitle, message }) => (
  <Card>
    <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-border/60">
      <CardTitle className="text-sm font-bold tracking-tight text-foreground">{title}</CardTitle>
      {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
    </CardHeader>
    <CardContent>
      <div className="h-[280px] flex flex-col items-center justify-center text-center px-6">
        <div className="w-12 h-12 rounded-2xl bg-muted/60 border border-border/60 flex items-center justify-center mb-3 text-muted-foreground">
          <BarChart3 className="h-5 w-5" />
        </div>
        <p className="text-sm font-medium text-foreground">No activity recorded yet</p>
        <p className="text-xs text-muted-foreground mt-1 max-w-xs">{message}</p>
      </div>
    </CardContent>
  </Card>
);

export const Dashboard = () => {
  const navigate = useNavigate();
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [metrics, setMetrics] = useState({
    totalOrders: 0,
    activeAccounts: 0,
    products: 0,
    suppliers: 0,
    employees: 0,
    emailsSent: 0,
    rlActions: 0,
    aiWorkflows: 0,
    revenue: 0,
  });

  const [salesData, setSalesData] = useState([]);
  const [categoryData, setCategoryData] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [systemStatus, setSystemStatus] = useState([]);

  const fetchDashboardData = useCallback(async (isManual = false) => {
    try {
      setRefreshing(true);

      const [
        statsResult,
        productResult,
        suppliersResult,
        activityResult,
        rlResult,
        aiResult,
        emsResult,
      ] = await Promise.allSettled([
        dashboardAPI.getDashboardStats(),
        productAPI.getStats(true),
        dashboardAPI.getSuppliers(),
        dashboardAPI.getRecentActivity({ limit: 10 }),
        rlAPI.getAnalytics(),
        aiDecisionsAPI.getDecisionAnalytics(),
        emsAPI.getEmailStats(),
      ]);

      const statsOk = statsResult.status === 'fulfilled';
      const productOk = productResult.status === 'fulfilled';
      const suppliersOk = suppliersResult.status === 'fulfilled';
      const activityOk = activityResult.status === 'fulfilled';
      const emsOk = emsResult.status === 'fulfilled';

      if (!statsOk && isManual) {
        toast.error(
          statsResult.reason?.response?.data?.message ||
            statsResult.reason?.message ||
            'Failed to refresh dashboard telemetry'
        );
      }

      const stats = statsOk ? statsResult.value?.data?.data || {} : {};
      const productStats = productOk
        ? productResult.value?.data?.data || {
            totalProducts: 0,
            activeProducts: 0,
            lowStockProducts: 0,
            outOfStock: 0,
          }
        : { totalProducts: 0, activeProducts: 0, lowStockProducts: 0, outOfStock: 0 };

      const suppliersCount = suppliersOk
        ? suppliersResult.value?.data?.data?.count ||
          suppliersResult.value?.data?.data?.suppliers?.length ||
          0
        : 0;

      const recentOrders = activityOk
        ? activityResult.value?.data?.data?.recentOrders || []
        : [];
      const lowStockProducts = activityOk
        ? activityResult.value?.data?.data?.lowStockProducts || []
        : [];

      const rlData =
        rlResult.status === 'fulfilled'
          ? rlResult.value?.data?.data || rlResult.value?.data || {}
          : {};
      const rlActionsCount = rlData.totalActions ?? rlData.total_actions ?? 0;

      const aiData =
        aiResult.status === 'fulfilled'
          ? aiResult.value?.data?.data || aiResult.value?.data || {}
          : {};
      const aiWorkflowsCount = aiData.totalDecisions ?? aiData.total_decisions ?? 0;

      const emsData = emsOk ? emsResult.value?.data?.data || emsResult.value?.data || {} : {};
      const emailsCount = emsData.emails_sent_today ?? emsData.today ?? 0;

      const totalOrders = stats.orders?.total ?? 0;
      const activeAccounts = stats.users?.activeCustomers ?? 0;
      const productsCount = productStats.totalProducts ?? stats.products?.total ?? 0;
      const revenueTotal = Number(stats.revenue?.total ?? 0);

      const employeesCount = stats.users
        ? Math.max((stats.users.total ?? 0) - (stats.users.customerCount ?? 0), 0)
        : 0;

      setMetrics({
        totalOrders,
        activeAccounts,
        products: productsCount,
        suppliers: suppliersCount,
        employees: employeesCount,
        emailsSent: emailsCount,
        rlActions: rlActionsCount,
        aiWorkflows: aiWorkflowsCount,
        revenue: Number.isFinite(revenueTotal) ? revenueTotal : 0,
      });

      // Sales & Orders Trend (last 5 days from real orders)
      const dayLabels = ['4d', '3d', '2d', '1d', 'Today'];
      const buckets = dayLabels.map((label, idx) => ({
        name: label,
        sales: 0,
        orders: 0,
        _minTime: Date.now() - (4 - idx) * 24 * 60 * 60 * 1000,
        _maxTime: Date.now() - (3 - idx) * 24 * 60 * 60 * 1000,
      }));

      recentOrders.forEach((order) => {
        const createdAt = new Date(order.createdAt || order.created_at || Date.now()).getTime();
        const amount = Number(order.totalAmount ?? order.total_amount ?? 0);
        const bucket = buckets.find((b) => createdAt >= b._minTime && createdAt < b._maxTime);
        if (bucket) {
          bucket.orders += 1;
          bucket.sales += Number.isFinite(amount) ? amount : 0;
        }
      });

      setSalesData(buckets.map((bucket) => ({
        date: bucket.date,
        orders: bucket.orders,
        sales: bucket.sales,
      })));

      setCategoryData([
        {
          name: 'Current',
          logistics: stats.orders?.dispatched ?? 0,
          crm: activeAccounts,
          inventory: stats.products?.lowStock ?? productStats.lowStockProducts ?? 0,
        },
      ]);

      const activityItems = [];

      recentOrders.forEach((order) => {
        const status = String(order.status || '').toUpperCase();
        const time = new Date(order.createdAt || order.created_at || Date.now());
        const number = order.orderNumber || `#${String(order._id || '').slice(-8)}`;
        activityItems.push({
          type: 'order',
          message: `Order ${number} — ${status || 'PLACED'}`,
          time,
          status:
            status === 'DELIVERED' ? 'success' : status === 'DISPATCHED' ? 'info' : 'warning',
        });
      });

      lowStockProducts.forEach((product) => {
        const qty = product.stockQuantity ?? 0;
        const threshold = product.minThreshold ?? 0;
        const severity = qty === 0 || qty < threshold ? 'warning' : 'info';
        const time = new Date(product.updatedAt || product.createdAt || Date.now());
        activityItems.push({
          type: 'inventory',
          message: `Low stock alert: ${product.name} (${qty} left)`,
          time,
          status: severity,
        });
      });

      setRecentActivity(
        activityItems
          .sort((a, b) => b.time.getTime() - a.time.getTime())
          .slice(0, 6)
          .map((item, index) => ({
            id: index + 1,
            ...item,
          }))
      );

      // Reflect genuine API endpoint connectivity instead of conflating 0 records with OFFLINE
      setSystemStatus([
        { label: 'Core CRM & Auth', isOnline: statsOk },
        { label: 'Inventory Catalog', isOnline: productOk },
        { label: 'Orders & Logistics', isOnline: statsOk && activityOk },
        { label: 'Supplier Network', isOnline: suppliersOk },
        { label: 'EMS & Alert Engine', isOnline: emsOk },
      ]);

      if (isManual && statsOk) {
        toast.success('Dashboard telemetry synced');
      }
    } catch (err) {
      if (isManual) {
        toast.error(err.response?.data?.message || err.message || 'Failed to sync dashboard');
      }
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData(false);
    const refreshTimer = setInterval(() => {
      fetchDashboardData(false);
    }, 30000);
    return () => clearInterval(refreshTimer);
  }, [fetchDashboardData]);

  const hasSalesActivity = useMemo(
    () => salesData.some((d) => d.sales > 0 || d.orders > 0),
    [salesData]
  );

  const hasDomainActivity = useMemo(
    () => categoryData.some((d) => d.logistics > 0 || d.crm > 0 || d.inventory > 0),
    [categoryData]
  );

  const allServicesOnline = useMemo(
    () => systemStatus.length > 0 && systemStatus.every((s) => s.isOnline),
    [systemStatus]
  );

  if (initialLoading) {
    return (
      <div className="space-y-6 animate-fade-in">
        <div className="flex items-center justify-between pb-3 border-b border-border/70">
          <div className="space-y-2">
            <div className="h-7 w-56 rounded-md bg-muted animate-pulse" />
            <div className="h-3.5 w-80 rounded-md bg-muted/70 animate-pulse" />
          </div>
          <div className="h-8 w-28 rounded-lg bg-muted animate-pulse" />
        </div>
        <div className="h-20 rounded-xl bg-muted/70 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl bg-card border border-border animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in select-none">
      {/* Unified Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-3 border-b border-border/70">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              Executive Dashboard
            </h1>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border',
                allServicesOnline
                  ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
              )}
            >
              <span
                className={cn(
                  'w-1.5 h-1.5 rounded-full animate-pulse',
                  allServicesOnline ? 'bg-emerald-500' : 'bg-amber-500'
                )}
              />
              {allServicesOnline ? 'Live Telemetry' : 'Partial Sync'}
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Operational KPIs, logistics fulfillment, and live workspace telemetry.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchDashboardData(true)}
          disabled={refreshing}
          className="gap-2 self-start sm:self-auto"
        >
          <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
          Sync Records
        </Button>
      </div>

      {/* Customer Portal Quick Banner */}
      <div
        className="group relative overflow-hidden bg-gradient-to-r from-blue-50/90 via-indigo-50/50 to-slate-50 dark:from-blue-950/50 dark:via-indigo-950/30 dark:to-slate-900 border border-blue-200 dark:border-blue-500/25 hover:border-blue-400 dark:hover:border-blue-500/50 rounded-xl p-4 sm:p-5 shadow-xs hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        onClick={() => navigate('/customer-portal')}
      >
        <div className="flex items-center gap-4">
          <div className="p-3 bg-blue-600/10 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 rounded-xl border border-blue-200 dark:border-blue-500/25 flex-shrink-0 group-hover:scale-105 transition-transform duration-200">
            <Store className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-foreground tracking-tight">
                Customer Portal & Self-Service
              </h3>
              <Badge variant="primary" className="text-[10px]">
                Direct Ingestion
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Browse product catalog, initiate purchase orders, and monitor real-time consignment dispatch.
            </p>
          </div>
        </div>
        <Button
          size="sm"
          className="gap-1.5 flex-shrink-0"
          onClick={(e) => {
            e.stopPropagation();
            navigate('/customer-portal');
          }}
        >
          Open Customer Portal →
        </Button>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        <MetricCard
          title="Total Orders"
          value={metrics.totalOrders.toLocaleString()}
          icon={ShoppingCart}
          variant="primary"
        />
        <MetricCard
          title="Active Accounts"
          value={metrics.activeAccounts.toLocaleString()}
          icon={UserCheck}
          variant="secondary"
        />
        <MetricCard
          title="Products"
          value={metrics.products.toLocaleString()}
          icon={Boxes}
          variant="accent"
        />
        <MetricCard
          title="Suppliers"
          value={metrics.suppliers.toLocaleString()}
          icon={Truck}
          variant="success"
        />
        <MetricCard
          title="Employees"
          value={metrics.employees.toLocaleString()}
          icon={Briefcase}
          variant="primary"
        />
        <MetricCard
          title="Emails Sent"
          value={metrics.emailsSent.toLocaleString()}
          icon={Mail}
          variant="rose"
        />
        <MetricCard
          title="RL Actions"
          value={metrics.rlActions.toLocaleString()}
          icon={Zap}
          variant="purple"
        />
        <MetricCard
          title="AI Workflows"
          value={metrics.aiWorkflows.toLocaleString()}
          icon={Workflow}
          variant="accent"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {hasSalesActivity ? (
          <LineChart
            title="Sales & Orders Trend"
            data={salesData}
            lines={[
              { dataKey: 'sales', name: 'Sales (₹)', color: '#3b82f6' },
              { dataKey: 'orders', name: 'Order Volume', color: '#10b981' },
            ]}
            height={280}
          />
        ) : (
          <EmptyDashboardChart
            title="Sales & Orders Trend"
            subtitle="Last 5 Days"
            message="Sales revenue and daily order volumes will plot here once orders begin flowing in."
          />
        )}

        {hasDomainActivity ? (
          <BarChart
            title="Activity by Operational Domain"
            data={categoryData}
            bars={[
              { dataKey: 'logistics', name: 'Logistics', color: '#10b981' },
              { dataKey: 'crm', name: 'CRM', color: '#3b82f6' },
              { dataKey: 'inventory', name: 'Inventory', color: '#8b5cf6' },
            ]}
            height={280}
          />
        ) : (
          <EmptyDashboardChart
            title="Activity by Operational Domain"
            subtitle="Logistics · CRM · Inventory"
            message="Domain comparisons appear once orders, CRM customers, or stock warnings exist."
          />
        )}
      </div>

      {/* Live Stream & Platform Health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-border/60">
            <CardTitle className="flex items-center gap-2.5 text-sm font-bold tracking-tight">
              <div className="w-7 h-7 rounded-lg bg-indigo-500/10 text-indigo-500 border border-indigo-500/20 flex items-center justify-center">
                <Activity className="h-4 w-4" />
              </div>
              <span>Live Operational Stream</span>
            </CardTitle>
            <span className="text-[11px] text-muted-foreground">Real-time audit log</span>
          </CardHeader>
          <CardContent className="pt-4">
            {recentActivity.length === 0 ? (
              <div className="py-10 flex flex-col items-center justify-center text-center">
                <Activity className="h-7 w-7 text-muted-foreground mb-2 opacity-60" />
                <p className="text-sm font-medium text-foreground">No operational events yet</p>
                <p className="text-xs text-muted-foreground mt-1">
                  New orders, dispatches, and low-stock events for this workspace will stream here.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {recentActivity.map((activity) => (
                  <div
                    key={activity.id}
                    className="group flex items-center justify-between gap-4 p-2.5 rounded-lg hover:bg-muted/40 transition-colors border border-transparent hover:border-border/60"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          'w-2 h-2 rounded-full flex-shrink-0',
                          activity.status === 'success'
                            ? 'bg-emerald-500'
                            : activity.status === 'warning'
                              ? 'bg-amber-500'
                              : 'bg-blue-500'
                        )}
                      />
                      <p className="text-xs font-medium text-foreground truncate">
                        {activity.message}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 flex-shrink-0">
                      <span className="text-[11px] text-muted-foreground">
                        {formatRelativeTime(activity.time)}
                      </span>
                      <Badge
                        variant={
                          activity.status === 'success'
                            ? 'success'
                            : activity.status === 'warning'
                              ? 'warning'
                              : 'info'
                        }
                        className="capitalize"
                      >
                        {activity.type}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-border/60">
            <CardTitle className="flex items-center gap-2.5 text-sm font-bold tracking-tight">
              <div
                className={cn(
                  'w-7 h-7 rounded-lg border flex items-center justify-center',
                  allServicesOnline
                    ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                    : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                )}
              >
                {allServicesOnline ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <AlertTriangle className="h-4 w-4" />
                )}
              </div>
              <span>Platform Health</span>
            </CardTitle>
            <span
              className={cn(
                'text-[11px] font-semibold flex items-center gap-1.5',
                allServicesOnline ? 'text-emerald-500' : 'text-amber-500'
              )}
            >
              <span
                className={cn(
                  'w-1.5 h-1.5 rounded-full animate-pulse',
                  allServicesOnline ? 'bg-emerald-500' : 'bg-amber-500'
                )}
              />
              {allServicesOnline ? 'All Nominal' : 'Degraded'}
            </span>
          </CardHeader>
          <CardContent className="pt-3 space-y-1.5">
            {systemStatus.map((status) => (
              <SystemStatusItem
                key={status.label}
                label={status.label}
                isOnline={status.isOnline}
              />
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

const SystemStatusItem = ({ label, isOnline }) => (
  <div className="flex items-center justify-between p-2.5 rounded-lg hover:bg-muted/40 transition-colors">
    <span className="text-xs font-medium text-foreground">{label}</span>
    <div className="flex items-center gap-2">
      <div
        className={cn(
          'relative w-2 h-2 rounded-full',
          isOnline ? 'bg-emerald-500' : 'bg-rose-500'
        )}
      >
        {isOnline && (
          <div className="absolute inset-0 rounded-full bg-emerald-500 animate-ping opacity-75" />
        )}
      </div>
      <span
        className={cn(
          'text-[10px] font-bold px-2 py-0.5 rounded-full border',
          isOnline
            ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
            : 'bg-rose-500/10 text-rose-500 border-rose-500/20'
        )}
      >
        {isOnline ? 'ONLINE' : 'OFFLINE'}
      </span>
    </div>
  </div>
);

export default Dashboard;
