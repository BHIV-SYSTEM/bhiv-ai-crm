import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MapPin,
  Navigation,
  Camera,
  CheckCircle2,
  RefreshCw,
  Upload,
  Check,
  X,
  Compass,
  LocateFixed,
  Power,
  Send,
  Phone,
  ExternalLink,
  Smartphone,
  Monitor,
  LogOut,
  Receipt,
  FileText,
  Lock,
  Unlock,
  IndianRupee,
  ClipboardList,
  Search,
  Plus,
  Trash2,
  Store,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Bell,
  MessageSquare,
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import toast from 'react-hot-toast';

import Card, { CardHeader, CardTitle, CardContent } from '../components/common/ui/Card';
import Button from '../components/common/ui/Button';
import Badge from '../components/common/ui/Badge';
import AuthImage from '../components/common/AuthImage';
import { LoadingSpinner } from '../components/common/ui/Spinner';
import { useAuth } from '../context/MongoAuthContext';
import { salesmanAPI } from '../services/api/salesmanAPI';
import { resolveApiAssetUrl } from '@/utils/constants';
import { formatINR } from '@/utils/storeTransactionHelper';
import deviceNotificationService from '../services/deviceNotificationService';
import DealerThreadPanel from '../components/dealer/DealerThreadPanel';
import { useRealtimeEvent } from '../services/realtimeClient';
import {
  haversineMeters,
  acquireBestGpsFix,
  shouldAcceptGpsUpdate,
  classifyGpsSignal,
} from '@/utils/highAccuracyGps';

const AGENT_ICON = L.divIcon({
  className: '',
  html: `<div style="width:34px;height:34px;background:#2563eb;border-radius:50%;border:3px solid white;box-shadow:0 0 14px rgba(37,99,235,0.85);display:flex;align-items:center;justify-content:center;">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M2 12h2"/><path d="M20 12h2"/></svg>
  </div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
});

const SELECTED_SHOP_ICON = L.divIcon({
  className: '',
  html: `<div style="width:40px;height:40px;background:#10b981;border-radius:12px;border:3px solid white;box-shadow:0 0 18px rgba(16,185,129,0.9);display:flex;align-items:center;justify-content:center;">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9,22 9,12 15,12 15,22"/></svg>
  </div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 20],
});

const CHECKED_IN_SHOP_ICON = L.divIcon({
  className: '',
  html: `<div style="width:32px;height:32px;background:#059669;border-radius:10px;border:2px solid white;box-shadow:0 4px 12px rgba(5,150,105,0.6);display:flex;align-items:center;justify-content:center;">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
  </div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

const OTHER_SHOP_ICON = L.divIcon({
  className: '',
  html: `<div style="width:28px;height:28px;background:#475569;border-radius:8px;border:2px solid white;box-shadow:0 2px 8px rgba(15,23,42,0.4);display:flex;align-items:center;justify-content:center;">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
  </div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function MapRecenter({ lat, lng, layoutKey }) {
  const map = useMap();

  useEffect(() => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;

    const recenter = (animate = false) => {
      map.invalidateSize({ pan: false });
      map.setView([lat, lng], map.getZoom(), { animate });
    };

    recenter(true);
    const t1 = setTimeout(() => recenter(false), 120);
    const t2 = setTimeout(() => recenter(false), 360);

    const container = map.getContainer();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => recenter(false))
        : null;
    if (ro && container) ro.observe(container);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      ro?.disconnect();
    };
  }, [lat, lng, layoutKey, map]);

  return null;
}

function CenterShopButton({ lat, lng }) {
  const map = useMap();
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        map.invalidateSize({ pan: false });
        map.setView([lat, lng], 14, { animate: true });
      }}
      title="Center map on selected shop"
      className="absolute bottom-3 left-3 z-[400] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-white border border-slate-700 text-[11px] font-semibold shadow-md transition"
    >
      <LocateFixed className="w-3.5 h-3.5 text-emerald-400" />
      Center Shop
    </button>
  );
}

const computeDistanceMeters = haversineMeters;

const DEFAULT_GEOFENCE_RADIUS_METERS = 500;

function formatDistance(meters) {
  if (meters === null || meters === undefined) return '—';
  if (meters < 1000) return `${meters}m`;
  return `${(meters / 1000).toFixed(1)}km`;
}

export const SalesmanPortal = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const [shops, setShops] = useState([]);
  const [selectedShopId, setSelectedShopId] = useState(null);
  const [activeVisit, setActiveVisit] = useState(null);
  const [shopLedger, setShopLedger] = useState(null);
  const [myVisits, setMyVisits] = useState([]);
  const [dailyReport, setDailyReport] = useState(null);
  const [assignedAreas, setAssignedAreas] = useState([]);
  const [territoryLocation, setTerritoryLocation] = useState(null);
  const [defaultRadiusMeters, setDefaultRadiusMeters] = useState(DEFAULT_GEOFENCE_RADIUS_METERS);

  const getShopRadius = useCallback(
    (shop) => {
      const r = Number(shop?.geofence?.radiusMeters);
      return Number.isFinite(r) && r > 0 ? r : defaultRadiusMeters;
    },
    [defaultRadiusMeters]
  );

  const [loading, setLoading] = useState(true);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const [shopFilter, setShopFilter] = useState('ALL'); // ALL | NEARBY | CHECKED_IN
  const [searchQuery, setSearchQuery] = useState('');
  const [isPhoneFrame, setIsPhoneFrame] = useState(false);
  const [onDuty, setOnDuty] = useState(true);
  const [nearby500mAlert, setNearby500mAlert] = useState(null);

  // Mobile / Phone Frame section switcher for quick 1-tap access
  const [mobileSection, setMobileSection] = useState('overview'); // overview | actions | ledger

  // Live GPS state
  const [agentCoords, setAgentCoords] = useState({ lat: 19.1136, lng: 72.8697 });
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [hasRealGpsFix, setHasRealGpsFix] = useState(false);
  const [verifyingGps, setVerifyingGps] = useState(false);
  const [gpsVerifyError, setGpsVerifyError] = useState('');
  const gpsFixRef = useRef(null);

  // Unlocked sub-tabs
  const [ledgerTab, setLedgerTab] = useState('invoices'); // invoices | transactions | payments
  const [actionTab, setActionTab] = useState('photo'); // photo | payment | order

  // Photo state
  const [capturedImage, setCapturedImage] = useState(null);
  const [capturedFile, setCapturedFile] = useState(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const fileInputRef = useRef(null);
  const videoRef = useRef(null);
  const shopStripRef = useRef(null);
  const lastLocationSyncRef = useRef(0);
  const dutySyncedRef = useRef(false);

  // Payment form state
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    mode: 'UPI',
    referenceId: '',
    invoiceRef: '',
    note: '',
  });

  // Order / Notes form state
  const [orderNoteText, setOrderNoteText] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [orderItems, setOrderItems] = useState([{ name: '', quantity: '', rate: '' }]);

  const effectiveCoords = agentCoords;

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/auth/login', { replace: true });
    } catch {
      navigate('/auth/login', { replace: true });
    }
  };

  const fetchShopsAndVisits = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [shopsRes, visitsRes, dailyRes] = await Promise.all([
        salesmanAPI.getShops(),
        salesmanAPI.getMyVisits(),
        salesmanAPI.getMyDailyReport().catch(() => null),
      ]);
      const loadedShops = shopsRes.data?.shops || [];
      setShops(loadedShops);
      if (dailyRes?.data?.data?.report) {
        setDailyReport(dailyRes.data.data.report);
      }
      setAssignedAreas(shopsRes.data?.assignedAreas || []);
      setTerritoryLocation(shopsRes.data?.territoryLocation || null);
      if (Number.isFinite(Number(shopsRes.data?.radiusMeters)) && Number(shopsRes.data?.radiusMeters) > 0) {
        setDefaultRadiusMeters(Number(shopsRes.data.radiusMeters));
      }
      if (!dutySyncedRef.current && typeof shopsRes.data?.dutyStatus?.isOnDuty === 'boolean') {
        setOnDuty(shopsRes.data.dutyStatus.isOnDuty);
        dutySyncedRef.current = true;
      }
      setMyVisits(visitsRes.data?.visits || []);

      if (loadedShops.length > 0) {
        setSelectedShopId((prev) => prev || loadedShops[0].shopId);
      }
    } catch (err) {
      if (!silent) {
        toast.error(err.response?.data?.message || 'Failed to load shops from ledger');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchShopsAndVisits();
  }, [fetchShopsAndVisits]);

  useRealtimeEvent(
    'daily_report:updated',
    useCallback((evt) => {
      if (evt?.report) {
        setDailyReport(evt.report);
      }
    }, [])
  );

  useRealtimeEvent(
    ['order:created', 'order:status_changed', 'order:allocated'],
    useCallback(() => {
      fetchShopsAndVisits(true);
    }, [fetchShopsAndVisits])
  );

  const syncLiveLocationToServer = useCallback((coords, accuracy = 10, force = false) => {
    if (!coords?.lat || !coords?.lng) return;
    const now = Date.now();
    if (!force && now - lastLocationSyncRef.current < 25000) return;
    lastLocationSyncRef.current = now;
    salesmanAPI.updateLiveLocation({ location: coords, accuracyMeters: accuracy }).catch(() => {});
  }, []);

  const applyGpsFix = useCallback(
    (fix, { forceServerSync = false } = {}) => {
      if (!fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return;
      const nextFix = {
        lat: fix.lat,
        lng: fix.lng,
        accuracyMeters: Math.round(fix.accuracyMeters || 15),
        timestamp: fix.timestamp || Date.now(),
      };
      gpsFixRef.current = nextFix;
      setAgentCoords({ lat: nextFix.lat, lng: nextFix.lng });
      setGpsAccuracy(nextFix.accuracyMeters);
      setHasRealGpsFix(true);
      syncLiveLocationToServer(nextFix, nextFix.accuracyMeters, forceServerSync);
    },
    [syncLiveLocationToServer]
  );

  useEffect(() => {
    if (!onDuty || !navigator.geolocation) return;

    let cancelled = false;

    // 1. Multi-sample initial high-accuracy acquisition
    acquireBestGpsFix({ targetAccuracyMeters: 18, maxWaitMs: 5500 })
      .then((best) => {
        if (!cancelled) applyGpsFix(best, { forceServerSync: true });
      })
      .catch(() => {});

    // 2. Continuous drift-filtered satellite/GPS tracking
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const candidate = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy || 50),
          timestamp: pos.timestamp || Date.now(),
        };
        if (shouldAcceptGpsUpdate(gpsFixRef.current, candidate)) {
          applyGpsFix(candidate);
        }
      },
      () => {},
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );

    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [onDuty, applyGpsFix]);

  const handleToggleDuty = async () => {
    const next = !onDuty;
    setOnDuty(next);

    const submitDuty = async (coords, accuracy) => {
      try {
        const res = await salesmanAPI.updateDutyStatus({
          onDuty: next,
          location: coords,
          accuracyMeters: accuracy,
        });
        toast.success(
          res.data?.message || (next ? 'On Duty — Live GPS Active' : 'Off Duty Marked')
        );
      } catch {
        toast.success(next ? 'GPS Tracking Active' : 'GPS Paused');
      }
    };

    try {
      const best = await acquireBestGpsFix({ targetAccuracyMeters: 25, maxWaitMs: 3500 });
      applyGpsFix(best);
      await submitDuty({ lat: best.lat, lng: best.lng }, best.accuracyMeters);
    } catch {
      await submitDuty(effectiveCoords, gpsAccuracy || 0);
    }
  };

  const activeShop = useMemo(
    () => shops.find((s) => s.shopId === selectedShopId) || shops[0] || null,
    [shops, selectedShopId]
  );

  useEffect(() => {
    if (videoRef.current?.srcObject) {
      videoRef.current.srcObject.getTracks().forEach((t) => t.stop());
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setCapturedImage(null);
    setCapturedFile(null);
    setPhotoCaption('');
    setGpsVerifyError('');
  }, [selectedShopId]);

  useEffect(() => {
    let cancelled = false;
    const loadUnlockedVisit = async () => {
      if (!activeShop?.activeVisitId) {
        setActiveVisit(null);
        setShopLedger(null);
        return;
      }
      setLedgerLoading(true);
      try {
        const res = await salesmanAPI.getVisitLedger(activeShop.activeVisitId);
        if (!cancelled) {
          setActiveVisit(res.data?.visit || null);
          setShopLedger(res.data?.shopLedger || null);
        }
      } catch {
        if (!cancelled) {
          setActiveVisit(null);
          setShopLedger(null);
        }
      } finally {
        if (!cancelled) setLedgerLoading(false);
      }
    };
    loadUnlockedVisit();
    return () => {
      cancelled = true;
    };
  }, [activeShop?.shopId, activeShop?.activeVisitId]);

  const shopsWithDistance = useMemo(() => {
    return shops.map((s) => ({
      ...s,
      distanceMeters: computeDistanceMeters(effectiveCoords, s.geofence),
    }));
  }, [shops, effectiveCoords]);

  const filteredShops = useMemo(() => {
    return shopsWithDistance.filter((s) => {
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.area || '').toLowerCase().includes(q) ||
        (s.code || '').toLowerCase().includes(q);
      const matchesTab =
        shopFilter === 'ALL'
          ? true
          : shopFilter === 'NEARBY'
          ? s.distanceMeters !== null && s.distanceMeters <= getShopRadius(s)
          : s.checkedInToday;
      return matchesSearch && matchesTab;
    });
  }, [shopsWithDistance, searchQuery, shopFilter, getShopRadius]);

  // Keep selectedShopId valid whenever filteredShops changes
  useEffect(() => {
    if (filteredShops.length > 0 && !filteredShops.some((s) => s.shopId === selectedShopId)) {
      setSelectedShopId(filteredShops[0].shopId);
    }
  }, [filteredShops, selectedShopId]);

  const distanceToActiveShop = useMemo(() => {
    if (!activeShop?.geofence) return null;
    return computeDistanceMeters(effectiveCoords, activeShop.geofence);
  }, [effectiveCoords, activeShop]);

  const activeShopRadiusMeters = getShopRadius(activeShop);
  const isWithin500m =
    distanceToActiveShop !== null && distanceToActiveShop <= activeShopRadiusMeters;

  const isCheckedIn = Boolean(activeVisit?.visitId);

  const shopCounts = useMemo(() => {
    const total = shopsWithDistance.length;
    const nearby = shopsWithDistance.filter(
      (s) => s.distanceMeters !== null && s.distanceMeters <= getShopRadius(s)
    ).length;
    const checkedIn = shopsWithDistance.filter((s) => s.checkedInToday).length;
    const collectedToday = myVisits.reduce(
      (sum, v) =>
        sum + (v.payments || []).reduce((pSum, p) => pSum + Number(p.amount || 0), 0),
      0
    );
    return { total, nearby, checkedIn, collectedToday };
  }, [shopsWithDistance, myVisits, getShopRadius]);

  const gpsSignal = useMemo(
    () => classifyGpsSignal(gpsAccuracy, hasRealGpsFix),
    [gpsAccuracy, hasRealGpsFix]
  );

  const handleReverifyLocation = async () => {
    if (!navigator.geolocation) {
      const msg = 'GPS geolocation is not supported on this browser or device.';
      setGpsVerifyError(msg);
      toast.error(msg);
      return;
    }

    setVerifyingGps(true);
    setGpsVerifyError('');

    try {
      const best = await acquireBestGpsFix({
        targetAccuracyMeters: 15,
        maxWaitMs: 6500,
      });
      applyGpsFix(best, { forceServerSync: true });
      setVerifyingGps(false);

      const dist = activeShop?.geofence
        ? computeDistanceMeters(best, activeShop.geofence)
        : null;

      if (dist !== null && dist <= activeShopRadiusMeters) {
        setGpsVerifyError('');
        toast.success(
          `Exact GPS verified (±${best.accuracyMeters}m accuracy • ${dist}m from shop)!`
        );
      } else if (dist !== null) {
        const msg = `GPS locked (±${best.accuracyMeters}m, ${best.sampleCount} sample${
          best.sampleCount > 1 ? 's' : ''
        }): ${formatDistance(dist)} from ${activeShop.name}. Move within ${activeShopRadiusMeters}m and tap Reverify GPS.`;
        setGpsVerifyError(msg);
        toast.error(msg);
      } else {
        toast.success(`High-accuracy GPS locked (±${best.accuracyMeters}m).`);
      }
    } catch (err) {
      setVerifyingGps(false);
      const reason =
        err?.code === 1
          ? 'Location permission denied. Please allow browser/device GPS access and tap Reverify GPS.'
          : err?.code === 3
            ? 'GPS satellite lock timed out. Step outdoors or enable High-Accuracy Location and tap Reverify GPS.'
            : 'Unable to fetch GPS lock. Please turn on Location Services and tap Reverify GPS.';
      setGpsVerifyError(reason);
      toast.error(reason);
    }
  };

  const handleCheckIn = async () => {
    if (!activeShop) return;
    setActionLoading(true);
    try {
      const res = await salesmanAPI.checkIn({
        shopId: activeShop.shopId,
        salesmanLocation: effectiveCoords,
        accuracyMeters: gpsAccuracy || 0,
      });
      setActiveVisit(res.data?.visit || null);
      setShopLedger(res.data?.shopLedger || null);

      const nearbyList = Array.isArray(res.data?.nearbyShopsIn500m)
        ? res.data.nearbyShopsIn500m
        : shopsWithDistance
            .filter(
              (s) =>
                s.shopId !== activeShop.shopId &&
                s.distanceMeters !== null &&
                s.distanceMeters <= getShopRadius(s)
            )
            .sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0))
            .map((s) => ({
              shopId: s.shopId,
              code: s.code,
              name: s.name,
              area: s.area,
              distanceMeters: s.distanceMeters,
              outstandingAmount: Number(s.outstandingAmount ?? 0),
            }));

      setNearby500mAlert({
        shopName: activeShop.name,
        shops: nearbyList,
      });

      toast.success(
        res.data?.message || `Checked in at ${activeShop.name}! Transactions unlocked.`
      );

      if (nearbyList.length > 0) {
        const preview = nearbyList
          .slice(0, 3)
          .map(
            (s) =>
              `${s.name} (${formatDistance(s.distanceMeters)} • ${
                Number(s.outstandingAmount || 0) > 0
                  ? `Due ${formatINR(s.outstandingAmount)}`
                  : 'Settled'
              })`
          )
          .join(', ');
        const extra = nearbyList.length > 3 ? ` (+${nearbyList.length - 3} more)` : '';
        deviceNotificationService.sendNotification(
          `${nearbyList.length} Shop${nearbyList.length > 1 ? 's' : ''} Within ${activeShopRadiusMeters}m Radius`,
          {
            body: `Near ${activeShop.name}: ${preview}${extra}`,
            url: '/salesman',
            tag: `nearby-${activeShop.shopId}`,
          }
        );
      }

      await fetchShopsAndVisits(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Check-in failed');
    } finally {
      setActionLoading(false);
    }
  };

  const startLiveCamera = async () => {
    try {
      setIsCameraActive(true);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setIsCameraActive(false);
      fileInputRef.current?.click();
    }
  };

  const captureLiveFrame = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setCapturedImage(dataUrl);
    canvas.toBlob(
      (blob) => {
        if (blob) {
          setCapturedFile(
            new File([blob], `shop_${activeShop?.shopId || 'photo'}.jpg`, {
              type: 'image/jpeg',
            })
          );
        }
      },
      'image/jpeg',
      0.9
    );
    const stream = videoRef.current.srcObject;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    setIsCameraActive(false);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCapturedFile(file);
    const reader = new FileReader();
    reader.onload = () => setCapturedImage(reader.result);
    reader.readAsDataURL(file);
  };

  const handleUploadPhoto = async () => {
    if (!activeVisit?.visitId || !capturedFile) {
      toast.error('Please capture or choose a shop photo first.');
      return;
    }
    setActionLoading(true);
    try {
      const res = await salesmanAPI.uploadShopPhoto(
        activeVisit.visitId,
        capturedFile,
        photoCaption
      );
      setActiveVisit(res.data?.visit || activeVisit);
      setCapturedImage(null);
      setCapturedFile(null);
      setPhotoCaption('');
      toast.success('Shop photo sent to Admin & notification dispatched!');
      await fetchShopsAndVisits(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to upload shop photo');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!activeVisit?.visitId) return;
    const amt = Number(paymentForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Enter a valid payment amount');
      return;
    }
    setActionLoading(true);
    try {
      const res = await salesmanAPI.recordPayment(activeVisit.visitId, {
        amount: amt,
        mode: paymentForm.mode,
        referenceId: paymentForm.referenceId,
        invoiceRef: paymentForm.invoiceRef,
        note: paymentForm.note,
      });
      setActiveVisit(res.data?.visit || activeVisit);
      if (res.data?.shopLedger) setShopLedger(res.data.shopLedger);
      setPaymentForm({
        amount: '',
        mode: 'UPI',
        referenceId: '',
        invoiceRef: '',
        note: '',
      });
      toast.success(res.data?.message || 'Payment updated & shared with Admin!');
      await fetchShopsAndVisits(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record payment');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSubmitOrderNote = async (e) => {
    e.preventDefault();
    if (!activeVisit?.visitId) return;
    const validItems = orderItems.filter((it) => it.name.trim());
    if (!orderNoteText.trim() && validItems.length === 0) {
      toast.error('Enter order notes or at least one item');
      return;
    }
    setActionLoading(true);
    try {
      const res = await salesmanAPI.submitOrderNote(activeVisit.visitId, {
        noteText: orderNoteText,
        items: validItems,
        expectedDeliveryDate,
      });
      setActiveVisit(res.data?.visit || activeVisit);
      setOrderNoteText('');
      setExpectedDeliveryDate('');
      setOrderItems([{ name: '', quantity: '', rate: '' }]);
      toast.success('Order / notes shared with Admin!');
      await fetchShopsAndVisits(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to share order notes');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCompleteVisit = async () => {
    if (!activeVisit?.visitId) return;
    setActionLoading(true);
    try {
      const res = await salesmanAPI.completeVisit(activeVisit.visitId);
      setActiveVisit(res.data?.visit || activeVisit);
      toast.success('Visit marked completed!');
      await fetchShopsAndVisits(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to complete visit');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <LoadingSpinner text="Loading Salesman Map & Shops..." />
      </div>
    );
  }

  // Reusable Map Card
  const renderMapCard = () => (
    <Card className="border-border/80 shadow-card overflow-hidden p-0">
      <CardHeader className="px-4 py-3 mb-0 border-b border-border/70 flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
          <Compass className="w-4 h-4 text-blue-500" />
          {assignedAreas.length > 0
            ? `${assignedAreas.join(', ')} Shops & ${activeShopRadiusMeters}m Geofence`
            : territoryLocation?.label
              ? `${territoryLocation.label} Shops & ${activeShopRadiusMeters}m Geofence`
              : `Shops Map & ${activeShopRadiusMeters}m Geofence`}
        </CardTitle>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            className={`px-2 py-1 rounded-full text-[10px] font-semibold border whitespace-nowrap ${gpsSignal.badgeClass}`}
          >
            {gpsSignal.label}
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border flex items-center gap-1.5 whitespace-nowrap ${
              isWithin500m
                ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-500 border-amber-500/30'
            }`}
          >
            <LocateFixed className="w-3 h-3 flex-shrink-0" />
            {distanceToActiveShop !== null ? `${formatDistance(distanceToActiveShop)} away` : 'Locating...'}
          </span>
        </div>
      </CardHeader>

      <div className="relative z-0 isolate" style={{ isolation: 'isolate', zIndex: 0 }}>
        <div
          className={`w-full relative z-0 ${
            isPhoneFrame ? 'h-64' : 'h-72 md:h-[360px]'
          }`}
        >
          {activeShop?.geofence && (
            <MapContainer
              center={[activeShop.geofence.lat, activeShop.geofence.lng]}
              zoom={14}
              zoomControl={!isPhoneFrame}
              scrollWheelZoom={false}
              style={{ height: '100%', width: '100%', zIndex: 0 }}
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <MapRecenter
                lat={activeShop.geofence.lat}
                lng={activeShop.geofence.lng}
                layoutKey={`${isPhoneFrame}-${mobileSection}`}
              />
              <CenterShopButton
                lat={activeShop.geofence.lat}
                lng={activeShop.geofence.lng}
              />

              {territoryLocation?.lat && territoryLocation?.lng && (
                <Circle
                  center={[Number(territoryLocation.lat), Number(territoryLocation.lng)]}
                  radius={(Number(territoryLocation.radiusKm) || 5) * 1000}
                  pathOptions={{
                    color: '#3b82f6',
                    fillColor: '#3b82f6',
                    fillOpacity: 0.06,
                    weight: 1.5,
                    dashArray: '6 6',
                  }}
                />
              )}

              <Circle
                center={[activeShop.geofence.lat, activeShop.geofence.lng]}
                radius={activeShopRadiusMeters}
                pathOptions={{
                  color: isWithin500m ? '#10b981' : '#f59e0b',
                  fillColor: isWithin500m ? '#10b981' : '#f59e0b',
                  fillOpacity: 0.16,
                  weight: 2,
                }}
              />

              {filteredShops
                .filter((s) => s.geofence?.lat && s.geofence?.lng)
                .map((shop) => {
                  const isSelected = shop.shopId === activeShop.shopId;
                  const due = Number(shop.outstandingAmount ?? 0);
                  const icon = isSelected
                    ? SELECTED_SHOP_ICON
                    : shop.checkedInToday
                    ? CHECKED_IN_SHOP_ICON
                    : OTHER_SHOP_ICON;
                  return (
                    <Marker
                      key={shop.shopId}
                      position={[shop.geofence.lat, shop.geofence.lng]}
                      icon={icon}
                    >
                      <Popup minWidth={195}>
                        <div className="text-xs space-y-1.5 py-0.5">
                          <div>
                            <p className="font-bold text-slate-900 leading-snug">{shop.name}</p>
                            {shop.area && (
                              <p className="text-[11px] text-slate-500">{shop.area}</p>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                            <span className="text-[11px] text-slate-500">Outstanding</span>
                            <span
                              className={`font-bold tabular-nums ${
                                due > 0 ? 'text-rose-600' : 'text-emerald-600'
                              }`}
                            >
                              {due > 0 ? formatINR(due) : 'Settled'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Distance: {formatDistance(shop.distanceMeters)}
                          </p>
                          <button
                            type="button"
                            onClick={() => setSelectedShopId(shop.shopId)}
                            className={`w-full mt-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition ${
                              isSelected
                                ? 'bg-emerald-600 text-white'
                                : 'bg-blue-600 hover:bg-blue-700 text-white'
                            }`}
                          >
                            {isSelected ? 'Selected ✓' : 'Select Shop'}
                          </button>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}

              {hasRealGpsFix && gpsAccuracy > 0 && gpsAccuracy <= 2000 && (
                <Circle
                  center={[effectiveCoords.lat, effectiveCoords.lng]}
                  radius={gpsAccuracy}
                  pathOptions={{
                    color: '#2563eb',
                    fillColor: '#2563eb',
                    fillOpacity: 0.1,
                    weight: 1,
                    dashArray: '4 4',
                  }}
                />
              )}

              <Marker position={[effectiveCoords.lat, effectiveCoords.lng]} icon={AGENT_ICON}>
                <Popup>
                  <div className="text-xs space-y-1">
                    <p className="font-bold">Your Location ({user?.name})</p>
                    <p className="text-slate-600">{gpsSignal.label}</p>
                    <p className="text-[10px] font-mono text-slate-500">
                      {Number(effectiveCoords.lat).toFixed(6)}, {Number(effectiveCoords.lng).toFixed(6)}
                    </p>
                  </div>
                </Popup>
              </Marker>
            </MapContainer>
          )}
        </div>
      </div>
    </Card>
  );

  // Reusable Selected Shop + Check-In Card
  const renderShopCheckInCard = () => (
    <Card className="border-border/80 shadow-card overflow-hidden">
      <CardHeader className="px-4 py-3.5 border-b border-border/70">
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded bg-muted border border-border">
                {activeShop.code}
              </span>
              <span className="text-xs text-muted-foreground">{activeShop.area}</span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-500 border border-rose-500/20">
                Due: {formatINR(activeShop.outstandingAmount ?? 0)}
              </span>
            </div>
            <CardTitle className="text-base sm:text-lg font-heading font-bold mt-1.5 leading-snug break-words">
              {activeShop.name}
            </CardTitle>
          </div>
          {isCheckedIn ? (
            <Badge variant="success" className="flex items-center gap-1 whitespace-nowrap flex-shrink-0">
              <Unlock className="w-3 h-3" /> Unlocked
            </Badge>
          ) : (
            <Badge variant="warning" className="flex items-center gap-1 whitespace-nowrap flex-shrink-0">
              <Lock className="w-3 h-3" /> Check-In Req.
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-4 space-y-3.5">
        <p className="text-xs text-muted-foreground flex items-start gap-2 leading-relaxed">
          <MapPin className="w-4 h-4 text-emerald-500 flex-shrink-0 mt-0.5" />
          <span>{activeShop.address}</span>
        </p>

        <div className="grid grid-cols-2 gap-2.5">
          <a
            href={`tel:${activeShop.phone || ''}`}
            className="flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-muted/50 hover:bg-muted border border-border text-xs font-semibold transition"
          >
            <Phone className="w-3.5 h-3.5 text-emerald-500" />
            Call Shop
          </a>
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${activeShop.geofence?.lat},${activeShop.geofence?.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-muted/50 hover:bg-muted border border-border text-xs font-semibold transition"
          >
            <ExternalLink className="w-3.5 h-3.5 text-blue-500" />
            Navigate
          </a>
        </div>

        {!isCheckedIn ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-3">
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
              <div className="text-xs">
                <p className="font-semibold text-foreground">Shop Transactions Locked</p>
                <p className="text-muted-foreground mt-0.5 leading-relaxed">
                  Reach within <strong>500m</strong> of {activeShop.name} and check in to notify
                  Admin and unlock full outstanding, invoices, payment &amp; order options.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs bg-background/80 px-3 py-2 rounded-lg border border-border">
              <span className="text-muted-foreground">Current Distance</span>
              <span
                className={`font-bold ${
                  isWithin500m ? 'text-emerald-500' : 'text-amber-500'
                }`}
              >
                {distanceToActiveShop !== null
                  ? `${formatDistance(distanceToActiveShop)} ${
                      isWithin500m ? '(Inside 500m ✓)' : '(Outside 500m)'
                    }`
                  : 'Locating...'}
              </span>
            </div>

            {!gpsVerifyError && gpsSignal.hint && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-500 font-medium">
                {gpsSignal.hint}
              </div>
            )}

            {gpsVerifyError && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-500 font-medium">
                {gpsVerifyError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                onClick={handleCheckIn}
                disabled={!isWithin500m || actionLoading}
                className="text-xs h-9 whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                {actionLoading ? 'Checking In...' : 'Check In'}
              </Button>

              {!isWithin500m && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleReverifyLocation}
                  disabled={verifyingGps}
                  className="text-xs h-9 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 mr-1.5 shrink-0 ${verifyingGps ? 'animate-spin' : ''}`}
                  />
                  {verifyingGps ? 'Locking GPS...' : 'Reverify GPS'}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="text-xs font-bold text-emerald-500 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                Checked In ({Math.round(activeVisit.checkIn?.distanceMeters || 0)}m)
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                <span className="font-mono">{activeVisit.visitId}</span> •{' '}
                {activeVisit.checkIn?.checkedInAt
                  ? new Date(activeVisit.checkIn.checkedInAt).toLocaleTimeString()
                  : 'Active'}
              </p>
            </div>
            {activeVisit.status !== 'COMPLETED' ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleCompleteVisit}
                disabled={actionLoading}
                className="text-xs h-8 whitespace-nowrap flex-shrink-0 border-emerald-500/30 hover:bg-emerald-500/15"
              >
                <Check className="w-3.5 h-3.5 mr-1" />
                Finish Visit
              </Button>
            ) : (
              <Badge variant="success" className="whitespace-nowrap">
                Completed
              </Badge>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );

  // Reusable Unlocked Ledger Card
  const renderLedgerCard = () => {
    if (!isCheckedIn) {
      return (
        <Card className="border-border/80">
          <CardContent className="p-8 text-center space-y-2">
            <Lock className="w-7 h-7 text-amber-500 mx-auto" />
            <p className="text-sm font-semibold">Transactions Locked</p>
            <p className="text-xs text-muted-foreground">
              Check in within 500m of {activeShop.name} to view outstanding balance, pending
              invoices, and ledger vouchers.
            </p>
          </CardContent>
        </Card>
      );
    }

    return (
      <Card className="border-border/80 shadow-card overflow-hidden">
        <CardHeader className="px-4 py-3 border-b border-border/70 flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
            <Receipt className="w-4 h-4 text-emerald-500" />
            Transactions &amp; Outstanding
          </CardTitle>
          <Badge variant="success" className="text-[10px] whitespace-nowrap">
            Live Unlocked
          </Badge>
        </CardHeader>

        <CardContent className="p-4 space-y-4">
          {ledgerLoading || !shopLedger ? (
            <LoadingSpinner text="Loading shop transactions..." />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20">
                  <p className="text-[11px] text-muted-foreground">Live Outstanding</p>
                  <p className="text-lg font-bold text-rose-500 mt-0.5">
                    {formatINR(shopLedger.stats.outstandingAmount)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                  <p className="text-[11px] text-muted-foreground">Overdue Amount</p>
                  <p className="text-lg font-bold text-amber-500 mt-0.5">
                    {formatINR(shopLedger.stats.overdueAmount)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                  <p className="text-[11px] text-muted-foreground">Collected</p>
                  <p className="text-base font-bold text-emerald-500 mt-0.5">
                    {formatINR(shopLedger.stats.totalCollectedBySalesmen)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20">
                  <p className="text-[11px] text-muted-foreground">Available Credit</p>
                  <p className="text-base font-bold text-blue-500 mt-0.5">
                    {formatINR(shopLedger.stats.availableCredit)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-border/70">
                {[
                  { id: 'invoices', label: `Bills (${shopLedger.invoices.length})` },
                  { id: 'transactions', label: `Ledger (${shopLedger.transactions.length})` },
                  { id: 'payments', label: `Payments (${shopLedger.recordedPayments.length})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setLedgerTab(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                      ledgerTab === t.id
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                {ledgerTab === 'invoices' &&
                  (shopLedger.invoices.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">
                      No pending bills found.
                    </p>
                  ) : (
                    shopLedger.invoices.map((inv, idx) => (
                      <div
                        key={`${inv.ref}-${idx}`}
                        className="p-2.5 rounded-lg border border-border bg-muted/20 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-mono font-semibold truncate">{inv.ref}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {inv.date} • Due: {inv.dueOn}
                          </p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="font-bold">{formatINR(inv.pending)}</p>
                          {inv.overdueDays > 0 && (
                            <span className="text-[10px] text-rose-500 font-semibold">
                              {inv.overdueDays}d overdue
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  ))}

                {ledgerTab === 'transactions' &&
                  shopLedger.transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="p-2.5 rounded-lg border border-border bg-muted/20 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <Badge
                            variant={tx.type === 'Receipt' ? 'success' : 'warning'}
                            className="text-[9px]"
                          >
                            {tx.type}
                          </Badge>
                          <span className="font-mono font-semibold truncate">{tx.number}</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                          {tx.date} • {tx.narration}
                        </p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p
                          className={`font-bold ${
                            tx.type === 'Receipt' ? 'text-emerald-500' : 'text-foreground'
                          }`}
                        >
                          {tx.type === 'Receipt' ? '-' : '+'}
                          {formatINR(tx.amount)}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          Bal: {formatINR(tx.balance)}
                        </p>
                      </div>
                    </div>
                  ))}

                {ledgerTab === 'payments' &&
                  (shopLedger.recordedPayments.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-4 text-center">
                      No payments recorded via salesman yet.
                    </p>
                  ) : (
                    shopLedger.recordedPayments.map((p) => (
                      <div
                        key={p.paymentId}
                        className="p-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">
                            {p.mode} • {p.salesmanName}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {new Date(p.recordedAt).toLocaleString()}
                            {p.referenceId ? ` • Ref: ${p.referenceId}` : ''}
                          </p>
                        </div>
                        <span className="font-bold text-emerald-500 flex-shrink-0">
                          {formatINR(p.amount)}
                        </span>
                      </div>
                    ))
                  ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    );
  };

  // Reusable Post-Check-In Actions Card
  const renderActionsCard = () => (
    <Card className="border-border/80 shadow-card overflow-hidden">
      <CardHeader className="px-4 py-3 border-b border-border/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2 truncate">
            <ClipboardList className="w-4 h-4 text-blue-500 flex-shrink-0" />
            <span className="truncate">Visit Actions — {activeShop.name}</span>
          </CardTitle>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {[
            { id: 'photo', label: 'Photo', icon: Camera },
            { id: 'payment', label: 'Payment', icon: IndianRupee },
            { id: 'order', label: 'Order / Notes', icon: FileText },
            { id: 'thread', label: 'Conversation', icon: MessageSquare },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = actionTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActionTab(tab.id)}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-muted/50 border border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent className="p-4">
        {actionTab === 'thread' ? (
          <DealerThreadPanel
            dealerId={activeShop?.dealerId}
            dealerName={activeShop?.name}
            visitId={activeVisit?.visitId || ''}
          />
        ) : !isCheckedIn ? (
          <div className="py-8 text-center space-y-2">
            <AlertTriangle className="w-8 h-8 text-amber-500 mx-auto" />
            <p className="text-sm font-semibold">Check in at {activeShop.name} first</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Reach within 500m and click <strong>Check In at Shop</strong> to send shop photos,
              record payments, and share order notes with Admin.
            </p>
          </div>
        ) : (
          <>
            {actionTab === 'photo' && (
              <div className="space-y-4">
                {isCameraActive && (
                  <div className="space-y-2">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      className="w-full max-h-64 rounded-xl bg-black object-cover"
                    />
                    <div className="flex gap-2">
                      <Button type="button" onClick={captureLiveFrame} className="flex-1 text-xs">
                        <Camera className="w-4 h-4 mr-1.5" />
                        Capture Photo
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          const s = videoRef.current?.srcObject;
                          if (s) s.getTracks().forEach((t) => t.stop());
                          setIsCameraActive(false);
                        }}
                        className="text-xs"
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {capturedImage && (
                  <div className="space-y-3">
                    <div className="relative rounded-xl overflow-hidden border border-border">
                      <img
                        src={capturedImage}
                        alt="Captured shop preview"
                        className="w-full max-h-64 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setCapturedImage(null);
                          setCapturedFile(null);
                        }}
                        className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={photoCaption}
                      onChange={(e) => setPhotoCaption(e.target.value)}
                      placeholder="Optional photo note (e.g., Shop open, stock display)"
                      className="w-full h-10 px-3 text-xs rounded-lg border border-input bg-background"
                    />
                    <Button
                      type="button"
                      onClick={handleUploadPhoto}
                      disabled={actionLoading}
                      className="w-full text-xs h-10"
                    >
                      <Send className="w-4 h-4 mr-1.5" />
                      {actionLoading ? 'Sending Photo...' : 'Send Shop Photo to Admin'}
                    </Button>
                  </div>
                )}

                {!isCameraActive && !capturedImage && (
                  <div className={`grid gap-3 ${isPhoneFrame ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}>
                    <Button
                      type="button"
                      onClick={startLiveCamera}
                      variant="outline"
                      className="h-20 flex-col gap-1.5 text-xs"
                    >
                      <Camera className="w-5 h-5 text-blue-500" />
                      Live Camera
                    </Button>
                    <Button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      variant="outline"
                      className="h-20 flex-col gap-1.5 text-xs"
                    >
                      <Upload className="w-5 h-5 text-emerald-500" />
                      Upload Photo
                    </Button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </div>
                )}

                {(activeVisit.photos || []).length > 0 && (
                  <div className="pt-3 border-t border-border space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Sent Shop Photos ({activeVisit.photos.length})
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {activeVisit.photos.map((ph) => (
                        <div
                          key={ph.proofId}
                          className="rounded-lg border border-border overflow-hidden bg-muted/20"
                        >
                          <AuthImage
                            src={resolveApiAssetUrl(ph.imageUrl)}
                            alt="Shop proof"
                            className="w-full h-24 object-cover"
                          />
                          <div className="p-1.5 text-[10px] text-muted-foreground truncate">
                            {ph.caption || new Date(ph.uploadedAt).toLocaleTimeString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {actionTab === 'payment' && (
              <form onSubmit={handleRecordPayment} className="space-y-3.5">
                <div className={`grid gap-3 ${isPhoneFrame ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                  <div>
                    <label className="block text-xs font-medium mb-1">Amount Received (₹) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      required
                      value={paymentForm.amount}
                      onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                      placeholder="e.g. 5000"
                      className="w-full h-10 px-3 text-xs rounded-lg border border-input bg-background"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Payment Mode *</label>
                    <div className="relative">
                      <select
                        value={paymentForm.mode}
                        onChange={(e) => setPaymentForm({ ...paymentForm, mode: e.target.value })}
                        className="w-full h-10 pl-3 pr-8 text-xs rounded-lg border border-input bg-background appearance-none"
                      >
                        <option value="UPI">UPI</option>
                        <option value="CASH">Cash</option>
                        <option value="BANK_TRANSFER">Bank Transfer (NEFT/IMPS)</option>
                        <option value="CHEQUE">Cheque</option>
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                <div className={`grid gap-3 ${isPhoneFrame ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                  <div>
                    <label className="block text-xs font-medium mb-1">UTR / Cheque / Receipt No.</label>
                    <input
                      type="text"
                      value={paymentForm.referenceId}
                      onChange={(e) =>
                        setPaymentForm({ ...paymentForm, referenceId: e.target.value })
                      }
                      placeholder="Optional reference ID"
                      className="w-full h-10 px-3 text-xs rounded-lg border border-input bg-background"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Against Invoice (Optional)</label>
                    <div className="relative">
                      <select
                        value={paymentForm.invoiceRef}
                        onChange={(e) =>
                          setPaymentForm({ ...paymentForm, invoiceRef: e.target.value })
                        }
                        className="w-full h-10 pl-3 pr-8 text-xs rounded-lg border border-input bg-background appearance-none"
                      >
                        <option value="">On Account / General</option>
                        {(shopLedger?.invoices || []).map((inv, idx) => (
                          <option key={`${inv.ref}-${idx}`} value={inv.ref}>
                            {inv.ref} ({formatINR(inv.pending)})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Payment Note</label>
                  <input
                    type="text"
                    value={paymentForm.note}
                    onChange={(e) => setPaymentForm({ ...paymentForm, note: e.target.value })}
                    placeholder="e.g. Partial payment collected from owner"
                    className="w-full h-10 px-3 text-xs rounded-lg border border-input bg-background"
                  />
                </div>

                <Button type="submit" disabled={actionLoading} className="w-full text-xs h-10">
                  <IndianRupee className="w-4 h-4 mr-1.5" />
                  {actionLoading ? 'Updating Payment...' : 'Record Payment & Notify Admin'}
                </Button>

                {(activeVisit.payments || []).length > 0 && (
                  <div className="pt-3 border-t border-border space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Payments Recorded in This Visit
                    </p>
                    {activeVisit.payments.map((p) => (
                      <div
                        key={p.paymentId}
                        className="p-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 flex items-center justify-between text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold">{p.mode}</span>
                          {p.referenceId && (
                            <span className="text-muted-foreground ml-2">Ref: {p.referenceId}</span>
                          )}
                          {p.note && <p className="text-[11px] text-muted-foreground">{p.note}</p>}
                        </div>
                        <span className="font-bold text-emerald-500 flex-shrink-0">
                          {formatINR(p.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </form>
            )}

            {actionTab === 'order' && (
              <form onSubmit={handleSubmitOrderNote} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Order Details / Notes for Admin *
                  </label>
                  <textarea
                    rows={3}
                    value={orderNoteText}
                    onChange={(e) => setOrderNoteText(e.target.value)}
                    placeholder="Write customer order details, quantity, pricing discussion, delivery date..."
                    className="w-full p-3 text-xs rounded-lg border border-input bg-background"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium">Order Items (Optional)</span>
                    <button
                      type="button"
                      onClick={() =>
                        setOrderItems([...orderItems, { name: '', quantity: '', rate: '' }])
                      }
                      className="inline-flex items-center gap-1 text-xs text-blue-500 font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Item
                    </button>
                  </div>
                  {orderItems.map((item, idx) => (
                    <div
                      key={idx}
                      className={`grid gap-2 items-center ${
                        isPhoneFrame ? 'grid-cols-2 p-2.5 rounded-lg border border-border bg-muted/20' : 'grid-cols-12'
                      }`}
                    >
                      <input
                        type="text"
                        placeholder="Product / Item name"
                        value={item.name}
                        onChange={(e) => {
                          const copy = [...orderItems];
                          copy[idx].name = e.target.value;
                          setOrderItems(copy);
                        }}
                        className={`${
                          isPhoneFrame ? 'col-span-2' : 'col-span-6'
                        } h-9 px-2.5 text-xs rounded-lg border border-input bg-background`}
                      />
                      <input
                        type="text"
                        placeholder="Qty (e.g. 10)"
                        value={item.quantity}
                        onChange={(e) => {
                          const copy = [...orderItems];
                          copy[idx].quantity = e.target.value;
                          setOrderItems(copy);
                        }}
                        className={`${
                          isPhoneFrame ? 'col-span-1' : 'col-span-3'
                        } h-9 px-2.5 text-xs rounded-lg border border-input bg-background`}
                      />
                      <input
                        type="number"
                        placeholder="Rate ₹"
                        value={item.rate}
                        onChange={(e) => {
                          const copy = [...orderItems];
                          copy[idx].rate = e.target.value;
                          setOrderItems(copy);
                        }}
                        className={`${
                          isPhoneFrame ? 'col-span-1' : 'col-span-2'
                        } h-9 px-2.5 text-xs rounded-lg border border-input bg-background`}
                      />
                      {orderItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setOrderItems(orderItems.filter((_, i) => i !== idx))}
                          className={`${
                            isPhoneFrame ? 'col-span-2 justify-end' : 'col-span-1 justify-center'
                          } text-rose-500 flex items-center text-xs`}
                        >
                          <Trash2 className="w-3.5 h-3.5 mr-1" />
                          {isPhoneFrame && <span>Remove</span>}
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">
                    Expected Delivery Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={expectedDeliveryDate}
                    onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                    className={`h-10 px-3 text-xs rounded-lg border border-input bg-background ${
                      isPhoneFrame ? 'w-full' : 'w-full sm:w-56'
                    }`}
                  />
                </div>

                <Button type="submit" disabled={actionLoading} className="w-full text-xs h-10">
                  <Send className="w-4 h-4 mr-1.5" />
                  {actionLoading ? 'Sharing Order...' : 'Share Order Notes with Admin'}
                </Button>

                {(activeVisit.orderNotes || []).length > 0 && (
                  <div className="pt-3 border-t border-border space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Shared Order Notes ({activeVisit.orderNotes.length})
                    </p>
                    {activeVisit.orderNotes.map((n) => (
                      <div
                        key={n.orderNoteId}
                        className="p-2.5 rounded-lg border border-border bg-muted/20 space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] text-muted-foreground">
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
                            className="text-[10px]"
                          >
                            {n.status}
                          </Badge>
                        </div>
                        <p className="text-foreground">{n.noteText}</p>
                        {(n.items || []).length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {n.items.map((it, i) => (
                              <span
                                key={i}
                                className="px-2 py-0.5 rounded bg-background border border-border text-[10px]"
                              >
                                {it.name} × {it.quantity}
                                {it.rate ? ` @ ₹${it.rate}` : ''}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </form>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div
      className={
        isPhoneFrame
          ? 'min-h-screen bg-[#070b14] py-5 px-3 flex justify-center items-start'
          : 'min-h-screen bg-background text-foreground'
      }
    >
      <div
        className={
          isPhoneFrame
            ? 'w-full max-w-[420px] rounded-[2.2rem] border-4 border-slate-800 bg-background shadow-2xl overflow-hidden flex flex-col'
            : 'max-w-[1440px] mx-auto p-3 sm:p-6 space-y-5'
        }
      >
        {/* 1. Compact & Responsive Header */}
        <header
          className={
            isPhoneFrame
              ? 'px-3.5 py-3 bg-card border-b border-border flex items-center justify-between gap-2'
              : 'bg-card border border-border/80 rounded-2xl px-4 py-3.5 shadow-card flex items-center justify-between gap-3'
          }
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500 flex-shrink-0">
              <Store className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-lg font-heading font-bold truncate">
                  Salesman Portal
                </h1>
                {!isPhoneFrame && (
                  <Badge variant="success" className="text-[10px] whitespace-nowrap">
                    {activeShopRadiusMeters}m Geofence ({activeShop?.geofence?.appliedLevel || 'DEFAULT'} v{activeShop?.geofence?.configVersion || 1})
                  </Badge>
                )}
                {(assignedAreas.length > 0 || territoryLocation?.label) && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-500 border border-blue-500/25 whitespace-nowrap">
                    <MapPin className="w-3 h-3 shrink-0" />
                    {assignedAreas.length > 0
                      ? assignedAreas.slice(0, 2).join(', ') +
                        (assignedAreas.length > 2 ? ` +${assignedAreas.length - 2}` : '')
                      : territoryLocation.label}
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-muted-foreground truncate">
                {user?.name || 'Salesman'}
                {!isPhoneFrame && user?.email ? ` (${user.email})` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              type="button"
              onClick={handleToggleDuty}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition ${
                onDuty
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-500'
                  : 'bg-rose-500/15 border-rose-500/30 text-rose-500'
              }`}
              title={onDuty ? 'On Duty (Click to mark Off Duty)' : 'Off Duty (Click to go On Duty)'}
            >
              <Power className="w-3.5 h-3.5 flex-shrink-0" />
              {!isPhoneFrame && <span>{onDuty ? 'On Duty' : 'Off Duty'}</span>}
            </button>

            <button
              type="button"
              onClick={() => fetchShopsAndVisits()}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-muted/60 hover:bg-muted border border-border transition"
              title="Refresh Shops"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setIsPhoneFrame(!isPhoneFrame)}
              className={`hidden md:inline-flex items-center justify-center w-8 h-8 rounded-lg border transition ${
                isPhoneFrame
                  ? 'bg-blue-600 text-white border-blue-500'
                  : 'bg-muted/60 hover:bg-muted border-border text-muted-foreground hover:text-foreground'
              }`}
              title={isPhoneFrame ? 'Switch to Desktop View' : 'Preview Mobile Frame'}
            >
              {isPhoneFrame ? (
                <Monitor className="w-3.5 h-3.5" />
              ) : (
                <Smartphone className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-500 transition"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* Live My Day Report Bar (Desktop & Mobile/Phone Frame) */}
        {dailyReport && (
          <div
            className={`bg-card border border-border/80 rounded-2xl shadow-card ${
              isPhoneFrame
                ? 'p-3 space-y-2'
                : 'p-3.5 flex flex-wrap items-center justify-between gap-3'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge variant="info" className="text-[10px]">Live My Day Report</Badge>
                <span className="text-[11px] font-mono text-muted-foreground">{dailyReport.dateKey}</span>
              </div>
              {isPhoneFrame && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" title="Live sync" />
              )}
            </div>
            <div
              className={
                isPhoneFrame
                  ? 'grid grid-cols-2 gap-1.5 text-[11px]'
                  : 'flex flex-wrap items-center gap-4 text-xs'
              }
            >
              <div className={isPhoneFrame ? 'px-2 py-1.5 rounded-lg bg-muted/30 border border-border/50' : ''}>
                Visits: <strong>{dailyReport.visitsCount}</strong>
              </div>
              <div className={isPhoneFrame ? 'px-2 py-1.5 rounded-lg bg-muted/30 border border-border/50' : ''}>
                Valid Check-Ins: <strong>{dailyReport.validCheckIns}</strong>
              </div>
              <div className={isPhoneFrame ? 'px-2 py-1.5 rounded-lg bg-muted/30 border border-border/50' : ''}>
                Payments: <strong className="text-emerald-500">{formatINR(dailyReport.paymentsTotal)}</strong>{' '}
                <span className="text-muted-foreground">({dailyReport.paymentsCollectedCount})</span>
              </div>
              <div className={isPhoneFrame ? 'px-2 py-1.5 rounded-lg bg-muted/30 border border-border/50' : ''}>
                Orders: <strong className="text-blue-500">{dailyReport.ordersCount}</strong>{' '}
                <span className="text-muted-foreground">({formatINR(dailyReport.ordersValue)})</span>
              </div>
            </div>
          </div>
        )}

        {!isPhoneFrame && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[
              {
                id: 'ALL',
                label: 'Total PDF Shops',
                value: shopCounts.total,
                sub: 'Choose any shop on map',
                icon: Store,
                tone: 'bg-blue-500/15 border-blue-500/25 text-blue-500',
              },
              {
                id: 'NEARBY',
                label: `Within ${defaultRadiusMeters}m`,
                value: shopCounts.nearby,
                sub: 'Ready for check-in',
                icon: Navigation,
                tone: 'bg-sky-500/15 border-sky-500/25 text-sky-500',
              },
              {
                id: 'CHECKED_IN',
                label: 'Checked In Today',
                value: shopCounts.checkedIn,
                sub: 'Ledger unlocked shops',
                icon: CheckCircle2,
                tone: 'bg-emerald-500/15 border-emerald-500/25 text-emerald-500',
              },
              {
                id: 'PAYMENTS',
                label: 'My Collections',
                value: formatINR(shopCounts.collectedToday),
                sub: 'Recorded across visits',
                icon: IndianRupee,
                tone: 'bg-amber-500/15 border-amber-500/25 text-amber-500',
              },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <button
                  key={kpi.id}
                  type="button"
                  onClick={() => {
                    if (kpi.id !== 'PAYMENTS') setShopFilter(kpi.id);
                  }}
                  className={`p-4 sm:p-5 rounded-xl border text-left transition ${
                    shopFilter === kpi.id
                      ? 'bg-blue-500/5 border-blue-500/40 shadow-sm'
                      : 'bg-card border-border/80 hover:border-blue-500/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      {kpi.label}
                    </span>
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0 ${kpi.tone}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                  <p className="text-2xl sm:text-3xl font-bold font-heading mt-1.5">
                    {kpi.value}
                  </p>
                  <span className="text-xs text-muted-foreground">{kpi.sub}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 3. Search on Top -> Filter Pills Below -> Shop Cards Strip with Outstanding Price */}
        <div
          className={
            isPhoneFrame
              ? 'px-3.5 py-3 bg-muted/20 border-b border-border space-y-2.5'
              : 'bg-card border border-border/80 rounded-2xl p-4 shadow-card space-y-3'
          }
        >
          {/* Row 1: Full-width Search Bar */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search shop name, code, or area..."
                className="w-full h-10 pl-9 pr-9 text-xs sm:text-sm rounded-xl border border-input bg-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {!isPhoneFrame && filteredShops.length > 0 && (
              <div className="hidden sm:flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => shopStripRef.current?.scrollBy({ left: -260, behavior: 'smooth' })}
                  className="h-10 w-9 rounded-xl border border-border bg-background hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition"
                  aria-label="Scroll shops left"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => shopStripRef.current?.scrollBy({ left: 260, behavior: 'smooth' })}
                  className="h-10 w-9 rounded-xl border border-border bg-background hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition"
                  aria-label="Scroll shops right"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Row 2: Clean Filter Pills Below Search */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'ALL', label: `All (${shopCounts.total})` },
                { id: 'NEARBY', label: `Within ${defaultRadiusMeters}m (${shopCounts.nearby})` },
                { id: 'CHECKED_IN', label: `Checked In (${shopCounts.checkedIn})` },
              ].map((tab) => {
                const active = shopFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setShopFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                      active
                        ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                        : 'bg-background/80 border-border text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {filteredShops.length > 0 && (
              <span className="text-[11px] text-muted-foreground font-medium">
                {filteredShops.length} shop{filteredShops.length === 1 ? '' : 's'}
              </span>
            )}
          </div>

          {/* Row 3: Sleek Scrollbar-Free Shop Pills with Outstanding Value */}
          <div
            ref={shopStripRef}
            className="flex items-stretch gap-2.5 overflow-x-auto scrollbar-none snap-x snap-mandatory py-0.5"
          >
            {filteredShops.length === 0 ? (
              <div className="w-full py-4 text-center rounded-xl border border-dashed border-border bg-background/40">
                <p className="text-xs font-medium text-muted-foreground">
                  {shops.length === 0
                    ? 'No dealer shops loaded yet for this company.'
                    : 'No shops match your search or geofence filter.'}
                </p>
              </div>
            ) : (
              filteredShops.map((s) => {
                const isSelected = activeShop?.shopId === s.shopId;
                const near =
                  s.distanceMeters !== null && s.distanceMeters <= getShopRadius(s);
                const due = Number(s.outstandingAmount ?? 0);

                return (
                  <button
                    key={s.shopId}
                    type="button"
                    onClick={() => setSelectedShopId(s.shopId)}
                    className={`flex-shrink-0 snap-start w-[215px] px-3.5 py-2.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
                      isSelected
                        ? 'bg-blue-500/10 border-blue-500 ring-1 ring-blue-500/40 shadow-sm'
                        : 'bg-background border-border/90 hover:border-blue-500/40 hover:bg-muted/30'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-mono text-[10px] text-muted-foreground truncate">
                          {s.code}
                        </span>
                        {s.checkedInToday ? (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 whitespace-nowrap">
                            Checked In ✓
                          </span>
                        ) : (
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap ${
                              near
                                ? 'bg-blue-500/15 text-blue-500'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {formatDistance(s.distanceMeters)}
                          </span>
                        )}
                      </div>

                      <p className="text-xs font-heading font-bold text-foreground mt-1.5 truncate">
                        {s.name}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {s.area}
                      </p>
                    </div>

                    <div className="pt-1.5 border-t border-border/60 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-muted-foreground font-medium">
                        Outstanding
                      </span>
                      <span
                        className={`text-xs font-bold tabular-nums ${
                          due > 0 ? 'text-rose-500' : 'text-emerald-500'
                        }`}
                      >
                        {due > 0 ? formatINR(due) : 'Settled'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Nearby 500m Shops Notification Banner (Triggered on Check-In) */}
        {nearby500mAlert && (
          <div className={isPhoneFrame ? 'px-3.5 pt-3' : ''}>
            <div className="bg-card border border-blue-500/35 rounded-2xl p-3.5 sm:p-4 shadow-card space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-blue-500/15 border border-blue-500/25 text-blue-500 flex items-center justify-center flex-shrink-0">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-heading font-bold text-foreground">
                      {nearby500mAlert.shops.length > 0
                        ? `${nearby500mAlert.shops.length} Nearby Shop${nearby500mAlert.shops.length > 1 ? 's' : ''} Within ${activeShopRadiusMeters}m Radius`
                        : `${activeShopRadiusMeters}m Radius Nearby Shops Check`}
                    </h3>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {nearby500mAlert.shops.length > 0
                        ? `Other assigned shops & outstandings near ${nearby500mAlert.shopName}:`
                        : `No other assigned dealer shops found within ${activeShopRadiusMeters}m of ${nearby500mAlert.shopName}.`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setNearby500mAlert(null)}
                  className="w-7 h-7 rounded-lg hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition flex-shrink-0"
                  aria-label="Dismiss nearby shops notification"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {nearby500mAlert.shops.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-0.5">
                  {nearby500mAlert.shops.map((ns) => {
                    const nsDue = Number(ns.outstandingAmount ?? 0);
                    return (
                      <div
                        key={ns.shopId}
                        className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border border-border/80 bg-background/70"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground truncate">{ns.name}</p>
                          <div className="flex items-center gap-2 text-[11px] mt-0.5">
                            <span className="text-blue-500 font-medium">
                              {formatDistance(ns.distanceMeters)}
                            </span>
                            <span className="text-muted-foreground">•</span>
                            <span
                              className={`font-bold tabular-nums ${
                                nsDue > 0 ? 'text-rose-500' : 'text-emerald-500'
                              }`}
                            >
                              {nsDue > 0 ? `Due ${formatINR(nsDue)}` : 'Settled'}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedShopId(ns.shopId);
                            if (isPhoneFrame) setMobileSection('overview');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold whitespace-nowrap flex-shrink-0 transition"
                        >
                          Select
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 4. Responsive Workspace */}
        {activeShop &&
          (isPhoneFrame ? (
            <div className="p-3.5 space-y-3.5">
              {/* Mobile Quick Navigation Bar */}
              <div className="grid grid-cols-3 gap-1.5 bg-muted/40 p-1 rounded-xl border border-border">
                {[
                  { id: 'overview', label: 'Map & Check-In' },
                  { id: 'ledger', label: 'Bills & Ledger' },
                  { id: 'actions', label: 'Photo / Pay / Order' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMobileSection(m.id)}
                    className={`py-2 px-2 rounded-lg text-[11px] font-semibold transition truncate ${
                      mobileSection === m.id
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {mobileSection === 'overview' && (
                <div className="space-y-3.5">
                  {renderMapCard()}
                  {renderShopCheckInCard()}
                </div>
              )}

              {mobileSection === 'ledger' && renderLedgerCard()}
              {mobileSection === 'actions' && renderActionsCard()}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT COLUMN */}
              <div className="lg:col-span-5 space-y-5">
                {renderShopCheckInCard()}
                {renderLedgerCard()}
              </div>

              {/* RIGHT COLUMN */}
              <div className="lg:col-span-7 space-y-5">
                {renderMapCard()}
                {renderActionsCard()}
              </div>
            </div>
          ))}

        {!activeShop && (
          <Card className="border-border/80">
            <CardContent className="py-14 px-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center mx-auto">
                <MapPin className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-foreground">
                  {assignedAreas.length > 0
                    ? `No shops found in ${assignedAreas.join(', ')}`
                    : 'No shops available in this company'}
                </h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                  {assignedAreas.length > 0
                    ? 'Ask your Administrator to verify your assigned area or upload a Tally Receivables PDF containing shops in this zone.'
                    : 'Ask your Administrator to upload a Tally Receivables PDF under Tally Receivables first.'}
                </p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
};

export default SalesmanPortal;
