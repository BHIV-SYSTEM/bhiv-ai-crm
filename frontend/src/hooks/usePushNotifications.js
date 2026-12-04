import { useEffect, useCallback, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import notificationAPI from '@/services/api/notificationAPI';
import { useAuth } from '@/context/MongoAuthContext';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function usePushNotifications() {
  const { isAuthenticated, user } = useAuth();
  const registrationRef = useRef(null);
  const [permissionState, setPermissionState] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [isSubscribed, setIsSubscribed] = useState(false);

  const registerServiceWorker = useCallback(async () => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      return null;
    }
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      registrationRef.current = reg;
      return reg;
    } catch (err) {
      console.warn('Service worker registration note:', err.message);
      return null;
    }
  }, []);

  const syncSubscriptionWithBackend = useCallback(async () => {
    if (!isAuthenticated || !user) return false;
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;

    try {
      const reg = registrationRef.current || (await navigator.serviceWorker.ready);
      if (!reg) return false;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const keyRes = await notificationAPI.getVapidPublicKey();
        const vapidKey =
          keyRes.data?.data?.publicKey || import.meta.env.VITE_VAPID_PUBLIC_KEY || '';
        if (!vapidKey) return false;

        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        });
      }

      if (sub) {
        await notificationAPI.subscribePush(sub.toJSON ? sub.toJSON() : sub);
        setIsSubscribed(true);
        return true;
      }
      return false;
    } catch (err) {
      console.warn('Push subscription note:', err.message);
      return false;
    }
  }, [isAuthenticated, user]);

  const enablePhoneNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast.error('Notifications are not supported in this browser.');
      return false;
    }

    try {
      const perm = await Notification.requestPermission();
      setPermissionState(perm);
      if (perm !== 'granted') {
        toast.error('Please allow notifications in browser settings.');
        return false;
      }

      await registerServiceWorker();
      const ok = await syncSubscriptionWithBackend();
      if (ok) {
        toast.success('Phone push notifications enabled!');
      } else {
        toast.success('Browser notifications enabled!');
      }
      return true;
    } catch (err) {
      toast.error(err.message || 'Failed to enable phone push alerts');
      return false;
    }
  }, [registerServiceWorker, syncSubscriptionWithBackend]);

  useEffect(() => {
    registerServiceWorker().then(() => {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setPermissionState(Notification.permission);
        if (Notification.permission === 'granted' && isAuthenticated) {
          syncSubscriptionWithBackend();
        }
      }
    });
  }, [registerServiceWorker, syncSubscriptionWithBackend, isAuthenticated]);

  return {
    permissionState,
    isSubscribed,
    enablePhoneNotifications,
  };
}

export default usePushNotifications;
