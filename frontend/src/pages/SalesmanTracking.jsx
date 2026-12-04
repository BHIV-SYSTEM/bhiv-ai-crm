import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import toast from 'react-hot-toast';

import Card, { CardHeader, CardTitle, CardContent } from '../components/common/ui/Card';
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
import { salesmanAPI } from '../services/api/salesmanAPI';
import notificationAPI from '../services/api/notificationAPI';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { resolveApiAssetUrl } from '@/utils/constants';
import { formatINR } from '@/utils/storeTransactionHelper';
import { formatDateTime } from '@/utils/dateUtils';

const CHECKIN_PIN = L.divIcon({
  className: '',
  html: `<div style="width:32px;height:32px;background:#10b981;border-radius:50%;border:3px solid white;box-shadow:0 4px 12px rgba(16,185,129,0.7);display:flex;align-items:center;justify-content:center;">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
  </div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 32],
});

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
    ['visits', 'payments', 'orders', 'shops'].includes(initialTab) ? initialTab : 'visits'
  );
  const [loading, setLoading] = useState(true);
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

  const { permissionState, isSubscribed, enablePhoneNotifications } = usePushNotifications();

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [summaryRes, visitsRes, shopsRes] = await Promise.all([
          salesmanAPI.adminGetSummary(),
          salesmanAPI.adminGetVisits({
            salesmanId: salesmanFilter || undefined,
            date: dateFilter || undefined,
            search: searchQuery || undefined,
          }),
          salesmanAPI.adminGetShops(),
        ]);

        setSummary(summaryRes.data?.summary || {});
        setSalesmen(summaryRes.data?.salesmen || []);
        setVisits(visitsRes.data?.visits || []);
        setShops(shopsRes.data?.shops || []);
      } catch (err) {
        if (!silent) {
          toast.error(err.response?.data?.message || 'Failed to load salesman tracking data');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [salesmanFilter, dateFilter, searchQuery]
  );

  useEffect(() => {
    loadData();
    const interval = setInterval(() => loadData(true), 15000);
    return () => clearInterval(interval);
  }, [loadData]);

  useEffect(() => {
    setShopsPage(1);
  }, [searchQuery, activeTab]);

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

  const totalShopPages = Math.max(1, Math.ceil(filteredShops.length / shopsPageSize));
  const currentShopPage = Math.min(shopsPage, totalShopPages);
  const paginatedShops = useMemo(() => {
    const start = (currentShopPage - 1) * shopsPageSize;
    return filteredShops.slice(start, start + shopsPageSize);
  }, [filteredShops, currentShopPage]);

  const handleUpdateOrderStatus = async (visitId, noteId, status) => {
    setUpdatingNoteId(noteId);
    try {
      await salesmanAPI.adminUpdateOrderNoteStatus(visitId, noteId, { status });
      toast.success(`Order note marked as ${status}`);
      await loadData(true);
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
  }, [visits, shops]);

  const hasActiveFilters = Boolean(searchQuery || salesmanFilter || dateFilter);

  const tabs = [
    { id: 'visits', label: 'Check-Ins & Photos', count: visits.length },
    { id: 'payments', label: 'Payments', count: allPayments.length },
    { id: 'orders', label: 'Order Notes', count: allOrderNotes.length },
    { id: 'shops', label: 'PDF Shops', count: shops.length },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight">
            Salesman Field Tracking
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Live shop check-ins (500m geofence), storefront photos, payment collections &amp; order notes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={() => navigate('/users')}>
            <UserPlus className="w-4 h-4 mr-1.5" />
            Manage Salesmen
          </Button>
          {permissionState !== 'granted' || !isSubscribed ? (
            <Button
              variant="outline"
              size="sm"
              onClick={enablePhoneNotifications}
              className="border-amber-500/40 text-amber-500 hover:bg-amber-500/10"
            >
              <BellRing className="w-4 h-4 mr-1.5" />
              Enable Phone Alerts
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={handleTestPush}
              className="border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10"
            >
              <Bell className="w-4 h-4 mr-1.5" />
              Phone Alerts On (Test)
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => loadData()} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border/80">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Today&apos;s Check-Ins
              </p>
              <p className="text-3xl font-bold font-heading mt-1.5">
                {summary.todayCheckIns || 0}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {summary.activeSalesmenToday || 0} / {summary.totalSalesmen || 0} salesmen active
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-500 flex items-center justify-center flex-shrink-0">
              <MapPin className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Today&apos;s Collection
              </p>
              <p className="text-3xl font-bold font-heading mt-1.5 text-emerald-500">
                {formatINR(summary.todayPaymentsTotal || 0)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                All time: {formatINR(summary.allPaymentsTotal || 0)}
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-blue-500/15 border border-blue-500/25 text-blue-500 flex items-center justify-center flex-shrink-0">
              <IndianRupee className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                New Order Notes
              </p>
              <p className="text-3xl font-bold font-heading mt-1.5">
                {summary.newOrderNotesCount || 0}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {allOrderNotes.length} total order notes
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/25 text-amber-500 flex items-center justify-center flex-shrink-0">
              <FileText className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Shop Photos Sent
              </p>
              <p className="text-3xl font-bold font-heading mt-1.5">
                {summary.photosCount || 0}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Across {summary.totalVisits || 0} visits
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-purple-500/15 border border-purple-500/25 text-purple-500 flex items-center justify-center flex-shrink-0">
              <Camera className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs + Aligned Filter Toolbar */}
      <Card className="border-border/80">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {tabs.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-bold ${
                      active
                        ? 'bg-white/25 text-white'
                        : 'bg-background/80 text-muted-foreground'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shop name, area, code, or visit ID..."
                className="w-full h-10 pl-9 pr-8 rounded-lg border border-input bg-background text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring transition"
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

      {loading ? (
        <div className="py-12">
          <LoadingSpinner text="Loading salesman activity..." />
        </div>
      ) : (
        <>
          {/* TAB 1: VISITS, MAP & PHOTOS */}
          {activeTab === 'visits' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <Card className="lg:col-span-5 border-border/80 overflow-hidden">
                <CardHeader className="px-5 py-3.5 border-b border-border/70 flex flex-row items-center justify-between">
                  <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                    <Compass className="w-4 h-4 text-primary" />
                    Check-In Locations Map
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
                    {/* Show PDF shops lightly on map when no check-ins yet */}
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
                    {visits
                      .filter((v) => v.checkIn?.salesmanLocation?.lat)
                      .map((v) => (
                        <Marker
                          key={v.visitId}
                          position={[
                            v.checkIn.salesmanLocation.lat,
                            v.checkIn.salesmanLocation.lng,
                          ]}
                          icon={CHECKIN_PIN}
                        >
                          <Popup>
                            <div className="text-xs space-y-1">
                              <p className="font-bold">{v.shopSnapshot?.name}</p>
                              <p>Salesman: {v.salesmanId?.name || 'Salesman'}</p>
                              <p>Distance: {Math.round(v.checkIn.distanceMeters || 0)}m</p>
                            </div>
                          </Popup>
                        </Marker>
                      ))}
                  </MapContainer>
                </div>
              </Card>

              <div className="lg:col-span-7 space-y-3">
                {visits.length === 0 ? (
                  <Card className="border-border/80">
                    <CardHeader className="px-5 py-3.5 border-b border-border/70 flex flex-row items-center justify-between">
                      <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                        <Activity className="w-4 h-4 text-primary" />
                        Live Visit Feed
                      </CardTitle>
                      <Badge variant="muted">Waiting for check-ins</Badge>
                    </CardHeader>
                    <CardContent className="p-8 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 flex items-center justify-center mx-auto">
                        <Navigation className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          No salesman check-ins recorded yet
                        </p>
                        <p className="text-xs text-muted-foreground max-w-md mx-auto mt-1">
                          As soon as a salesman selects a shop on their portal and checks in
                          within 500m, their GPS check-in, photos, payments, and order notes
                          will appear here live.
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ) : (
                  visits.map((v) => {
                    const isHighlighted = queryVisitId && v.visitId === queryVisitId;
                    const visitPaymentTotal = (v.payments || []).reduce(
                      (s, p) => s + Number(p.amount || 0),
                      0
                    );
                    return (
                      <Card
                        key={v.visitId}
                        className={`border-border/80 ${
                          isHighlighted ? 'ring-2 ring-blue-500' : ''
                        }`}
                      >
                        <CardContent className="p-4 sm:p-5 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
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
                              <h3 className="text-base font-bold mt-1.5">
                                {v.shopSnapshot?.name}{' '}
                                <span className="text-xs font-normal text-muted-foreground">
                                  ({v.shopSnapshot?.area})
                                </span>
                              </h3>
                              <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                                <Users className="w-3.5 h-3.5 text-primary" />
                                <strong>{v.salesmanId?.name || 'Salesman'}</strong> • Checked in{' '}
                                <strong>{Math.round(v.checkIn?.distanceMeters || 0)}m</strong> from
                                shop (500m limit)
                              </p>
                            </div>

                            {visitPaymentTotal > 0 && (
                              <div className="text-right">
                                <span className="text-[11px] text-muted-foreground">
                                  Collected
                                </span>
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
                                    <img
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
          )}

          {/* TAB 2: PAYMENTS COLLECTED */}
          {activeTab === 'payments' && (
            <Card className="border-border/80 overflow-hidden">
              <CardHeader className="px-5 py-4 border-b border-border/70">
                <CardTitle className="text-base font-heading font-bold">
                  Payments Recorded by Salesmen ({allPayments.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {allPayments.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-12">
                    No payments recorded yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/30">
                          <TableHead className="pl-5 whitespace-nowrap">Date &amp; Time</TableHead>
                          <TableHead>Salesman</TableHead>
                          <TableHead>Shop</TableHead>
                          <TableHead>Mode / Ref</TableHead>
                          <TableHead>Invoice / Note</TableHead>
                          <TableHead className="text-right pr-5">Amount</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {allPayments.map((p) => (
                          <TableRow key={p.paymentId}>
                            <TableCell className="pl-5 text-xs whitespace-nowrap">
                              {formatDateTime(p.recordedAt)}
                            </TableCell>
                            <TableCell className="font-semibold text-sm">
                              {p.salesmanName}
                            </TableCell>
                            <TableCell>
                              <p className="font-semibold text-sm">{p.shopName}</p>
                              <p className="text-xs text-muted-foreground">{p.shopArea}</p>
                            </TableCell>
                            <TableCell>
                              <Badge variant="info">{p.mode}</Badge>
                              {p.referenceId && (
                                <p className="font-mono text-[11px] text-muted-foreground mt-1">
                                  {p.referenceId}
                                </p>
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {p.invoiceRef && <span className="font-mono">{p.invoiceRef} • </span>}
                              {p.note || '—'}
                            </TableCell>
                            <TableCell className="pr-5 text-right font-bold text-emerald-500 whitespace-nowrap">
                              {formatINR(p.amount)}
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

          {/* TAB 3: ORDER NOTES */}
          {activeTab === 'orders' && (
            <div className="space-y-3">
              {allOrderNotes.length === 0 ? (
                <Card className="border-border/80">
                  <CardContent className="p-12 text-center text-sm text-muted-foreground">
                    No order notes shared by salesmen yet.
                  </CardContent>
                </Card>
              ) : (
                allOrderNotes.map((n) => (
                  <Card key={n.orderNoteId} className="border-border/80">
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
                        <h3 className="text-sm font-bold">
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

          {/* TAB 4: PDF SHOPS OVERVIEW */}
          {activeTab === 'shops' && (
            <Card className="border-border/80 overflow-hidden">
              <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-row items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base font-heading font-bold flex items-center gap-2">
                    <Store className="w-4 h-4 text-primary" />
                    PDF Ledger Shops &amp; Live Outstanding ({filteredShops.length})
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Showing {paginatedShops.length} of {filteredShops.length} shops from active PDF ledger
                  </p>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/30">
                        <TableHead className="pl-5">Shop</TableHead>
                        <TableHead>Area</TableHead>
                        <TableHead className="text-center">Visits</TableHead>
                        <TableHead>Last Visited By</TableHead>
                        <TableHead className="text-right whitespace-nowrap">PDF Outstanding</TableHead>
                        <TableHead className="text-right">Collected</TableHead>
                        <TableHead className="text-right pr-5 whitespace-nowrap">Live Outstanding</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedShops.map((s) => (
                        <TableRow key={s.id} className="hover:bg-muted/20">
                          <TableCell className="pl-5">
                            <p className="font-semibold text-sm">{s.name}</p>
                            <p className="font-mono text-[11px] text-muted-foreground">{s.code}</p>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {s.area}
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge variant={s.visitCount > 0 ? 'info' : 'muted'}>
                              {s.visitCount}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs">
                            {s.lastVisitedBy ? (
                              <div>
                                <p className="font-medium">{s.lastVisitedBy}</p>
                                <p className="text-[11px] text-muted-foreground">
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
                          <TableCell className="pr-5 text-right text-sm font-bold text-rose-500 whitespace-nowrap">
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
                </div>

                {filteredShops.length > 0 && (
                  <div className="px-5 py-3.5 border-t border-border/70 flex items-center justify-between text-xs text-muted-foreground">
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
        </>
      )}

      {/* Photo Zoom Modal */}
      {zoomPhotoUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setZoomPhotoUrl(null)}
        >
          <div className="relative max-w-3xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomPhotoUrl(null)}
              className="absolute -top-10 right-0 p-2 rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={zoomPhotoUrl}
              alt="Zoomed shop proof"
              className="w-full max-h-[80vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default SalesmanTracking;
