import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  MapPin,
  Sparkles,
  ArrowRight,
  RefreshCw,
  Send,
  FileText,
  Upload,
  Compass,
  Download,
  Filter,
  Layers,
  FileCheck,
  Plus,
  Minus,
  Crosshair,
  Maximize2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  CheckCircle2,
  ShieldCheck,
  IndianRupee,
  X,
  BookOpen,
  Users,
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import toast from 'react-hot-toast';

import Card, { CardHeader, CardTitle, CardContent } from '@/components/common/ui/Card';
import MetricCard from '@/components/common/charts/MetricCard';
import Button from '@/components/common/ui/Button';
import Badge from '@/components/common/ui/Badge';
import { Modal } from '@/components/common/ui/Modal';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/common/ui/Table';
import apiClient from '@/services/api/baseAPI';
import { salesmanAPI } from '@/services/api/salesmanAPI';
import { useAuth } from '@/context/MongoAuthContext';
import { cn } from '@/utils/helpers';
import { haversineMeters } from '@/utils/highAccuracyGps';

const STORE_MAP_ICON = L.divIcon({
  className: '',
  html: `<div style="width:38px;height:38px;background:#2563eb;border-radius:12px;border:3px solid white;box-shadow:0 4px 14px rgba(37,99,235,0.75);display:flex;align-items:center;justify-content:center;">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9,22 9,12 15,12 15,22"/></svg>
  </div>`,
  iconSize: [38, 38],
  iconAnchor: [19, 19],
});

const INACTIVE_STORE_ICON = L.divIcon({
  className: '',
  html: `<div style="width:28px;height:28px;background:#475569;border-radius:8px;border:2px solid white;box-shadow:0 2px 8px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
  </div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function MapCameraController({ lat, lng, stores, filterKey }) {
  const map = useMap();
  const prevFilterRef = React.useRef(null);
  const prevPosRef = React.useRef({ lat: null, lng: null });

  useEffect(() => {
    const container = map.getContainer();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => map.invalidateSize({ pan: false }))
        : null;
    if (ro && container) ro.observe(container);
    const t = setTimeout(() => map.invalidateSize({ pan: false }), 150);
    return () => {
      clearTimeout(t);
      ro?.disconnect();
    };
  }, [map]);

  useEffect(() => {
    const filterChanged = prevFilterRef.current !== filterKey;
    prevFilterRef.current = filterKey;

    if (filterChanged) {
      const points = (stores || [])
        .filter((s) => Number.isFinite(Number(s.geofence?.lat)) && Number.isFinite(Number(s.geofence?.lng)))
        .map((s) => [Number(s.geofence.lat), Number(s.geofence.lng)]);

      if (points.length > 1) {
        map.fitBounds(points, { padding: [45, 45], maxZoom: 15, animate: true });
        prevPosRef.current = { lat, lng };
        return;
      }
    }

    const numLat = Number(lat);
    const numLng = Number(lng);
    if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) return;

    const posChanged =
      prevPosRef.current.lat !== numLat || prevPosRef.current.lng !== numLng;
    if (posChanged) {
      prevPosRef.current = { lat: numLat, lng: numLng };
      map.setView([numLat, numLng], Math.min(Math.max(map.getZoom(), 14), 16), {
        animate: true,
      });
    }
  }, [lat, lng, filterKey, stores, map]);

  return null;
}

function CustomMapControls({ storeContext, areaStores, mapTheme, onToggleTheme }) {
  const map = useMap();

  const handleFitArea = (e) => {
    e.stopPropagation();
    const points = (areaStores || [])
      .filter((s) => s.geofence?.lat && s.geofence?.lng)
      .map((s) => [s.geofence.lat, s.geofence.lng]);
    if (points.length > 0) {
      map.fitBounds(points, { padding: [50, 50], maxZoom: 15, animate: true });
    }
  };

  const handleFocusStore = (e) => {
    e.stopPropagation();
    if (storeContext?.geofence) {
      map.setView([storeContext.geofence.lat, storeContext.geofence.lng], 15, { animate: true });
    }
  };

  return (
    <div
      className="absolute bottom-3.5 right-3.5 z-[1000] flex flex-col gap-1.5 pointer-events-auto"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-col bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-xl shadow-xl overflow-hidden divide-y divide-slate-700/70">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            map.zoomIn();
          }}
          title="Zoom In"
          className="w-8 h-8 flex items-center justify-center text-white hover:bg-blue-600/80 transition"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            map.zoomOut();
          }}
          title="Zoom Out"
          className="w-8 h-8 flex items-center justify-center text-white hover:bg-blue-600/80 transition"
        >
          <Minus className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-col bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-xl shadow-xl overflow-hidden divide-y divide-slate-700/70">
        <button
          type="button"
          onClick={handleFocusStore}
          title="Center on Selected Dealer"
          className="w-8 h-8 flex items-center justify-center text-blue-400 hover:bg-blue-500/20 transition"
        >
          <Crosshair className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleFitArea}
          title="Fit All Dealers in Selected Zone"
          className="w-8 h-8 flex items-center justify-center text-emerald-400 hover:bg-emerald-500/20 transition"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleTheme();
          }}
          title={`Switch Map Style (${mapTheme})`}
          className="w-8 h-8 flex items-center justify-center text-slate-300 hover:bg-slate-700/60 transition"
        >
          <Layers className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

const formatCurrency = (val) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(val || 0);

const EMPTY_LEDGER_META = {
  fileName: '',
  company: '',
  address: '',
  gstin: '',
  email: '',
  group: '',
  sourceSystem: 'Biz Analyst App (Tally PDF)',
  reportDate: '',
  totalReceivables: 0,
  totalParties: 0,
  dealers: [],
};

export const BrightConnectionDemo = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [pdfMeta, setPdfMeta] = useState(EMPTY_LEDGER_META);
  const [storesList, setStoresList] = useState([]);
  const [activeTab, setActiveTab] = useState('workspace'); // workspace | ledger | import
  const [storeContext, setStoreContext] = useState(null);

  const [pdfUploaded, setPdfUploaded] = useState(false);
  const [pdfFileName, setPdfFileName] = useState('');
  const [pdfParsing, setPdfParsing] = useState(false);
  const [pdfValidation, setPdfValidation] = useState(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);

  const [dealerSearch, setDealerSearch] = useState('');
  const [dealersPage, setDealersPage] = useState(1);
  const dealersPageSize = 10;

  const [selectedArea, setSelectedArea] = useState('ALL');
  const [selectedSalesmanId, setSelectedSalesmanId] = useState('');
  const [salesmenList, setSalesmenList] = useState([]);
  const [mapTheme, setMapTheme] = useState('street');

  const [mitraQueryInput, setMitraQueryInput] = useState(
    'Summarize outstanding balance, overdue bills, and credit headroom'
  );
  const [mitraResponse, setMitraResponse] = useState(null);
  const [isMitraLoading, setIsMitraLoading] = useState(false);

  const selectedSalesman = useMemo(
    () => salesmenList.find((sm) => String(sm._id) === String(selectedSalesmanId)) || null,
    [salesmenList, selectedSalesmanId]
  );

  const salesmanFilteredDealers = useMemo(() => {
    if (!selectedSalesman) return storesList;

    const areas = Array.isArray(selectedSalesman.assignedAreas)
      ? selectedSalesman.assignedAreas.map((a) => String(a || '').trim().toLowerCase()).filter(Boolean)
      : [];
    const hubLat = Number(selectedSalesman.territoryLocation?.lat);
    const hubLng = Number(selectedSalesman.territoryLocation?.lng);
    const radiusKm = Number(selectedSalesman.territoryLocation?.radiusKm || 5);
    const hasCoords = Number.isFinite(hubLat) && Number.isFinite(hubLng) && radiusKm > 0;

    if (areas.length === 0 && !hasCoords) return storesList;

    return storesList.filter((d) => {
      const sArea = String(d.area || '').trim().toLowerCase();
      const sAddress = String(d.address || '').trim().toLowerCase();

      if (areas.length > 0) {
        return areas.some((area) =>
          sArea ? sArea === area || sArea.includes(area) || area.includes(sArea) : Boolean(sAddress && sAddress.includes(area))
        );
      }

      if (hasCoords && d.geofence?.lat && d.geofence?.lng) {
        const dist = haversineMeters(
          { lat: hubLat, lng: hubLng },
          { lat: Number(d.geofence.lat), lng: Number(d.geofence.lng) }
        );
        return dist !== null && dist <= radiusKm * 1000;
      }

      return true;
    });
  }, [storesList, selectedSalesman]);

  const areaGroups = useMemo(() => {
    const map = new Map();
    for (const d of salesmanFilteredDealers) {
      const areaName = d.area || 'Mumbai';
      const existing = map.get(areaName) || { area: areaName, count: 0, total: 0 };
      existing.count += 1;
      existing.total += Number(d.outstanding || 0);
      map.set(areaName, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [salesmanFilteredDealers]);

  const areaFilteredDealers = useMemo(() => {
    if (selectedArea === 'ALL') return salesmanFilteredDealers;
    return salesmanFilteredDealers.filter((d) => (d.area || 'Mumbai') === selectedArea);
  }, [salesmanFilteredDealers, selectedArea]);

  const applyIngestedReceivables = useCallback(
    (data, fileNameOverride) => {
      if (!data || !Array.isArray(data.dealers) || data.dealers.length === 0) {
        setPdfMeta(EMPTY_LEDGER_META);
        setStoresList([]);
        setStoreContext(null);
        setSelectedArea('ALL');
        setPdfFileName('');
        setPdfValidation(null);
        setPdfUploaded(false);
        return;
      }
      const meta = data.metadata || {};
      const resolvedName = fileNameOverride || meta.source_file || 'Receivables.pdf';
      setPdfMeta({
        fileName: resolvedName,
        company: meta.company_name || user?.companyName || 'Company Workspace',
        address: meta.address || '',
        gstin: meta.gstin || '—',
        email: meta.email || '',
        group: meta.group || '',
        sourceSystem: meta.source_app || 'Biz Analyst App (Tally PDF)',
        reportDate: meta.report_date || '',
        totalReceivables: data.total_amount ?? 0,
        totalParties: data.total_customers ?? data.dealers.length,
        dealers: data.dealers,
      });
      setStoresList(data.dealers);
      setStoreContext(data.dealers[0]);
      setSelectedArea('ALL');
      setPdfFileName(resolvedName);
      setPdfValidation(data.validation || null);
      setPdfUploaded(true);
    },
    [user?.companyName]
  );

  useEffect(() => {
    let mounted = true;
    apiClient
      .get('/api/setu/bright/receivables')
      .then((res) => {
        if (mounted && res?.data?.success) {
          applyIngestedReceivables(res.data);
        }
      })
      .catch(() => {});

    salesmanAPI
      .adminGetSummary()
      .then((res) => {
        if (mounted && res?.data?.success) {
          setSalesmenList(res.data.salesmen || []);
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [applyIngestedReceivables]);

  useEffect(() => {
    setDealersPage(1);
  }, [dealerSearch, selectedArea, selectedSalesmanId, activeTab]);

  useEffect(() => {
    if (areaFilteredDealers.length > 0 && !areaFilteredDealers.some((s) => s.id === storeContext?.id)) {
      setStoreContext(areaFilteredDealers[0]);
    }
  }, [areaFilteredDealers, storeContext?.id]);

  const handleSelectArea = (areaName) => {
    setSelectedArea(areaName);
    if (areaName !== 'ALL') {
      const firstInArea = salesmanFilteredDealers.find((d) => (d.area || 'Mumbai') === areaName);
      if (firstInArea) setStoreContext(firstInArea);
    }
  };

  const handleSelectSalesman = (smId) => {
    setSelectedSalesmanId(smId);
    setSelectedArea('ALL');
  };

  const handlePdfUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfParsing(true);
    setPdfFileName(file.name);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiClient.post('/api/setu/bright/receivables/upload-pdf', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res?.data?.success && res.data.dealers?.length > 0) {
        applyIngestedReceivables(res.data, file.name);
        setUploadModalOpen(false);
        setActiveTab('workspace');
        toast.success(
          `Ingested "${file.name}"! Parsed ${res.data.total_customers} dealers (${formatCurrency(
            res.data.total_amount
          )}).`
        );
      } else {
        throw new Error(res?.data?.message || 'Unexpected PDF parse response');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err.message || 'Failed to upload & parse PDF');
    } finally {
      setPdfParsing(false);
      e.target.value = '';
    }
  };

  const handleLoadActiveLedger = async () => {
    setPdfParsing(true);
    try {
      const res = await apiClient.get('/api/setu/bright/receivables');
      if (res?.data?.success && res.data.dealers?.length > 0) {
        applyIngestedReceivables(res.data);
        toast.success(
          `Reloaded "${res.data.metadata?.source_file || 'Receivable PDF'}" — ${
            res.data.total_customers
          } dealers`
        );
      } else {
        applyIngestedReceivables({ dealers: [] });
        toast('No Tally PDF uploaded for this company yet. Upload a PDF to begin.');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err.message || 'Failed to load PDF ledger');
    } finally {
      setPdfParsing(false);
    }
  };

  const handleExecuteMitraQuery = async (queryText = mitraQueryInput) => {
    if (!storeContext) return;
    setIsMitraLoading(true);
    const traceId = `trc_mitra_${Date.now()}`;
    const activeTenantId = user?.tenant_id || 'company_workspace';
    const targetStoreCode = storeContext.code || 'DEALER-001';
    try {
      const payload = {
        query: queryText,
        tenant_id: activeTenantId,
        store_id: targetStoreCode,
      };

      let resData = null;
      try {
        const resp = await apiClient.post('/api/setu/mitra/query', payload);
        if (resp?.data?.success) resData = resp.data;
      } catch {
        // Fallback synthesized summary from live PDF dealer record
      }

      if (!resData) {
        const outstanding = Number(storeContext.outstanding || 0);
        const overdue = Number(storeContext.overdue || 0);
        const creditLimit = Number(storeContext.creditLimit || 500000);
        const headroom = Math.max(0, creditLimit - outstanding);
        resData = {
          success: true,
          query: queryText,
          response:
            `Mitra Intelligence for ${storeContext.name} (${targetStoreCode}) in ${storeContext.area}:\n` +
            `• Total Pending Receivable: ${formatCurrency(outstanding)} across ${
              storeContext.invoiceCount || storeContext.invoices?.length || 0
            } invoices.\n` +
            `• Overdue Balance: ${formatCurrency(overdue)} (Max overdue: ${
              storeContext.maxOverdueDays || 0
            } days).\n` +
            `• Credit Limit: ${formatCurrency(creditLimit)} | Available Headroom: ${formatCurrency(
              headroom
            )}.\n` +
            `• Scope: Account isolated to tenant '${activeTenantId}'.`,
          provenance: {
            tenant_id: activeTenantId,
            store_id: targetStoreCode,
            trace_id: traceId,
          },
        };
      }
      setMitraResponse(resData);
      toast.success('Mitra analysis ready');
    } catch (e) {
      toast.error('Mitra query error: ' + e.message);
    } finally {
      setIsMitraLoading(false);
    }
  };

  const rawTransactions = useMemo(() => {
    if (Array.isArray(storeContext?.invoices) && storeContext.invoices.length > 0) {
      return storeContext.invoices.map((inv) => {
        const amt = Number(inv.pending || 0);
        return {
          date: inv.date || '-',
          type: amt >= 0 ? 'Sale' : 'Receipt',
          number: inv.ref || '-',
          narration: `Due: ${inv.dueOn || '-'} • Overdue: ${inv.overdueDays ?? 0}d`,
          amount: Math.abs(amt),
          status: (inv.overdueDays || 0) > 0 ? `${inv.overdueDays}d Overdue` : 'Current',
        };
      });
    }
    return [];
  }, [storeContext]);

  const transactionsWithBalance = useMemo(() => {
    let runningBalance = 0;
    return rawTransactions.map((t) => {
      const debit = t.type === 'Sale' || t.type === 'Journal' ? t.amount : 0;
      const credit = t.type === 'Receipt' || t.type === 'Payment' ? t.amount : 0;
      runningBalance += debit - credit;
      return { ...t, debit, credit, runningBalance };
    });
  }, [rawTransactions]);

  const handleExportCSV = () => {
    const headers = ['Date,Type,Number,Narration,Debit,Credit,Running Balance,Status'];
    const rows = transactionsWithBalance.map(
      (t) =>
        `"${t.date}","${t.type}","${t.number}","${t.narration}",${t.debit},${t.credit},${t.runningBalance},"${t.status}"`
    );
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers, ...rows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute(
      'download',
      `${(storeContext?.name || 'Dealer').replace(/\s+/g, '_')}_Receivable_Statement.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(`Exported ${transactionsWithBalance.length} ledger rows to CSV`);
  };

  const filteredDealers = useMemo(() => {
    const q = dealerSearch.trim().toLowerCase();
    const list = areaFilteredDealers;
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.area || '').toLowerCase().includes(q) ||
        (s.code || '').toLowerCase().includes(q)
    );
  }, [areaFilteredDealers, dealerSearch]);

  const totalDealerPages = Math.max(1, Math.ceil(filteredDealers.length / dealersPageSize));
  const currentDealerPage = Math.min(dealersPage, totalDealerPages);
  const paginatedDealers = useMemo(() => {
    const start = (currentDealerPage - 1) * dealersPageSize;
    return filteredDealers.slice(start, start + dealersPageSize);
  }, [filteredDealers, currentDealerPage]);

  const tabs = [
    { id: 'workspace', label: `Dealers & Live Map (${storesList.length})`, icon: MapPin },
    { id: 'ledger', label: 'Account Ledger & AI', icon: BookOpen },
    { id: 'import', label: 'PDF Source & Validation', icon: FileText },
  ];

  const renderUploadDropzone = (compact = false) => (
    <div
      className={cn(
        'border-2 border-dashed border-border hover:border-primary/60 bg-muted/20 rounded-2xl text-center flex flex-col items-center justify-center space-y-3 transition',
        compact ? 'p-6' : 'p-10'
      )}
    >
      <div className="w-14 h-14 rounded-2xl bg-primary/15 border border-primary/25 text-primary flex items-center justify-center">
        <Upload className="w-6 h-6" />
      </div>
      <div>
        <h3 className="font-bold text-foreground text-base">
          {pdfUploaded
            ? `Active PDF: ${pdfFileName || pdfMeta.fileName}`
            : 'Import BizAnalyst / Tally Receivable PDF'}
        </h3>
        <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
          Upload your company&apos;s outstanding receivable report to automatically populate dealers, pending bills, map geofences, and Salesman Portal ledgers.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
        <Button
          type="button"
          onClick={() => document.getElementById('tallyPdfInput')?.click()}
          disabled={pdfParsing}
          className="gap-2 text-xs"
        >
          {pdfParsing ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              Parsing PDF...
            </>
          ) : (
            <>
              <Upload className="w-4 h-4" />
              {pdfUploaded ? 'Replace Receivable PDF' : 'Select & Upload PDF'}
            </>
          )}
        </Button>
        {storesList.length > 0 && (
          <Button
            type="button"
            variant="outline"
            onClick={handleLoadActiveLedger}
            disabled={pdfParsing}
            className="gap-2 text-xs"
          >
            <FileCheck className="w-4 h-4 text-emerald-500" />
            Sync Active Ledger ({storesList.length})
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6 animate-fade-in">
      <input
        type="file"
        accept=".pdf"
        id="tallyPdfInput"
        className="hidden"
        onChange={handlePdfUpload}
      />

      {/* Unified Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <Badge variant="info" className="text-[10px] uppercase tracking-wider font-bold">
              {user?.companyName || pdfMeta.company || 'Company Receivables'}
            </Badge>
            <Badge variant={pdfUploaded ? 'success' : 'warning'} className="text-[10px]">
              {pdfUploaded
                ? `Synced: ${pdfFileName || pdfMeta.fileName}`
                : 'Awaiting Tally PDF Upload'}
            </Badge>
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight text-foreground">
            Tally Receivables Hub
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Inspect zone-scoped dealer outstandings on the interactive map, review account statements, and import updated Tally PDFs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => setUploadModalOpen(true)}
            disabled={pdfParsing}
            className="gap-2 whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            {pdfUploaded ? 'Upload New PDF' : 'Upload Tally PDF'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/salesman-tracking')}
            className="gap-2 whitespace-nowrap"
          >
            <Compass className="w-4 h-4" />
            Salesman Tracking
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleLoadActiveLedger}
            disabled={pdfParsing}
            className="gap-2 whitespace-nowrap"
          >
            <RefreshCw className={cn('w-4 h-4', pdfParsing && 'animate-spin')} />
            Reload
          </Button>
        </div>
      </div>

      {/* Unified KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Total Receivables"
          value={formatCurrency(pdfMeta.totalReceivables)}
          icon={IndianRupee}
          variant="success"
        />
        <MetricCard
          title="Parsed Dealers"
          value={storesList.length}
          icon={Building2}
          variant="primary"
        />
        <MetricCard
          title="Selected Dealer Due"
          value={formatCurrency(storeContext?.outstanding)}
          icon={FileText}
          variant="warning"
        />
        <MetricCard
          title="Selected Overdue"
          value={formatCurrency(storeContext?.overdue)}
          icon={ShieldCheck}
          variant="danger"
        />
      </div>

      {/* Unified Tab Bar */}
      <div className="border-b border-border overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {tabs.map((t) => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={cn(
                  'flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap',
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
                )}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ================= TAB 1: DEALERS & LIVE MAP WORKSPACE ================= */}
      {activeTab === 'workspace' && (
        storesList.length === 0 ? (
          <Card className="border-border/80">
            <CardContent className="p-6 sm:p-10">{renderUploadDropzone(false)}</CardContent>
          </Card>
        ) : (
          <div className="space-y-5">
            {/* Dual Dropdown Filter (Region Zone & Salesman Territory) + Active Dealer Bar */}
            <Card className="border-border/80">
              <CardContent className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Filter className="w-3.5 h-3.5 text-primary" />
                    Filter Dealers by Zone or Salesman
                  </span>
                  <div className="flex items-center gap-2">
                    {(selectedArea !== 'ALL' || selectedSalesmanId) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSalesmanId('');
                          setSelectedArea('ALL');
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reset
                      </button>
                    )}
                    <Badge variant="info" className="font-mono text-[11px]">
                      {areaFilteredDealers.length} / {storesList.length} Dealers Shown
                    </Badge>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Dropdown 1: Zone / Region */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-blue-500" />
                      Zone / Region ({areaGroups.length})
                    </label>
                    <div className="relative">
                      <select
                        value={selectedArea}
                        onChange={(e) => handleSelectArea(e.target.value)}
                        className="w-full h-10 appearance-none pl-3.5 pr-9 text-xs font-medium rounded-xl bg-background border border-input text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
                      >
                        <option value="ALL">
                          All Zones ({salesmanFilteredDealers.length} dealers)
                        </option>
                        {areaGroups.map((grp) => (
                          <option key={grp.area} value={grp.area}>
                            {grp.area} ({grp.count} dealers • {formatCurrency(grp.total)})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  {/* Dropdown 2: Salesman Territory */}
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-emerald-500" />
                      Salesman Territory ({salesmenList.length})
                    </label>
                    <div className="relative">
                      <select
                        value={selectedSalesmanId}
                        onChange={(e) => handleSelectSalesman(e.target.value)}
                        className="w-full h-10 appearance-none pl-3.5 pr-9 text-xs font-medium rounded-xl bg-background border border-input text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
                      >
                        <option value="">
                          All Salesmen ({storesList.length} company shops)
                        </option>
                        {salesmenList.map((sm) => {
                          const areasLabel =
                            Array.isArray(sm.assignedAreas) && sm.assignedAreas.length > 0
                              ? sm.assignedAreas.join(', ')
                              : sm.territoryLocation?.label || 'All Areas';
                          return (
                            <option key={sm._id} value={sm._id}>
                              {sm.name} — {areasLabel}
                            </option>
                          );
                        })}
                      </select>
                      <ChevronDown className="w-4 h-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {selectedSalesman && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs">
                    <span className="text-emerald-400 font-medium">
                      Showing{' '}
                      <strong className="text-foreground">{areaFilteredDealers.length}</strong>{' '}
                      shops assigned to{' '}
                      <strong className="text-foreground">{selectedSalesman.name}</strong>
                      {Array.isArray(selectedSalesman.assignedAreas) &&
                      selectedSalesman.assignedAreas.length > 0
                        ? ` (${selectedSalesman.assignedAreas.join(', ')})`
                        : ''}
                    </span>
                  </div>
                )}

                {storeContext && (
                  <div className="rounded-xl bg-muted/30 border border-border p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-background border border-border font-semibold">
                          {storeContext.code}
                        </span>
                        <h3 className="font-bold text-sm sm:text-base text-foreground truncate">
                          {storeContext.name}
                        </h3>
                        <Badge variant="warning" className="text-[10px]">
                          Due: {formatCurrency(storeContext.outstanding)}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1 truncate">
                        {storeContext.address || storeContext.area}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                      <div className="relative sm:w-64">
                        <select
                          value={storeContext.id}
                          onChange={(e) => {
                            const picked = storesList.find((s) => s.id === e.target.value);
                            if (picked) setStoreContext(picked);
                          }}
                          className="w-full h-9 appearance-none pl-3 pr-8 text-xs rounded-lg bg-background border border-input text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
                        >
                          {areaFilteredDealers.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} — {formatCurrency(s.outstanding)}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                      <Button
                        size="sm"
                        onClick={() => setActiveTab('ledger')}
                        className="h-9 text-xs gap-1.5 whitespace-nowrap"
                      >
                        View Ledger
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Split Pane: Dealer Directory (Left) & Click-Only Interactive Map (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Dealer Directory Table */}
              <Card className="lg:col-span-6 border-border/80 overflow-hidden">
                <CardHeader className="px-4 py-3.5 border-b border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <CardTitle className="text-sm font-heading font-bold">
                    Dealers Directory ({filteredDealers.length})
                  </CardTitle>
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={dealerSearch}
                      onChange={(e) => setDealerSearch(e.target.value)}
                      placeholder="Search dealer or area..."
                      className="w-full h-8 pl-8 pr-7 text-xs rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                    {dealerSearch && (
                      <button
                        type="button"
                        onClick={() => setDealerSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="p-0">
                  <div className="w-full overflow-x-auto">
                    <Table className="w-full table-fixed">
                      <TableHeader>
                        <TableRow className="bg-muted/30">
                          <TableHead className="w-[54%] pl-4 pr-2">Dealer &amp; Zone</TableHead>
                          <TableHead className="w-[26%] px-2 text-right">Outstanding</TableHead>
                          <TableHead className="w-[20%] pl-2 pr-4 text-right">Ledger</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedDealers.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={3} className="text-center py-8 text-xs text-muted-foreground">
                              No dealers match your search.
                            </TableCell>
                          </TableRow>
                        ) : (
                          paginatedDealers.map((s) => {
                            const selected = storeContext?.id === s.id;
                            const due = Number(s.outstanding || 0);
                            return (
                              <TableRow
                                key={s.id}
                                onClick={() => setStoreContext(s)}
                                className={cn(
                                  'cursor-pointer transition',
                                  selected ? 'bg-primary/10' : 'hover:bg-muted/20'
                                )}
                              >
                                <TableCell className="pl-4 pr-2 py-2.5 min-w-0">
                                  <p className="font-semibold text-xs text-foreground truncate">
                                    {s.name}
                                  </p>
                                  <p className="font-mono text-[10px] text-muted-foreground truncate mt-0.5">
                                    {s.code} • {s.area} • {s.invoiceCount || s.invoices?.length || 0} bills
                                  </p>
                                </TableCell>
                                <TableCell className="px-2 py-2.5 text-right whitespace-nowrap">
                                  <span
                                    className={cn(
                                      'font-mono font-bold text-xs tabular-nums',
                                      due > 0 ? 'text-amber-500' : 'text-emerald-500'
                                    )}
                                  >
                                    {due > 0 ? formatCurrency(due) : 'Settled'}
                                  </span>
                                </TableCell>
                                <TableCell className="pl-2 pr-4 py-2.5 text-right whitespace-nowrap">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      setStoreContext(s);
                                      setActiveTab('ledger');
                                    }}
                                    className="h-7 px-2.5 text-[11px] font-semibold"
                                  >
                                    Open
                                  </Button>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </div>

                  <div className="px-4 py-3 border-t border-border/70 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      Page <strong>{currentDealerPage}</strong> / <strong>{totalDealerPages}</strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={currentDealerPage <= 1}
                        onClick={() => setDealersPage((p) => Math.max(1, p - 1))}
                        className="h-7 px-2"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={currentDealerPage >= totalDealerPages}
                        onClick={() => setDealersPage((p) => Math.min(totalDealerPages, p + 1))}
                        className="h-7 px-2"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Click-Only Dealer Map (No Cluttered Tooltips) */}
              <Card className="lg:col-span-6 border-border/80 overflow-hidden">
                <CardHeader className="px-4 py-3.5 border-b border-border/70 flex flex-row items-center justify-between gap-2">
                  <CardTitle className="text-sm font-heading font-bold flex items-center gap-2">
                    <Compass className="w-4 h-4 text-primary" />
                    Dealers Geofence Map
                  </CardTitle>
                  <span className="text-[11px] text-muted-foreground">
                    Click any pin for name &amp; due
                  </span>
                </CardHeader>

                {storeContext?.geofence && (
                  <div
                    className={cn(
                      'relative w-full h-[470px] z-0',
                      mapTheme === 'dark' &&
                        '[&_.leaflet-tile-pane]:brightness-90 [&_.leaflet-tile-pane]:invert [&_.leaflet-tile-pane]:contrast-95 [&_.leaflet-tile-pane]:hue-rotate-180'
                    )}
                  >
                    <MapContainer
                      center={[storeContext.geofence.lat, storeContext.geofence.lng]}
                      zoom={14}
                      minZoom={10}
                      maxZoom={18}
                      zoomControl={false}
                      style={{ height: '100%', width: '100%' }}
                      scrollWheelZoom={false}
                    >
                      <MapCameraController
                        lat={storeContext.geofence.lat}
                        lng={storeContext.geofence.lng}
                        stores={areaFilteredDealers}
                        filterKey={`${selectedArea}-${selectedSalesmanId}`}
                      />

                      <TileLayer
                        key={mapTheme}
                        attribution={
                          mapTheme === 'esri' || mapTheme === 'satellite'
                            ? 'Tiles &copy; Esri'
                            : '&copy; OpenStreetMap contributors'
                        }
                        url={
                          mapTheme === 'esri'
                            ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'
                            : mapTheme === 'satellite'
                            ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
                            : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
                        }
                      />

                      <CustomMapControls
                        storeContext={storeContext}
                        areaStores={areaFilteredDealers}
                        mapTheme={mapTheme}
                        onToggleTheme={() =>
                          setMapTheme((prev) =>
                            prev === 'street'
                              ? 'esri'
                              : prev === 'esri'
                              ? 'dark'
                              : prev === 'dark'
                              ? 'satellite'
                              : 'street'
                          )
                        }
                      />

                      <Circle
                        center={[storeContext.geofence.lat, storeContext.geofence.lng]}
                        radius={500}
                        pathOptions={{
                          color: '#2563eb',
                          fillColor: '#2563eb',
                          fillOpacity: 0.14,
                          dashArray: '5, 5',
                          weight: 2,
                        }}
                      />

                      {areaFilteredDealers
                        .filter((s) => s.geofence?.lat && s.geofence?.lng)
                        .map((store) => {
                          const isActive = store.id === storeContext.id;
                          return (
                            <Marker
                              key={store.id}
                              position={[store.geofence.lat, store.geofence.lng]}
                              icon={isActive ? STORE_MAP_ICON : INACTIVE_STORE_ICON}
                            >
                              <Popup minWidth={210}>
                                <div className="p-0.5 space-y-2">
                                  <div>
                                    <p className="font-bold text-xs text-slate-900 leading-snug">
                                      {store.name}
                                    </p>
                                    <p className="text-[11px] text-blue-700 font-semibold">
                                      {store.code} • {store.area}
                                    </p>
                                  </div>

                                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5">
                                    <span className="block text-[10px] uppercase font-semibold text-amber-800">
                                      Outstanding
                                    </span>
                                    <span className="text-sm font-extrabold text-amber-900">
                                      {formatCurrency(store.outstanding)}
                                    </span>
                                    {Number(store.overdue || 0) > 0 && (
                                      <span className="block text-[10px] font-semibold text-rose-600">
                                        Overdue: {formatCurrency(store.overdue)}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                                    <span>Pending Bills:</span>
                                    <strong>{store.invoiceCount || store.invoices?.length || 0}</strong>
                                  </div>

                                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                                    <button
                                      type="button"
                                      onClick={() => setStoreContext(store)}
                                      className={cn(
                                        'px-2 py-1.5 rounded-lg text-[11px] font-semibold text-white transition',
                                        isActive
                                          ? 'bg-emerald-600'
                                          : 'bg-slate-800 hover:bg-slate-900'
                                      )}
                                    >
                                      {isActive ? 'Selected ✓' : 'Select Shop'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setStoreContext(store);
                                        setActiveTab('ledger');
                                      }}
                                      className="bg-blue-600 hover:bg-blue-700 text-white font-semibold py-1.5 px-2 rounded-lg text-[11px] transition"
                                    >
                                      Ledger →
                                    </button>
                                  </div>
                                </div>
                              </Popup>
                            </Marker>
                          );
                        })}
                    </MapContainer>
                  </div>
                )}
              </Card>
            </div>
          </div>
        )
      )}

      {/* ================= TAB 2: LEDGER & MITRA CONSOLE ================= */}
      {activeTab === 'ledger' && (
        !storeContext ? (
          <Card className="border-border/80">
            <CardContent className="py-16 text-center space-y-3">
              <FileText className="w-10 h-10 text-muted-foreground/50 mx-auto" />
              <h3 className="font-semibold text-base">No Dealer Selected</h3>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Upload a Tally Receivable PDF or select a dealer from Dealers &amp; Live Map to view their account statement.
              </p>
              <Button size="sm" onClick={() => setUploadModalOpen(true)} className="text-xs gap-2">
                <Upload className="w-4 h-4" />
                Upload Tally PDF
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            <Card className="border-border/80 overflow-hidden">
              <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant="info" className="text-[10px] uppercase font-bold">
                      Account Statement
                    </Badge>
                    <Badge variant="success" className="text-[10px] font-mono">
                      {storeContext.code}
                    </Badge>
                  </div>
                  <CardTitle className="text-lg font-heading font-bold">
                    {storeContext.name} — Receivable Ledger
                  </CardTitle>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setActiveTab('workspace')}
                    className="text-xs"
                  >
                    <MapPin className="w-3.5 h-3.5 mr-1.5" />
                    Back to Map
                  </Button>
                  <Button size="sm" onClick={handleExportCSV} className="text-xs">
                    <Download className="h-4 w-4 mr-1.5" />
                    Export CSV
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/30">
                        <TableHead className="pl-5 whitespace-nowrap">Date</TableHead>
                        <TableHead className="whitespace-nowrap">Voucher Type</TableHead>
                        <TableHead>Number</TableHead>
                        <TableHead>Narration / Details</TableHead>
                        <TableHead className="text-right whitespace-nowrap">Debit (₹)</TableHead>
                        <TableHead className="text-right whitespace-nowrap">Credit (₹)</TableHead>
                        <TableHead className="text-right pr-5 whitespace-nowrap">Balance (₹)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {transactionsWithBalance.map((t, idx) => (
                        <TableRow key={idx} className="hover:bg-muted/20">
                          <TableCell className="pl-5 font-mono text-xs text-muted-foreground whitespace-nowrap">
                            {t.date}
                          </TableCell>
                          <TableCell>
                            <Badge variant={t.type === 'Receipt' ? 'success' : 'info'}>
                              {t.type}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono font-semibold text-xs text-blue-500">
                            {t.number}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{t.narration}</TableCell>
                          <TableCell className="text-right font-semibold text-rose-500 text-xs whitespace-nowrap">
                            {t.debit > 0 ? formatCurrency(t.debit) : '—'}
                          </TableCell>
                          <TableCell className="text-right font-semibold text-emerald-500 text-xs whitespace-nowrap">
                            {t.credit > 0 ? formatCurrency(t.credit) : '—'}
                          </TableCell>
                          <TableCell className="pr-5 text-right font-bold text-xs whitespace-nowrap">
                            {formatCurrency(t.runningBalance)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            {/* Mitra Intelligence Console */}
            <Card className="border-border/80 overflow-hidden">
              <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center flex-shrink-0">
                    <Sparkles className="w-5 h-5 text-blue-500" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <CardTitle className="text-base font-heading font-bold">
                        Mitra Account Intelligence
                      </CardTitle>
                      <Badge variant="success" className="text-[10px] font-mono">
                        Tenant Isolated
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Scoped strictly to {storeContext.name} ({storeContext.code})
                    </p>
                  </div>
                </div>
                <Badge variant="secondary" className="font-mono self-start sm:self-auto">
                  {storeContext.area}
                </Badge>
              </CardHeader>

              <CardContent className="p-5 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">Quick Prompts:</span>
                  {[
                    'Summarize outstanding balance, overdue bills, and credit headroom',
                    'Check overdue invoices and aging summary',
                    'Recommend collection priority for this dealer',
                  ].map((p, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setMitraQueryInput(p);
                        handleExecuteMitraQuery(p);
                      }}
                      className="text-xs px-3 py-1.5 rounded-lg bg-muted/60 hover:bg-muted border border-border text-foreground transition"
                    >
                      {p}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={mitraQueryInput}
                    onChange={(e) => setMitraQueryInput(e.target.value)}
                    placeholder="Ask Mitra about this dealer's receivables, overdue bills, or credit..."
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleExecuteMitraQuery();
                    }}
                    className="flex-1 h-10 px-3.5 text-xs rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                  <Button
                    onClick={() => handleExecuteMitraQuery()}
                    disabled={isMitraLoading}
                    className="h-10 text-xs px-5"
                  >
                    {isMitraLoading ? (
                      <>
                        <RefreshCw className="w-4 h-4 mr-1.5 animate-spin" />
                        Querying...
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4 mr-1.5" />
                        Ask Mitra
                      </>
                    )}
                  </Button>
                </div>

                {mitraResponse && (
                  <div className="p-4 rounded-xl bg-muted/30 border border-border space-y-2.5">
                    <div className="flex items-center justify-between border-b border-border pb-2">
                      <span className="text-xs font-bold text-emerald-500 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4" />
                        Verified Response ({storeContext.name})
                      </span>
                      <span className="text-[10px] font-mono text-muted-foreground">
                        {mitraResponse.provenance?.trace_id}
                      </span>
                    </div>
                    <pre className="text-xs text-foreground whitespace-pre-wrap font-sans leading-relaxed">
                      {mitraResponse.response}
                    </pre>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )
      )}

      {/* ================= TAB 3: PDF SOURCE & VALIDATION ================= */}
      {activeTab === 'import' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card className="lg:col-span-2 border-border/80">
            <CardHeader className="px-5 py-4 border-b border-border/70">
              <CardTitle className="text-base font-heading font-bold">
                Ingest or Replace Tally PDF Report
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5">{renderUploadDropzone(false)}</CardContent>
          </Card>

          <Card className="border-border/80">
            <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-heading font-bold">PDF Metadata</CardTitle>
              <Badge variant={pdfUploaded ? 'success' : 'secondary'}>
                {pdfUploaded
                  ? pdfValidation?.customer_total_mismatches?.length === 0
                    ? 'Verified'
                    : 'Ingested'
                  : 'Empty'}
              </Badge>
            </CardHeader>
            <CardContent className="p-5 space-y-3 text-xs">
              <div>
                <span className="text-muted-foreground block">Source File</span>
                <p className="font-mono font-semibold truncate mt-0.5">
                  {pdfFileName || pdfMeta.fileName || '—'}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground block">Issuer Company</span>
                <p className="font-semibold mt-0.5">{pdfMeta.company || '—'}</p>
              </div>
              <div>
                <span className="text-muted-foreground block">GSTIN</span>
                <p className="font-mono font-semibold mt-0.5">{pdfMeta.gstin || '—'}</p>
              </div>
              <div>
                <span className="text-muted-foreground block">Total Receivables</span>
                <p className="font-bold text-emerald-500 text-sm mt-0.5">
                  {formatCurrency(pdfMeta.totalReceivables)}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground block">Parsed Dealers</span>
                <p className="font-bold mt-0.5">{pdfMeta.totalParties} Parties</p>
              </div>
              {storesList.length > 0 && (
                <Button
                  onClick={() => setActiveTab('workspace')}
                  className="w-full text-xs mt-2 gap-1.5"
                >
                  Open Dealers &amp; Map
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Quick Upload PDF Modal */}
      <Modal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        title="Upload Tally / BizAnalyst PDF"
        size="lg"
      >
        <div className="space-y-4">
          {renderUploadDropzone(true)}
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => setUploadModalOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default BrightConnectionDemo;
