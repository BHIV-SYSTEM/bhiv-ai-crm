import React, { useState, useEffect, useMemo, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  Mail,
  Send,
  Clock,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Plus,
  RefreshCw,
  Settings,
  FileText,
  ChevronRight,
  AtSign,
  Save,
  ChevronDown,
  Truck,
} from 'lucide-react';
import Card, { CardHeader, CardTitle, CardContent } from '@/components/common/ui/Card';
import MetricCard from '@/components/common/charts/MetricCard';
import Button from '@/components/common/ui/Button';
import Input from '@/components/common/forms/Input';
import Badge from '@/components/common/ui/Badge';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/common/ui/Table';
import { Modal } from '@/components/common/ui/Modal';
import { emsAPI } from '@/services/api/emsAPI';
import { formatDate, formatRelativeTime } from '@/utils/dateUtils';
import { cn } from '@/utils/helpers';

const INITIAL_FORM = {
  recipientEmail: '',
  productId: '',
  productName: '',
  currentStock: '5',
  quantity: '20',
  poNumber: '',
  unitCost: '',
  trackingNumber: '',
  courierName: '',
  originalDelivery: '',
  newDelivery: '',
  delayReason: '',
  message: '',
};

export const Emails = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const [processingScheduled, setProcessingScheduled] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const [activeTab, setActiveTab] = useState('send');
  const [scheduledEmails, setScheduledEmails] = useState([]);
  const [emailActivity, setEmailActivity] = useState([]);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailType, setEmailType] = useState('restock');
  const [formData, setFormData] = useState(INITIAL_FORM);

  const [metrics, setMetrics] = useState({
    emailsSentToday: 0,
    successRate: 0,
    scheduled: 0,
    templates: 0,
  });

  const [smtpSettings, setSmtpSettings] = useState({
    host: 'smtp.gmail.com',
    user: '',
    port: 587,
    sslTls: true,
  });
  const [expandedTriggers, setExpandedTriggers] = useState({});

  const handleInputChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const fetchEmailData = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      const [scheduledRes, activityRes, statsRes, settingsRes] = await Promise.allSettled([
        emsAPI.getScheduledEmails(),
        emsAPI.getEmailActivity({ limit: 100 }),
        emsAPI.getEmailStats(),
        emsAPI.getSettings(),
      ]);

      let nextScheduled = [];
      if (scheduledRes.status === 'fulfilled') {
        const rawScheduled =
          scheduledRes.value?.data?.data?.scheduled ||
          scheduledRes.value?.data?.scheduled ||
          (Array.isArray(scheduledRes.value?.data) ? scheduledRes.value.data : []);
        nextScheduled = (Array.isArray(rawScheduled) ? rawScheduled : []).map((email) => ({
          id: email.id || email._id,
          subject: email.subject || email.title || 'Scheduled Email',
          recipients: Array.isArray(email.recipients) ? email.recipients : [email.recipient || '—'],
          scheduledTime: email.scheduled_time ? new Date(email.scheduled_time) : new Date(),
          status: email.status || 'pending',
          priority: email.priority || 'medium',
        }));
        setScheduledEmails(nextScheduled);
      }

      let nextActivity = [];
      if (activityRes.status === 'fulfilled') {
        const rawActivity =
          activityRes.value?.data?.data?.activity ||
          activityRes.value?.data?.activity ||
          (Array.isArray(activityRes.value?.data) ? activityRes.value.data : []);
        nextActivity = (Array.isArray(rawActivity) ? rawActivity : []).map((activity, idx) => ({
          id: activity.id || activity._id || `act-${idx}`,
          type: activity.type || activity.email_type || 'Email',
          recipient: activity.recipient || activity.to || '—',
          status: activity.status || 'sent',
          timestamp: activity.timestamp ? new Date(activity.timestamp) : new Date(),
        }));
        setEmailActivity(nextActivity);
      }

      if (statsRes.status === 'fulfilled') {
        const stats = statsRes.value?.data?.data || statsRes.value?.data || {};
        setMetrics({
          emailsSentToday: stats.emails_sent_today ?? stats.today ?? 0,
          successRate: stats.success_rate ?? 0,
          scheduled: stats.scheduled ?? nextScheduled.length,
          templates: stats.templates ?? 0,
        });
      } else {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const todayCount = nextActivity.filter((e) => e.timestamp >= today).length;
        const sentCount = nextActivity.filter((e) => e.status === 'sent').length;
        setMetrics({
          emailsSentToday: todayCount,
          successRate:
            nextActivity.length > 0
              ? Math.round((sentCount / nextActivity.length) * 1000) / 10
              : 0,
          scheduled: nextScheduled.length,
          templates: 0,
        });
      }

      if (settingsRes.status === 'fulfilled') {
        const cfg = settingsRes.value?.data?.data || settingsRes.value?.data;
        if (cfg && (cfg.host || cfg.user || cfg.smtpHost)) {
          setSmtpSettings((prev) => ({
            host: cfg.host || cfg.smtpHost || prev.host,
            user: cfg.user || cfg.smtpUser || prev.user,
            port: Number(cfg.port || cfg.smtpPort || prev.port),
            sslTls: cfg.sslTls !== undefined ? Boolean(cfg.sslTls) : prev.sslTls,
          }));
        }
      }

      if (isManual) {
        toast.success('Email automation synced');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to load email data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchEmailData(false);
  }, [fetchEmailData]);

  const handleSendEmail = async (e) => {
    e.preventDefault();
    const targetEmail = formData.recipientEmail.trim();
    if (!targetEmail) {
      toast.error('Please enter a recipient email address');
      return;
    }

    try {
      setSending(true);
      let res;
      if (emailType === 'restock') {
        res = await emsAPI.sendRestockAlert({
          supplierEmail: targetEmail,
          productId: formData.productId.trim(),
          productName: formData.productName.trim() || 'Requested Product',
          currentStock: parseInt(formData.currentStock, 10) || 5,
          quantity: parseInt(formData.quantity, 10) || 20,
          message: formData.message.trim() || 'Urgent restock alert from SETU Logistics',
        });
      } else if (emailType === 'purchase') {
        res = await emsAPI.sendPurchaseOrder({
          supplierEmail: targetEmail,
          supplierName: 'Valued Supplier',
          items: [
            {
              productName: formData.productName.trim() || 'Item',
              quantity: parseInt(formData.quantity, 10) || 1,
              price: parseFloat(formData.unitCost) || 0,
            },
          ],
          orderNumber: formData.poNumber.trim() || `PO-${Date.now()}`,
        });
      } else if (emailType === 'shipment') {
        res = await emsAPI.sendShipmentNotification({
          recipientEmail: targetEmail,
          trackingNumber: formData.trackingNumber.trim() || `TRK-${Date.now()}`,
          courierName: formData.courierName.trim() || undefined,
        });
      } else {
        res = await emsAPI.sendDeliveryDelay({
          recipientEmail: targetEmail,
          trackingNumber: formData.trackingNumber.trim() || `TRK-${Date.now()}`,
          originalDelivery: formData.originalDelivery || undefined,
          newDelivery: formData.newDelivery || undefined,
          delayReason: formData.delayReason.trim() || 'Transit delay',
        });
      }

      if (res.data?.success || res.status === 200 || res.status === 201) {
        toast.success(`Email dispatched to ${targetEmail}`);
        setFormData(INITIAL_FORM);
        setShowEmailModal(false);
        await fetchEmailData(false);
      } else {
        toast.error(res.data?.message || 'Failed to send email');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Failed to send email');
    } finally {
      setSending(false);
    }
  };

  const handleProcessScheduled = async () => {
    try {
      setProcessingScheduled(true);
      await emsAPI.processScheduledEmails();
      toast.success('Scheduled email queue processed');
      await fetchEmailData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to process scheduled queue');
    } finally {
      setProcessingScheduled(false);
    }
  };

  const handleCancelScheduled = async (id) => {
    try {
      await emsAPI.cancelScheduledEmail(id);
      toast.success('Scheduled email cancelled');
      await fetchEmailData(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not cancel scheduled email');
    }
  };

  const handleSaveSettings = async () => {
    try {
      setSavingSettings(true);
      await emsAPI.updateSettings(smtpSettings);
      toast.success('SMTP & trigger settings saved');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save EMS settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const getStatusVariant = (status) => {
    const s = String(status || '').toLowerCase();
    if (s === 'sent' || s === 'completed') return 'success';
    if (s === 'pending' || s === 'scheduled') return 'warning';
    if (s === 'failed' || s === 'cancelled') return 'destructive';
    return 'secondary';
  };

  const toggleTrigger = (triggerId) => {
    setExpandedTriggers((prev) => ({
      ...prev,
      [triggerId]: !prev[triggerId],
    }));
  };

  const portControls = useMemo(
    () => ({
      dec: () => setSmtpSettings((p) => ({ ...p, port: Math.max(1, (p.port || 587) - 1) })),
      inc: () => setSmtpSettings((p) => ({ ...p, port: Math.min(65535, (p.port || 587) + 1) })),
    }),
    []
  );

  const triggers = [
    { id: 'restock', name: 'Restock Request' },
    { id: 'purchase', name: 'Purchase Order Created' },
    { id: 'shipment', name: 'Shipment Created' },
    { id: 'delay', name: 'Delivery Delay' },
  ];

  const triggerCards = [
    {
      type: 'restock',
      title: 'Restock Alert',
      subtitle: 'Notify suppliers immediately when warehouse stock drops below threshold.',
      icon: AlertTriangle,
      accent: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
    },
    {
      type: 'purchase',
      title: 'Purchase Order',
      subtitle: 'Dispatch structured PO summaries with quantity and cost pricing.',
      icon: FileText,
      accent: 'bg-indigo-500/10 text-indigo-500 border-indigo-500/20',
    },
    {
      type: 'shipment',
      title: 'Shipment Notification',
      subtitle: 'Send live courier tracking updates to customers after dispatch.',
      icon: Truck,
      accent: 'bg-cyan-500/10 text-cyan-500 border-cyan-500/20',
    },
    {
      type: 'delay',
      title: 'Delivery Delay Notice',
      subtitle: 'Alert recipients proactively when carrier ETAs shift.',
      icon: Clock,
      accent: 'bg-rose-500/10 text-rose-500 border-rose-500/20',
    },
  ];

  const tabs = [
    { id: 'send', label: 'Send Emails', icon: Send },
    { id: 'scheduled', label: `Scheduled (${scheduledEmails.length})`, icon: Clock },
    { id: 'activity', label: `Activity Log (${emailActivity.length})`, icon: Mail },
    { id: 'settings', label: 'SMTP & Triggers', icon: Settings },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              EMS Automation
            </h1>
            <Badge variant="primary" className="text-[11px] font-semibold">
              SMTP Ready
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Trigger supplier restock alerts, dispatch notifications, and track email delivery.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchEmailData(true)}
            disabled={refreshing}
            className="gap-2"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin')} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEmailType('restock');
              setShowEmailModal(true);
            }}
            className="gap-2"
          >
            <Plus className="h-4 w-4" />
            Send Email
          </Button>
        </div>
      </div>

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

      {/* KPI Cards */}
      {loading && emailActivity.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="h-28 rounded-xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <MetricCard
            title="Emails Sent Today"
            value={metrics.emailsSentToday.toLocaleString()}
            icon={Mail}
            variant="primary"
          />
          <MetricCard
            title="Success Rate"
            value={`${metrics.successRate}%`}
            icon={CheckCircle}
            variant="success"
          />
          <MetricCard
            title="Scheduled Queue"
            value={metrics.scheduled.toLocaleString()}
            icon={Clock}
            variant="accent"
          />
          <MetricCard
            title="Active Templates"
            value={metrics.templates.toLocaleString()}
            icon={FileText}
            variant="purple"
          />
        </div>
      )}

      {/* Send Emails Tab */}
      {activeTab === 'send' && (
        <Card>
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-semibold">Email Dispatch Triggers</CardTitle>
          </CardHeader>
          <CardContent className="pt-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {triggerCards.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => {
                      setEmailType(item.type);
                      setShowEmailModal(true);
                    }}
                    className="text-left p-5 rounded-xl border border-border/80 bg-card hover:border-primary/50 hover:bg-muted/30 transition-all group"
                  >
                    <div className="flex items-start gap-4">
                      <div
                        className={cn(
                          'w-11 h-11 rounded-xl border flex items-center justify-center shrink-0',
                          item.accent
                        )}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <h3 className="font-semibold text-base text-foreground group-hover:text-primary transition-colors">
                            {item.title}
                          </h3>
                          <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">{item.subtitle}</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Scheduled Emails Tab */}
      {activeTab === 'scheduled' && (
        <Card>
          <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-semibold">Scheduled Emails</CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={handleProcessScheduled}
              disabled={processingScheduled || scheduledEmails.length === 0}
              className="gap-2"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', processingScheduled && 'animate-spin')} />
              {processingScheduled ? 'Processing...' : 'Process Queue'}
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {scheduledEmails.length === 0 ? (
              <div className="py-14 flex flex-col items-center justify-center text-center px-6">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-3">
                  <Clock className="h-6 w-6" />
                </div>
                <p className="text-sm font-medium text-foreground">No scheduled emails queued</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-md">
                  Scheduled restock alerts and dispatch reminders will queue here before delivery.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Subject</TableHead>
                      <TableHead>Recipients</TableHead>
                      <TableHead>Scheduled Time</TableHead>
                      <TableHead>Priority</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {scheduledEmails.map((email) => (
                      <TableRow key={email.id}>
                        <TableCell className="font-medium text-foreground">{email.subject}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {email.recipients.join(', ')}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatDate(email.scheduledTime, 'PPpp')}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              email.priority === 'high' ? 'destructive' : 'secondary'
                            }
                          >
                            {email.priority}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={getStatusVariant(email.status)}>{email.status}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleCancelScheduled(email.id)}
                            className="text-rose-500 hover:text-rose-600"
                          >
                            Cancel
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Activity Log Tab */}
      {activeTab === 'activity' && (
        <Card>
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-semibold">Email Activity Log</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {emailActivity.length === 0 ? (
              <div className="py-14 flex flex-col items-center justify-center text-center px-6">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mb-3">
                  <Mail className="h-6 w-6" />
                </div>
                <p className="text-sm font-medium text-foreground">No email activity logged yet</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-md">
                  Sent purchase orders, restock alerts, and shipment notifications appear here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead>Recipient</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Timestamp</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {emailActivity.map((activity) => (
                      <TableRow key={activity.id}>
                        <TableCell className="font-medium text-foreground">
                          {activity.type}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{activity.recipient}</TableCell>
                        <TableCell>
                          <Badge variant={getStatusVariant(activity.status)}>
                            {activity.status === 'sent' ? (
                              <CheckCircle className="h-3 w-3 mr-1" />
                            ) : (
                              <XCircle className="h-3 w-3 mr-1" />
                            )}
                            {activity.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatRelativeTime(activity.timestamp)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Settings Tab */}
      {activeTab === 'settings' && (
        <div className="space-y-6 max-w-4xl">
          <Card>
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex items-center gap-2">
                <AtSign className="h-4 w-4 text-primary" />
                <CardTitle className="text-base font-semibold">SMTP Configuration</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="SMTP Host"
                  value={smtpSettings.host}
                  onChange={(e) => setSmtpSettings({ ...smtpSettings, host: e.target.value })}
                  placeholder="smtp.gmail.com"
                />
                <Input
                  label="SMTP User"
                  value={smtpSettings.user}
                  onChange={(e) => setSmtpSettings({ ...smtpSettings, user: e.target.value })}
                  placeholder="notifications@company.com"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                <div>
                  <label className="block text-sm font-medium mb-2 text-foreground">SMTP Port</label>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={portControls.dec}
                      aria-label="Decrease port"
                    >
                      -
                    </Button>
                    <input
                      type="number"
                      value={smtpSettings.port}
                      onChange={(e) =>
                        setSmtpSettings({
                          ...smtpSettings,
                          port: parseInt(e.target.value, 10) || 587,
                        })
                      }
                      className="flex h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={portControls.inc}
                      aria-label="Increase port"
                    >
                      +
                    </Button>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2.5 h-10 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={smtpSettings.sslTls}
                    onChange={(e) =>
                      setSmtpSettings({ ...smtpSettings, sslTls: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  <span className="text-sm font-medium text-foreground">Enable SSL/TLS</span>
                </label>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-primary" />
                <CardTitle className="text-base font-semibold">Automated Trigger Rules</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-5 space-y-2.5">
              {triggers.map((trigger) => {
                const isExpanded = Boolean(expandedTriggers[trigger.id]);
                return (
                  <div key={trigger.id} className="border border-border rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => toggleTrigger(trigger.id)}
                      className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-muted/30 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <ChevronRight
                          className={cn(
                            'h-4 w-4 text-muted-foreground transition-transform',
                            isExpanded && 'rotate-90 text-primary'
                          )}
                        />
                        <span className="font-medium text-sm text-foreground">{trigger.name}</span>
                      </div>
                      <Badge variant="success" className="text-[11px]">
                        Enabled
                      </Badge>
                    </button>
                    {isExpanded && (
                      <div className="px-6 pb-4 pt-3 border-t border-border/60 bg-muted/20 space-y-3 text-sm">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <Input
                            label="Default Recipient Email"
                            placeholder="ops@company.com"
                          />
                          <div>
                            <label className="block text-sm font-medium mb-2 text-foreground">
                              Template
                            </label>
                            <div className="relative">
                              <select className="w-full h-10 pl-3 pr-9 rounded-lg border border-input bg-background text-sm text-foreground appearance-none focus:outline-none focus:ring-2 focus:ring-ring">
                                <option>Default SETU Template</option>
                                <option>Compact Alert Template</option>
                                <option>Detailed Commercial Template</option>
                              </select>
                              <ChevronDown className="h-4 w-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="pt-3 flex justify-end">
                <Button onClick={handleSaveSettings} disabled={savingSettings} className="gap-2">
                  <Save className="h-4 w-4" />
                  {savingSettings ? 'Saving...' : 'Save Settings'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Send Email Modal */}
      <Modal
        isOpen={showEmailModal}
        title={`Send ${
          emailType === 'restock'
            ? 'Restock Alert'
            : emailType === 'purchase'
              ? 'Purchase Order'
              : emailType === 'shipment'
                ? 'Shipment Notification'
                : 'Delivery Delay Notice'
        }`}
        description="Dispatch a transactional notification using your configured company mailer."
        onClose={() => !sending && setShowEmailModal(false)}
        size="lg"
      >
        <form onSubmit={handleSendEmail} className="space-y-4">
          <Input
            label="Recipient Email *"
            type="email"
            placeholder="supplier@company.com"
            value={formData.recipientEmail}
            onChange={(e) => handleInputChange('recipientEmail', e.target.value)}
            required
          />

          {emailType === 'restock' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="SKU / Product ID (Optional)"
                  placeholder="PROD-001"
                  value={formData.productId}
                  onChange={(e) => handleInputChange('productId', e.target.value)}
                />
                <Input
                  label="Product Name"
                  placeholder="e.g., Premium Coffee Beans"
                  value={formData.productName}
                  onChange={(e) => handleInputChange('productName', e.target.value)}
                />
                <Input
                  label="Current Stock"
                  type="number"
                  value={formData.currentStock}
                  onChange={(e) => handleInputChange('currentStock', e.target.value)}
                />
                <Input
                  label="Restock Quantity"
                  type="number"
                  value={formData.quantity}
                  onChange={(e) => handleInputChange('quantity', e.target.value)}
                />
              </div>
            </>
          )}

          {emailType === 'purchase' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="PO Number"
                placeholder="PO-2026-001"
                value={formData.poNumber}
                onChange={(e) => handleInputChange('poNumber', e.target.value)}
              />
              <Input
                label="Product Name"
                placeholder="Product item"
                value={formData.productName}
                onChange={(e) => handleInputChange('productName', e.target.value)}
              />
              <Input
                label="Quantity"
                type="number"
                value={formData.quantity}
                onChange={(e) => handleInputChange('quantity', e.target.value)}
              />
              <Input
                label="Unit Cost (INR)"
                type="number"
                step="0.01"
                placeholder="250.00"
                value={formData.unitCost}
                onChange={(e) => handleInputChange('unitCost', e.target.value)}
              />
            </div>
          )}

          {emailType === 'shipment' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                label="Tracking Number"
                placeholder="TRK-1042"
                value={formData.trackingNumber}
                onChange={(e) => handleInputChange('trackingNumber', e.target.value)}
              />
              <Input
                label="Courier Name"
                placeholder="SETU Express"
                value={formData.courierName}
                onChange={(e) => handleInputChange('courierName', e.target.value)}
              />
            </div>
          )}

          {emailType === 'delay' && (
            <div className="space-y-4">
              <Input
                label="Tracking Number"
                placeholder="TRK-1042"
                value={formData.trackingNumber}
                onChange={(e) => handleInputChange('trackingNumber', e.target.value)}
              />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Original Delivery"
                  type="date"
                  value={formData.originalDelivery}
                  onChange={(e) => handleInputChange('originalDelivery', e.target.value)}
                />
                <Input
                  label="Revised Delivery"
                  type="date"
                  value={formData.newDelivery}
                  onChange={(e) => handleInputChange('newDelivery', e.target.value)}
                />
              </div>
              <Input
                label="Delay Reason"
                placeholder="Highway weather diversion"
                value={formData.delayReason}
                onChange={(e) => handleInputChange('delayReason', e.target.value)}
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowEmailModal(false)}
              disabled={sending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={sending} className="gap-2">
              <Send className="h-4 w-4" />
              {sending ? 'Sending...' : 'Send Email'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default Emails;
