import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  BadgeCheck,
  Bell,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  Loader2,
  Package,
  RefreshCw,
  Search,
  Store,
  Truck,
  UserCog,
  UserPlus,
} from 'lucide-react';
import orderAPI from '@/services/api/orderAPI';
import logisticsAPI from '@/services/api/logisticsAPI';
import notificationAPI from '@/services/api/notificationAPI';
import userAPI from '@/services/api/userAPI';
import { useAuth } from '@/context/MongoAuthContext';
import { useRealtimeEvent } from '@/services/realtimeClient';
import Card, { CardContent, CardHeader, CardTitle } from '@/components/common/ui/Card';
import MetricCard from '@/components/common/charts/MetricCard';
import Badge from '@/components/common/ui/Badge';
import Button from '@/components/common/ui/Button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/common/ui/Table';
import { money, fmtDate } from '@/utils/formatters';
import { formatRelativeTime } from '@/utils/dateUtils';
import { cn } from '@/utils/helpers';

const SHIPMENT_STATUS = {
  PENDING_PICKUP: { variant: 'warning', label: 'Awaiting Pickup' },
  DISPATCHED: { variant: 'info', label: 'Dispatched' },
  PICKED_UP: { variant: 'info', label: 'Picked Up' },
  IN_TRANSIT: { variant: 'info', label: 'In Transit' },
  OUT_FOR_DELIVERY: { variant: 'accent', label: 'Out for Delivery' },
  DELIVERED: { variant: 'success', label: 'Delivered' },
};

const ORDER_STATUS = {
  PLACED: 'warning',
  DISPATCHED: 'info',
  DELIVERED: 'success',
};

const NEXT_STEP = {
  PENDING_PICKUP: { status: 'PICKED_UP', label: 'Start Pickup', icon: Package },
  DISPATCHED: { status: 'PICKED_UP', label: 'Start Pickup', icon: Package },
  PICKED_UP: { status: 'IN_TRANSIT', label: 'Mark In Transit', icon: Truck },
  IN_TRANSIT: { status: 'OUT_FOR_DELIVERY', label: 'Out for Delivery', icon: Truck },
  OUT_FOR_DELIVERY: { status: 'DELIVERED', label: 'Mark Delivered', icon: BadgeCheck },
  DELIVERED: null,
};

const relTime = (value) => {
  if (!value) return '—';
  try {
    return formatRelativeTime(value);
  } catch {
    return new Date(value).toLocaleString();
  }
};

export const ShippingPortal = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isStaff = ['admin', 'manager', 'super_admin'].includes(user?.role);
  const isSeller = user?.role === 'seller';

  const urlTab = searchParams.get('tab');
  const [tab, setTab] = useState(
    urlTab && ['orders', 'shipping', 'notifications'].includes(urlTab) ? urlTab : 'orders'
  );

  useEffect(() => {
    if (urlTab && ['orders', 'shipping', 'notifications'].includes(urlTab) && urlTab !== tab) {
      setTab(urlTab);
    }
  }, [urlTab, tab]);

  const handleTabChange = (nextTab) => {
    setTab(nextTab);
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  const [orders, setOrders] = useState([]);
  const [finance, setFinance] = useState({});
  const [shipments, setShipments] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [sellers, setSellers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [working, setWorking] = useState(null);
  const [dealerDraft, setDealerDraft] = useState({});
  const [searchQuery, setSearchQuery] = useState('');

  const loadOrders = useCallback(async () => {
    try {
      const res = await orderAPI.getOrders({ page: 1, limit: 100 });
      const rows = res.data?.data?.orders || [];
      setOrders(rows);

      const results = await Promise.allSettled(
        rows.map(async (o) => {
          const r = await orderAPI.getOrderFinance(o._id);
          return [o._id, r.data?.data?.finance || null];
        })
      );
      const next = {};
      results.forEach((r) => {
        if (r.status === 'fulfilled') next[r.value[0]] = r.value[1];
      });
      setFinance(next);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not load orders');
    }
  }, []);

  const loadShipments = useCallback(async () => {
    try {
      const res = await logisticsAPI.getDealerPortal();
      setShipments(res.data?.shipments || []);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not load shipments');
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await notificationAPI.list({ limit: 25 });
      setNotifications(res.data?.data || []);
    } catch {
      setNotifications([]);
    }
  }, []);

  const loadSellers = useCallback(async () => {
    if (!isStaff) return;
    try {
      const res = await userAPI.getUsers({ role: 'seller', limit: 100 });
      setSellers(res.data?.data?.users || []);
    } catch {
      setSellers([]);
    }
  }, [isStaff]);

  const reload = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);
      await Promise.all([loadOrders(), loadShipments(), loadNotifications(), loadSellers()]);
      setLoading(false);
      setRefreshing(false);
      if (isManual) {
        toast.success('Dispatch workspace refreshed');
      }
    },
    [loadOrders, loadShipments, loadNotifications, loadSellers]
  );

  useEffect(() => {
    reload(false);
  }, [reload]);

  useRealtimeEvent(
    ['order:created', 'order:status_changed', 'order:allocated'],
    useCallback(() => {
      Promise.all([loadOrders(), loadShipments(), loadNotifications()]);
    }, [loadOrders, loadShipments, loadNotifications])
  );

  const dispatch = async (orderId) => {
    setWorking(orderId);
    try {
      const res = await orderAPI.dispatchOrder(orderId);
      const shipment = res.data?.data?.shipment;
      toast.success(
        shipment?.shipment_id
          ? `Dispatched — shipment ${shipment.shipment_id} created`
          : 'Order dispatched'
      );
      await Promise.all([loadOrders(), loadShipments(), loadNotifications()]);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not dispatch this order');
    } finally {
      setWorking(null);
    }
  };

  const assign = async (orderId, sellerId) => {
    setWorking(orderId);
    try {
      const res = await orderAPI.assignOrder(orderId, sellerId || null);
      toast.success(res.data?.message || 'Assignment updated');
      await Promise.all([loadOrders(), loadShipments()]);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not assign this parcel');
    } finally {
      setWorking(null);
    }
  };

  const advance = async (shipment) => {
    const step = NEXT_STEP[String(shipment.status || '').toUpperCase()];
    if (!step) return;
    const id = shipment._id || shipment.shipment_id;
    setWorking(id);
    try {
      const workerName = String(dealerDraft[id] || shipment.dealer_name || '').trim();
      const res = await logisticsAPI.updateShipmentStatus(id, {
        status: step.status,
        ...(workerName ? { workerName } : {}),
      });
      toast.success(res.data?.message || 'Shipment status updated');
      await Promise.all([loadShipments(), loadNotifications()]);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not update the shipment');
    } finally {
      setWorking(null);
    }
  };

  const kpis = useMemo(() => {
    const count = (s) => shipments.filter((x) => String(x.status || '').toUpperCase() === s).length;
    const invoiceCount = Object.values(finance).filter((f) => f?.invoiceNumber).length;
    const base = [
      { label: 'Orders', value: orders.length, icon: FileText, variant: 'primary' },
      { label: 'Invoices (ARTHA)', value: invoiceCount, icon: FileText, variant: 'purple' },
      {
        label: 'Awaiting Pickup',
        value: count('PENDING_PICKUP') + count('DISPATCHED'),
        icon: Package,
        variant: 'accent',
      },
      {
        label: 'On the Road',
        value: count('PICKED_UP') + count('IN_TRANSIT') + count('OUT_FOR_DELIVERY'),
        icon: Truck,
        variant: 'secondary',
      },
      { label: 'Delivered', value: count('DELIVERED'), icon: CheckCircle2, variant: 'success' },
    ];
    return isStaff
      ? [
          {
            label: 'Unassigned',
            value: orders.filter((o) => !o.assignedSeller).length,
            icon: UserPlus,
            variant: 'rose',
          },
          ...base,
        ]
      : base;
  }, [orders, shipments, finance, isStaff]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.orderNumber?.toLowerCase().includes(q) ||
        o.customerId?.name?.toLowerCase().includes(q) ||
        o.customerId?.email?.toLowerCase().includes(q) ||
        o.status?.toLowerCase().includes(q)
    );
  }, [orders, searchQuery]);

  const filteredShipments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return shipments;
    return shipments.filter(
      (s) =>
        s.shipment_id?.toLowerCase().includes(q) ||
        s.order_id?.toLowerCase().includes(q) ||
        s.tracking_number?.toLowerCase().includes(q) ||
        s.destination?.toLowerCase().includes(q) ||
        s.courier_name?.toLowerCase().includes(q)
    );
  }, [shipments, searchQuery]);

  const tabs = [
    { key: 'orders', label: `Orders & Invoices (${orders.length})`, icon: Store },
    { key: 'shipping', label: `Dealer / Shipping (${shipments.length})`, icon: Truck },
    { key: 'notifications', label: `Notifications (${notifications.length})`, icon: Bell },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              {isSeller ? 'My Parcel Workspace' : 'Sellers & Dispatch'}
            </h1>
            <Badge variant="primary" className="text-[11px] font-semibold">
              {isSeller ? 'Seller View' : 'Dispatch Console'}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            {isSeller
              ? 'Manage assigned parcels through pickup, transit, and final delivery.'
              : 'Assign parcels to sellers, monitor ARTHA invoices, and oversee fulfillment.'}
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => reload(true)}
          disabled={refreshing || loading}
          className="gap-2 self-start sm:self-auto"
        >
          <RefreshCw className={cn('h-4 w-4', (refreshing || loading) && 'animate-spin')} />
          Refresh
        </Button>
      </div>

      {/* Unified Tab Bar */}
      <div className="border-b border-border overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {tabs.map(({ key, label, icon: Icon }) => {
            const isActive = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleTabChange(key)}
                className={cn(
                  'flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap',
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Strip */}
      <div
        className={cn(
          'grid grid-cols-2 gap-4',
          isStaff ? 'md:grid-cols-3 lg:grid-cols-6' : 'md:grid-cols-3 lg:grid-cols-5'
        )}
      >
        {kpis.map(({ label, value, icon, variant }) => (
          <MetricCard
            key={label}
            title={label}
            value={value}
            icon={icon}
            variant={variant}
          />
        ))}
      </div>

      {/* Search bar on Orders & Shipping tabs */}
      {tab !== 'notifications' && !loading && (
        <Card>
          <CardContent className="p-3.5">
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  tab === 'orders'
                    ? 'Search by order number, customer name, email, or status...'
                    : 'Search by shipment ID, order ID, tracking number, courier, or destination...'
                }
                className="w-full h-10 pl-9 pr-4 rounded-lg border border-input bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <div className="h-64 rounded-xl border border-border bg-card flex items-center justify-center text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          Loading dispatch workspace...
        </div>
      ) : tab === 'orders' ? (
        <Card>
          <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-semibold">
              Customer Orders & ARTHA Invoices
            </CardTitle>
            <span className="text-xs text-muted-foreground">
              {filteredOrders.length} of {orders.length}
            </span>
          </CardHeader>
          <CardContent className="p-0">
            {filteredOrders.length === 0 ? (
              <div className="py-14 flex flex-col items-center justify-center text-center px-6">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-3">
                  <Store className="h-6 w-6" />
                </div>
                <p className="text-sm font-medium text-foreground">
                  {orders.length === 0 ? 'No customer orders yet' : 'No matching orders'}
                </p>
                <p className="text-xs text-muted-foreground mt-1 max-w-md">
                  {isSeller
                    ? 'Orders assigned to your seller profile will appear here once dispatched.'
                    : 'Customer checkout orders will appear here with automatic ARTHA invoice sync.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Invoice (ARTHA)</TableHead>
                      {isStaff && <TableHead>Assigned Seller</TableHead>}
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredOrders.map((o) => {
                      const f = finance[o._id];
                      return (
                        <TableRow key={o._id}>
                          <TableCell>
                            <span className="font-mono text-xs font-medium text-foreground">
                              {o.orderNumber}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {fmtDate(o.createdAt)}
                            </span>
                          </TableCell>
                          <TableCell>
                            <span className="font-medium text-foreground">
                              {o.customerId?.name || 'Customer'}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {o.customerId?.email}
                            </span>
                          </TableCell>
                          <TableCell className="text-right font-semibold text-foreground">
                            {money(o.totalAmount)}
                          </TableCell>
                          <TableCell>
                            <Badge variant={ORDER_STATUS[o.status] || 'secondary'}>
                              {o.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {f === undefined ? (
                              <span className="text-xs text-muted-foreground">Checking...</span>
                            ) : f === null ? (
                              <span className="text-xs text-muted-foreground">Not raised yet</span>
                            ) : f.invoiceNumber ? (
                              <div className="text-xs">
                                <span className="font-mono text-foreground">{f.invoiceNumber}</span>
                                <Badge
                                  variant={f.invoiceStatus === 'paid' ? 'success' : 'warning'}
                                  className="ml-2"
                                >
                                  {f.invoiceStatus || 'draft'}
                                </Badge>
                                {f.totalAmount != null && (
                                  <span className="block text-muted-foreground mt-0.5">
                                    {money(f.totalAmount)}
                                    {f.amountPaid > 0 ? ` · paid ${money(f.amountPaid)}` : ''}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                Sync: {f.eventStatus || 'pending'}
                              </span>
                            )}
                          </TableCell>
                          {isStaff && (
                            <TableCell>
                              <div className="relative w-40">
                                <select
                                  value={o.assignedSeller?._id || ''}
                                  disabled={working === o._id}
                                  onChange={(e) => assign(o._id, e.target.value)}
                                  aria-label={`Assign parcel ${o.orderNumber} to a seller`}
                                  className="w-full h-9 pl-2.5 pr-8 rounded-lg border border-input bg-background text-xs text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                                >
                                  <option value="">Unassigned</option>
                                  {sellers.map((s) => (
                                    <option key={s._id} value={s._id}>
                                      {s.name || s.email}
                                    </option>
                                  ))}
                                </select>
                                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              </div>
                            </TableCell>
                          )}
                          <TableCell className="text-right">
                            {o.status === 'PLACED' ? (
                              <Button
                                size="sm"
                                onClick={() => dispatch(o._id)}
                                disabled={working === o._id}
                              >
                                {working === o._id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  'Dispatch'
                                )}
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">Dispatched</span>
                            )}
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
      ) : tab === 'shipping' ? (
        <div className="space-y-4">
          {filteredShipments.length === 0 ? (
            <Card>
              <CardContent className="py-14 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-3">
                  <Truck className="h-6 w-6" />
                </div>
                <p className="text-sm font-medium text-foreground">
                  {shipments.length === 0 ? 'No active shipments yet' : 'No matching shipments'}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Dispatch an order from Orders & Invoices to initiate courier tracking.
                </p>
              </CardContent>
            </Card>
          ) : (
            filteredShipments.map((s) => {
              const statusKey = String(s.status || '').toUpperCase();
              const meta = SHIPMENT_STATUS[statusKey] || { variant: 'secondary', label: s.status };
              const next = NEXT_STEP[statusKey];
              const id = s._id || s.shipment_id;
              const order = s.order;
              return (
                <Card key={id} className="p-5 hover:border-primary/40 transition-colors">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h3 className="font-semibold flex items-center gap-2 text-foreground">
                        <span className="font-mono">{s.shipment_id}</span>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </h3>
                      <p className="text-sm text-muted-foreground mt-1">
                        {s.order_id} · {s.courier_name} · Tracking{' '}
                        <span className="font-mono text-foreground">{s.tracking_number}</span>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {order?.customerId?.name || 'Customer'} → {s.destination}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-2 rounded-lg border border-input bg-background px-3 h-9">
                        <UserCog className="h-4 w-4 text-primary shrink-0" />
                        <input
                          value={dealerDraft[id] ?? s.dealer_name ?? ''}
                          onChange={(e) =>
                            setDealerDraft((prev) => ({ ...prev, [id]: e.target.value }))
                          }
                          placeholder="Dealer / worker name"
                          className="w-40 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
                        />
                      </div>
                      {next && (
                        <Button
                          size="sm"
                          onClick={() => advance(s)}
                          disabled={working === id}
                        >
                          {working === id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            next.label
                          )}
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-lg bg-muted/40 border border-border/60 p-3">
                      <p className="text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" /> Worker Start
                      </p>
                      <p className="font-semibold text-foreground mt-1">
                        {s.worker?.startedAt
                          ? new Date(s.worker.startedAt).toLocaleString()
                          : s.pickup_at
                            ? new Date(s.pickup_at).toLocaleString()
                            : 'Not started'}
                      </p>
                    </div>
                    <div className="rounded-lg bg-muted/40 border border-border/60 p-3">
                      <p className="text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" /> Worker End
                      </p>
                      <p className="font-semibold text-foreground mt-1">
                        {s.worker?.endedAt
                          ? new Date(s.worker.endedAt).toLocaleString()
                          : s.delivered_at
                            ? new Date(s.delivered_at).toLocaleString()
                            : 'In progress'}
                      </p>
                    </div>
                    <div className="rounded-lg bg-muted/40 border border-border/60 p-3">
                      <p className="text-muted-foreground">Pickup</p>
                      <p className="font-semibold text-foreground mt-1">{relTime(s.pickup_at)}</p>
                    </div>
                    <div className="rounded-lg bg-muted/40 border border-border/60 p-3">
                      <p className="text-muted-foreground">ETA</p>
                      <p className="font-semibold text-foreground mt-1">
                        {relTime(s.estimated_delivery)}
                      </p>
                    </div>
                  </div>

                  {Array.isArray(s.events) && s.events.length > 0 && (
                    <ol className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
                      {s.events.map((ev, idx) => (
                        <li key={`${ev.key}-${idx}`} className="flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          <span className="font-medium text-foreground">{ev.label}</span>
                          <span>{new Date(ev.at).toLocaleString()}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </Card>
              );
            })
          )}
        </div>
      ) : (
        <Card>
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-semibold">Activity Notifications</CardTitle>
          </CardHeader>
          <CardContent>
            {notifications.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center text-center">
                <Bell className="h-8 w-8 text-muted-foreground mb-2 opacity-60" />
                <p className="text-sm font-medium text-foreground">No dispatch alerts yet</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Order, dispatch, and delivery milestone notifications will land here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border/60">
                {notifications.map((n) => (
                  <li key={n._id} className="py-3.5 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-foreground flex items-center gap-2">
                        {n.title}
                        {!n.read && <span className="w-2 h-2 rounded-full bg-primary inline-block" />}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">{n.body}</p>
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {relTime(n.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default ShippingPortal;
