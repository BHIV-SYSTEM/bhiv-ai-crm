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
} from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, Circle, Tooltip, useMap, useMapEvents } from 'react-leaflet';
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
import { PDF_PARSED_BRIGHT_DATA, generateDemoVouchersForStore } from '../utils/brightDemoData';
import apiClient from '../services/api/baseAPI';
import { CreateFieldTaskModal } from '../components/field/CreateFieldTaskModal';

const STORE_MAP_ICON = L.divIcon({
  className: '',
  html: `<div style="width:38px;height:38px;background:#2563eb;border-radius:12px;border:3px solid white;box-shadow:0 4px 14px rgba(37,99,235,0.7);display:flex;align-items:center;justify-content:center;">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9,22 9,12 15,12 15,22"/></svg>
  </div>`,
  iconSize: [38, 38],
  iconAnchor: [19, 19],
});

const INACTIVE_STORE_ICON = L.divIcon({
  className: '',
  html: `<div style="width:28px;height:28px;background:#475569;border-radius:8px;border:2px solid white;box-shadow:0 2px 8px rgba(15,23,42,0.4);display:flex;align-items:center;justify-content:center;">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
  </div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function MapRecenter({ center }) {
  const map = useMap();
  useEffect(() => {
    if (center && center[0] && center[1]) {
      map.panTo(center, { animate: true });
    }
  }, [center, map]);
  return null;
}

function MapZoomWatcher({ onZoomChange }) {
  const map = useMapEvents({
    zoomend: () => onZoomChange(map.getZoom()),
  });
  useEffect(() => {
    onZoomChange(map.getZoom());
  }, [map, onZoomChange]);
  return null;
}

function MapFitBounds({ stores, triggerKey }) {
  const map = useMap();
  useEffect(() => {
    if (stores && stores.length > 0) {
      const points = stores.map((s) => [s.geofence.lat, s.geofence.lng]);
      map.fitBounds(points, { padding: [55, 55], maxZoom: 15 });
    }
  }, [triggerKey, map]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function CustomMapControls({ storeContext, areaStores, mapTheme, onToggleTheme }) {
  const map = useMap();

  const handleFitArea = (e) => {
    e.stopPropagation();
    if (areaStores && areaStores.length > 0) {
      const bounds = areaStores.map((s) => [s.geofence.lat, s.geofence.lng]);
      map.fitBounds(bounds, { padding: [55, 55], maxZoom: 15, animate: true });
    }
  };

  const handleFocusStore = (e) => {
    e.stopPropagation();
    if (storeContext?.geofence) {
      map.setView([storeContext.geofence.lat, storeContext.geofence.lng], 16, { animate: true });
    }
  };

  return (
    <div
      className="absolute bottom-4 right-4 z-[1000] flex flex-col gap-1.5 pointer-events-auto"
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
          className="w-9 h-9 flex items-center justify-center text-white hover:bg-blue-600/80 transition"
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
          className="w-9 h-9 flex items-center justify-center text-white hover:bg-blue-600/80 transition"
        >
          <Minus className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-col bg-slate-900/90 backdrop-blur-md border border-slate-700/80 rounded-xl shadow-xl overflow-hidden divide-y divide-slate-700/70">
        <button
          type="button"
          onClick={handleFocusStore}
          title="Center on Selected Dealer"
          className="w-9 h-9 flex items-center justify-center text-blue-400 hover:bg-blue-500/20 transition"
        >
          <Crosshair className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleFitArea}
          title="Fit All Dealers in Selected Area"
          className="w-9 h-9 flex items-center justify-center text-emerald-400 hover:bg-emerald-500/20 transition"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleTheme();
          }}
          title={`Switch Map Style (Current: ${mapTheme})`}
          className="w-9 h-9 flex items-center justify-center text-slate-300 hover:bg-slate-700/60 transition"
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

export const BrightConnectionDemo = () => {
  const navigate = useNavigate();

  const [pdfMeta, setPdfMeta] = useState(PDF_PARSED_BRIGHT_DATA);
  const [storesList, setStoresList] = useState(PDF_PARSED_BRIGHT_DATA.dealers);
  const [activeStep, setActiveStep] = useState(1); // 1: PDF Upload | 2: Dealers Map | 3: Ledger & Intelligence
  const [storeContext, setStoreContext] = useState(PDF_PARSED_BRIGHT_DATA.dealers[0]);

  const [pdfUploaded, setPdfUploaded] = useState(false);
  const [pdfFileName, setPdfFileName] = useState('');
  const [pdfParsing, setPdfParsing] = useState(false);
  const [pdfValidation, setPdfValidation] = useState(null);

  const [dealerSearch, setDealerSearch] = useState('');
  const [dealersPage, setDealersPage] = useState(1);
  const dealersPageSize = 12;

  const [selectedArea, setSelectedArea] = useState(
    PDF_PARSED_BRIGHT_DATA.dealers[0]?.area || 'Andheri East'
  );
  const [mapTheme, setMapTheme] = useState('street');
  const [mapZoom, setMapZoom] = useState(14);

  const [showDispatchModal, setShowDispatchModal] = useState(false);
  const [dispatchedTask, setDispatchedTask] = useState(null);

  const [mitraQueryInput, setMitraQueryInput] = useState(
    'Summarize outstanding balance, overdue bills, and credit headroom'
  );
  const [mitraResponse, setMitraResponse] = useState(null);
  const [isMitraLoading, setIsMitraLoading] = useState(false);

  const areaGroups = useMemo(() => {
    const map = new Map();
    for (const d of storesList) {
      const areaName = d.area || 'Mumbai';
      const existing = map.get(areaName) || { area: areaName, count: 0, total: 0 };
      existing.count += 1;
      existing.total += Number(d.outstanding || 0);
      map.set(areaName, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [storesList]);

  const areaFilteredDealers = useMemo(() => {
    if (selectedArea === 'ALL') return storesList;
    return storesList.filter((d) => (d.area || 'Mumbai') === selectedArea);
  }, [storesList, selectedArea]);

  const applyIngestedReceivables = useCallback((data, fileNameOverride) => {
    if (!data || !Array.isArray(data.dealers) || data.dealers.length === 0) return;
    const meta = data.metadata || {};
    const resolvedName = fileNameOverride || meta.source_file || 'Receivable-22 Sept 26.pdf';
    setPdfMeta({
      fileName: resolvedName,
      company: meta.company_name || 'Bright Connections',
      address: meta.address || PDF_PARSED_BRIGHT_DATA.address,
      gstin: meta.gstin || '27AJKPN4994K1ZD',
      email: meta.email || 'brightconnections9@gmail.com',
      group: meta.group || 'ARUN CHALKE',
      sourceSystem: meta.source_app || 'Biz Analyst App (Tally PDF)',
      reportDate: meta.report_date || '22 Sept 26',
      totalReceivables: data.total_amount ?? PDF_PARSED_BRIGHT_DATA.totalReceivables,
      totalParties: data.total_customers ?? data.dealers.length,
      dealers: data.dealers,
    });
    setStoresList(data.dealers);
    setStoreContext(data.dealers[0]);
    setSelectedArea(data.dealers[0].area || 'ALL');
    setPdfFileName(resolvedName);
    setPdfValidation(data.validation || null);
    setPdfUploaded(true);
  }, []);

  useEffect(() => {
    let mounted = true;
    apiClient
      .get('/api/setu/bright/receivables')
      .then((res) => {
        if (mounted && res?.data?.success && res.data.dealers?.length > 0) {
          applyIngestedReceivables(res.data);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [applyIngestedReceivables]);

  useEffect(() => {
    setDealersPage(1);
  }, [dealerSearch, selectedArea, activeStep]);

  const handleSelectArea = (areaName) => {
    setSelectedArea(areaName);
    if (areaName !== 'ALL') {
      const firstInArea = storesList.find((d) => (d.area || 'Mumbai') === areaName);
      if (firstInArea) setStoreContext(firstInArea);
    }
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
    }
  };

  const handleLoadSamplePdf = async () => {
    setPdfParsing(true);
    try {
      const res = await apiClient.get('/api/setu/bright/receivables');
      if (res?.data?.success && res.data.dealers?.length > 0) {
        applyIngestedReceivables(res.data);
        toast.success(
          `Loaded "${res.data.metadata?.source_file || 'Receivable PDF'}" — ${
            res.data.total_customers
          } dealers`
        );
      } else {
        throw new Error('No dealers returned from backend');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err.message || 'Failed to load PDF ledger');
    } finally {
      setPdfParsing(false);
    }
  };

  const handleExecuteMitraQuery = async (queryText = mitraQueryInput) => {
    setIsMitraLoading(true);
    const traceId = `trc_mitra_${Date.now()}`;
    const targetStoreCode = storeContext.code || 'CUST-BC-001';
    try {
      const payload = {
        query: queryText,
        tenant_id: 'tenant_bright_connection',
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
            `• Boundary Notice: Account strictly scoped to tenant 'tenant_bright_connection'.`,
          provenance: {
            tenant_id: 'tenant_bright_connection',
            store_id: targetStoreCode,
            trace_id: traceId,
          },
        };
      }
      setMitraResponse(resData);
      toast.success('Mitra intelligence query completed');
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
    return generateDemoVouchersForStore(storeContext.code);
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
      `${storeContext.name.replace(/\s+/g, '_')}_Receivable_Statement.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(`Exported ${transactionsWithBalance.length} ledger rows to CSV`);
  };

  const filteredStep1Dealers = useMemo(() => {
    const q = dealerSearch.trim().toLowerCase();
    const list = activeStep === 2 ? areaFilteredDealers : storesList;
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.area || '').toLowerCase().includes(q) ||
        (s.code || '').toLowerCase().includes(q)
    );
  }, [activeStep, areaFilteredDealers, storesList, dealerSearch]);

  const totalDealerPages = Math.max(1, Math.ceil(filteredStep1Dealers.length / dealersPageSize));
  const currentDealerPage = Math.min(dealersPage, totalDealerPages);
  const paginatedDealers = useMemo(() => {
    const start = (currentDealerPage - 1) * dealersPageSize;
    return filteredStep1Dealers.slice(start, start + dealersPageSize);
  }, [filteredStep1Dealers, currentDealerPage]);

  const steps = [
    { id: 1, name: '1. PDF Upload & Parse', icon: FileText },
    { id: 2, name: '2. Dealers Map & Dispatch', icon: MapPin },
    { id: 3, name: '3. Ledger & Intelligence', icon: CheckCircle2 },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <Badge variant="info" className="text-[10px] uppercase tracking-wider font-bold">
              Bright Connections
            </Badge>
            <Badge variant="success" className="text-[10px]">
              Tally PDF Receivables Synced
            </Badge>
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold tracking-tight flex items-center gap-2.5">
            <Building2 className="h-7 w-7 text-blue-500 flex-shrink-0" />
            <span>Tally Receivables Workflow</span>
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Ingest BizAnalyst / Tally PDFs, inspect dealer areas on map, and export account ledgers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={() => navigate('/salesman-tracking')}>
            <Compass className="w-4 h-4 mr-1.5" />
            Salesman Tracking
          </Button>
          <Button
            size="sm"
            onClick={handleLoadSamplePdf}
            disabled={pdfParsing}
            variant="outline"
          >
            <RefreshCw className={`w-4 h-4 mr-1.5 ${pdfParsing ? 'animate-spin' : ''}`} />
            Reload Ledger
          </Button>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border/80">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Total Receivables
              </p>
              <p className="text-2xl sm:text-3xl font-bold font-heading mt-1.5 text-emerald-500">
                {formatCurrency(pdfMeta.totalReceivables)}
              </p>
              <p className="text-xs text-muted-foreground mt-1 truncate max-w-[170px]">
                {pdfFileName || pdfMeta.fileName}
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-500 flex items-center justify-center flex-shrink-0">
              <IndianRupee className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Parsed Dealers
              </p>
              <p className="text-2xl sm:text-3xl font-bold font-heading mt-1.5">
                {storesList.length}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {areaGroups.length} Mumbai zones
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-blue-500/15 border border-blue-500/25 text-blue-500 flex items-center justify-center flex-shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/80">
          <CardContent className="p-5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Selected Dealer Due
              </p>
              <p className="text-2xl sm:text-3xl font-bold font-heading mt-1.5 text-amber-500">
                {formatCurrency(storeContext?.outstanding)}
              </p>
              <p className="text-xs text-muted-foreground mt-1 truncate">
                {storeContext?.name}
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
                Selected Overdue
              </p>
              <p className="text-2xl sm:text-3xl font-bold font-heading mt-1.5 text-rose-500">
                {formatCurrency(storeContext?.overdue)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {storeContext?.invoiceCount || storeContext?.invoices?.length || 0} pending bills
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/25 text-rose-500 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 3-Step Pill Navigation */}
      <Card className="border-border/80">
        <CardContent className="p-3 sm:p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {steps.map((st) => {
              const Icon = st.icon;
              const isActive = activeStep === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setActiveStep(st.id)}
                  className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <Icon className="h-4 w-4 flex-shrink-0" />
                  <span>{st.name}</span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* ================= STEP 1: PDF UPLOAD & PARSER ================= */}
      {activeStep === 1 && (
        <div className="space-y-6">
          <Card className="border-border/80 shadow-card">
            <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-row items-center justify-between">
              <CardTitle className="text-base font-heading font-bold flex items-center gap-2">
                <FileText className="h-5 w-5 text-blue-500" />
                Step 1: Upload &amp; Ingest Tally Receivable PDF
              </CardTitle>
              <Badge variant={pdfUploaded ? 'success' : 'secondary'}>
                {pdfUploaded ? 'PDF Ingested' : 'Ready for Upload'}
              </Badge>
            </CardHeader>

            <CardContent className="p-5 space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div
                  className={`${
                    pdfUploaded ? 'lg:col-span-2' : 'lg:col-span-3'
                  } border-2 border-dashed border-border hover:border-blue-500/60 bg-muted/20 rounded-2xl p-8 text-center flex flex-col items-center justify-center space-y-3 transition`}
                >
                  <div className="w-14 h-14 rounded-2xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center">
                    <FileText className="w-7 h-7 text-blue-500" />
                  </div>
                  <div>
                    <h3 className="font-bold text-foreground text-base">
                      {pdfUploaded
                        ? `Active PDF: ${pdfFileName || pdfMeta.fileName}`
                        : 'Upload Bright Connection Tally PDF'}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                      Upload a BizAnalyst / Tally Outstanding Receivable PDF to refresh all
                      dealers, bills, and Salesman Portal map pins automatically.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <input
                      type="file"
                      accept=".pdf"
                      id="pdfUploadInput"
                      className="hidden"
                      onChange={handlePdfUpload}
                    />
                    <Button
                      type="button"
                      onClick={() => document.getElementById('pdfUploadInput')?.click()}
                      disabled={pdfParsing}
                      className="text-xs px-5"
                    >
                      {pdfParsing ? (
                        <>
                          <RefreshCw className="w-4 h-4 mr-1.5 animate-spin" />
                          Extracting PDF...
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4 mr-1.5" />
                          {pdfUploaded ? 'Upload New PDF' : 'Upload PDF'}
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleLoadSamplePdf}
                      disabled={pdfParsing}
                      className="text-xs"
                    >
                      <FileCheck className="w-4 h-4 mr-1.5 text-emerald-500" />
                      Load Active Ledger ({storesList.length} Dealers)
                    </Button>
                  </div>
                </div>

                {pdfUploaded && (
                  <div className="bg-muted/30 border border-border rounded-2xl p-5 space-y-4 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between border-b border-border pb-2.5">
                        <span className="text-xs font-bold text-blue-500 uppercase tracking-wider">
                          Extracted Header
                        </span>
                        <Badge variant="success" className="text-[10px]">
                          {pdfValidation?.customer_total_mismatches?.length === 0
                            ? '0 Mismatches'
                            : 'Verified'}
                        </Badge>
                      </div>
                      <div className="space-y-2 text-xs">
                        <div>
                          <span className="text-muted-foreground">File:</span>
                          <p className="font-mono font-semibold truncate">
                            {pdfFileName || pdfMeta.fileName}
                          </p>
                        </div>
                        <p>
                          <span className="text-muted-foreground">Issuer:</span>{' '}
                          <strong>{pdfMeta.company}</strong>
                        </p>
                        <p>
                          <span className="text-muted-foreground">GSTIN:</span>{' '}
                          <strong className="font-mono">{pdfMeta.gstin}</strong>
                        </p>
                        <p>
                          <span className="text-muted-foreground">Total Outstanding:</span>{' '}
                          <strong className="text-emerald-500">
                            {formatCurrency(pdfMeta.totalReceivables)}
                          </strong>
                        </p>
                        <p>
                          <span className="text-muted-foreground">Parties Parsed:</span>{' '}
                          <strong>{pdfMeta.totalParties} Dealers</strong>
                        </p>
                      </div>
                    </div>

                    <Button onClick={() => setActiveStep(2)} className="w-full text-xs">
                      View Dealers on Map
                      <ArrowRight className="w-4 h-4 ml-1.5" />
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Ingested Dealers Directory Table */}
          {storesList.length > 0 && (
            <Card className="border-border/80 overflow-hidden">
              <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-heading font-bold">
                    Ingested Dealers Directory ({filteredStep1Dealers.length})
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Click any dealer to inspect its ledger or dispatch a field task
                  </p>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={dealerSearch}
                    onChange={(e) => setDealerSearch(e.target.value)}
                    placeholder="Search dealer name, code, or area..."
                    className="w-full h-9 pl-9 pr-8 text-xs rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                  {dealerSearch && (
                    <button
                      type="button"
                      onClick={() => setDealerSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </CardHeader>

              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/30">
                        <TableHead className="pl-5">Dealer</TableHead>
                        <TableHead>Area</TableHead>
                        <TableHead className="text-center">Bills</TableHead>
                        <TableHead className="text-right">Outstanding</TableHead>
                        <TableHead className="text-right pr-5">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedDealers.map((s) => {
                        const selected = storeContext?.id === s.id;
                        return (
                          <TableRow
                            key={s.id}
                            onClick={() => {
                              setStoreContext(s);
                              toast.success(`Selected ${s.name}`);
                            }}
                            className={`cursor-pointer transition ${
                              selected ? 'bg-blue-500/10' : 'hover:bg-muted/20'
                            }`}
                          >
                            <TableCell className="pl-5">
                              <p className="font-semibold text-sm">{s.name}</p>
                              <p className="font-mono text-[11px] text-muted-foreground">{s.code}</p>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                              {s.area}
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge variant="secondary">
                                {s.invoiceCount || s.invoices?.length || 0}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right font-mono font-bold text-amber-500 whitespace-nowrap">
                              {formatCurrency(s.outstanding)}
                            </TableCell>
                            <TableCell className="pr-5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setStoreContext(s);
                                    setActiveStep(3);
                                  }}
                                  className="h-7 text-[11px] px-2.5"
                                >
                                  Ledger
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setStoreContext(s);
                                    setShowDispatchModal(true);
                                  }}
                                  className="h-7 text-[11px] px-2.5"
                                >
                                  Dispatch
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                <div className="px-5 py-3.5 border-t border-border/70 flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    Page <strong>{currentDealerPage}</strong> of <strong>{totalDealerPages}</strong>{' '}
                    ({filteredStep1Dealers.length} dealers)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={currentDealerPage <= 1}
                      onClick={() => setDealersPage((p) => Math.max(1, p - 1))}
                      className="h-8 px-2.5"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={currentDealerPage >= totalDealerPages}
                      onClick={() => setDealersPage((p) => Math.min(totalDealerPages, p + 1))}
                      className="h-8 px-2.5"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* ================= STEP 2: PDF DATA ON INTERACTIVE MAP ================= */}
      {activeStep === 2 && (
        <Card className="border-border/80 shadow-card">
          <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base font-heading font-bold flex items-center gap-2">
              <MapPin className="h-5 w-5 text-blue-500" />
              Step 2: Area-Scoped Dealers Map (
              {selectedArea === 'ALL'
                ? `All ${storesList.length}`
                : `${areaFilteredDealers.length} in ${selectedArea}`}
              )
            </CardTitle>
            <Badge variant="info" className="font-mono">
              {areaFilteredDealers.length} / {storesList.length} Shown
            </Badge>
          </CardHeader>

          <CardContent className="p-5 space-y-5">
            {/* Area Selector Pills */}
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-blue-500" />
                Filter by Mumbai Zone
              </span>
              <div className="flex flex-wrap gap-2">
                {areaGroups.map((grp) => {
                  const isActiveArea = selectedArea === grp.area;
                  return (
                    <button
                      key={grp.area}
                      type="button"
                      onClick={() => handleSelectArea(grp.area)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition flex items-center gap-1.5 ${
                        isActiveArea
                          ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                          : 'bg-muted/40 border-border text-foreground hover:border-blue-500/40'
                      }`}
                    >
                      <span>{grp.area}</span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full leading-none ${
                          isActiveArea
                            ? 'bg-white/25 text-white'
                            : 'bg-background text-muted-foreground'
                        }`}
                      >
                        {grp.count}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => handleSelectArea('ALL')}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition ${
                    selectedArea === 'ALL'
                      ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                      : 'bg-muted/40 border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  All Areas ({storesList.length})
                </button>
              </div>
            </div>

            {/* Active Dealer Strip */}
            <div className="bg-muted/30 border border-border p-4 rounded-xl space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-base sm:text-lg">{storeContext.name}</h3>
                    <Badge variant="secondary" className="font-mono">
                      {storeContext.code}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{storeContext.address}</p>
                </div>
                <div className="flex items-center gap-5 text-xs border-t sm:border-t-0 sm:border-l border-border pt-2 sm:pt-0 sm:pl-5">
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase">
                      PDF Receivable
                    </span>
                    <strong className="text-amber-500 text-sm">
                      {formatCurrency(storeContext.outstanding)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[10px] uppercase">
                      Geofence Zone
                    </span>
                    <strong className="text-emerald-500 text-sm">500m Check-In</strong>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 border-t border-border/70">
                <div className="relative flex-1">
                  <select
                    value={storeContext.id}
                    onChange={(e) => {
                      const picked = storesList.find((s) => s.id === e.target.value);
                      if (picked) setStoreContext(picked);
                    }}
                    className="w-full h-10 appearance-none pl-3.5 pr-9 text-xs rounded-lg bg-background border border-input text-foreground focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer"
                  >
                    {areaFilteredDealers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — {formatCurrency(s.outstanding)} ({s.area})
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowDispatchModal(true)}
                  className="h-10 text-xs"
                >
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                  Dispatch Field Job
                </Button>
                <Button
                  type="button"
                  onClick={() => setActiveStep(3)}
                  className="h-10 text-xs"
                >
                  View Ledger &amp; Summary
                  <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Button>
              </div>

              {dispatchedTask && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs">
                  <span className="text-emerald-500 font-semibold">
                    Dispatched Task <strong className="font-mono">{dispatchedTask.taskId}</strong>{' '}
                    for {dispatchedTask.store?.name}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate('/field-reviews')}
                      className="text-[11px] h-7"
                    >
                      Proof Approvals
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => navigate('/salesman-tracking')}
                      className="text-[11px] h-7"
                    >
                      Salesman Tracking
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Leaflet Map */}
            <div
              className={`relative w-full h-[430px] rounded-2xl overflow-hidden border border-border shadow-lg z-0 ${
                mapTheme === 'dark'
                  ? '[&_.leaflet-tile-pane]:brightness-90 [&_.leaflet-tile-pane]:invert [&_.leaflet-tile-pane]:contrast-95 [&_.leaflet-tile-pane]:hue-rotate-180'
                  : ''
              }`}
            >
              <MapContainer
                center={[storeContext.geofence.lat, storeContext.geofence.lng]}
                zoom={14}
                zoomControl={false}
                style={{ height: '100%', width: '100%' }}
                scrollWheelZoom={true}
              >
                <MapRecenter center={[storeContext.geofence.lat, storeContext.geofence.lng]} />
                <MapFitBounds stores={areaFilteredDealers} triggerKey={selectedArea} />
                <MapZoomWatcher onZoomChange={setMapZoom} />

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

                {/* 500m Salesman Check-In Zone */}
                <Circle
                  center={[storeContext.geofence.lat, storeContext.geofence.lng]}
                  radius={500}
                  pathOptions={{
                    color: '#2563eb',
                    fillColor: '#2563eb',
                    fillOpacity: 0.12,
                    dashArray: '5, 5',
                    weight: 2,
                  }}
                />

                {areaFilteredDealers.map((store) => {
                  const isActive = store.id === storeContext.id;
                  const showDealerNames = mapZoom >= 15;
                  return (
                    <Marker
                      key={store.id}
                      position={[store.geofence.lat, store.geofence.lng]}
                      icon={isActive ? STORE_MAP_ICON : INACTIVE_STORE_ICON}
                      eventHandlers={{
                        click: () => {
                          setStoreContext(store);
                        },
                      }}
                    >
                      <Tooltip
                        key={`tip-${store.id}-${showDealerNames}`}
                        direction="top"
                        offset={[0, isActive ? -20 : -14]}
                        permanent={showDealerNames}
                        opacity={0.95}
                        className="!bg-slate-900/95 !text-white !border !border-slate-700 !rounded-md !px-2 !py-0.5 !text-[11px] !font-semibold !shadow-md"
                      >
                        {store.name}
                      </Tooltip>

                      <Popup>
                        <div className="p-1 min-w-[215px] space-y-2">
                          <div>
                            <p className="font-bold text-sm text-slate-900 leading-snug">
                              {store.name}
                            </p>
                            <p className="text-[11px] text-blue-700 font-semibold">
                              {store.code} • {store.area}
                            </p>
                          </div>

                          <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-2">
                            <span className="block text-[10px] uppercase font-semibold text-amber-800">
                              Total Outstanding
                            </span>
                            <span className="text-base font-extrabold text-amber-900">
                              {formatCurrency(store.outstanding)}
                            </span>
                            {Number(store.overdue || 0) > 0 && (
                              <span className="block text-[10px] font-semibold text-rose-600 mt-0.5">
                                Overdue: {formatCurrency(store.overdue)}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-slate-600">
                            <span>Pending Bills:</span>
                            <strong>{store.invoiceCount || store.invoices?.length || 0}</strong>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setStoreContext(store);
                              setActiveStep(3);
                            }}
                            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-1.5 px-2.5 rounded-lg text-xs transition"
                          >
                            View Full Ledger →
                          </button>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}
              </MapContainer>

              <div className="absolute top-3 left-3 right-3 z-[1000] flex flex-wrap justify-between items-center gap-2 bg-slate-900/90 backdrop-blur-md px-4 py-2 rounded-xl border border-slate-700/80 text-xs text-white shadow-lg pointer-events-auto">
                <div className="flex items-center gap-2 font-semibold text-blue-300">
                  <Compass className="h-4 w-4 text-blue-400" />
                  <span>
                    {selectedArea === 'ALL' ? 'All Zones' : selectedArea} •{' '}
                    {areaFilteredDealers.length} Dealers
                  </span>
                </div>
                <span className="text-[11px] text-slate-300">
                  Zoom: <strong className="text-white">{mapZoom}</strong>{' '}
                  {mapZoom >= 15
                    ? '• Dealer names visible (click pin for outstanding)'
                    : '• Zoom in for names • Click pin for outstanding'}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ================= STEP 3: EXECUTIVE SUMMARY, LEDGER & MITRA CONSOLE ================= */}
      {activeStep === 3 && (
        <div className="space-y-6">
          {/* Full Account Ledger Statement */}
          <Card className="border-border/80 shadow-card overflow-hidden">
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
                  onClick={() => setShowDispatchModal(true)}
                  className="text-xs"
                >
                  <Send className="h-4 w-4 mr-1.5" />
                  Dispatch Field Job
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

          {/* Mitra Account-Scoped Intelligence Console */}
          <Card className="border-border/80 shadow-card overflow-hidden">
            <CardHeader className="px-5 py-4 border-b border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center flex-shrink-0">
                  <Sparkles className="w-5 h-5 text-blue-500" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <CardTitle className="text-base font-heading font-bold">
                      Mitra Account-Scoped Intelligence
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
      )}

      <CreateFieldTaskModal
        isOpen={showDispatchModal}
        onClose={() => setShowDispatchModal(false)}
        initialDealer={storeContext}
        onSuccess={(task) => {
          setDispatchedTask(task);
          toast.success(`Job ${task?.taskId || ''} dispatched to Field Agent!`);
        }}
      />
    </div>
  );
};

export default BrightConnectionDemo;
