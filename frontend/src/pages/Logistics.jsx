import { useState, useEffect, useCallback, useMemo } from 'react';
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
  ChevronLeft,
  ChevronRight,
  Clock,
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
import { useRealtimeEvent } from '../services/realtimeClient';
import Button from '../components/common/ui/Button';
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
import { orderAPI } from '../services/api/orderAPI';
import { productAPI } from '../services/api/productAPI';
import { restockAPI } from '../services/api/restockAPI';
import { logisticsAPI } from '../services/api/logisticsAPI';
import { inventoryAPI } from '../services/api/inventoryAPI';
import { formatINR } from '../utils/storeTransactionHelper';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];

const IN_TRANSIT_STATUSES = [
  'PENDING_PICKUP',
  'PICKED_UP',
  'IN_TRANSIT',
  'DISPATCHED',
  'OUT_FOR_DELIVERY',
];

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
  const [orderPage, setOrderPage] = useState(1);
  const [orderPageSize, setOrderPageSize] = useState(15);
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
        orderAPI.getOrders({ limit: 150 }),
        productAPI.getProducts({ limit: 1000, bustCache: true }),
        inventoryAPI.getInventoryLogs({ limit: 500 }),
        logisticsAPI.getShipments(),
        restockAPI.getRestockRequests({ limit: 50 }),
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
            ReservedStock: p.reservedQuantity || 0,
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

  useEffect(() => {
    setOrderPage(1);
  }, [orderSearch, orderStatusFilter, orderPageSize]);

  // Real-time Socket.IO push updates for live orders & stock changes
  useRealtimeEvent(
    ['order:created', 'order:status_changed', 'order:allocated', 'stock:updated'],
    useCallback(() => {
      fetchAllData(true);
    }, [fetchAllData])
  );

  const getStatusVariant = (status) => {
    const variants = {
      PLACED: 'warning',
      ON_HOLD: 'destructive',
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

  const getAllocationVariant = (alloc) => {
    if (alloc === 'FULLY_ALLOCATED') return 'success';
    if (alloc === 'PARTIALLY_ALLOCATED') return 'warning';
    if (alloc === 'ON_HOLD') return 'destructive';
    return 'secondary';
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
        (o.customerId?.email || '').toLowerCase().includes(q) ||
        (o.dealerId?.shopName || '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / orderPageSize));
  const safeOrderPage = Math.min(orderPage, totalOrderPages);
  const paginatedOrders = useMemo(() => {
    const start = (safeOrderPage - 1) * orderPageSize;
    return filteredOrders.slice(start, start + orderPageSize);
  }, [filteredOrders, safeOrderPage, orderPageSize]);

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

  const overviewMetrics = useMemo(() => {
    const processingOrders = orders.filter(
      (o) => o.status === 'PLACED' || o.status === 'Processing'
    ).length;
    const onHoldOrders = orders.filter((o) => o.status === 'ON_HOLD').length;
    const inTransitShipments = shipments.filter((s) =>
      IN_TRANSIT_STATUSES.includes(String(s.status || '').toUpperCase())
    ).length;
    const totalInventory = inventoryData.reduce(
      (sum, item) => sum + (item.CurrentStock || item.current_stock || 0),
      0
    );
    const totalReserved = inventoryData.reduce(
      (sum, item) => sum + (item.ReservedStock || 0),
      0
    );
    return {
      totalOrders: orders.length,
      totalShipments: shipments.length,
      processingOrders,
      onHoldOrders,
      inTransitShipments,
      totalInventory,
      totalReserved,
      agentActions: agentActivity.length,
    };
  }, [orders, shipments, inventoryData, agentActivity]);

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
          name: 'On Hold',
          value: orders.filter((o) => o.status === 'ON_HOLD').length,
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

  const tabs = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'orders', label: 'Orders', icon: Package, count: orders.length },
    { id: 'shipments', label: 'Shipments', icon: Truck, count: shipments.length },
    { id: 'inventory', label: 'Inventory', icon: Boxes, count: inventoryData.length },
    { id: 'agents', label: 'Agents', icon: Bot, count: agentActivity.length },
  ];

  const kpiStrip = [
    {
      label: 'Total Orders',
      value: overviewMetrics.totalOrders.toLocaleString(),
      sub: `${overviewMetrics.onHoldOrders} on hold`,
      icon: Package,
      iconCls: 'bg-blue-500/15 border-blue-500/30 text-blue-500',
      valueCls: 'text-foreground',
      tab: 'orders',
    },
    {
      label: 'Pending Dispatch',
      value: overviewMetrics.processingOrders.toLocaleString(),
      sub: 'Ready for dispatch',
      icon: Clock,
      iconCls: 'bg-amber-500/15 border-amber-500/30 text-amber-500',
      valueCls: overviewMetrics.processingOrders > 0 ? 'text-amber-500' : 'text-foreground',
      tab: 'orders',
    },
    {
      label: 'Total Shipments',
      value: overviewMetrics.totalShipments.toLocaleString(),
      sub: 'Active courier records',
      icon: Truck,
      iconCls: 'bg-indigo-500/15 border-indigo-500/30 text-indigo-400',
      valueCls: 'text-foreground',
      tab: 'shipments',
    },
    {
      label: 'In Transit',
      value: overviewMetrics.inTransitShipments.toLocaleString(),
      sub: 'Out for delivery / transit',
      icon: Activity,
      iconCls: 'bg-cyan-500/15 border-cyan-500/30 text-cyan-400',
      valueCls: 'text-cyan-400',
      tab: 'shipments',
    },
    {
      label: 'Stock On Hand',
      value: overviewMetrics.totalInventory.toLocaleString(),
      sub: `Reserved: ${overviewMetrics.totalReserved.toLocaleString()} units`,
      icon: Boxes,
      iconCls: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-500',
      valueCls: 'text-emerald-500',
      tab: 'inventory',
    },
    {
      label: 'Restock Actions',
      value: overviewMetrics.agentActions.toLocaleString(),
      sub: `${lowStockProducts.length} SKUs low stock`,
      icon: Bot,
      iconCls: 'bg-purple-500/15 border-purple-500/30 text-purple-400',
      valueCls: 'text-foreground',
      tab: 'agents',
    },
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-border/80">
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
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Real-time order allocation, dispatch queue, courier tracking, stock thresholds, and procurement agents
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchAllData(true)}
            disabled={refreshing}
            className="h-9 gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Sync Data
          </Button>
        </div>
      </div>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {kpiStrip.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => setActiveTab(kpi.tab)}
              className="text-left rounded-xl border border-border/80 bg-card hover:border-primary/40 hover:shadow-md transition-all p-4 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground leading-snug">
                  {kpi.label}
                </span>
                <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${kpi.iconCls}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div>
                <p className={`text-2xl font-bold font-heading tracking-tight ${kpi.valueCls}`}>
                  {kpi.value}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{kpi.sub}</p>
              </div>
            </button>
          );
        })}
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
          {/* Low Stock Products Table */}
          <Card className="!p-0 border-border/80 overflow-hidden">
            <CardHeader className="px-5 py-3.5 border-b border-border/70 !mb-0 !pb-3.5 flex flex-row items-center justify-between gap-2">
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
            <CardContent className="!p-0">
              <Table className="table-fixed w-full">
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="pl-5 w-[34%]">Product &amp; SKU</TableHead>
                    <TableHead className="w-[12%]">Stock</TableHead>
                    <TableHead className="w-[14%]">Min Threshold</TableHead>
                    <TableHead className="w-[28%]">Supplier Email</TableHead>
                    <TableHead className="pr-5 text-right w-[12%]">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lowStockProducts.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground py-8 text-xs">
                        <CheckCircle2 className="h-6 w-6 text-emerald-500/70 mx-auto mb-1.5" />
                        No low stock products right now.
                      </TableCell>
                    </TableRow>
                  ) : (
                    lowStockProducts.slice(0, 10).map((p) => (
                      <TableRow key={p._id || p.sku} className="hover:bg-muted/20">
                        <TableCell className="pl-5">
                          <p className="font-semibold text-xs truncate" title={p.name}>{p.name}</p>
                          <p className="font-mono text-[11px] text-muted-foreground truncate">{p.sku}</p>
                        </TableCell>
                        <TableCell className="font-mono text-xs font-bold text-amber-500">
                          {p.stockQuantity ?? 0}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{p.minThreshold ?? 0}</TableCell>
                        <TableCell className="text-xs text-muted-foreground truncate" title={p.supplier?.email || ''}>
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
        <Card className="!p-0 border-border/80 overflow-hidden">
          <CardHeader className="px-5 py-3.5 border-b border-border/70 !mb-0 !pb-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <CardTitle className="text-base font-heading font-bold flex items-center gap-2">
                <Package className="h-4 w-4 text-primary" />
                Order Fulfillment Queue ({filteredOrders.length})
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Live orders, inventory allocation status, and one-click dispatch
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search order #, dealer, customer..."
                  className="h-9 pl-8 pr-7 rounded-lg border border-input bg-background text-xs focus:outline-none focus:ring-2 focus:ring-ring w-full sm:w-56"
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
                className="h-9 px-3 rounded-lg border border-input bg-background text-xs font-medium cursor-pointer focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="ALL">All Statuses</option>
                <option value="PLACED">Placed</option>
                <option value="ON_HOLD">On Hold</option>
                <option value="DISPATCHED">Dispatched</option>
                <option value="DELIVERED">Delivered</option>
              </select>
              <select
                value={orderPageSize}
                onChange={(e) => setOrderPageSize(Number(e.target.value))}
                className="h-9 px-2.5 rounded-lg border border-input bg-background text-xs cursor-pointer"
                aria-label="Orders per page"
              >
                <option value={15}>15 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>
            </div>
          </CardHeader>
          <CardContent className="!p-0">
            <Table className="table-fixed w-full">
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead className="pl-5 w-[18%]">Order &amp; Date</TableHead>
                  <TableHead className="w-[23%]">Dealer / Customer</TableHead>
                  <TableHead className="w-[20%]">Status &amp; Allocation</TableHead>
                  <TableHead className="w-[17%]">Items</TableHead>
                  <TableHead className="text-right w-[11%]">Total</TableHead>
                  <TableHead className="text-right pr-5 w-[11%]">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedOrders.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-xs text-muted-foreground">
                      No orders match your filter.
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedOrders.map((order) => {
                    const itemsText = (order.items || []).map((it) => `${it.sku}×${it.quantity}`).join(', ');
                    const buyerName =
                      order.dealerId?.shopName ||
                      order.customerId?.shopDetails?.shopName ||
                      order.customerId?.name ||
                      'Customer';
                    return (
                      <TableRow key={order._id} className="hover:bg-muted/20">
                        <TableCell className="pl-5">
                          <p className="font-mono font-semibold text-xs truncate" title={order.orderNumber}>
                            {order.orderNumber}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {formatDateTime(order.tracking?.placedAt || order.createdAt)}
                          </p>
                        </TableCell>
                        <TableCell>
                          <p className="font-semibold text-xs truncate" title={buyerName}>
                            {buyerName}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate" title={order.customerId?.email || ''}>
                            {order.customerId?.email || '—'}
                          </p>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant={getStatusVariant(order.status)}>{order.status}</Badge>
                            <Badge variant={getAllocationVariant(order.allocationStatus)} className="text-[10px]">
                              {order.allocationStatus || 'FULLY_ALLOCATED'}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground truncate" title={itemsText}>
                          {itemsText || '—'}
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold text-xs whitespace-nowrap">
                          {formatINR(order.totalAmount || 0)}
                        </TableCell>
                        <TableCell className="text-right pr-5">
                          {order.status === 'PLACED' ? (
                            <Button
                              size="sm"
                              disabled={dispatchingId === order._id}
                              onClick={() => handleDispatchOrder(order._id)}
                              className="h-7 px-2.5 text-xs whitespace-nowrap"
                            >
                              {dispatchingId === order._id ? '...' : 'Dispatch'}
                            </Button>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>

            {filteredOrders.length > orderPageSize && (
              <div className="px-5 py-3 border-t border-border/60 flex items-center justify-between gap-2 text-xs text-muted-foreground bg-muted/15">
                <span>
                  Showing {(safeOrderPage - 1) * orderPageSize + 1}–
                  {Math.min(safeOrderPage * orderPageSize, filteredOrders.length)} of {filteredOrders.length} orders
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safeOrderPage <= 1}
                    onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                    className="h-8 px-2.5"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </Button>
                  <span className="px-2 font-semibold text-foreground">
                    Page {safeOrderPage} / {totalOrderPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safeOrderPage >= totalOrderPages}
                    onClick={() => setOrderPage((p) => Math.min(totalOrderPages, p + 1))}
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

      {/* ================= TAB 3: SHIPMENTS ================= */}
      {activeTab === 'shipments' && (
        <Card className="!p-0 border-border/80 overflow-hidden">
          <CardHeader className="px-5 py-3.5 border-b border-border/70 !mb-0 !pb-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base font-heading font-bold flex items-center gap-2">
                <Truck className="h-4 w-4 text-primary" />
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
              <Button variant="outline" size="sm" onClick={handleExportShipmentsCSV} className="h-9 text-xs gap-1.5 whitespace-nowrap">
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </div>
          </CardHeader>
          <CardContent className="!p-0">
            <Table className="table-fixed w-full">
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead className="pl-5 w-[21%]">Shipment &amp; Order</TableHead>
                  <TableHead className="w-[23%]">Courier &amp; Tracking</TableHead>
                  <TableHead className="w-[14%]">Status</TableHead>
                  <TableHead className="w-[18%]">Origin</TableHead>
                  <TableHead className="pr-5 w-[24%]">Destination</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredShipments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center text-muted-foreground py-10 text-xs">
                      No shipments yet — shipments appear here once orders are dispatched.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredShipments.map((shipment) => (
                    <TableRow key={shipment.shipment_id} className="hover:bg-muted/20">
                      <TableCell className="pl-5">
                        <p className="font-mono font-semibold text-xs truncate" title={shipment.shipment_id}>
                          {shipment.shipment_id}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground truncate" title={shipment.order_id}>
                          {shipment.order_id}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p className="text-xs font-medium truncate">
                          {shipment.courier_name || shipment.courier_id || '—'}
                        </p>
                        <p className="font-mono text-[11px] text-blue-500 truncate" title={shipment.tracking_number}>
                          {shipment.tracking_number}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Badge variant={getStatusVariant(shipment.status)}>{shipment.status}</Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground truncate" title={shipment.origin || shipment.origin_address || ''}>
                        {shipment.origin || shipment.origin_address || '—'}
                      </TableCell>
                      <TableCell className="pr-5 text-xs text-muted-foreground truncate" title={shipment.destination || ''}>
                        {shipment.destination || '—'}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* ================= TAB 4: INVENTORY ================= */}
      {activeTab === 'inventory' && (
        <div className="space-y-6">
          <Card className="!p-0 border-border/80 overflow-hidden">
            <CardHeader className="px-5 py-3.5 border-b border-border/70 !mb-0 !pb-3.5 flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base font-heading font-bold flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-amber-500" />
                Low Stock Products
              </CardTitle>
              <Badge variant={lowStockProducts.length > 0 ? 'warning' : 'success'}>
                {lowStockProducts.length} Flagged
              </Badge>
            </CardHeader>
            <CardContent className="!p-0">
              <Table className="table-fixed w-full">
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="pl-5 w-[38%]">Product &amp; SKU</TableHead>
                    <TableHead className="w-[14%]">Stock</TableHead>
                    <TableHead className="w-[16%]">Min Threshold</TableHead>
                    <TableHead className="pr-5 w-[32%]">Supplier Email</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lowStockProducts.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-muted-foreground py-8 text-xs">
                        No low stock products.
                      </TableCell>
                    </TableRow>
                  ) : (
                    lowStockProducts.slice(0, 10).map((p) => (
                      <TableRow key={p._id || p.sku} className="hover:bg-muted/20">
                        <TableCell className="pl-5">
                          <p className="font-semibold text-xs truncate" title={p.name}>{p.name}</p>
                          <p className="font-mono text-[11px] text-muted-foreground truncate">{p.sku}</p>
                        </TableCell>
                        <TableCell className="font-mono text-xs font-bold text-amber-500">
                          {p.stockQuantity ?? 0}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{p.minThreshold ?? 0}</TableCell>
                        <TableCell className="pr-5 text-xs text-muted-foreground truncate" title={p.supplier?.email || ''}>
                          {p.supplier?.email || '—'}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="border-border/80">
              <CardContent className="p-5 flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-blue-500" />
                    <h3 className="text-sm font-bold">Procurement &amp; Restock Agent</h3>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Scans low-stock SKUs and linked partial/on-hold orders to dispatch restock alerts to suppliers.
                  </p>
                </div>
                <Button
                  onClick={handleRunProcurementAgent}
                  disabled={Boolean(runningAgent)}
                  size="sm"
                  className="gap-1.5 shrink-0 whitespace-nowrap"
                >
                  {runningAgent === 'procurement' ? 'Running...' : 'Run Agent'}
                </Button>
              </CardContent>
            </Card>

            <Card className="border-border/80">
              <CardContent className="p-5 flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <TruckIcon className="h-4 w-4 text-emerald-500" />
                    <h3 className="text-sm font-bold">Delivery Tracking Agent</h3>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Reconciles courier transit checkpoints and pushes real-time delivery status updates.
                  </p>
                </div>
                <Button
                  onClick={handleRunDeliveryAgent}
                  disabled={Boolean(runningAgent)}
                  variant="outline"
                  size="sm"
                  className="gap-1.5 shrink-0 whitespace-nowrap"
                >
                  {runningAgent === 'delivery' ? 'Running...' : 'Run Agent'}
                </Button>
              </CardContent>
            </Card>
          </div>

          <Card className="!p-0 border-border/80 overflow-hidden">
            <CardHeader className="px-5 py-3.5 border-b border-border/70 !mb-0 !pb-3.5 flex flex-row items-center justify-between gap-2">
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
            <CardContent className="!p-0">
              <Table className="table-fixed w-full">
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="pl-5 w-[24%]">Product &amp; SKU</TableHead>
                    <TableHead className="w-[16%]">Created</TableHead>
                    <TableHead className="w-[7%] text-center">Qty</TableHead>
                    <TableHead className="w-[21%]">Supplier</TableHead>
                    <TableHead className="w-[16%]">Status &amp; Sent</TableHead>
                    <TableHead className="pr-5 w-[16%]">Notes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {agentActivity.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center text-muted-foreground py-10 text-xs">
                        No procurement or restock agent runs recorded yet for this company.
                      </TableCell>
                    </TableRow>
                  ) : (
                    agentActivity.map((activity, index) => {
                      const prodName = activity.productName || activity.productId?.name || '—';
                      const prodSku = activity.sku || activity.productId?.sku || '—';
                      return (
                        <TableRow key={activity._id || index} className="hover:bg-muted/20">
                          <TableCell className="pl-5">
                            <p className="font-semibold text-xs truncate" title={prodName}>
                              {prodName}
                            </p>
                            <p className="font-mono text-[11px] text-muted-foreground truncate" title={prodSku}>
                              {prodSku}
                            </p>
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-muted-foreground truncate">
                            {formatDateTime(activity.createdAt)}
                          </TableCell>
                          <TableCell className="font-mono text-xs font-semibold text-center">
                            {activity.requestedQuantity ?? '—'}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground truncate" title={activity.supplierEmail || ''}>
                            {activity.supplierEmail || '—'}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col items-start gap-1">
                              <Badge variant={getRestockStatusVariant(activity.status)}>
                                {activity.status || '—'}
                              </Badge>
                              {activity.emailSentAt && (
                                <span className="text-[10px] font-mono text-muted-foreground truncate max-w-full">
                                  {formatDateTime(activity.emailSentAt)}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="pr-5 text-xs text-muted-foreground truncate" title={activity.notes || ''}>
                            {activity.notes || '—'}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};

export default Logistics;
