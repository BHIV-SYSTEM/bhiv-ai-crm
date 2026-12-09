import React, { useState, useEffect, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import {
  Settings as SettingsIcon,
  Save,
  RefreshCw,
  Bell,
  Shield,
  Database,
  Mail,
  ChevronDown,
  UserCircle,
  Moon,
  Sun,
  Building2,
  CheckCircle2,
} from 'lucide-react';
import Card, { CardHeader, CardTitle, CardDescription, CardContent } from '@/components/common/ui/Card';
import Button from '@/components/common/ui/Button';
import Input from '@/components/common/forms/Input';
import Badge from '@/components/common/ui/Badge';
import { userAPI } from '@/services/api/userAPI';
import { emsAPI } from '@/services/api/emsAPI';
import { notificationAPI } from '@/services/api/notificationAPI';
import { deviceNotificationService } from '@/services/deviceNotificationService';
import { useAuth } from '@/context/MongoAuthContext';
import { cn } from '@/utils/helpers';

const DEFAULT_GENERAL = {
  appName: 'SETU Enterprise Suite',
  timezone: 'Asia/Kolkata',
  language: 'en',
  dateFormat: 'DD/MM/YYYY',
  timeFormat: '12h',
};

const DEFAULT_NOTIFICATIONS = {
  emailNotifications: true,
  pushNotifications: true,
  orderAlerts: true,
  inventoryAlerts: true,
  deliveryAlerts: true,
  systemAlerts: true,
};

const DEFAULT_SECURITY = {
  twoFactorAuth: false,
  sessionTimeout: 30,
  passwordExpiry: 90,
  requireStrongPassword: true,
  loginAttempts: 5,
};

const DEFAULT_EMAIL = {
  smtpHost: 'smtp.gmail.com',
  smtpPort: 587,
  smtpUser: '',
  fromEmail: '',
  fromName: 'SETU Logistics',
};

const DEFAULT_DATABASE = {
  backupFrequency: 'daily',
  backupRetention: 30,
  autoBackup: true,
};

const ToggleSwitch = ({ checked, onChange, label, description }) => (
  <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl border border-border/70 bg-muted/20 hover:bg-muted/35 transition-colors cursor-pointer select-none">
    <div className="min-w-0">
      <span className="text-sm font-medium text-foreground block">{label}</span>
      {description && (
        <span className="text-xs text-muted-foreground block mt-0.5">{description}</span>
      )}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-ring',
        checked ? 'bg-primary' : 'bg-slate-300 dark:bg-slate-700'
      )}
    >
      <span
        className={cn(
          'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-5' : 'translate-x-0'
        )}
      />
    </button>
  </label>
);

export const Settings = () => {
  const { user, activeTenantId } = useAuth();
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [activeTab, setActiveTab] = useState('general');
  const [currentUser, setCurrentUser] = useState(user || null);
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains('dark')
  );
  const [pushPermission, setPushPermission] = useState(() =>
    deviceNotificationService.getPermissionState()
  );

  const tenantKey = useMemo(
    () => activeTenantId || user?.tenant_id || 'default',
    [activeTenantId, user?.tenant_id]
  );

  const readSaved = useCallback(
    (section, fallback) => {
      try {
        const raw = localStorage.getItem(`setu_settings_${tenantKey}_${section}`);
        if (!raw) return fallback;
        return { ...fallback, ...JSON.parse(raw) };
      } catch {
        return fallback;
      }
    },
    [tenantKey]
  );

  const [generalSettings, setGeneralSettings] = useState(() =>
    readSaved('general', DEFAULT_GENERAL)
  );
  const [notificationSettings, setNotificationSettings] = useState(() =>
    readSaved('notifications', DEFAULT_NOTIFICATIONS)
  );
  const [securitySettings, setSecuritySettings] = useState(() =>
    readSaved('security', DEFAULT_SECURITY)
  );
  const [emailSettings, setEmailSettings] = useState(() =>
    readSaved('email', DEFAULT_EMAIL)
  );
  const [databaseSettings, setDatabaseSettings] = useState(() =>
    readSaved('database', DEFAULT_DATABASE)
  );

  useEffect(() => {
    setGeneralSettings(readSaved('general', DEFAULT_GENERAL));
    setNotificationSettings(readSaved('notifications', DEFAULT_NOTIFICATIONS));
    setSecuritySettings(readSaved('security', DEFAULT_SECURITY));
    setEmailSettings(readSaved('email', DEFAULT_EMAIL));
    setDatabaseSettings(readSaved('database', DEFAULT_DATABASE));
  }, [readSaved]);

  const loadProfileAndSmtp = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      const [userRes, emsRes] = await Promise.allSettled([
        userAPI.getCurrentUser(),
        emsAPI.getSettings(),
      ]);

      if (userRes.status === 'fulfilled') {
        const u = userRes.value?.data?.data?.user || userRes.value?.data?.user || userRes.value?.data;
        if (u) setCurrentUser(u);
      }

      if (emsRes.status === 'fulfilled') {
        const cfg = emsRes.value?.data?.data || emsRes.value?.data;
        if (cfg && (cfg.host || cfg.user || cfg.smtpHost)) {
          setEmailSettings((prev) => ({
            ...prev,
            smtpHost: cfg.host || cfg.smtpHost || prev.smtpHost,
            smtpPort: Number(cfg.port || cfg.smtpPort || prev.smtpPort),
            smtpUser: cfg.user || cfg.smtpUser || prev.smtpUser,
            fromEmail: cfg.fromEmail || prev.fromEmail,
            fromName: cfg.fromName || prev.fromName,
          }));
        }
      }

      if (isManual) {
        toast.success('Settings refreshed');
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadProfileAndSmtp(false);
  }, [loadProfileAndSmtp]);

  const handleToggleTheme = (dark) => {
    setIsDark(dark);
    localStorage.setItem('theme', dark ? 'dark' : 'light');
    if (dark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    toast.success(`Switched to ${dark ? 'Dark' : 'Light'} theme`);
  };

  const handleSaveSettings = async (settingsType) => {
    try {
      setSaving(true);
      const key = `setu_settings_${tenantKey}_${settingsType}`;
      const payloads = {
        general: generalSettings,
        notifications: notificationSettings,
        security: securitySettings,
        email: emailSettings,
        database: databaseSettings,
      };
      const target = payloads[settingsType];
      localStorage.setItem(key, JSON.stringify(target));

      if (settingsType === 'email') {
        await emsAPI
          .updateSettings({
            host: emailSettings.smtpHost,
            port: Number(emailSettings.smtpPort) || 587,
            user: emailSettings.smtpUser,
            fromEmail: emailSettings.fromEmail,
            fromName: emailSettings.fromName,
            sslTls: Number(emailSettings.smtpPort) === 465 || Number(emailSettings.smtpPort) === 587,
          })
          .catch(() => {});
      }

      toast.success(
        `${settingsType.charAt(0).toUpperCase() + settingsType.slice(1)} preferences saved`
      );
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleTestPush = async () => {
    try {
      setTestingPush(true);
      const granted = await deviceNotificationService.requestPermission();
      setPushPermission(deviceNotificationService.getPermissionState());
      deviceNotificationService.sendTestNotification();
      await notificationAPI.sendTestPush().catch(() => {});
      toast.success(
        granted
          ? 'Test notification sent to this device'
          : 'Alert queued (enable browser notifications for popups)'
      );
    } finally {
      setTestingPush(false);
    }
  };

  const tabs = [
    { id: 'general', label: 'General & Appearance', icon: SettingsIcon },
    { id: 'notifications', label: 'Notifications & Push', icon: Bell },
    { id: 'security', label: 'Security & Access', icon: Shield },
    { id: 'email', label: 'Email & SMTP', icon: Mail },
    { id: 'database', label: 'Data & Backups', icon: Database },
  ];

  const profileName = currentUser?.name || user?.name || 'Administrator';
  const profileEmail = currentUser?.email || user?.email || '';
  const profileRole = (currentUser?.role || user?.role || 'admin').replace('_', ' ');

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              System Settings
            </h1>
            <Badge variant="primary" className="text-[11px] font-semibold capitalize">
              {profileRole}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Manage workspace appearance, notification preferences, security policies, and SMTP settings.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => handleToggleTheme(false)}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                !isDark
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Sun className="h-3.5 w-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => handleToggleTheme(true)}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                isDark
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Moon className="h-3.5 w-3.5" />
              Dark
            </button>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => loadProfileAndSmtp(true)}
            disabled={refreshing}
            className="gap-2"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Account & Workspace Identity Banner */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-full bg-primary/15 border border-primary/30 text-primary flex items-center justify-center font-bold text-base shrink-0">
              {profileName.charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="font-semibold text-sm text-foreground">{profileName}</p>
                <Badge variant="success" className="text-[10px]">
                  Active Session
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">{profileEmail}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/40 border border-border/60 rounded-lg px-3 py-2">
            <Building2 className="h-4 w-4 text-primary" />
            <span>Workspace ID:</span>
            <span className="font-mono text-foreground">{tenantKey}</span>
          </div>
        </CardContent>
      </Card>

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

      {/* General & Appearance */}
      {activeTab === 'general' && (
        <Card className="max-w-4xl">
          <CardHeader>
            <CardTitle>General & Localization</CardTitle>
            <CardDescription>
              Regional timezone, display date format, and workspace branding preferences.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <Input
              label="Workspace Display Name"
              value={generalSettings.appName}
              onChange={(e) =>
                setGeneralSettings({ ...generalSettings, appName: e.target.value })
              }
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2 text-foreground">Timezone</label>
                <div className="relative">
                  <select
                    value={generalSettings.timezone}
                    onChange={(e) =>
                      setGeneralSettings({ ...generalSettings, timezone: e.target.value })
                    }
                    className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="Asia/Kolkata">India Standard Time (IST / UTC+05:30)</option>
                    <option value="UTC">UTC</option>
                    <option value="America/New_York">Eastern Time (ET)</option>
                    <option value="Europe/London">London (GMT/BST)</option>
                    <option value="Asia/Dubai">Dubai (GST)</option>
                  </select>
                  <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2 text-foreground">Language</label>
                <div className="relative">
                  <select
                    value={generalSettings.language}
                    onChange={(e) =>
                      setGeneralSettings({ ...generalSettings, language: e.target.value })
                    }
                    className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="en">English (India / Global)</option>
                    <option value="hi">Hindi</option>
                    <option value="mr">Marathi</option>
                    <option value="es">Spanish</option>
                  </select>
                  <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2 text-foreground">
                  Date Format
                </label>
                <div className="relative">
                  <select
                    value={generalSettings.dateFormat}
                    onChange={(e) =>
                      setGeneralSettings({ ...generalSettings, dateFormat: e.target.value })
                    }
                    className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  </select>
                  <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2 text-foreground">
                  Time Format
                </label>
                <div className="relative">
                  <select
                    value={generalSettings.timeFormat}
                    onChange={(e) =>
                      setGeneralSettings({ ...generalSettings, timeFormat: e.target.value })
                    }
                    className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="12h">12 Hour (AM / PM)</option>
                    <option value="24h">24 Hour</option>
                  </select>
                  <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-border/60 flex justify-end">
              <Button
                onClick={() => handleSaveSettings('general')}
                disabled={saving}
                className="gap-2"
              >
                <Save className="h-4 w-4" />
                Save General Preferences
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Notifications & Push */}
      {activeTab === 'notifications' && (
        <Card className="max-w-4xl">
          <CardHeader>
            <CardTitle>Notification Channels & Alerts</CardTitle>
            <CardDescription>
              Control browser push alerts, order updates, and low-stock alert routing.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <ToggleSwitch
                label="Email Notifications"
                description="Send digests and threshold warnings via SMTP"
                checked={notificationSettings.emailNotifications}
                onChange={(val) =>
                  setNotificationSettings({ ...notificationSettings, emailNotifications: val })
                }
              />
              <ToggleSwitch
                label="Device Push Notifications"
                description="Real-time desktop & mobile web push alerts"
                checked={notificationSettings.pushNotifications}
                onChange={async (checked) => {
                  if (checked) {
                    const granted = await deviceNotificationService.requestPermission();
                    setPushPermission(deviceNotificationService.getPermissionState());
                    setNotificationSettings({
                      ...notificationSettings,
                      pushNotifications: granted,
                    });
                  } else {
                    setNotificationSettings({
                      ...notificationSettings,
                      pushNotifications: false,
                    });
                  }
                }}
              />
              <ToggleSwitch
                label="Salesman & Visit Alerts"
                description="Check-ins, payment logs, and shop orders"
                checked={notificationSettings.orderAlerts}
                onChange={(val) =>
                  setNotificationSettings({ ...notificationSettings, orderAlerts: val })
                }
              />
              <ToggleSwitch
                label="Inventory Alerts"
                description="Low-stock SKU & reorder warnings"
                checked={notificationSettings.inventoryAlerts}
                onChange={(val) =>
                  setNotificationSettings({ ...notificationSettings, inventoryAlerts: val })
                }
              />
              <ToggleSwitch
                label="Dispatch & Delivery Alerts"
                description="Courier pickup, transit, and arrival updates"
                checked={notificationSettings.deliveryAlerts}
                onChange={(val) =>
                  setNotificationSettings({ ...notificationSettings, deliveryAlerts: val })
                }
              />
              <ToggleSwitch
                label="System Alerts"
                description="Account changes and security notices"
                checked={notificationSettings.systemAlerts}
                onChange={(val) =>
                  setNotificationSettings({ ...notificationSettings, systemAlerts: val })
                }
              />
            </div>

            <div className="pt-4 border-t border-border/60 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-muted-foreground font-medium">Browser Push Status:</span>
                <Badge variant={pushPermission === 'granted' ? 'success' : 'warning'}>
                  {pushPermission.toUpperCase()}
                </Badge>
              </div>
              <div className="flex items-center gap-2.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleTestPush}
                  disabled={testingPush}
                  className="gap-2"
                >
                  <Bell className="h-3.5 w-3.5 text-primary" />
                  {testingPush ? 'Sending...' : 'Test Device Push'}
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleSaveSettings('notifications')}
                  disabled={saving}
                  className="gap-2"
                >
                  <Save className="h-4 w-4" />
                  Save Preferences
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Security Settings */}
      {activeTab === 'security' && (
        <Card className="max-w-4xl">
          <CardHeader>
            <CardTitle>Security & Session Policy</CardTitle>
            <CardDescription>
              Configure authentication strictness, session expiration windows, and retry limits.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <ToggleSwitch
                label="Two-Factor Authentication"
                description="Require secondary verification on privileged logins"
                checked={securitySettings.twoFactorAuth}
                onChange={(val) =>
                  setSecuritySettings({ ...securitySettings, twoFactorAuth: val })
                }
              />
              <ToggleSwitch
                label="Enforce Strong Passwords"
                description="Require mixed case, digits, and special characters"
                checked={securitySettings.requireStrongPassword}
                onChange={(val) =>
                  setSecuritySettings({ ...securitySettings, requireStrongPassword: val })
                }
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
              <Input
                label="Session Timeout (mins)"
                type="number"
                min={5}
                value={securitySettings.sessionTimeout}
                onChange={(e) =>
                  setSecuritySettings({
                    ...securitySettings,
                    sessionTimeout: parseInt(e.target.value, 10) || 30,
                  })
                }
              />
              <Input
                label="Password Expiry (days)"
                type="number"
                min={0}
                value={securitySettings.passwordExpiry}
                onChange={(e) =>
                  setSecuritySettings({
                    ...securitySettings,
                    passwordExpiry: parseInt(e.target.value, 10) || 90,
                  })
                }
              />
              <Input
                label="Max Login Attempts"
                type="number"
                min={1}
                value={securitySettings.loginAttempts}
                onChange={(e) =>
                  setSecuritySettings({
                    ...securitySettings,
                    loginAttempts: parseInt(e.target.value, 10) || 5,
                  })
                }
              />
            </div>

            <div className="pt-3 border-t border-border/60 flex justify-end">
              <Button
                onClick={() => handleSaveSettings('security')}
                disabled={saving}
                className="gap-2"
              >
                <Save className="h-4 w-4" />
                Save Security Policy
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Email & SMTP */}
      {activeTab === 'email' && (
        <Card className="max-w-4xl">
          <CardHeader>
            <CardTitle>Outgoing Email (SMTP)</CardTitle>
            <CardDescription>
              Configure mail server credentials for automated restock alerts and dispatch emails.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="SMTP Host"
                value={emailSettings.smtpHost}
                onChange={(e) => setEmailSettings({ ...emailSettings, smtpHost: e.target.value })}
                placeholder="smtp.gmail.com"
              />
              <Input
                label="SMTP Port"
                type="number"
                value={emailSettings.smtpPort}
                onChange={(e) =>
                  setEmailSettings({
                    ...emailSettings,
                    smtpPort: parseInt(e.target.value, 10) || 587,
                  })
                }
              />
              <Input
                label="SMTP Username"
                value={emailSettings.smtpUser}
                onChange={(e) => setEmailSettings({ ...emailSettings, smtpUser: e.target.value })}
                placeholder="alerts@company.com"
              />
              <Input
                label="Sender Name"
                value={emailSettings.fromName}
                onChange={(e) => setEmailSettings({ ...emailSettings, fromName: e.target.value })}
                placeholder="SETU Logistics"
              />
            </div>

            <Input
              label="Reply-To / From Email"
              type="email"
              value={emailSettings.fromEmail}
              onChange={(e) => setEmailSettings({ ...emailSettings, fromEmail: e.target.value })}
              placeholder="noreply@company.com"
            />

            <div className="pt-3 border-t border-border/60 flex justify-end">
              <Button
                onClick={() => handleSaveSettings('email')}
                disabled={saving}
                className="gap-2"
              >
                <Save className="h-4 w-4" />
                Save Email Configuration
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Data & Backups */}
      {activeTab === 'database' && (
        <Card className="max-w-4xl">
          <CardHeader>
            <CardTitle>Data Retention & Backups</CardTitle>
            <CardDescription>
              Manage automated tenant snapshot schedules and retention windows.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ToggleSwitch
              label="Automated Cloud Backups"
              description="Schedule periodic encrypted snapshots for tenant collections"
              checked={databaseSettings.autoBackup}
              onChange={(val) =>
                setDatabaseSettings({ ...databaseSettings, autoBackup: val })
              }
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-2 text-foreground">
                  Backup Frequency
                </label>
                <div className="relative">
                  <select
                    value={databaseSettings.backupFrequency}
                    onChange={(e) =>
                      setDatabaseSettings({
                        ...databaseSettings,
                        backupFrequency: e.target.value,
                      })
                    }
                    className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="hourly">Hourly</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                  <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <Input
                label="Retention Period (days)"
                type="number"
                min={1}
                value={databaseSettings.backupRetention}
                onChange={(e) =>
                  setDatabaseSettings({
                    ...databaseSettings,
                    backupRetention: parseInt(e.target.value, 10) || 30,
                  })
                }
              />
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2.5 text-xs text-emerald-500">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Multi-tenant workspace collections are strictly isolated by tenant ID.</span>
            </div>

            <div className="pt-3 border-t border-border/60 flex justify-end">
              <Button
                onClick={() => handleSaveSettings('database')}
                disabled={saving}
                className="gap-2"
              >
                <Save className="h-4 w-4" />
                Save Retention Settings
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default Settings;
