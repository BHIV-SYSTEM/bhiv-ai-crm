import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Bell,
  AlertTriangle,
  CheckCircle,
  Info,
  XCircle,
  Settings,
  CheckCheck,
  RefreshCw,
  Search,
  ChevronDown,
  ArrowRight,
  Clock,
} from 'lucide-react';
import Card, { CardContent } from '@/components/common/ui/Card';
import MetricCard from '@/components/common/charts/MetricCard';
import Button from '@/components/common/ui/Button';
import Badge from '@/components/common/ui/Badge';
import { formatRelativeTime } from '@/utils/dateUtils';
import { dashboardAPI } from '@/services/api/dashboardAPI';
import { notificationAPI } from '@/services/api/notificationAPI';
import { deviceNotificationService } from '@/services/deviceNotificationService';
import { useAuth } from '@/context/MongoAuthContext';
import { cn } from '@/utils/helpers';

export const Notifications = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [testingPush, setTestingPush] = useState(false);

  const [notifications, setNotifications] = useState([]);
  const [filter, setFilter] = useState('all'); // all, unread, read
  const [severityFilter, setSeverityFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const readStorageKey = useMemo(() => {
    const tenantId =
      localStorage.getItem('setu_active_tenant') || user?.tenant_id || 'default';
    return `setu_read_alert_ids_${tenantId}_${user?.id || user?._id || 'user'}`;
  }, [user?.tenant_id, user?.id, user?._id]);

  const fetchNotifications = useCallback(
    async (isManual = false) => {
      try {
        if (isManual) setRefreshing(true);
        else setLoading(true);

        const readIds = new Set(JSON.parse(localStorage.getItem(readStorageKey) || '[]'));

        const [alertsRes, personalRes] = await Promise.allSettled([
          dashboardAPI.getAlerts(),
          notificationAPI.list({ limit: 50 }),
        ]);

        const apiAlerts = [];
        if (alertsRes.status === 'fulfilled') {
          const rawAlerts =
            alertsRes.value?.data?.data?.alerts || alertsRes.value?.data?.alerts || [];
          (Array.isArray(rawAlerts) ? rawAlerts : [])
            // Exclude unplugged field_proof / storefront OCR review alerts
            .filter((a) => a.type !== 'field_proof' && a.type !== 'field_arrival')
            .forEach((alert, index) => {
              const id =
                alert.id ||
                (alert.productId ? `low_stock_${alert.productId}` : null) ||
                (alert.requestId ? `restock_${alert.requestId}` : null) ||
                (alert.type === 'pending_orders' ? `pending_orders_${alert.count ?? index}` : null) ||
                `api_alert_${index + 1}`;
              apiAlerts.push({
                id,
                type:
                  alert.severity === 'critical'
                    ? 'error'
                    : alert.severity === 'high' || alert.severity === 'warning'
                      ? 'warning'
                      : alert.severity === 'medium' || alert.severity === 'info'
                        ? 'info'
                        : 'success',
                title: alert.title || alert.type?.replace(/_/g, ' ') || 'System Alert',
                message: alert.message || alert.description || '',
                timestamp: alert.timestamp ? new Date(alert.timestamp) : new Date(),
                read: Boolean(alert.read || readIds.has(id)),
                severity: alert.severity || 'medium',
                targetUrl: alert.targetUrl || null,
              });
            });
        }

        const personalNotifications = [];
        if (personalRes.status === 'fulfilled') {
          const rows = personalRes.value?.data?.data || [];
          (Array.isArray(rows) ? rows : []).forEach((n) => {
            const id = n._id || n.id;
            personalNotifications.push({
              id,
              _isPersonal: true,
              type:
                n.level === 'critical' || n.level === 'error'
                  ? 'error'
                  : n.level === 'warning'
                    ? 'warning'
                    : 'info',
              title: n.title || 'Notification',
              message: n.body || n.message || '',
              timestamp: n.createdAt ? new Date(n.createdAt) : new Date(),
              read: Boolean(n.read || readIds.has(id)),
              severity: n.level || 'info',
              targetUrl: n.url || null,
            });
          });
        }

        const merged = [...personalNotifications, ...apiAlerts].sort(
          (a, b) => b.timestamp.getTime() - a.timestamp.getTime()
        );
        setNotifications(merged);

        const unreadCount = merged.filter((n) => !n.read).length;
        localStorage.setItem('setu_unread_alerts', String(unreadCount));
        deviceNotificationService.syncAndPushNewNotifications(merged);

        if (isManual) {
          toast.success('Alerts refreshed');
        }
      } catch (err) {
        toast.error(err.response?.data?.message || err.message || 'Failed to load alerts');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [readStorageKey]
  );

  useEffect(() => {
    fetchNotifications(false);
    const handleUpdate = () => fetchNotifications(false);
    window.addEventListener('setu_alerts_updated', handleUpdate);
    return () => {
      window.removeEventListener('setu_alerts_updated', handleUpdate);
    };
  }, [fetchNotifications]);

  const metrics = useMemo(() => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    return {
      total: notifications.length,
      unread: notifications.filter((n) => !n.read).length,
      today: notifications.filter((n) => n.timestamp >= startOfDay).length,
      critical: notifications.filter(
        (n) => n.severity === 'critical' || n.type === 'error'
      ).length,
    };
  }, [notifications]);

  const handleMarkAllRead = async () => {
    if (notifications.length === 0) return;
    try {
      setMarkingAll(true);
      const existing = new Set(JSON.parse(localStorage.getItem(readStorageKey) || '[]'));
      notifications.forEach((n) => existing.add(n.id));
      localStorage.setItem(readStorageKey, JSON.stringify(Array.from(existing)));
      localStorage.setItem('setu_unread_alerts', '0');

      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      await notificationAPI.markAllRead().catch(() => {});
      window.dispatchEvent(new Event('setu_alerts_updated'));
      toast.success('All notifications marked as read');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleTestDeviceNotification = async () => {
    try {
      setTestingPush(true);
      await deviceNotificationService.requestPermission();
      deviceNotificationService.sendTestNotification();
      await notificationAPI.sendTestPush().catch(() => {});
      toast.success('Test device notification dispatched');
      await fetchNotifications(false);
    } catch {
      toast.error('Unable to dispatch test push notification');
    } finally {
      setTestingPush(false);
    }
  };

  const handleNotificationClick = async (notification) => {
    const readIds = new Set(JSON.parse(localStorage.getItem(readStorageKey) || '[]'));
    readIds.add(notification.id);
    localStorage.setItem(readStorageKey, JSON.stringify(Array.from(readIds)));

    if (notification._isPersonal && notification.id) {
      notificationAPI.markRead(notification.id).catch(() => {});
    }

    const updated = notifications.map((n) =>
      n.id === notification.id ? { ...n, read: true } : n
    );
    setNotifications(updated);
    localStorage.setItem('setu_unread_alerts', String(updated.filter((n) => !n.read).length));
    window.dispatchEvent(new Event('setu_alerts_updated'));

    if (notification.targetUrl && !notification.targetUrl.includes('/field-reviews')) {
      navigate(notification.targetUrl);
      return;
    }

    const text = `${notification.title || ''} ${notification.message || ''}`.toLowerCase();
    if (text.includes('salesman') || text.includes('checkin') || text.includes('payment') || text.includes('visit')) {
      navigate('/salesman-tracking');
    } else if (text.includes('tally') || text.includes('receivable') || text.includes('ledger')) {
      navigate('/bright-connection');
    } else if (text.includes('order') || text.includes('dispatch') || text.includes('shipment')) {
      navigate('/logistics');
    } else if (text.includes('stock') || text.includes('product') || text.includes('restock')) {
      navigate('/products');
    }
  };

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notifications.filter((n) => {
      if (filter === 'unread' && n.read) return false;
      if (filter === 'read' && !n.read) return false;
      if (severityFilter === 'critical' && n.severity !== 'critical' && n.type !== 'error') {
        return false;
      }
      if (severityFilter === 'warning' && n.type !== 'warning') return false;
      if (severityFilter === 'info' && n.type !== 'info' && n.type !== 'success') return false;
      if (!q) return true;
      return (
        n.title?.toLowerCase().includes(q) ||
        n.message?.toLowerCase().includes(q)
      );
    });
  }, [notifications, filter, severityFilter, searchQuery]);

  const getIcon = (type) => {
    if (type === 'warning') return AlertTriangle;
    if (type === 'success') return CheckCircle;
    if (type === 'error') return XCircle;
    return Info;
  };

  const getIconStyle = (type) => {
    if (type === 'warning') return 'bg-amber-500/10 text-amber-500 border-amber-500/20';
    if (type === 'success') return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20';
    if (type === 'error') return 'bg-rose-500/10 text-rose-500 border-rose-500/20';
    return 'bg-primary/10 text-primary border-primary/20';
  };

  const tabs = [
    { id: 'all', label: `All (${notifications.length})` },
    { id: 'unread', label: `Unread (${metrics.unread})` },
    { id: 'read', label: `Read (${notifications.length - metrics.unread})` },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              Alert Management
            </h1>
            <Badge variant={metrics.unread > 0 ? 'accent' : 'success'} className="text-[11px] font-semibold">
              {metrics.unread} Unread
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Monitor real-time operational alerts, stock warnings, and push device notifications.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleTestDeviceNotification}
            disabled={testingPush}
            className="gap-2 whitespace-nowrap shrink-0"
          >
            <Bell className={cn('h-4 w-4 text-primary', testingPush && 'animate-pulse')} />
            {testingPush ? 'Sending...' : 'Test Push'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchNotifications(true)}
            disabled={refreshing}
            className="gap-2 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleMarkAllRead}
            disabled={markingAll || metrics.unread === 0}
            className="gap-2 whitespace-nowrap shrink-0"
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </Button>
          <Button
            size="sm"
            onClick={() => navigate('/settings')}
            className="gap-2 whitespace-nowrap shrink-0"
          >
            <Settings className="h-4 w-4" />
            Preferences
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      {loading && notifications.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="h-28 rounded-xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <MetricCard
            title="Total Notifications"
            value={metrics.total.toLocaleString()}
            icon={Bell}
            variant="primary"
          />
          <MetricCard
            title="Unread"
            value={metrics.unread.toLocaleString()}
            icon={Clock}
            variant="accent"
          />
          <MetricCard
            title="Today"
            value={metrics.today.toLocaleString()}
            icon={CheckCircle}
            variant="secondary"
          />
          <MetricCard
            title="Critical"
            value={metrics.critical.toLocaleString()}
            icon={AlertTriangle}
            variant="rose"
          />
        </div>
      )}

      {/* Filter Tabs + Search Bar */}
      <div className="space-y-4">
        <div className="border-b border-border overflow-x-auto">
          <div className="flex items-center gap-1 min-w-max">
            {tabs.map((tab) => {
              const isActive = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={cn(
                    'px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap',
                    isActive
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <Card>
          <CardContent className="p-3.5">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search notifications by title or message..."
                  className="w-full h-10 pl-9 pr-4 rounded-lg border border-input bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              <div className="relative w-full sm:w-44">
                <select
                  value={severityFilter}
                  onChange={(e) => setSeverityFilter(e.target.value)}
                  className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="all">All Severities</option>
                  <option value="critical">Critical</option>
                  <option value="warning">Warnings</option>
                  <option value="info">Updates & Info</option>
                </select>
                <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Notifications List */}
      <Card>
        <CardContent className="p-5">
          {filteredNotifications.length === 0 ? (
            <div className="py-14 flex flex-col items-center justify-center text-center px-6">
              <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-4">
                <Bell className="h-7 w-7" />
              </div>
              <h3 className="text-lg font-semibold text-foreground">
                {notifications.length === 0 ? 'All caught up!' : 'No matching notifications'}
              </h3>
              <p className="text-sm text-muted-foreground mt-1 max-w-md">
                {notifications.length === 0
                  ? 'No active operational alerts for this workspace yet. Salesman visits, stock warnings, and order dispatches will appear here.'
                  : 'Try switching tabs or clearing your search and severity filters.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredNotifications.map((notification) => {
                const Icon = getIcon(notification.type);
                return (
                  <div
                    key={notification.id}
                    onClick={() => handleNotificationClick(notification)}
                    className={cn(
                      'flex items-start gap-4 p-4 rounded-xl border transition-all cursor-pointer group',
                      notification.read
                        ? 'bg-muted/20 border-border/70 opacity-80 hover:opacity-100'
                        : 'bg-card border-primary/35 hover:border-primary/60 shadow-xs'
                    )}
                  >
                    <div
                      className={cn(
                        'w-10 h-10 rounded-xl border flex items-center justify-center shrink-0',
                        getIconStyle(notification.type)
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <h3 className="font-semibold text-sm sm:text-base text-foreground capitalize">
                          {notification.title}
                        </h3>
                        <div className="flex items-center gap-2 shrink-0">
                          {!notification.read && (
                            <Badge variant="primary" className="text-[11px]">
                              New
                            </Badge>
                          )}
                        </div>
                      </div>
                      <p className="text-xs sm:text-sm text-muted-foreground">
                        {notification.message}
                      </p>
                      <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-border/50 text-xs">
                        <span className="text-muted-foreground">
                          {formatRelativeTime(notification.timestamp)}
                        </span>
                        <span className="font-medium text-primary inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                          View details <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default Notifications;
