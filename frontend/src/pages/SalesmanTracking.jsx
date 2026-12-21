import { Fragment, useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  MapPin,
  Camera,
  IndianRupee,
  FileText,
  Users,
  CheckCircle2,
  RefreshCw,
  Bell,
  BellRing,
  Search,
  Store,
  Clock,
  Check,
  Maximize2,
  X,
  Compass,
  UserPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Navigation,
  Activity,
  Edit3,
  Save,
  Power,
  LocateFixed,
  Plus,
  Trash2,
  Sparkles,
  ShieldCheck,
  History,
  ArrowRight,
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import toast from 'react-hot-toast';

import Card, { CardHeader, CardTitle, CardContent } from '@/components/common/ui/Card';
import MetricCard from '@/components/common/charts/MetricCard';
import Button from '@/components/common/ui/Button';
import Badge from '@/components/common/ui/Badge';
import AuthImage from '@/components/common/AuthImage';
import { Modal } from '@/components/common/ui/Modal';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/common/ui/Table';
import SalesmanTerritoryPicker from '@/components/salesman/SalesmanTerritoryPicker';
import { salesmanAPI } from '@/services/api/salesmanAPI';
import dealerAPI from '@/services/api/dealerAPI';
import notificationAPI from '@/services/api/notificationAPI';
import { useRealtimeEvent } from '@/services/realtimeClient';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { resolveApiAssetUrl } from '@/utils/constants';
import { formatINR } from '@/utils/storeTransactionHelper';
import { formatDateTime } from '@/utils/dateUtils';
import { cn } from '@/utils/helpers';

const CHECKIN_PALETTE = [
  { name: 'Emerald', hex: '#10b981', soft: 'rgba(16,185,129,0.14)', border: 'rgba(16,185,129,0.45)' },
  { name: 'Blue', hex: '#3b82f6', soft: 'rgba(59,130,246,0.14)', border: 'rgba(59,130,246,0.45)' },
  { name: 'Violet', hex: '#8b5cf6', soft: 'rgba(139,92,246,0.14)', border: 'rgba(139,92,246,0.45)' },
  { name: 'Amber', hex: '#f59e0b', soft: 'rgba(245,158,11,0.14)', border: 'rgba(245,158,11,0.45)' },
  { name: 'Rose', hex: '#f43f5e', soft: 'rgba(244,63,94,0.14)', border: 'rgba(244,63,94,0.45)' },
  { name: 'Cyan', hex: '#06b6d4', soft: 'rgba(6,182,212,0.14)', border: 'rgba(6,182,212,0.45)' },
  { name: 'Orange', hex: '#f97316', soft: 'rgba(249,115,22,0.14)', border: 'rgba(249,115,22,0.45)' },
  { name: 'Indigo', hex: '#6366f1', soft: 'rgba(99,102,241,0.14)', border: 'rgba(99,102,241,0.45)' },
];

function createCheckInPin(colorHex, numberLabel) {
  return L.divIcon({
    className: '',
    html: `<div style="width:32px;height:32px;background:${colorHex};border-radius:50%;border:3px solid white;box-shadow:0 4px 14px ${colorHex}99;display:flex;align-items:center;justify-content:center;color:white;font-weight:800;font-size:11px;font-family:system-ui,sans-serif;">${numberLabel}</div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}

function createLiveSalesmanIcon(initials) {
  return L.divIcon({
    className: '',
    html: `<div style="position:relative;width:38px;height:38px;display:flex;align-items:center;justify-content:center;">
      <span style="position:absolute;inset:0;border-radius:50%;background:rgba(14,165,233,0.35);animation:ping 1.6s cubic-bezier(0,0,0.2,1) infinite;"></span>
      <div style="position:relative;width:32px;height:32px;background:linear-gradient(135deg,#0284c7,#2563eb);border-radius:50%;border:3px solid #ffffff;box-shadow:0 0 16px rgba(37,99,235,0.85);display:flex;align-items:center;justify-content:center;color:white;font-weight:800;font-size:11px;">${initials}</div>
    </div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  });
}

function createOffDutySalesmanIcon(initials) {
  return L.divIcon({
    className: '',
    html: `<div style="width:34px;height:34px;background:linear-gradient(135deg,#be123c,#e11d48);border-radius:10px;border:3px solid #ffffff;box-shadow:0 4px 14px rgba(225,29,72,0.75);display:flex;align-items:center;justify-content:center;color:white;font-weight:800;font-size:11px;">${initials}</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

function AdminMapFocus({ target }) {
  const map = useMap();
  useEffect(() => {
    if (!target || !Number.isFinite(target.lat) || !Number.isFinite(target.lng)) return;
    map.invalidateSize({ pan: false });
    map.setView([target.lat, target.lng], 15, { animate: true });
  }, [target, map]);
  return null;
}

const SHOP_PIN = L.divIcon({
  className: '',
  html: `<div style="width:24px;height:24px;background:#475569;border-radius:7px;border:2px solid white;box-shadow:0 2px 6px rgba(15,23,42,0.5);display:flex;align-items:center;justify-content:center;">
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
  </div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

export const SalesmanTracking = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'visits';
  const queryVisitId = searchParams.get('visitId') || '';

  const [activeTab, setActiveTab] = useState(
    ['visits', 'payments', 'orders', 'team', 'shops'].includes(initialTab)
      ? initialTab
      : 'visits'
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [summary, setSummary] = useState({
    totalSalesmen: 0,
    activeSalesmenToday: 0,
    todayCheckIns: 0,
    totalVisits: 0,
    photosCount: 0,
    todayPaymentsTotal: 0,
    allPaymentsTotal: 0,
    newOrderNotesCount: 0,
  });
  const [salesmen, setSalesmen] = useState([]);
  const [visits, setVisits] = useState([]);
  const [shops, setShops] = useState([]);

  const [salesmanFilter, setSalesmanFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [shopsPage, setShopsPage] = useState(1);
  const shopsPageSize = 15;

  const [zoomPhotoUrl, setZoomPhotoUrl] = useState(null);
  const [updatingNoteId, setUpdatingNoteId] = useState(null);
  const [mapFocusTarget, setMapFocusTarget] = useState(null);

  // Territory editor state
  const [editingSalesman, setEditingSalesman] = useState(null);
  const [territoryDraft, setTerritoryDraft] = useState({
    assignedAreas: [],
    territoryLocation: { label: '', lat: '', lng: '', radiusKm: 5 },
  });
  const [savingArea, setSavingArea] = useState(false);

  // Direct Test Shops generator state (No PDF required)
  const [seedModalOpen, setSeedModalOpen] = useState(false);
  const [seedForm, setSeedForm] = useState({
    areaName: 'Goregaon West',
    lat: '19.171800',
    lng: '72.841300',
    count: 5,
    salesmanId: '',
  });
  const [seedingShops, setSeedingShops] = useState(false);
  const [clearingTestShops, setClearingTestShops] = useState(false);
  const [dailyReports, setDailyReports] = useState([]);
  const [geofenceSettings, setGeofenceSettings] = useState({
    configVersion: 1,
    companyDefaultRadiusMeters: 500,
    companyMaxRadiusMeters: null,
    companyMinRadiusMeters: null,
    salesmen: [],
    dealers: [],
    auditLogs: [],
  });
  const [companyRadiusDraft, setCompanyRadiusDraft] = useState('500');
  const [companyMaxRadiusDraft, setCompanyMaxRadiusDraft] = useState('');
  const [companyMinRadiusDraft, setCompanyMinRadiusDraft] = useState('');
  const [salesmanRadiusDrafts, setSalesmanRadiusDrafts] = useState({});
  const [dealerRadiusDrafts, setDealerRadiusDrafts] = useState({});
  const [geoSalesmanQuery, setGeoSalesmanQuery] = useState('');
  const [geoDealerQuery, setGeoDealerQuery] = useState('');
  const [geoAuditFilter, setGeoAuditFilter] = useState('ALL');

  const { permissionState, isSubscribed, enablePhoneNotifications } = usePushNotifications();

  const loadData = useCallback(
    async ({ silent = false, manual = false } = {}) => {
      if (manual) setRefreshing(true);
      else if (!silent) setLoading(true);

      try {
        const [summaryRes, visitsRes, shopsRes, dailyRes, geoRes] = await Promise.all([
          salesmanAPI.adminGetSummary(),
          salesmanAPI.adminGetVisits({
            salesmanId: salesmanFilter || undefined,
            date: dateFilter || undefined,
            search: searchQuery || undefined,
          }),
          salesmanAPI.adminGetShops(),
          salesmanAPI.adminGetDailyReports(dateFilter || undefined).catch(() => null),
          salesmanAPI.adminGetGeofenceSettings().catch(() => null),
        ]);

        setSummary(summaryRes.data?.summary || {});
        setSalesmen(summaryRes.data?.salesmen || []);
        setVisits(visitsRes.data?.visits || []);
        setShops(shopsRes.data?.shops || []);
        if (dailyRes?.data?.data?.reports) {
          setDailyReports(dailyRes.data.data.reports);
        }
        if (geoRes?.data?.data) {
          const g = geoRes.data.data;
          setGeofenceSettings(g);
          setCompanyRadiusDraft(String(g.companyDefaultRadiusMeters || 500));
          setCompanyMaxRadiusDraft(
            g.companyMaxRadiusMeters != null ? String(g.companyMaxRadiusMeters) : ''
          );
          setCompanyMinRadiusDraft(
            g.companyMinRadiusMeters != null ? String(g.companyMinRadiusMeters) : ''
          );
        }

        if (manual) {
          toast.success('Field tracking data refreshed');
        }
      } catch (err) {
        if (!silent || manual) {
          toast.error(err.response?.data?.message || 'Failed to load salesman tracking data');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [salesmanFilter, dateFilter, searchQuery]
  );

  useEffect(() => {
    loadData({ silent: false });
    const interval = setInterval(() => loadData({ silent: true }), 20000);
    return () => clearInterval(interval);
  }, [loadData]);

  useRealtimeEvent(
    'daily_report:updated',
    useCallback((evt) => {
      const updated = evt?.report;
      if (!updated) return;
      setDailyReports((prev) => {
        const sid = String(updated.salesmanId?._id || updated.salesmanId);
        const idx = prev.findIndex((r) => String(r.salesmanId?._id || r.salesmanId) === sid);
        if (idx === -1) return [updated, ...prev];
        const copy = [...prev];
        copy[idx] = updated;
        return copy;
      });
    }, [])
  );

  const handleSaveCompanyRadius = async () => {
    try {
      const res = await salesmanAPI.adminUpdateCompanyGeofence({
        defaultCheckInRadiusMeters: Number(companyRadiusDraft),
        maxCheckInRadiusMeters:
          companyMaxRadiusDraft.trim() === '' ? null : Number(companyMaxRadiusDraft),
        minCheckInRadiusMeters:
          companyMinRadiusDraft.trim() === '' ? null : Number(companyMinRadiusDraft),
      });
      toast.success(res.data?.message || 'Company GPS policy updated');
      loadData({ silent: true });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update company GPS policy');
    }
  };

  const handleSaveSalesmanRadius = async (salesmanId, rawVal) => {
    try {
      const val = rawVal === '' || rawVal == null ? null : Number(rawVal);
      const res = await salesmanAPI.adminUpdateSalesmanGeofence(salesmanId, val);
      toast.success(res.data?.message || 'Salesman radius updated');
      loadData({ silent: true });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update salesman radius');
    }
  };

  const handleSaveDealerRadius = async (dealerId, rawVal) => {
    try {
      const val = rawVal === '' || rawVal == null ? null : Number(rawVal);
      const res = await dealerAPI.updateGeofence(dealerId, val);
      toast.success(res.data?.message || 'Dealer radius updated');
      loadData({ silent: true });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update dealer radius');
    }
  };

  useEffect(() => {
    setShopsPage(1);
  }, [searchQuery, activeTab]);

  const availableAreas = useMemo(() => {
    const areaMap = new Map();
    for (const s of shops) {
      const area = String(s.area || '').trim();
      if (!area) continue;
      const prev = areaMap.get(area) || {
        area,
        count: 0,
        lat: s.geofence?.lat ?? '',
        lng: s.geofence?.lng ?? '',
      };
      prev.count += 1;
      areaMap.set(area, prev);
    }
    return Array.from(areaMap.values()).sort((a, b) => b.count - a.count);
  }, [shops]);

  const allPayments = useMemo(() => {
    const rows = [];
    for (const v of visits) {
      for (const p of v.payments || []) {
        rows.push({
          ...p,
          visitId: v.visitId,
          shopName: v.shopSnapshot?.name || v.shopId,
          shopArea: v.shopSnapshot?.area || '',
          salesmanName: v.salesmanId?.name || 'Salesman',
        });
      }
    }
    return rows.sort((a, b) => new Date(b.recordedAt) - new Date(a.recordedAt));
  }, [visits]);

  const allOrderNotes = useMemo(() => {
    const rows = [];
    for (const v of visits) {
      for (const n of v.orderNotes || []) {
        rows.push({
          ...n,
          visitId: v.visitId,
          shopName: v.shopSnapshot?.name || v.shopId,
          shopArea: v.shopSnapshot?.area || '',
          salesmanName: v.salesmanId?.name || 'Salesman',
        });
      }
    }
    return rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [visits]);

  const filteredShops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return shops;
    return shops.filter(
      (s) =>
        (s.name || '').toLowerCase().includes(q) ||
        (s.code || '').toLowerCase().includes(q) ||
        (s.area || '').toLowerCase().includes(q)
    );
  }, [shops, searchQuery]);

  const filteredSalesmen = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return salesmen.filter((sm) => {
      if (salesmanFilter && String(sm._id) !== String(salesmanFilter)) return false;
      if (!q) return true;
      return (
        (sm.name || '').toLowerCase().includes(q) ||
        (sm.email || '').toLowerCase().includes(q) ||
        (sm.assignedAreas || []).some((a) => a.toLowerCase().includes(q)) ||
        (sm.territoryLocation?.label || '').toLowerCase().includes(q)
      );
    });
  }, [salesmen, salesmanFilter, searchQuery]);

  const totalShopPages = Math.max(1, Math.ceil(filteredShops.length / shopsPageSize));
  const currentShopPage = Math.min(shopsPage, totalShopPages);
  const paginatedShops = useMemo(() => {
    const start = (currentShopPage - 1) * shopsPageSize;
    return filteredShops.slice(start, start + shopsPageSize);
  }, [filteredShops, currentShopPage]);

  const openTerritoryModal = (sm) => {
    setEditingSalesman(sm);
    setTerritoryDraft({
      assignedAreas: Array.isArray(sm.assignedAreas) ? sm.assignedAreas : [],
      territoryLocation: sm.territoryLocation || {
        label: '',
        lat: '',
        lng: '',
        radiusKm: 5,
      },
    });
  };

  const handleSaveTerritory = async (e) => {
    e.preventDefault();
    if (!editingSalesman) return;
    try {
      setSavingArea(true);
      await salesmanAPI.adminUpdateSalesmanArea(editingSalesman._id, territoryDraft);
      toast.success(`Updated assigned area for ${editingSalesman.name}`);
      setEditingSalesman(null);
      await loadData({ silent: true });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update salesman area');
    } finally {
      setSavingArea(false);
    }
  };

  const handleSeedNearbyShops = async (e) => {
    e.preventDefault();
    const numLat = Number(seedForm.lat);
    const numLng = Number(seedForm.lng);
    if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) {
      toast.error('Please enter valid latitude and longitude coordinates.');
      return;
    }

    try {
      setSeedingShops(true);
      const res = await salesmanAPI.adminSeedNearbyShops({
        areaName: seedForm.areaName.trim() || 'Goregaon West',
        lat: numLat,
        lng: numLng,
        count: Number(seedForm.count) || 5,
        salesmanId: seedForm.salesmanId || undefined,
      });
      toast.success(res.data?.message || 'Test shops generated within 500m!');
      setSeedModalOpen(false);
      await loadData({ silent: true });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate test shops');
    } finally {
      setSeedingShops(false);
    }
  };

  const handleClearTestShops = async () => {
    try {
      setClearingTestShops(true);
      const res = await salesmanAPI.adminClearTestShops();
      toast.success(res.data?.message || 'Test shops removed');
      await loadData({ silent: true });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to remove test shops');
    } finally {
      setClearingTestShops(false);
    }
  };

  const handleUpdateOrderStatus = async (visitId, noteId, status) => {
    setUpdatingNoteId(noteId);
    try {
      await salesmanAPI.adminUpdateOrderNoteStatus(visitId, noteId, { status });
      toast.success(`Order note marked as ${status}`);
      await loadData({ silent: true });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update order note');
    } finally {
      setUpdatingNoteId(null);
    }
  };

  const handleTestPush = async () => {
    try {
      await notificationAPI.sendTestPush();
      toast.success('Test notification dispatched!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send test push');
    }
  };

  const mapCenter = useMemo(() => {
    const liveSm = salesmen.find(
      (s) => s.dutyStatus?.liveLocation?.lat && s.dutyStatus?.liveLocation?.lng
    );
    if (liveSm) {
      return [
        Number(liveSm.dutyStatus.liveLocation.lat),
        Number(liveSm.dutyStatus.liveLocation.lng),
      ];
    }
    const firstVisit = visits.find((v) => v.checkIn?.salesmanLocation?.lat);
    if (firstVisit) {
      return [
        firstVisit.checkIn.salesmanLocation.lat,
        firstVisit.checkIn.salesmanLocation.lng,
      ];
    }
    const firstShop = shops.find((s) => s.geofence?.lat);
    if (firstShop) {
      return [firstShop.geofence.lat, firstShop.geofence.lng];
    }
    return [19.1136, 72.8697];
  }, [salesmen, visits, shops]);

  const focusMapAt = (lat, lng) => {
    const numLat = Number(lat);
    const numLng = Number(lng);
    if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return;
    setActiveTab('visits');
    setMapFocusTarget({ lat: numLat, lng: numLng, nonce: Date.now() });
  };

  const hasActiveFilters = Boolean(searchQuery || salesmanFilter || dateFilter);

  const tabs = [
    { id: 'visits', label: `Check-Ins (${visits.length})`, icon: MapPin },
    { id: 'payments', label: `Payments (${allPayments.length})`, icon: IndianRupee },
    { id: 'orders', label: `Order Notes (${allOrderNotes.length})`, icon: FileText },
    { id: 'daily-reports', label: `Daily Reports (${dailyReports.length})`, icon: Activity },
    { id: 'team', label: `Salesmen (${salesmen.length})`, icon: Users },
    { id: 'shops', label: `PDF Shops (${shops.length})`, icon: Store },
    { id: 'geofence-settings', label: 'GPS Radius Settings', icon: LocateFixed },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Unified Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
              Salesman Field Tracking
            </h1>
            <Badge variant="success" className="text-[11px] font-semibold">
              {geofenceSettings.companyDefaultRadiusMeters || 500}m Default Geofence
            </Badge>
            <Badge variant="info" className="text-[11px] font-semibold">
              {summary.onDutyCount ?? salesmen.filter((s) => s.dutyStatus?.isOnDuty !== false).length} On Duty •{' '}
              {summary.offDutyCount ?? salesmen.filter((s) => s.dutyStatus?.isOnDuty === false).length} Off Duty
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Monitor GPS check-ins, storefront photos, collections, order notes, and area assignments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/users')}
            className="gap-2 whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            Manage Salesmen
          </Button>
          {permissionState !== 'granted' || !isSubscribed ? (
            <Button
              variant="outline"
              size="sm"
              onClick={enablePhoneNotifications}
              className="gap-2 whitespace-nowrap border-amber-500/40 text-amber-500 hover:bg-amber-500/10"
            >
              <BellRing className="w-4 h-4" />
              Enable Alerts
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={handleTestPush}
              className="gap-2 whitespace-nowrap border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10"
            >
              <Bell className="w-4 h-4" />
              Test Alerts
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadData({ manual: true })}
            disabled={refreshing}
            className="gap-2 whitespace-nowrap"
          >
            <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Unified Tab Bar — Wrap-safe, zero horizontal scrollbar */}
      <div className="border-b border-border">
        <div className="flex flex-wrap items-center gap-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap',
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
                )}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Metrics */}
      {loading && visits.length === 0 && salesmen.length === 0 ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="h-28 rounded-xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            title="Today's Check-Ins"
            value={summary.todayCheckIns || 0}
            icon={MapPin}
            variant="success"
          />
          <MetricCard
            title="Today's Collection"
            value={formatINR(summary.todayPaymentsTotal || 0)}
            icon={IndianRupee}
            variant="primary"
          />
          <MetricCard
            title="New Order Notes"
            value={summary.newOrderNotesCount || 0}
            icon={FileText}
            variant="accent"
          />
          <MetricCard
            title="Shop Photos Sent"
            value={summary.photosCount || 0}
            icon={Camera}
            variant="purple"
          />
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shop, area, salesman name, code, or visit ID..."
                className="w-full h-10 pl-9 pr-8 rounded-lg border border-input bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="relative md:w-52">
              <select
                value={salesmanFilter}
                onChange={(e) => setSalesmanFilter(e.target.value)}
                className="w-full h-10 appearance-none pl-3.5 pr-9 rounded-lg border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
              >
                <option value="">All Salesmen ({salesmen.length})</option>
                {salesmen.map((sm) => (
                  <option key={sm._id} value={sm._id}>
                    {sm.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-4 h-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="h-10 px-3 rounded-lg border border-input bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring md:w-44"
            />

            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setSalesmanFilter('');
                  setDateFilter('');
                }}
                className="h-10 text-xs"
              >
                <X className="w-3.5 h-3.5 mr-1" />
                Clear
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* TAB 1: VISITS, MAP & PHOTOS */}
      {activeTab === 'visits' && (
        <div className="space-y-5">
          {/* Live Salesman Duty & GPS Strip */}
          {filteredSalesmen.length > 0 && (
            <Card className="overflow-hidden border-border/80">
              <CardHeader className="px-5 py-3 border-b border-border/60 flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                  <Navigation className="w-4 h-4 text-sky-500" />
                  Live Salesman Duty &amp; GPS Location
                </CardTitle>
                <span className="text-[11px] text-muted-foreground">
                  Auto-updates every 20s
                </span>
              </CardHeader>
              <CardContent className="p-3.5">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {filteredSalesmen.map((sm) => {
                    const ds = sm.dutyStatus || {};
                    const isOnDuty = ds.isOnDuty !== false;
                    const liveLoc = ds.liveLocation;
                    const offLoc = ds.lastOffDutyLocation;
                    const targetLoc = !isOnDuty && offLoc?.lat ? offLoc : liveLoc;
                    const hasTargetCoords =
                      Number.isFinite(Number(targetLoc?.lat)) &&
                      Number.isFinite(Number(targetLoc?.lng));

                    return (
                      <div
                        key={sm._id}
                        className={cn(
                          'rounded-xl border p-3 flex items-start justify-between gap-3 transition',
                          isOnDuty
                            ? 'bg-emerald-500/5 border-emerald-500/25'
                            : 'bg-rose-500/5 border-rose-500/25'
                        )}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm text-foreground truncate">
                              {sm.name}
                            </span>
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border',
                                isOnDuty
                                  ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                                  : 'bg-rose-500/15 text-rose-500 border-rose-500/30'
                              )}
                            >
                              <span
                                className={cn(
                                  'w-1.5 h-1.5 rounded-full',
                                  isOnDuty ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                                )}
                              />
                              {isOnDuty ? 'ON DUTY' : 'OFF DUTY'}
                            </span>
                          </div>

                          {isOnDuty ? (
                            liveLoc?.lat ? (
                              <p className="text-[11px] text-muted-foreground leading-relaxed">
                                Live near <strong className="text-foreground">{liveLoc.areaLabel || `${Number(liveLoc.lat).toFixed(4)}, ${Number(liveLoc.lng).toFixed(4)}`}</strong>
                                {liveLoc.updatedAt ? ` • ${formatDateTime(liveLoc.updatedAt)}` : ''}
                              </p>
                            ) : (
                              <p className="text-[11px] text-muted-foreground">
                                On Duty — awaiting live GPS ping from portal
                              </p>
                            )
                          ) : (
                            <p className="text-[11px] text-muted-foreground leading-relaxed">
                              Off Duty at{' '}
                              <strong className="text-rose-400">
                                {offLoc?.areaLabel || liveLoc?.areaLabel || 'Last known spot'}
                              </strong>
                              {offLoc?.offDutyAt ? ` • ${formatDateTime(offLoc.offDutyAt)}` : ''}
                            </p>
                          )}

                          {hasTargetCoords && (
                            <p className="text-[10px] font-mono text-muted-foreground">
                              {Number(targetLoc.lat).toFixed(6)}, {Number(targetLoc.lng).toFixed(6)}
                              {Number(liveLoc?.accuracyMeters) > 0
                                ? ` • ±${Math.round(liveLoc.accuracyMeters)}m GPS`
                                : ''}
                            </p>
                          )}
                        </div>

                        {hasTargetCoords && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => focusMapAt(targetLoc.lat, targetLoc.lng)}
                            className="h-8 px-2.5 text-[11px] gap-1 shrink-0"
                          >
                            <LocateFixed className="w-3.5 h-3.5 text-sky-500" />
                            Locate
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <Card className="lg:col-span-5 overflow-hidden">
            <CardHeader className="px-5 py-3.5 border-b border-border/60 flex flex-row items-center justify-between">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                <Compass className="w-4 h-4 text-primary" />
                Live GPS &amp; Check-In Map
              </CardTitle>
              <Badge variant={visits.length > 0 ? 'success' : 'secondary'}>
                {visits.length} {visits.length === 1 ? 'Check-In' : 'Check-Ins'}
              </Badge>
            </CardHeader>
            <div
              className="h-[380px] w-full relative z-0 isolate"
              style={{ isolation: 'isolate', zIndex: 0 }}
            >
              <MapContainer
                center={mapCenter}
                zoom={visits.length > 0 ? 13 : 12}
                scrollWheelZoom={false}
                style={{ height: '100%', width: '100%', zIndex: 0 }}
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <AdminMapFocus target={mapFocusTarget} />
                {visits.length === 0 &&
                  shops
                    .filter((s) => s.geofence?.lat)
                    .slice(0, 40)
                    .map((s) => (
                      <Marker
                        key={s.id}
                        position={[s.geofence.lat, s.geofence.lng]}
                        icon={SHOP_PIN}
                      >
                        <Popup>
                          <div className="text-xs space-y-0.5">
                            <p className="font-bold">{s.name}</p>
                            <p className="text-slate-600">{s.area}</p>
                            <p className="text-slate-500">
                              Outstanding: {formatINR(s.liveOutstanding)}
                            </p>
                          </div>
                        </Popup>
                      </Marker>
                    ))}

                {/* Live On-Duty & Last Off-Duty Salesman Markers */}
                {filteredSalesmen.map((sm) => {
                  const ds = sm.dutyStatus || {};
                  const isOnDuty = ds.isOnDuty !== false;
                  const initials = (sm.name || 'S')
                    .split(/\s+/)
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();

                  const pinLoc =
                    !isOnDuty && ds.lastOffDutyLocation?.lat
                      ? ds.lastOffDutyLocation
                      : ds.liveLocation;

                  if (!pinLoc?.lat || !pinLoc?.lng) return null;

                  const accMeters = Number(pinLoc.accuracyMeters || 0);

                  return (
                    <Fragment key={`live-sm-${sm._id}`}>
                      {isOnDuty && accMeters > 0 && accMeters <= 2000 && (
                        <Circle
                          center={[Number(pinLoc.lat), Number(pinLoc.lng)]}
                          radius={accMeters}
                          pathOptions={{
                            color: '#0284c7',
                            fillColor: '#0284c7',
                            fillOpacity: 0.1,
                            weight: 1,
                            dashArray: '4 4',
                          }}
                        />
                      )}
                      <Marker
                        position={[Number(pinLoc.lat), Number(pinLoc.lng)]}
                        icon={
                          isOnDuty
                            ? createLiveSalesmanIcon(initials)
                            : createOffDutySalesmanIcon(initials)
                        }
                        zIndexOffset={1000}
                      >
                        <Popup minWidth={210}>
                          <div className="text-xs space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-bold text-slate-900">{sm.name}</p>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  isOnDuty
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                {isOnDuty ? 'ON DUTY' : 'OFF DUTY'}
                              </span>
                            </div>
                            <p className="text-slate-600">
                              {isOnDuty ? 'Live Position:' : 'Went Off Duty At:'}{' '}
                              <strong>{pinLoc.areaLabel || 'Active Zone'}</strong>
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {isOnDuty
                                ? `Updated: ${pinLoc.updatedAt ? formatDateTime(pinLoc.updatedAt) : 'Just now'}`
                                : `Off Duty At: ${pinLoc.offDutyAt ? formatDateTime(pinLoc.offDutyAt) : 'Recorded'}`}
                            </p>
                            <p className="text-[10px] font-mono text-slate-500">
                              {Number(pinLoc.lat).toFixed(6)}, {Number(pinLoc.lng).toFixed(6)}
                              {accMeters > 0 ? ` (±${Math.round(accMeters)}m)` : ''}
                            </p>
                          </div>
                        </Popup>
                      </Marker>
                    </Fragment>
                  );
                })}

                {/* Multi-Color Numbered Check-In Pins */}
                {visits
                  .filter((v) => v.checkIn?.salesmanLocation?.lat)
                  .map((v, idx) => {
                    const color = CHECKIN_PALETTE[idx % CHECKIN_PALETTE.length];
                    const collected = (v.payments || []).reduce(
                      (s, p) => s + Number(p.amount || 0),
                      0
                    );
                    return (
                      <Marker
                        key={v.visitId}
                        position={[
                          v.checkIn.salesmanLocation.lat,
                          v.checkIn.salesmanLocation.lng,
                        ]}
                        icon={createCheckInPin(color.hex, idx + 1)}
                      >
                        <Popup minWidth={200}>
                          <div className="text-xs space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
                                style={{ backgroundColor: color.hex }}
                              >
                                Check-In #{idx + 1}
                              </span>
                              <span className="text-[10px] text-slate-500">{v.status}</span>
                            </div>
                            <p className="font-bold text-slate-900">{v.shopSnapshot?.name}</p>
                            <p className="text-slate-600">
                              Salesman: <strong>{v.salesmanId?.name || 'Salesman'}</strong>
                            </p>
                            <p className="text-slate-500">
                              Distance: {Math.round(v.checkIn.distanceMeters || 0)}m •{' '}
                              {formatDateTime(v.checkIn?.checkedInAt || v.createdAt)}
                            </p>
                            {collected > 0 && (
                              <p className="font-bold text-emerald-600">
                                Collected: {formatINR(collected)}
                              </p>
                            )}
                          </div>
                        </Popup>
                      </Marker>
                    );
                  })}
              </MapContainer>
            </div>
            <div className="px-4 py-2.5 border-t border-border/60 bg-muted/20 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500 ring-2 ring-blue-500/30" />
                Live On-Duty GPS
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded bg-rose-600" />
                Off-Duty Location
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex -space-x-1">
                  {CHECKIN_PALETTE.slice(0, 4).map((c) => (
                    <span
                      key={c.name}
                      className="w-2.5 h-2.5 rounded-full border border-background"
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </span>
                Check-Ins (#1..{visits.length || 'N'})
              </span>
            </div>
          </Card>

          <div className="lg:col-span-7 space-y-3">
            {visits.length === 0 ? (
              <Card>
                <CardHeader className="px-5 py-3.5 border-b border-border/60 flex flex-row items-center justify-between">
                  <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <Activity className="w-4 h-4 text-primary" />
                    Live Visit Feed
                  </CardTitle>
                  <Badge variant="secondary">Waiting for check-ins</Badge>
                </CardHeader>
                <CardContent className="py-12 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 flex items-center justify-center mx-auto">
                    <Navigation className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      No salesman check-ins recorded yet
                    </p>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto mt-1">
                      When a salesman checks in within 500m of an assigned shop, their GPS location, storefront photos, collections, and order notes appear here.
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : (
              visits.map((v, idx) => {
                const isHighlighted = queryVisitId && v.visitId === queryVisitId;
                const color = CHECKIN_PALETTE[idx % CHECKIN_PALETTE.length];
                const visitPaymentTotal = (v.payments || []).reduce(
                  (s, p) => s + Number(p.amount || 0),
                  0
                );
                return (
                  <Card
                    key={v.visitId}
                    style={{ borderLeftWidth: '4px', borderLeftColor: color.hex }}
                    className={cn(
                      'transition hover:border-border',
                      isHighlighted && 'ring-2 ring-blue-500'
                    )}
                  >
                    <CardContent className="p-4 sm:p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() =>
                                focusMapAt(
                                  v.checkIn?.salesmanLocation?.lat,
                                  v.checkIn?.salesmanLocation?.lng
                                )
                              }
                              style={{
                                backgroundColor: color.soft,
                                borderColor: color.border,
                                color: color.hex,
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold hover:opacity-90 transition"
                              title="Focus this check-in pin on the map"
                            >
                              <MapPin className="w-3 h-3" />
                              #{idx + 1}
                            </button>
                            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-muted">
                              {v.visitId}
                            </span>
                            <Badge variant={v.status === 'COMPLETED' ? 'success' : 'info'}>
                              {v.status}
                            </Badge>
                            <span className="text-xs text-muted-foreground flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatDateTime(v.checkIn?.checkedInAt || v.createdAt)}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-foreground mt-1.5">
                            {v.shopSnapshot?.name}{' '}
                            <span className="text-xs font-normal text-muted-foreground">
                              ({v.shopSnapshot?.area})
                            </span>
                          </h3>
                          <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                            <Users className="w-3.5 h-3.5" style={{ color: color.hex }} />
                            <strong className="text-foreground">{v.salesmanId?.name || 'Salesman'}</strong>{' '}
                            • Checked in{' '}
                            <strong className="text-foreground">
                              {Math.round(v.checkIn?.distanceMeters || 0)}m
                            </strong>{' '}
                            from shop
                          </p>
                        </div>

                        {visitPaymentTotal > 0 && (
                          <div className="text-right">
                            <span className="text-[11px] text-muted-foreground">Collected</span>
                            <p className="text-base font-bold text-emerald-500">
                              {formatINR(visitPaymentTotal)}
                            </p>
                          </div>
                        )}
                      </div>

                      {(v.photos || []).length > 0 && (
                        <div className="flex flex-wrap gap-2.5 pt-1">
                          {v.photos.map((ph) => {
                            const imgSrc = resolveApiAssetUrl(ph.imageUrl);
                            return (
                              <button
                                key={ph.proofId}
                                type="button"
                                onClick={() => setZoomPhotoUrl(imgSrc)}
                                className="group relative w-28 h-20 rounded-lg overflow-hidden border border-border"
                              >
                                <AuthImage
                                  src={imgSrc}
                                  alt="Shop proof"
                                  className="w-full h-full object-cover group-hover:scale-105 transition"
                                />
                                <span className="absolute bottom-1 right-1 p-1 rounded bg-black/60 text-white">
                                  <Maximize2 className="w-3 h-3" />
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {(v.orderNotes || []).length > 0 && (
                        <div className="rounded-lg bg-muted/30 border border-border p-3 space-y-1.5">
                          {v.orderNotes.map((n) => (
                            <div
                              key={n.orderNoteId}
                              className="flex items-start justify-between gap-2 text-xs"
                            >
                              <p className="text-foreground">
                                <strong>Order Note:</strong> {n.noteText}
                              </p>
                              <Badge
                                variant={
                                  n.status === 'CONVERTED'
                                    ? 'success'
                                    : n.status === 'ACKNOWLEDGED'
                                      ? 'info'
                                      : 'warning'
                                }
                                className="text-[10px] flex-shrink-0"
                              >
                                {n.status}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>
        </div>
        </div>
      )}

      {/* TAB 2: PAYMENTS */}
      {activeTab === 'payments' && (
        <Card className="!p-0 overflow-hidden">
          <CardHeader className="px-5 py-3.5 border-b border-border/60 !mb-0 !pb-3.5">
            <CardTitle className="text-base font-semibold">
              Payments Recorded by Salesmen ({allPayments.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="!p-0">
            {allPayments.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <IndianRupee className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
                <p className="text-sm font-medium text-foreground">No payments recorded yet</p>
              </div>
            ) : (
              <Table className="table-fixed w-full">
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="pl-5 w-[16%]">Date &amp; Time</TableHead>
                    <TableHead className="w-[16%]">Salesman</TableHead>
                    <TableHead className="w-[24%]">Shop</TableHead>
                    <TableHead className="w-[16%]">Mode / Ref</TableHead>
                    <TableHead className="w-[16%]">Invoice / Note</TableHead>
                    <TableHead className="text-right pr-5 w-[12%]">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {allPayments.map((p) => (
                    <TableRow key={p.paymentId}>
                      <TableCell className="pl-5 text-xs truncate">
                        {formatDateTime(p.recordedAt)}
                      </TableCell>
                      <TableCell className="font-semibold text-xs truncate" title={p.salesmanName}>
                        {p.salesmanName}
                      </TableCell>
                      <TableCell>
                        <p className="font-semibold text-xs truncate" title={p.shopName}>{p.shopName}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{p.shopArea}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="info">{p.mode}</Badge>
                        {p.referenceId && (
                          <p className="font-mono text-[10px] text-muted-foreground mt-0.5 truncate" title={p.referenceId}>
                            {p.referenceId}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground truncate" title={p.note || p.invoiceRef || ''}>
                        {p.invoiceRef && <span className="font-mono">{p.invoiceRef} • </span>}
                        {p.note || '—'}
                      </TableCell>
                      <TableCell className="pr-5 text-right font-bold text-xs text-emerald-500 whitespace-nowrap">
                        {formatINR(p.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: ORDER NOTES */}
      {activeTab === 'orders' && (
        <div className="space-y-3">
          {allOrderNotes.length === 0 ? (
            <Card>
              <CardContent className="p-12 text-center space-y-2">
                <FileText className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
                <p className="text-sm font-medium text-foreground">No order notes shared yet</p>
              </CardContent>
            </Card>
          ) : (
            allOrderNotes.map((n) => (
              <Card key={n.orderNoteId}>
                <CardContent className="p-5 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-2 flex-1 min-w-[240px]">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-muted">
                        {n.orderNoteId}
                      </span>
                      <Badge
                        variant={
                          n.status === 'CONVERTED'
                            ? 'success'
                            : n.status === 'ACKNOWLEDGED'
                              ? 'info'
                              : 'warning'
                        }
                      >
                        {n.status}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(n.createdAt)}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-foreground">
                      {n.shopName}{' '}
                      <span className="font-normal text-muted-foreground">
                        • by {n.salesmanName}
                      </span>
                    </h3>
                    <p className="text-sm text-foreground bg-muted/30 p-3 rounded-lg border border-border">
                      {n.noteText}
                    </p>
                    {(n.items || []).length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {n.items.map((it, idx) => (
                          <span
                            key={idx}
                            className="px-2.5 py-1 rounded-lg bg-background border border-border text-xs"
                          >
                            {it.name} × <strong>{it.quantity}</strong>
                            {it.rate ? ` @ ₹${it.rate}` : ''}
                          </span>
                        ))}
                      </div>
                    )}
                    {n.expectedDeliveryDate && (
                      <p className="text-xs text-muted-foreground">
                        Expected Delivery: <strong>{n.expectedDeliveryDate}</strong>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-2">
                    {n.status === 'NEW' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={updatingNoteId === n.orderNoteId}
                        onClick={() =>
                          handleUpdateOrderStatus(n.visitId, n.orderNoteId, 'ACKNOWLEDGED')
                        }
                      >
                        <Check className="w-3.5 h-3.5 mr-1" />
                        Acknowledge
                      </Button>
                    )}
                    {n.status !== 'CONVERTED' && (
                      <Button
                        size="sm"
                        disabled={updatingNoteId === n.orderNoteId}
                        onClick={() =>
                          handleUpdateOrderStatus(n.visitId, n.orderNoteId, 'CONVERTED')
                        }
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                        Mark Converted
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* TAB 4: SALESMEN & TERRITORY AREAS */}
      {activeTab === 'team' && (
        <div className="space-y-4">
          {filteredSalesmen.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center space-y-3">
                <Users className="w-8 h-8 text-muted-foreground mx-auto opacity-60" />
                <p className="text-sm font-medium text-foreground">No salesmen accounts found</p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Create a Salesman account in User Management and assign their dedicated area &amp; location.
                </p>
                <Button size="sm" onClick={() => navigate('/users')} className="gap-2">
                  <UserPlus className="w-4 h-4" />
                  Create Salesman
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSalesmen.map((sm) => {
                const areas = Array.isArray(sm.assignedAreas) ? sm.assignedAreas : [];
                const hub = sm.territoryLocation;
                return (
                  <Card key={sm._id} className="hover:border-primary/40 transition-colors">
                    <CardContent className="p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center font-bold text-sm shrink-0">
                            {(sm.name || 'S').slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-semibold text-sm text-foreground truncate">
                              {sm.name}
                            </h3>
                            <p className="text-xs text-muted-foreground truncate">{sm.email}</p>
                          </div>
                        </div>
                        <Badge variant={sm.dutyStatus?.isOnDuty === false ? 'danger' : 'success'}>
                          <Power className="w-3 h-3 mr-1" />
                          {sm.dutyStatus?.isOnDuty === false ? 'Off Duty' : 'On Duty'}
                        </Badge>
                      </div>

                      <div className="p-2.5 rounded-xl bg-muted/20 border border-border/60 text-[11px] space-y-1">
                        {sm.dutyStatus?.isOnDuty === false ? (
                          <p className="text-rose-400">
                            Off Duty at{' '}
                            <strong>
                              {sm.dutyStatus?.lastOffDutyLocation?.areaLabel ||
                                sm.dutyStatus?.liveLocation?.areaLabel ||
                                'Recorded location'}
                            </strong>
                            {sm.dutyStatus?.lastOffDutyLocation?.offDutyAt
                              ? ` • ${formatDateTime(sm.dutyStatus.lastOffDutyLocation.offDutyAt)}`
                              : ''}
                          </p>
                        ) : (
                          <p className="text-emerald-400">
                            Live GPS:{' '}
                            <strong>
                              {sm.dutyStatus?.liveLocation?.areaLabel || 'Awaiting ping'}
                            </strong>
                            {sm.dutyStatus?.liveLocation?.updatedAt
                              ? ` • ${formatDateTime(sm.dutyStatus.liveLocation.updatedAt)}`
                              : ''}
                          </p>
                        )}
                      </div>

                      <div className="p-3 rounded-xl bg-muted/30 border border-border/60 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground font-medium flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-primary" /> Assigned Area(s)
                          </span>
                        </div>
                        {areas.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {areas.map((a) => (
                              <Badge key={a} variant="info" className="text-[10px]">
                                {a}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] text-muted-foreground">
                            All Company Areas (No restriction)
                          </p>
                        )}

                        {hub?.label && (
                          <p className="text-[11px] text-muted-foreground pt-1 border-t border-border/50">
                            Hub: <strong className="text-foreground">{hub.label}</strong>
                            {hub.lat && hub.lng ? ` (${Number(hub.lat).toFixed(3)}, ${Number(hub.lng).toFixed(3)})` : ''}
                          </p>
                        )}
                      </div>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openTerritoryModal(sm)}
                        className="w-full gap-2 text-xs"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Assign / Update Area Location
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: PDF SHOPS OVERVIEW */}
      {activeTab === 'shops' && (
        <Card className="overflow-hidden">
          <CardHeader className="px-5 py-4 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Store className="w-4 h-4 text-primary" />
                PDF Ledger Shops &amp; Live Outstanding ({filteredShops.length})
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Showing {paginatedShops.length} of {filteredShops.length} shops
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {shops.some((s) => s.isTestShop) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleClearTestShops}
                  disabled={clearingTestShops}
                  className="text-xs gap-1.5 border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {clearingTestShops ? 'Clearing...' : 'Clear Test Shops'}
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => setSeedModalOpen(true)}
                className="text-xs gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Generate Test Shops
              </Button>
            </div>
          </CardHeader>
          <CardContent className="!p-0">
            <Table className="table-fixed w-full">
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead className="pl-5 w-[26%]">Shop</TableHead>
                  <TableHead className="w-[14%]">Area</TableHead>
                  <TableHead className="text-center w-[9%]">Visits</TableHead>
                  <TableHead className="w-[18%]">Last Visited By</TableHead>
                  <TableHead className="text-right w-[11%]">PDF Due</TableHead>
                  <TableHead className="text-right w-[10%]">Collected</TableHead>
                  <TableHead className="text-right pr-5 w-[12%]">Live Due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedShops.map((s) => (
                  <TableRow key={s.id} className="hover:bg-muted/20">
                    <TableCell className="pl-5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="font-semibold text-xs truncate" title={s.name}>{s.name}</p>
                        {s.isTestShop && (
                          <Badge variant="info" className="text-[10px] shrink-0">
                            Test
                          </Badge>
                        )}
                      </div>
                      <p className="font-mono text-[10px] text-muted-foreground truncate">{s.code}</p>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground truncate" title={s.area}>
                      {s.area}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant={s.visitCount > 0 ? 'info' : 'secondary'}>
                        {s.visitCount}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {s.lastVisitedBy ? (
                        <div className="min-w-0">
                          <p className="font-medium truncate">{s.lastVisitedBy}</p>
                          <p className="text-[10px] text-muted-foreground truncate">
                            {formatDateTime(s.lastVisitAt)}
                          </p>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-xs whitespace-nowrap">
                      {formatINR(s.outstanding)}
                    </TableCell>
                    <TableCell className="text-right text-xs text-emerald-500 font-semibold whitespace-nowrap">
                      {formatINR(s.totalCollected)}
                    </TableCell>
                    <TableCell className="pr-5 text-right text-xs font-bold text-rose-500 whitespace-nowrap">
                      {formatINR(s.liveOutstanding)}
                    </TableCell>
                  </TableRow>
                ))}
                {paginatedShops.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-10 text-sm text-muted-foreground">
                      No shops match your search.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>

            {filteredShops.length > 0 && (
              <div className="px-5 py-3.5 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Page <strong>{currentShopPage}</strong> of <strong>{totalShopPages}</strong> (
                  {filteredShops.length} shops)
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentShopPage <= 1}
                    onClick={() => setShopsPage((p) => Math.max(1, p - 1))}
                    className="h-8 px-2.5"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentShopPage >= totalShopPages}
                    onClick={() => setShopsPage((p) => Math.min(totalShopPages, p + 1))}
                    className="h-8 px-2.5"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Assign / Update Territory Area & Location Modal */}
      <Modal
        isOpen={Boolean(editingSalesman)}
        onClose={() => !savingArea && setEditingSalesman(null)}
        title={`Territory Area — ${editingSalesman?.name || 'Salesman'}`}
        description="Assign dedicated shop areas and base location for this salesman."
        size="lg"
      >
        <form onSubmit={handleSaveTerritory} className="space-y-4">
          <SalesmanTerritoryPicker
            assignedAreas={territoryDraft.assignedAreas}
            territoryLocation={territoryDraft.territoryLocation}
            availableAreas={availableAreas}
            onChange={setTerritoryDraft}
          />
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingSalesman(null)}
              disabled={savingArea}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={savingArea} className="gap-2">
              <Save className="w-4 h-4" />
              {savingArea ? 'Saving...' : 'Save Area Assignment'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Photo Zoom Modal */}
      <Modal
        isOpen={Boolean(zoomPhotoUrl)}
        onClose={() => setZoomPhotoUrl(null)}
        title="Shop Visit Photo"
        size="lg"
      >
        {zoomPhotoUrl && (
          <AuthImage
            src={zoomPhotoUrl}
            alt="Zoomed shop proof"
            className="w-full max-h-[75vh] object-contain rounded-xl"
          />
        )}
      </Modal>

      {/* Generate Nearby Test Shops Modal (Direct, No PDF Needed) */}
      <Modal
        isOpen={seedModalOpen}
        onClose={() => !seedingShops && setSeedModalOpen(false)}
        title="Generate Test Shops Near Coordinates"
        description="Directly add realistic test shops within 90m–360m (inside 500m check-in radius) without uploading a PDF."
        size="md"
      >
        <form onSubmit={handleSeedNearbyShops} className="space-y-4">
          {salesmen.some((sm) => sm.dutyStatus?.liveLocation?.lat) && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Quick Fill from Salesman&apos;s Live GPS
              </span>
              <div className="flex flex-wrap gap-1.5">
                {salesmen
                  .filter((sm) => sm.dutyStatus?.liveLocation?.lat)
                  .map((sm) => (
                    <button
                      key={sm._id}
                      type="button"
                      onClick={() =>
                        setSeedForm((prev) => ({
                          ...prev,
                          lat: Number(sm.dutyStatus.liveLocation.lat).toFixed(6),
                          lng: Number(sm.dutyStatus.liveLocation.lng).toFixed(6),
                          salesmanId: sm._id,
                        }))
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-400 text-[11px] font-semibold transition"
                    >
                      <LocateFixed className="w-3 h-3" />
                      {sm.name} ({sm.email}) — {Number(sm.dutyStatus.liveLocation.lat).toFixed(4)},{' '}
                      {Number(sm.dutyStatus.liveLocation.lng).toFixed(4)}
                    </button>
                  ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">Latitude</label>
              <input
                type="number"
                step="any"
                required
                value={seedForm.lat}
                onChange={(e) => setSeedForm((p) => ({ ...p, lat: e.target.value }))}
                placeholder="e.g. 19.171800"
                className="w-full h-9 px-3 text-xs rounded-lg border border-input bg-background font-mono focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">Longitude</label>
              <input
                type="number"
                step="any"
                required
                value={seedForm.lng}
                onChange={(e) => setSeedForm((p) => ({ ...p, lng: e.target.value }))}
                placeholder="e.g. 72.841300"
                className="w-full h-9 px-3 text-xs rounded-lg border border-input bg-background font-mono focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">Area Name</label>
              <input
                type="text"
                required
                value={seedForm.areaName}
                onChange={(e) => setSeedForm((p) => ({ ...p, areaName: e.target.value }))}
                placeholder="e.g. Goregaon West"
                className="w-full h-9 px-3 text-xs rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">
                Number of Shops (1–15)
              </label>
              <input
                type="number"
                min={1}
                max={15}
                required
                value={seedForm.count}
                onChange={(e) => setSeedForm((p) => ({ ...p, count: e.target.value }))}
                className="w-full h-9 px-3 text-xs rounded-lg border border-input bg-background font-mono focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>

          {salesmen.length > 0 && (
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">
                Auto-Enable This Area for Salesman
              </label>
              <div className="relative">
                <select
                  value={seedForm.salesmanId}
                  onChange={(e) => setSeedForm((p) => ({ ...p, salesmanId: e.target.value }))}
                  className="w-full h-9 appearance-none pl-3 pr-8 text-xs rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
                >
                  <option value="">All Salesmen (or keep current area restrictions)</option>
                  {salesmen.map((sm) => (
                    <option key={sm._id} value={sm._id}>
                      {sm.name} — add &ldquo;{seedForm.areaName || 'area'}&rdquo; to territory
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSeedModalOpen(false)}
              disabled={seedingShops}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={seedingShops} className="gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              {seedingShops ? 'Creating...' : 'Create Shops Within 500m'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* TAB: LIVE DAILY SALESMAN REPORTS */}
      {activeTab === 'daily-reports' && (
        <Card className="!p-0 overflow-hidden">
          <CardHeader className="px-5 py-3.5 border-b border-border/60 !mb-0 !pb-3.5 flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-500" />
              Automated Daily Salesman Reports ({dailyReports.length})
            </CardTitle>
            <Badge variant="success" className="text-[10px]">Live Socket.IO Sync</Badge>
          </CardHeader>
          <CardContent className="!p-0">
            <Table className="table-fixed w-full">
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead className="pl-5 w-[22%]">Salesman &amp; Date</TableHead>
                  <TableHead className="w-[16%]">Visits &amp; Check-Ins</TableHead>
                  <TableHead className="w-[18%]">Payments Collected</TableHead>
                  <TableHead className="w-[22%]">Mode Split</TableHead>
                  <TableHead className="w-[10%] text-center">Orders</TableHead>
                  <TableHead className="pr-5 w-[12%] text-right">Orders Value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dailyReports.map((rep) => (
                  <TableRow key={rep._id || rep.salesmanId?._id || rep.salesmanId} className="hover:bg-muted/20">
                    <TableCell className="pl-5">
                      <p className="font-semibold text-xs truncate" title={rep.salesmanId?.name || 'Salesman'}>
                        {rep.salesmanId?.name || 'Salesman'}
                      </p>
                      <p className="text-[11px] text-muted-foreground font-mono">{rep.dateKey}</p>
                    </TableCell>
                    <TableCell className="text-xs">
                      <span className="font-semibold">{rep.visitsCount}</span> visits ·{' '}
                      <span className="text-emerald-500 font-semibold">{rep.validCheckIns}</span> valid
                    </TableCell>
                    <TableCell className="text-xs font-semibold text-emerald-500 whitespace-nowrap">
                      {formatINR(rep.paymentsTotal)} ({rep.paymentsCollectedCount})
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground truncate">
                      UPI {formatINR(rep.paymentModeBreakdown?.UPI || 0)} · Cash {formatINR(rep.paymentModeBreakdown?.CASH || 0)}
                    </TableCell>
                    <TableCell className="text-xs font-semibold text-center">{rep.ordersCount}</TableCell>
                    <TableCell className="pr-5 text-xs font-bold text-right whitespace-nowrap">
                      {formatINR(rep.ordersValue)}
                    </TableCell>
                  </TableRow>
                ))}
                {dailyReports.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                      No salesman activity recorded for this date yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* TAB: CONFIGURABLE GPS RADIUS SETTINGS */}
      {activeTab === 'geofence-settings' && (
        <div className="space-y-5">
          {/* Precedence Waterfall Banner */}
          <Card className="border-blue-500/25 bg-gradient-to-r from-blue-600/10 via-card to-emerald-600/5">
            <CardContent className="p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Deterministic GPS Precedence &amp; Security Guardrails</p>
                    <p className="text-xs text-muted-foreground">Evaluated per check-in; mandatory company caps cannot be bypassed</p>
                  </div>
                </div>
                <Badge variant="info" className="text-[11px] font-mono">
                  Policy v{geofenceSettings.configVersion || 1}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 font-semibold">
                  1. Salesman Override
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-300 font-semibold">
                  2. Dealer Override
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-semibold">
                  3. Company ({geofenceSettings.companyDefaultRadiusMeters || 500}m)
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="px-2.5 py-1 rounded-lg bg-muted border border-border text-muted-foreground font-medium">
                  4. 500m Default
                </span>
                {(geofenceSettings.companyMaxRadiusMeters || geofenceSettings.companyMinRadiusMeters) && (
                  <span className="ml-auto px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 font-semibold">
                    Security Clamp:{' '}
                    {geofenceSettings.companyMinRadiusMeters ? `Min ${geofenceSettings.companyMinRadiusMeters}m` : 'No Min'}
                    {' · '}
                    {geofenceSettings.companyMaxRadiusMeters ? `Max ${geofenceSettings.companyMaxRadiusMeters}m` : 'No Max'}
                  </span>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-border/60 py-3.5 px-5 flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-base flex items-center gap-2">
                <LocateFixed className="w-4 h-4 text-blue-500" />
                Company GPS Policy &amp; Mandatory Security Cap
              </CardTitle>
              <span className="text-[11px] text-muted-foreground">Incremented version logged on every save</span>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="p-3 rounded-xl border border-border bg-muted/20">
                  <label className="font-semibold block mb-1.5 text-foreground">Company Default Radius</label>
                  <div className="relative">
                    <input
                      type="number"
                      min={10}
                      max={50000}
                      value={companyRadiusDraft}
                      onChange={(e) => setCompanyRadiusDraft(e.target.value)}
                      className="w-full h-9 pl-3 pr-10 text-sm font-semibold rounded-lg border border-input bg-background"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">m</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">Fallback when no salesman/dealer override exists.</p>
                </div>
                <div className="p-3 rounded-xl border border-amber-500/25 bg-amber-500/5">
                  <label className="font-semibold block mb-1.5 text-foreground">Mandatory Max Security Cap</label>
                  <div className="relative">
                    <input
                      type="number"
                      min={10}
                      max={50000}
                      placeholder="No max cap"
                      value={companyMaxRadiusDraft}
                      onChange={(e) => setCompanyMaxRadiusDraft(e.target.value)}
                      className="w-full h-9 pl-3 pr-10 text-sm font-semibold rounded-lg border border-input bg-background"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">m</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">Upper clamp cannot be exceeded by any override.</p>
                </div>
                <div className="p-3 rounded-xl border border-border bg-muted/20">
                  <label className="font-semibold block mb-1.5 text-foreground">Minimum Security Floor</label>
                  <div className="relative">
                    <input
                      type="number"
                      min={10}
                      max={50000}
                      placeholder="No min floor"
                      value={companyMinRadiusDraft}
                      onChange={(e) => setCompanyMinRadiusDraft(e.target.value)}
                      className="w-full h-9 pl-3 pr-10 text-sm font-semibold rounded-lg border border-input bg-background"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">m</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">Prevents overly strict micro-geofences below GPS jitter.</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-muted-foreground">
                  Changes increment Policy Version and append an immutable audit event.
                </span>
                <Button size="sm" onClick={handleSaveCompanyRadius} className="gap-1.5">
                  <Save className="w-3.5 h-3.5" />
                  Save Company GPS Policy
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card className="overflow-hidden">
              <CardHeader className="border-b border-border/60 py-3.5 px-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-indigo-500/15 text-indigo-400 text-[11px] font-bold flex items-center justify-center">1</span>
                    Per-Salesman Overrides
                  </CardTitle>
                  <Badge variant="outline" className="text-[10px]">Highest Priority</Badge>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Filter salesman by name or email..."
                    value={geoSalesmanQuery}
                    onChange={(e) => setGeoSalesmanQuery(e.target.value)}
                    className="w-full h-8 pl-8 pr-3 text-xs rounded-lg border border-input bg-background"
                  />
                </div>
              </CardHeader>
              <CardContent className="p-4 space-y-2.5 max-h-96 overflow-y-auto">
                {(geofenceSettings.salesmen || [])
                  .filter((sm) => {
                    const q = geoSalesmanQuery.trim().toLowerCase();
                    return !q || sm.name?.toLowerCase().includes(q) || sm.email?.toLowerCase().includes(q);
                  })
                  .map((sm) => {
                  const val =
                    salesmanRadiusDrafts[sm._id] !== undefined
                      ? salesmanRadiusDrafts[sm._id]
                      : sm.checkInRadiusMeters ?? '';
                  const isCapped =
                    sm.checkInRadiusMeters != null &&
                    geofenceSettings.companyMaxRadiusMeters != null &&
                    sm.checkInRadiusMeters > geofenceSettings.companyMaxRadiusMeters;
                  return (
                    <div key={sm._id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-border hover:bg-muted/20 transition-colors">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-semibold truncate">{sm.name}</p>
                          {isCapped && (
                            <Badge variant="warning" className="text-[9px]">
                              Clamped → {geofenceSettings.companyMaxRadiusMeters}m
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate">{sm.email}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="relative">
                          <input
                            type="number"
                            min={10}
                            max={50000}
                            placeholder="Inherited"
                            value={val}
                            onChange={(e) =>
                              setSalesmanRadiusDrafts((p) => ({ ...p, [sm._id]: e.target.value }))
                            }
                            className="w-24 h-8 pl-2 pr-6 text-xs rounded-lg border border-input bg-background"
                          />
                          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">m</span>
                        </div>
                        {val !== '' && (
                          <button
                            type="button"
                            onClick={() => {
                              setSalesmanRadiusDrafts((p) => ({ ...p, [sm._id]: '' }));
                              handleSaveSalesmanRadius(sm._id, '');
                            }}
                            title="Clear override (inherit)"
                            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => handleSaveSalesmanRadius(sm._id, val)} className="h-8 px-2.5 text-xs">
                          Save
                        </Button>
                      </div>
                    </div>
                  );
                })}
                {(geofenceSettings.salesmen || []).length === 0 && (
                  <p className="text-xs text-muted-foreground py-6 text-center">No salesmen found in this workspace.</p>
                )}
              </CardContent>
            </Card>

            <Card className="overflow-hidden">
              <CardHeader className="border-b border-border/60 py-3.5 px-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-blue-500/15 text-blue-400 text-[11px] font-bold flex items-center justify-center">2</span>
                    Per-Dealer Overrides
                  </CardTitle>
                  <Badge variant="outline" className="text-[10px]">Second Priority</Badge>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Filter dealer by shop name or code..."
                    value={geoDealerQuery}
                    onChange={(e) => setGeoDealerQuery(e.target.value)}
                    className="w-full h-8 pl-8 pr-3 text-xs rounded-lg border border-input bg-background"
                  />
                </div>
              </CardHeader>
              <CardContent className="p-4 space-y-2.5 max-h-96 overflow-y-auto">
                {(geofenceSettings.dealers || [])
                  .filter((dl) => {
                    const q = geoDealerQuery.trim().toLowerCase();
                    return (
                      !q ||
                      (dl.shopName || dl.name || '').toLowerCase().includes(q) ||
                      (dl.tallyShopCode || '').toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 60)
                  .map((dl) => {
                  const val =
                    dealerRadiusDrafts[dl._id] !== undefined
                      ? dealerRadiusDrafts[dl._id]
                      : dl.checkInRadiusMeters ?? '';
                  const isCapped =
                    dl.checkInRadiusMeters != null &&
                    geofenceSettings.companyMaxRadiusMeters != null &&
                    dl.checkInRadiusMeters > geofenceSettings.companyMaxRadiusMeters;
                  return (
                    <div key={dl._id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-border hover:bg-muted/20 transition-colors">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-semibold truncate">{dl.shopName || dl.name}</p>
                          {isCapped && (
                            <Badge variant="warning" className="text-[9px]">
                              Clamped → {geofenceSettings.companyMaxRadiusMeters}m
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate">{dl.tallyShopCode || 'Portal Dealer'}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="relative">
                          <input
                            type="number"
                            min={10}
                            max={50000}
                            placeholder="Inherited"
                            value={val}
                            onChange={(e) =>
                              setDealerRadiusDrafts((p) => ({ ...p, [dl._id]: e.target.value }))
                            }
                            className="w-24 h-8 pl-2 pr-6 text-xs rounded-lg border border-input bg-background"
                          />
                          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">m</span>
                        </div>
                        {val !== '' && (
                          <button
                            type="button"
                            onClick={() => {
                              setDealerRadiusDrafts((p) => ({ ...p, [dl._id]: '' }));
                              handleSaveDealerRadius(dl._id, '');
                            }}
                            title="Clear override (inherit)"
                            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => handleSaveDealerRadius(dl._id, val)} className="h-8 px-2.5 text-xs">
                          Save
                        </Button>
                      </div>
                    </div>
                  );
                })}
                {(geofenceSettings.dealers || []).length === 0 && (
                  <p className="text-xs text-muted-foreground py-6 text-center">
                    Sync Unified Dealers in CRM Management to configure dealer-level radius overrides.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="!p-0 overflow-hidden">
            <CardHeader className="border-b border-border/60 py-3.5 px-5 !mb-0 !pb-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <History className="w-4 h-4 text-emerald-500" />
                  <span>Geofence Configuration &amp; Check-In Audit History ({(geofenceSettings.auditLogs || []).length})</span>
                  <Badge variant="outline" className="text-[10px]">Immutable Trail</Badge>
                </CardTitle>
                <select
                  value={geoAuditFilter}
                  onChange={(e) => setGeoAuditFilter(e.target.value)}
                  className="h-8 px-2.5 text-xs font-semibold rounded-lg border border-input bg-background cursor-pointer"
                  aria-label="Filter geofence audit events"
                >
                  <option value="ALL">All Events</option>
                  <option value="CHECKIN_EVALUATION">Check-Ins</option>
                  <option value="CONFIG_CHANGE">Config Changes</option>
                </select>
              </div>
            </CardHeader>
            <CardContent className="!p-0">
              <Table className="table-fixed w-full">
                <TableHeader>
                  <TableRow className="bg-muted/30">
                    <TableHead className="pl-5 w-[18%]">Time &amp; Ver</TableHead>
                    <TableHead className="w-[16%]">Event</TableHead>
                    <TableHead className="w-[12%]">Level</TableHead>
                    <TableHead className="w-[13%]">Radius</TableHead>
                    <TableHead className="w-[19%]">Context / Actor</TableHead>
                    <TableHead className="pr-5 w-[22%]">Result</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(geofenceSettings.auditLogs || [])
                    .filter((log) => geoAuditFilter === 'ALL' || log.eventType === geoAuditFilter)
                    .map((log) => (
                    <TableRow key={log._id} className="hover:bg-muted/20">
                      <TableCell className="pl-5">
                        <p className="text-xs truncate">{formatDateTime(log.createdAt)}</p>
                        <p className="text-[10px] font-mono text-muted-foreground">v{log.configVersion || 1}</p>
                      </TableCell>
                      <TableCell className="text-xs font-semibold truncate" title={log.action}>
                        {log.action}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px]">{log.appliedLevel}</Badge>
                      </TableCell>
                      <TableCell className="text-xs font-semibold">
                        <span>{log.effectiveRadiusMeters != null ? `${log.effectiveRadiusMeters}m` : 'Cleared'}</span>
                        {log.cappedByCompanyRestriction && (
                          <Badge variant="warning" className="ml-1 text-[9px]">Cap</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground truncate" title={log.shopName || log.dealerId?.shopName || log.salesmanId?.name || log.performedBy?.name || ''}>
                        {log.shopName || log.dealerId?.shopName || log.salesmanId?.name || log.performedBy?.name || '—'}
                      </TableCell>
                      <TableCell className="text-xs pr-5 truncate" title={log.note || log.outcome || ''}>
                        {log.eventType === 'CHECKIN_EVALUATION' ? (
                          <Badge variant={log.allowed ? 'success' : 'destructive'} className="text-[10px]">
                            {log.outcome} ({log.distanceMeters != null ? `${Math.round(log.distanceMeters)}m` : '—'})
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">{log.note || 'Config updated'}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  {(geofenceSettings.auditLogs || []).length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                        No geofence configuration or check-in audit events recorded yet.
                      </TableCell>
                    </TableRow>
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

export default SalesmanTracking;
