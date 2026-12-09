import { useEffect, useCallback } from 'react';
import { deviceNotificationService } from '@/services/deviceNotificationService';
import { dashboardAPI } from '@/services/api/dashboardAPI';
import { notificationAPI } from '@/services/api/notificationAPI';
import { useAuth } from '@/context/MongoAuthContext';

/**
 * Synchronizes incoming tenant-scoped SETU notifications with hardware device push alerts.
 */
export const useDeviceNotificationSync = () => {
  const { user } = useAuth();
  const isStaff =
    user?.role === 'super_admin' || user?.role === 'admin' || user?.role === 'manager';

  const syncNotifications = useCallback(async () => {
    try {
      const tenantId =
        localStorage.getItem('setu_active_tenant') || user?.tenant_id || 'default';
      const readKey = `setu_read_alert_ids_${tenantId}_${user?.id || user?._id || 'user'}`;
      const readIds = new Set(JSON.parse(localStorage.getItem(readKey) || '[]'));

      const combined = [];

      if (isStaff) {
        try {
          const response = await dashboardAPI.getAlerts();
          const rawAlerts = response.data?.data?.alerts || response.data?.alerts || [];
          (Array.isArray(rawAlerts) ? rawAlerts : []).forEach((alert, index) => {
            const id = alert.id || `api_alert_${index + 1}`;
            combined.push({
              id,
              title: alert.title || alert.message || 'System Alert',
              message: alert.message || alert.description || '',
              severity: alert.severity || 'medium',
              type:
                alert.severity === 'critical'
                  ? 'error'
                  : alert.severity === 'high'
                    ? 'warning'
                    : 'info',
              read: Boolean(alert.read || readIds.has(id)),
              timestamp: alert.timestamp || new Date().toISOString(),
            });
          });
        } catch {
          // Silent background fallback
        }
      }

      try {
        const res = await notificationAPI.list({ limit: 30 });
        const rows = res.data?.data || [];
        (Array.isArray(rows) ? rows : []).forEach((n) => {
          const id = n._id || n.id;
          combined.push({
            id,
            title: n.title || 'Notification',
            message: n.body || n.message || '',
            severity: n.level || 'info',
            type:
              n.level === 'critical' || n.level === 'error'
                ? 'error'
                : n.level === 'warning'
                  ? 'warning'
                  : 'info',
            read: Boolean(n.read || readIds.has(id)),
            timestamp: n.createdAt || new Date().toISOString(),
          });
        });
      } catch {
        // Silent background fallback
      }

      localStorage.setItem(
        'setu_unread_alerts',
        String(combined.filter((item) => !item.read).length)
      );
      deviceNotificationService.syncAndPushNewNotifications(combined);
    } catch {
      // Ignore sync failures during navigation/logout
    }
  }, [isStaff, user?.tenant_id, user?.id, user?._id]);

  useEffect(() => {
    syncNotifications();

    const handleUpdate = () => {
      syncNotifications();
    };
    window.addEventListener('setu_alerts_updated', handleUpdate);

    const interval = setInterval(() => {
      syncNotifications();
    }, 25000);

    return () => {
      window.removeEventListener('setu_alerts_updated', handleUpdate);
      clearInterval(interval);
    };
  }, [syncNotifications]);

  return { syncNotifications };
};

export default useDeviceNotificationSync;
