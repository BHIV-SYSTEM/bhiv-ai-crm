import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Package,
  Truck,
  BarChart3,
  Bot,
  Download,
  Search,
  RefreshCw,
  Building2,
  Truck as TruckIcon,
  LayoutDashboard,
  Activity,
  AlertCircle,
  Boxes,
  X,
  CheckCircle2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import Card, { CardHeader, CardTitle, CardContent } from '../components/common/ui/Card';
import Button from '../components/common/ui/Button';
import Badge from '../components/common/ui/Badge';
import MetricCard from '../components/common/charts/MetricCard';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../components/common/ui/Table';
import { LoadingSpinner } from '../components/common/ui/Spinner';
import { orderAPI } from '../services/api/orderAPI';
import { productAPI } from '../services/api/productAPI';
import { restockAPI } from '../services/api/restockAPI';
import { logisticsAPI } from '../services/api/logisticsAPI';
import { inventoryAPI } from '../services/api/inventoryAPI';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];

const CHART_TOOLTIP_STYLE = {
  backgroundColor: 'hsl(var(--card))',
  border: '1px solid hsl(var(--border))',
  borderRadius: '0.75rem',
  fontSize: '12px',
  color: 'hsl(var(--foreground))',
};

const EmptyChartState = ({ icon: Icon = BarChart3, label = 'No data available yet', height = 280 }) => (
  <div
    style={{ height }}
    className="flex flex-col items-center justify-center text-center px-4 text-muted-foreground"
  >
    <div className="w-11 h-11 rounded-xl bg-muted/50 border border-border/60 flex items-center justify-center mb-2.5">
      <Icon className="h-5 w-5 opacity-55" />
    </div>
    <p className="text-xs font-medium">{label}</p>
  </div>
);

export const Logistics = () => {
  const [activeTab, setActiveTab] = useState('overview');
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [runningAgent, setRunningAgent] = useState(null);
  const [dispatchingId, setDispatchingId] = useState(null);

  const [orders, setOrders] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [inventoryData, setInventoryData] = useState([]);
  const [inventoryLogs, setInventoryLogs] = useState([]);
  const [lowStockProducts, setLowStockProducts] = useState([]);
  const [agentActivity, setAgentActivity] = useState([]);

  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('ALL');
  const [shipmentSearch, setShipmentSearch] = useState('');

  const fetchAllData = useCallback(async (isSilent = false) => {
    try {
      if (isSilent) setRefreshing(true);
      else setInitialLoading(true);

      const [
        ordersRes,
        productsRes,
        logsRes,
        shipmentsRes,
        restockRes,
      ] = await Promise.allSettled([
        orderAPI.getOrders({ limit: 100 }),
        productAPI.getProducts({ limit: 1000, bustCache: true }),
        inventoryAPI.getInventoryLogs({ limit: 500 }),
        logisticsAPI.getShipments(),
        restockAPI.getRestockRequests({ limit: 20 }),
      ]);

      if (ordersRes.status === 'fulfilled') {
        const rawOrders =
          ordersRes.value.data?.data?.orders ||
          ordersRes.value.data?.orders ||
          (Array.isArray(ordersRes.value.data) ? ordersRes.value.data : []);
        setOrders(Array.isArray(rawOrders) ? rawOrders : []);
      }

      if (productsRes.status === 'fulfilled') {
        const rawProducts =
          productsRes.value.data?.data?.products ||
          productsRes.value.data?.products ||
          (Array.isArray(productsRes.value.data) ? productsRes.value.data : []);
        const products = Array.isArray(rawProducts) ? rawProducts : [];

        setLowStockProducts(
          products
            .filter((p) => (p.stockQuantity ?? 0) < (p.minThreshold ?? 0))
            .sort((a, b) => (a.stockQuantity ?? 0) - (b.stockQuantity ?? 0))
        );
        setInventoryData(
          products.map((p) => ({
            productId: p._id,
            ProductID: p.name || p.sku,
            CurrentStock: p.stockQuantity || 0,
          }))
        );
      }

      if (logsRes.status === 'fulfilled') {
        const rawLogs = logsRes.value.data?.data?.logs || logsRes.value.data?.logs || [];
        setInventoryLogs(Array.isArray(rawLogs) ? rawLogs : []);
      } else {
        setInventoryLogs([]);
      }

      if (shipmentsRes.status === 'fulfilled') {
        const rawShipments =
          shipmentsRes.value.data?.shipments ||
          shipmentsRes.value.data?.data?.shipments ||
          (Array.isArray(shipmentsRes.value.data) ? shipmentsRes.value.data : []);
        setShipments(Array.isArray(rawShipments) ? rawShipments : []);
      } else {
        setShipments([]);
      }

      if (restockRes.status === 'fulfilled') {
        const rawRestock =
          restockRes.value.data?.data?.requests || restockRes.value.data?.requests || [];
        setAgentActivity(Array.isArray(rawRestock) ? rawRestock : []);
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || err.message || 'Failed to load logistics data');
    } finally {
      setInitialLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData(false);
    const interval = setInterval(() => fetchAllData(true), 30000);
    return () => clearInterval(interval);
  }, [fetchAllData]);

  const getStatusVariant = (status) => {
    const variants = {
      PLACED: 'warning',
      PROCESSING: 'warning',
      DISPATCHED: 'info',
      PENDING_PICKUP: 'warning',
      PICKED_UP: 'info',
      IN_TRANSIT: 'info',
      OUT_FOR_DELIVERY: 'info',
      DELIVERED: 'success',
      CANCELLED: 'destructive',
    };
    return variants[String(status || '').toUpperCase()] || 'default';
  };

  const getRestockStatusVariant = (status) => {
    const variants = {
      PENDING: 'warning',
      EMAIL_SENT: 'info',
      RESTOCKED: 'success',
    };
    return variants[status] || 'default';
  };

  const formatDateTime = (dateString) => {
    if (!dateString) return '—';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return '—';
    return date.toLocaleString('en-IN', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleDispatchOrder = async (orderId) => {
    try {
      setDispatchingId(orderId);
      await orderAPI.dispatchOrder(orderId);
      toast.success('Order marked as dispatched and shipment created');
      await fetchAllData(true);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to dispatch order');
    } finally {
      setDispatchingId(null);
    }
  };

  const handleRunProcurementAgent = async () => {
    setRunningAgent('procurement');
    try {
      const response = await restockAPI.runProcurementAgent();
      const summary = response?.data?.data;

      if (summary) {
        toast.success(
          `Procurement run done: ${summary.lowStockProducts ?? 0} low stock, ${summary.emailed ?? 0} emailed`
        );
        if ((summary.failures ?? 0) > 0) {
          const firstError = summary.results?.find((r) => r.status === 'failed')?.error;
          toast.error(firstError || 'Some supplier emails failed. Check SMTP settings.');
        }
      } else {
        toast.success('Procurement agent run completed.');
      }

      await fetchAllData(true);
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Failed to run procurement agent');
    } finally {
      setRunningAgent(null);
    }
  };

  const handleRunDeliveryAgent = async () => {
    setRunningAgent('delivery');
    try {
      const response = await logisticsAPI.runDeliveryAgent();
      toast.success(response.data?.message || 'Delivery agent run completed');
      await fetchAllData(true);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to run delivery agent');
    } finally {
      setRunningAgent(null);
    }
  };

  const handleExportShipmentsCSV = () => {
    if (filteredShipments.length === 0) {
      toast('No shipments to export');
      return;
    }
    const headers = ['Shipment ID,Order ID,Courier,Tracking Number,Status,Origin,Destination'];
    const rows = filteredShipments.map(
      (s) =>
        `"${s.shipment_id || ''}","${s.order_id || ''}","${s.courier_name || ''}","${
          s.tracking_number || ''
        }","${s.status || ''}","${s.origin || ''}","${s.destination || ''}"`
    );
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers, ...rows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `Shipments_Export_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(`Exported ${filteredShipments.length} shipment(s) to CSV`);
  };

  const inTransitStatuses = [
    'PENDING_PICKUP',
    'PICKED_UP',
    'IN_TRANSIT',
    'DISPATCHED',
    'OUT_FOR_DELIVERY',
  ];

  const overviewMetrics = useMemo(
    () => ({
      totalOrders: orders.length,
      totalShipments: shipments.length,
      processingOrders: orders.filter(
        (o) => o.status === 'PLACED' || o.status === 'Processing'
      ).length,
      inTransitShipments: shipments.filter((s) =>
        inTransitStatuses.includes(String(s.status || '').toUpperCase())
      ).length,
      totalInventory: inventoryData.reduce(
        (sum, item) => sum + (item.CurrentStock || item.current_stock || 0),
        0
      ),
      agentActions: agentActivity.length,
    }),
    [orders, shipments, inventoryData, agentActivity]
  );

  const ordersTrendData = useMemo(() => {
    const last7Days = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      const isoDate = date.toISOString().split('T')[0];
      const displayDate = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(
        date.getDate()
      ).padStart(2, '0')}`;

      const dayOrders = orders.filter((o) =>
        String(o.OrderDate || o.order_date || o.createdAt || '').includes(isoDate)
      );
      const dayShipments = shipments.filter((s) =>
        String(s.createdAt || s.created_at || s.timestamp || s.shipment_date || '').includes(
          isoDate
        )
      );

      last7Days.push({
        date: displayDate,
        orders: dayOrders.length,
        shipments: dayShipments.length,
      });
    }
    return last7Days;
  }, [orders, shipments]);

  const orderStatusData = useMemo(
    () =>
      [
        {
          name: 'Placed',
          value: orders.filter(
            (o) => o.status === 'PLACED' || o.Status === 'Placed' || o.status === 'Processing'
          ).length,
        },
        {
          name: 'Dispatched',
          value: orders.filter(
            (o) => o.status === 'DISPATCHED' || o.Status === 'Dispatched' || o.status === 'Shipped'
          ).length,
        },
        {
          name: 'Delivered',
          value: orders.filter((o) => o.status === 'DELIVERED' || o.Status === 'Delivered').length,
        },
        {
          name: 'Cancelled',
          value: orders.filter((o) => o.status === 'CANCELLED' || o.Status === 'Cancelled').length,
        },
      ].filter((item) => item.value > 0),
    [orders]
  );

  const shipmentStatusData = useMemo(() => {
    const counts = {};
    shipments.forEach((s) => {
      const st = String(s.status || 'UNKNOWN').toUpperCase();
      counts[st] = (counts[st] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .filter((item) => item.value > 0);
  }, [shipments]);

  const inventoryTrendData = useMemo(() => {
    if (inventoryData.length === 0) return [];
    const topProducts = inventoryData.slice(0, 5);
    const days = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const end = new Date(today);
      end.setDate(end.getDate() - i);
      end.setHours(23, 59, 59, 999);
      const displayDate = `${String(end.getMonth() + 1).padStart(2, '0')}-${String(
        end.getDate()
      ).padStart(2, '0')}`;
      days.push({ displayDate, endMs: end.getTime() });
    }

    const logsByProduct = {};
    inventoryLogs.forEach((log) => {
      const key = String(log.productId?._id || log.productId || '');
      if (!key) return;
      (logsByProduct[key] = logsByProduct[key] || []).push(log);
    });
    Object.values(logsByProduct).forEach((list) =>
      list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
    );

    if (Object.keys(logsByProduct).length === 0) return [];

    return days.map((day) => {
      const entry = { date: day.displayDate };
      topProducts.forEach((product, pIdx) => {
        const prodKey = product.ProductID || product.product_id || `Prod ${pIdx + 1}`;
        const logs = logsByProduct[String(product.productId || '')] || [];
        if (logs.length === 0) {
          entry[prodKey] = Number(product.CurrentStock || 0);
          return;
        }
        const upTo = logs.filter((l) => new Date(l.createdAt).getTime() <= day.endMs);
        entry[prodKey] =
          upTo.length > 0
            ? Number(upTo[upTo.length - 1].newStock ?? 0)
            : Number(logs[0].previousStock ?? logs[0].newStock ?? 0);
      });
      return entry;
    });
  }, [inventoryData, inventoryLogs]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      const matchesStatus =
        orderStatusFilter === 'ALL' ||
        String(o.status || '').toUpperCase() === orderStatusFilter;
      const matchesSearch =
        !q ||
        (o.orderNumber || '').toLowerCase().includes(q) ||
        (o.customerId?.name || '').toLowerCase().includes(q) ||
        (o.customerId?.email || '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const filteredShipments = useMemo(() => {
    const q = shipmentSearch.trim().toLowerCase();
    if (!q) return shipments;
    return shipments.filter(
      (s) =>
        (s.shipment_id || '').toLowerCase().includes(q) ||
        (s.order_id || '').toLowerCase().includes(q) ||
        (s.tracking_number || '').toLowerCase().includes(q) ||
        (s.courier_name || '').toLowerCase().includes(q) ||
        (s.destination || '').toLowerCase().includes(q)
    );
  }, [shipments, shipmentSearch]);

  const tabs = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'orders', label: 'Orders', icon: Package, count: orders.length },
    { id: 'shipments', label: 'Shipments', icon: Truck, count: shipments.length },
    { id: 'inventory', label: 'Inventory', icon: Boxes, count: inventoryData.length },
    { id: 'agents', label: 'Agents', icon: Bot, count: agentActivity.length },
  ];

  if (initialLoading) {
    return (
      <div className="py-24 flex justify-center">
        <LoadingSpinner text="Loading logistics & inventory..." />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight">
              Logistics &amp; Inventory
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live Pipeline
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Monitor fulfillment orders, courier shipments, stock thresholds, and automation agents
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => fetchAllData(true)}
          disabled={refreshing}
          className="gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Sync Data
        </Button>
      </div>

      {/* Unified Tab Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-border/80">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                active
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                    active
                      ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ================= TAB 1: OVERVIEW ================= */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <MetricCard
              title="Total Orders"
              value={overviewMetrics.totalOrders}
              icon={Package}
              variant="primary"
            />
            <MetricCard
              title="Total Shipments"
              value={overviewMetrics.totalShipments}
              icon={Truck}
              variant="info"
            />
            <MetricCard
              title="Pending Dispatch"
              value={overviewMetrics.processingOrders}
              icon={Activity}
              variant="warning"
            />
            <MetricCard
              title="In Transit"
              value={overviewMetrics.inTransitShipments}
              icon={Truck}
              variant="info"
            />
            <MetricCard
              title="Total Stock Units"
              value={overviewMetrics.totalInventory}
              icon={BarChart3}
              variant="success"
            />
            <MetricCard
              title="Restock Actions"
              value={overviewMetrics.agentActions}
              icon={Bot}
              variant="accent"
            />
          </div>

          {/* Low Stock Products Table */}
          <Card className="border-border/80 overflow-hidden">
            <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-row items-center justify-between">
              <CardTitle className="text-base font-heading font-bold flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-amber-500" />
                Low Stock Alert Products
              </CardTitle>
              <Badge variant={lowStockProducts.length > 0 ? 'warning' : 'success'}>
                {lowStockProducts.length > 0
                  ? `${lowStockProducts.length} Low Stock`
                  : 'All Healthy'}
              </Badge>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30">
                      <TableHead className="pl-5">Product</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead>Stock</TableHead>
                      <TableHead>Min Threshold</TableHead>
                      <TableHead>Supplier Email</TableHead>
                      <TableHead className="pr-5 text-right">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lowStockProducts.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center text-muted-foreground py-8 text-xs">
                          <CheckCircle2 className="h-6 w-6 text-emerald-500/70 mx-auto mb-1.5" />
                          No low stock products right now.
                        </TableCell>
                      </TableRow>
                    ) : (
                      lowStockProducts.slice(0, 10).map((p) => (
                        <TableRow key={p._id || p.sku} className="hover:bg-muted/20">
                          <TableCell className="pl-5 font-semibold text-sm">{p.name}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">{p.sku}</TableCell>
                          <TableCell className="font-mono text-xs font-bold text-amber-500">
                            {p.stockQuantity ?? 0}
                          </TableCell>
                          <TableCell className="font-mono text-xs">{p.minThreshold ?? 0}</TableCell>
                          <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                            {p.supplier?.email || '—'}
                          </TableCell>
                          <TableCell className="pr-5 text-right">
                            <Badge variant="warning">LOW</Badge>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="border-border/80">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-heading font-bold">
                  Orders &amp; Shipments (7 Days)
                </CardTitle>
              </CardHeader>
              <CardContent>
                {orders.length === 0 && shipments.length === 0 ? (
                  <EmptyChartState icon={Package} label="No orders or shipments recorded in the last 7 days" />
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={ordersTrendData}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="date" tick={{ fill: 'hsl(var(--muted-foreground))' }} className="text-xs" />
                      <YAxis allowDecimals={false} tick={{ fill: 'hsl(var(--muted-foreground))' }} className="text-xs" />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend />
                      <Line type="monotone" dataKey="orders" stroke="#3b82f6" strokeWidth={2} name="Orders" dot={{ fill: '#3b82f6' }} />
                      <Line type="monotone" dataKey="shipments" stroke="#10b981" strokeWidth={2} name="Shipments" dot={{ fill: '#10b981' }} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/80">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-heading font-bold">
                  Order Status Distribution
                </CardTitle>
              </CardHeader>
              <CardContent>
                {orderStatusData.length === 0 ? (
                  <EmptyChartState icon={Activity} label="Order status breakdown will appear once orders are placed" />
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <PieChart>
                      <Pie
                        data={orderStatusData}
                        cx="50%"
                        cy="50%"
                        labelLine={false}
                        label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                        outerRadius={95}
                        dataKey="value"
                      >
                        {orderStatusData.map((_, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/80">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-heading font-bold">
                  Shipment Status Breakdown
                </CardTitle>
              </CardHeader>
              <CardContent>
                {shipmentStatusData.length === 0 ? (
                  <EmptyChartState icon={Truck} label="No active shipments yet" />
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={shipmentStatusData}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="name" tick={{ fill: 'hsl(var(--muted-foreground))' }} className="text-xs" />
                      <YAxis allowDecimals={false} tick={{ fill: 'hsl(var(--muted-foreground))' }} className="text-xs" />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Bar dataKey="value" fill="#3b82f6" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/80">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-heading font-bold">
                  Inventory Levels Trend
                </CardTitle>
              </CardHeader>
              <CardContent>
                {inventoryTrendData.length === 0 ? (
                  <EmptyChartState icon={Boxes} label="No stock-change history recorded yet" />
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={inventoryTrendData}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis dataKey="date" tick={{ fill: 'hsl(var(--muted-foreground))' }} className="text-xs" />
                      <YAxis tick={{ fill: 'hsl(var(--muted-foreground))' }} className="text-xs" />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend />
                      {inventoryData.slice(0, 5).map((product, index) => {
                        const prodKey = product.ProductID || product.product_id || `Prod ${index + 1}`;
                        const strokeColor = COLORS[index % COLORS.length];
                        return (
                          <Line
                            key={prodKey}
                            type="monotone"
                            dataKey={prodKey}
                            name={prodKey}
                            stroke={strokeColor}
                            strokeWidth={2}
                            dot={{ fill: strokeColor }}
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-heading font-bold">
                Current Stock Levels by Product
              </CardTitle>
            </CardHeader>
            <CardContent>
              {inventoryData.length === 0 ? (
                <EmptyChartState icon={Package} label="Add products in Product Catalog to see stock charts" height={240} />
              ) : (
                <ResponsiveContainer width="100%" height={340}>
                  <BarChart data={inventoryData}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis dataKey="ProductID" tick={{ fill: 'hsl(var(--muted-foreground))' }} className="text-xs" />
                    <YAxis tick={{ fill: 'hsl(var(--muted-foreground))' }} className="text-xs" />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Bar dataKey="CurrentStock" name="Stock Qty" fill="#3b82f6" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ================= TAB 2: ORDERS ================= */}
      {activeTab === 'orders' && (
        <Card className="border-border/80 overflow-hidden">
          <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base font-heading font-bold">
                Order Fulfillment Queue ({filteredOrders.length})
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Dispatch placed orders and monitor customer fulfillment
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search order # or customer..."
                  className="h-9 pl-8 pr-7 rounded-lg border border-input bg-background text-xs focus:outline-none focus:ring-2 focus:ring-ring w-52"
                />
                {orderSearch && (
                  <button
                    type="button"
                    onClick={() => setOrderSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="h-9 px-3 rounded-lg border border-input bg-background text-xs cursor-pointer focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="ALL">All Statuses</option>
                <option value="PLACED">Placed</option>
                <option value="DISPATCHED">Dispatched</option>
                <option value="DELIVERED">Delivered</option>
              </select>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="pl-5">Order #</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Items</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Placed At</TableHead>
                    <TableHead className="text-right pr-5">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredOrders.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-10 text-xs text-muted-foreground">
                        No orders match your filter.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredOrders.map((order) => (
                      <TableRow key={order._id} className="hover:bg-muted/20">
                        <TableCell className="pl-5 font-mono font-semibold text-xs">
                          {order.orderNumber}
                        </TableCell>
                        <TableCell>
                          <Badge variant={getStatusVariant(order.status)}>{order.status}</Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="font-medium text-sm">
                              {order.customerId?.name || 'Customer'}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {order.customerId?.email || ''}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                          {(order.items || []).map((it) => `${it.sku}×${it.quantity}`).join(', ')}
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold text-xs">
                          ₹{Number(order.totalAmount || 0).toLocaleString('en-IN')}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                          {formatDateTime(order.tracking?.placedAt || order.createdAt)}
                        </TableCell>
                        <TableCell className="text-right pr-5">
                          {order.status === 'PLACED' ? (
                            <Button
                              size="sm"
                              disabled={dispatchingId === order._id}
                              onClick={() => handleDispatchOrder(order._id)}
                              className="h-7 text-xs"
                            >
                              {dispatchingId === order._id ? 'Dispatching...' : 'Dispatch'}
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ================= TAB 3: SHIPMENTS ================= */}
      {activeTab === 'shipments' && (
        <Card className="border-border/80 overflow-hidden">
          <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base font-heading font-bold">
                Shipment Tracking ({filteredShipments.length})
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Live courier shipments linked to dispatched orders
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={shipmentSearch}
                  onChange={(e) => setShipmentSearch(e.target.value)}
                  placeholder="Search tracking #, courier..."
                  className="h-9 pl-8 pr-7 rounded-lg border border-input bg-background text-xs focus:outline-none focus:ring-2 focus:ring-ring w-52"
                />
                {shipmentSearch && (
                  <button
                    type="button"
                    onClick={() => setShipmentSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <Button variant="outline" size="sm" onClick={handleExportShipmentsCSV} className="h-9 text-xs gap-1.5">
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="pl-5">Shipment ID</TableHead>
                    <TableHead>Order #</TableHead>
                    <TableHead>Courier</TableHead>
                    <TableHead>Tracking #</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Origin</TableHead>
                    <TableHead className="pr-5">Destination</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredShipments.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center text-muted-foreground py-10 text-xs">
                        No shipments yet — shipments appear here once orders are dispatched.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredShipments.map((shipment) => (
                      <TableRow key={shipment.shipment_id} className="hover:bg-muted/20">
                        <TableCell className="pl-5 font-mono font-semibold text-xs">
                          {shipment.shipment_id}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{shipment.order_id}</TableCell>
                        <TableCell className="text-xs">
                          {shipment.courier_name || shipment.courier_id || '—'}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-blue-500">
                          {shipment.tracking_number}
                        </TableCell>
                        <TableCell>
                          <Badge variant={getStatusVariant(shipment.status)}>{shipment.status}</Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {shipment.origin || shipment.origin_address || '—'}
                        </TableCell>
                        <TableCell className="pr-5 max-w-xs truncate text-xs text-muted-foreground">
                          {shipment.destination}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ================= TAB 4: INVENTORY ================= */}
      {activeTab === 'inventory' && (
        <div className="space-y-6">
          <Card className="border-border/80 overflow-hidden">
            <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-row items-center justify-between">
              <CardTitle className="text-base font-heading font-bold flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-amber-500" />
                Low Stock Products
              </CardTitle>
              <Badge variant={lowStockProducts.length > 0 ? 'warning' : 'success'}>
                {lowStockProducts.length} Flagged
              </Badge>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30">
                      <TableHead className="pl-5">Product</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead>Stock</TableHead>
                      <TableHead>Min Threshold</TableHead>
                      <TableHead className="pr-5">Supplier Email</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lowStockProducts.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center text-muted-foreground py-8 text-xs">
                          No low stock products.
                        </TableCell>
                      </TableRow>
                    ) : (
                      lowStockProducts.slice(0, 10).map((p) => (
                        <TableRow key={p._id || p.sku} className="hover:bg-muted/20">
                          <TableCell className="pl-5 font-semibold text-sm">{p.name}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">{p.sku}</TableCell>
                          <TableCell className="font-mono text-xs font-bold text-amber-500">
                            {p.stockQuantity ?? 0}
                          </TableCell>
                          <TableCell className="font-mono text-xs">{p.minThreshold ?? 0}</TableCell>
                          <TableCell className="pr-5 max-w-xs truncate text-xs text-muted-foreground">
                            {p.supplier?.email || '—'}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <Card className="border-border/80">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-heading font-bold">
                Current Stock Levels
              </CardTitle>
            </CardHeader>
            <CardContent>
              {inventoryData.length === 0 ? (
                <EmptyChartState icon={Boxes} label="No products in this company workspace yet" />
              ) : (
                <ResponsiveContainer width="100%" height={360}>
                  <BarChart data={inventoryData}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis dataKey="ProductID" tick={{ fill: 'hsl(var(--muted-foreground))' }} className="text-xs" />
                    <YAxis tick={{ fill: 'hsl(var(--muted-foreground))' }} className="text-xs" />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Bar dataKey="CurrentStock" name="Stock Qty" fill="#3b82f6" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ================= TAB 5: AGENTS ================= */}
      {activeTab === 'agents' && (
        <div className="space-y-6">
          <Card className="border-border/80">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-heading font-bold">
                Autonomous Agent Controls
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              <Button
                onClick={handleRunProcurementAgent}
                disabled={Boolean(runningAgent)}
                size="sm"
                className="gap-2"
              >
                <Building2 className="h-4 w-4" />
                {runningAgent === 'procurement' ? 'Running Procurement...' : 'Run Procurement Agent'}
              </Button>
              <Button
                onClick={handleRunDeliveryAgent}
                disabled={Boolean(runningAgent)}
                variant="outline"
                size="sm"
                className="gap-2"
              >
                <TruckIcon className="h-4 w-4" />
                {runningAgent === 'delivery' ? 'Running Delivery...' : 'Run Delivery Agent'}
              </Button>
            </CardContent>
          </Card>

          <Card className="border-border/80 overflow-hidden">
            <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-row items-center justify-between">
              <CardTitle className="text-base font-heading font-bold">
                Recent Procurement &amp; Restock Activity ({agentActivity.length})
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => fetchAllData(true)}
                disabled={refreshing}
                aria-label="Refresh activity"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30">
                      <TableHead className="pl-5">Created</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead>Requested Qty</TableHead>
                      <TableHead>Supplier</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Email Sent</TableHead>
                      <TableHead className="pr-5">Notes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {agentActivity.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center text-muted-foreground py-10 text-xs">
                          No procurement or restock agent runs recorded yet for this company.
                        </TableCell>
                      </TableRow>
                    ) : (
                      agentActivity.map((activity, index) => (
                        <TableRow key={activity._id || index} className="hover:bg-muted/20">
                          <TableCell className="pl-5 font-mono text-xs text-muted-foreground whitespace-nowrap">
                            {formatDateTime(activity.createdAt)}
                          </TableCell>
                          <TableCell className="font-medium text-sm">
                            {activity.productName || activity.productId?.name || '—'}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {activity.sku || activity.productId?.sku || '—'}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-semibold">
                            {activity.requestedQuantity ?? '—'}
                          </TableCell>
                          <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                            {activity.supplierEmail || '—'}
                          </TableCell>
                          <TableCell>
                            <Badge variant={getRestockStatusVariant(activity.status)}>
                              {activity.status || '—'}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground whitespace-nowrap">
                            {activity.emailSentAt ? formatDateTime(activity.emailSentAt) : '—'}
                          </TableCell>
                          <TableCell className="pr-5 max-w-xs truncate text-xs text-muted-foreground">
                            {activity.notes || '—'}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};

export default Logistics;
