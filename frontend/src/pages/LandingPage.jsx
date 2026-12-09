import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Sun,
  Moon,
  MapPin,
  ShieldCheck,
  BellRing,
  FileText,
  IndianRupee,
  Sparkles,
  CheckCircle2,
  Users,
  Truck,
  BarChart3,
  Smartphone,
  LogIn,
  Layers,
  Radar,
  Bot,
  Activity,
  Store,
  ChevronRight,
  Package,
  Brain,
  Mail,
  ShoppingCart,
  Building2,
  Cpu,
} from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';

function useRevealOnScroll() {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { ref, visible };
}

const Reveal = ({ children, className = '', delay = 0 }) => {
  const { ref, visible } = useRevealOnScroll();
  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`transition-all duration-700 ease-out ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
      } ${className}`}
    >
      {children}
    </div>
  );
};

const PLATFORM_SUITES = [
  {
    id: 'crm_logistics',
    badge: 'CRM & Logistics',
    title: 'Unified CRM, Inventory, Suppliers & Order Lifecycle',
    description:
      'Manage customer accounts, product catalogs, warehouse stock thresholds, automated supplier restock emails, and end-to-end order fulfillment from one centralized operational hub.',
    bullets: [
      'Real-time inventory tracking with low-stock threshold alerts & restock triggers',
      'Supplier directory, product showcase, and automated procurement workflows',
      'Executive KPIs covering orders, revenue, stock valuation, and domain telemetry',
    ],
    icon: Package,
    accent: 'text-blue-500 bg-blue-500/15 border-blue-500/30',
  },
  {
    id: 'ai_automation',
    badge: 'AI & Automation',
    title: 'Autonomous AI Agents, RL Optimization & EMS Workflows',
    description:
      'Deploy intelligent logistics, procurement, and delivery agents backed by Reinforcement Learning feedback loops, automated email communication (EMS), and Mitra conversational AI queries.',
    bullets: [
      'AI Decision Engine & RL feedback system optimizing routing and stock actions',
      'EMS automated supplier & customer email notifications with full audit logs',
      'Mitra AI assistant for instant natural-language queries across CRM & finance',
    ],
    icon: Brain,
    accent: 'text-indigo-500 bg-indigo-500/15 border-indigo-500/30',
  },
  {
    id: 'field_finance',
    badge: 'Field Sales & Tally',
    title: '500m GPS Salesman Check-Ins & Tally PDF Ledger Sync',
    description:
      'Ingest Tally / BizAnalyst receivable PDFs onto an interactive map, verify salesman visits within 500m, unlock customer outstanding details, and collect payments & order notes live.',
    bullets: [
      'One-click Tally PDF parsing with zoom-aware map pins & CSV ledger export',
      '500m geofence check-in with shop photo capture, Cash/UPI entry & order notes',
      'Real-time Admin Web Push (phone) & in-app bell alerts on every field update',
    ],
    icon: MapPin,
    accent: 'text-emerald-500 bg-emerald-500/15 border-emerald-500/30',
  },
  {
    id: 'ecosystem',
    badge: 'Connected Ecosystem',
    title: 'Seamless SSO with AI Artha, Sampada & Infiverse',
    description:
      'Connect operations directly with your accounting, HR, and monitoring stack via secure single sign-on, event lineage tracking, and isolated role-based portals.',
    bullets: [
      'AI Artha integration for live invoices, GST breakdowns & financial sync',
      'Embedded Sampada & Infiverse Monitoring workspaces inside SETU',
      'Strict role isolation across Admin, Manager, Salesman, Customer & Seller',
    ],
    icon: Cpu,
    accent: 'text-amber-500 bg-amber-500/15 border-amber-500/30',
  },
];

const CAPABILITY_CARDS = [
  {
    icon: BarChart3,
    title: 'Executive CRM & Analytics',
    desc: 'Track orders, accounts, revenue trends, and multi-domain activity in real time.',
    tone: 'text-blue-500 bg-blue-500/15 border-blue-500/25',
  },
  {
    icon: Package,
    title: 'Inventory & Supplier Ops',
    desc: 'Monitor stock quantities, min thresholds, restock requests, and supplier catalogs.',
    tone: 'text-sky-500 bg-sky-500/15 border-sky-500/25',
  },
  {
    icon: Bot,
    title: 'AI Agents & RL Engine',
    desc: 'Autonomous procurement, delivery decisions, RL learning, and Mitra AI Q&A.',
    tone: 'text-indigo-500 bg-indigo-500/15 border-indigo-500/25',
  },
  {
    icon: Mail,
    title: 'EMS & Push Notifications',
    desc: 'Automated SMTP email workflows plus real-time mobile Web Push & bell alerts.',
    tone: 'text-amber-500 bg-amber-500/15 border-amber-500/25',
  },
  {
    icon: MapPin,
    title: 'Field Salesman Tracking',
    desc: '500m GPS shop check-ins, storefront photos, Cash/UPI payments, and order notes.',
    tone: 'text-emerald-500 bg-emerald-500/15 border-emerald-500/25',
  },
  {
    icon: FileText,
    title: 'Tally PDF & AI Artha',
    desc: 'Ingest receivable PDFs, export ledger CSVs, and sync live invoices with AI Artha.',
    tone: 'text-teal-500 bg-teal-500/15 border-teal-500/25',
  },
  {
    icon: ShoppingCart,
    title: 'Customer Self-Service',
    desc: 'Catalog ordering, live shipment milestones, invoice views, and online Pay Now.',
    tone: 'text-purple-500 bg-purple-500/15 border-purple-500/25',
  },
  {
    icon: Truck,
    title: 'Seller & Dispatch Portal',
    desc: 'Dedicated fulfillment workspace for shipping partners to dispatch & update orders.',
    tone: 'text-rose-500 bg-rose-500/15 border-rose-500/25',
  },
];

const ROLE_CARDS = [
  {
    role: 'Admin & Manager',
    tag: 'Executive Suite',
    icon: ShieldCheck,
    tone: 'text-blue-500 bg-blue-500/10 border-blue-500/25',
    desc: 'Complete operational control across CRM, inventory, AI agents, users, and field teams.',
    items: [
      'Executive dashboard, reports, CRM & supplier management',
      'AI Agents, RL Learning, EMS Automation & Mitra AI Query',
      'Salesman Tracking, Phone Push Alerts & User Management',
      'Embedded AI Artha, Sampada & Infiverse Monitoring',
    ],
  },
  {
    role: 'Salesman',
    tag: 'Field Sales Portal',
    icon: Store,
    tone: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/25',
    desc: 'Mobile-first field workspace for visiting retail shops, collecting dues, and taking orders.',
    items: [
      'Interactive map of all shops synced from Tally PDF',
      '500m GPS radius check-in with live distance tracker',
      'Instant unlock of shop bills, overdue & transaction history',
      'Upload shop photos, record Cash/UPI payments & order notes',
    ],
  },
  {
    role: 'Customer',
    tag: 'Customer Portal',
    icon: ShoppingCart,
    tone: 'text-indigo-500 bg-indigo-500/10 border-indigo-500/25',
    desc: 'Self-service storefront to place orders, track deliveries, and manage invoices.',
    items: [
      'Browse live product catalog & place purchase orders',
      'Real-time order status & courier milestone tracking',
      'View ARTHA-synced invoices, GST details & Pay Now',
      'Dedicated customer account & notification center',
    ],
  },
  {
    role: 'Seller',
    tag: 'Seller & Dispatch',
    icon: Truck,
    tone: 'text-amber-500 bg-amber-500/10 border-amber-500/25',
    desc: 'Focused fulfillment workspace for delivery and shipping partners with isolated access.',
    items: [
      'View assigned orders & printable dispatch invoices',
      'Manage shipping workflows & assign tracking updates',
      'Update parcel status from dispatched to delivered',
      'Real-time operational notifications for new dispatches',
    ],
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Configure Catalog, Ledgers & Team',
    desc: 'Manage products, suppliers, and Tally PDF receivables, then provision isolated credentials for Managers, Salesmen, Sellers, and Customers.',
    icon: Layers,
    color: 'from-blue-600 to-indigo-600',
  },
  {
    step: '02',
    title: 'Automate Fulfillment & Field Visits',
    desc: 'Customers place orders, Sellers dispatch shipments, AI Agents monitor inventory, and Salesmen check in at shops within a 500m GPS radius.',
    icon: Radar,
    color: 'from-emerald-500 to-teal-600',
  },
  {
    step: '03',
    title: 'Live Sync, Alerts & AI Insights',
    desc: 'Every payment, order note, restock event, and delivery update reflects across dashboards, AI Artha ledgers, and Admin mobile push alerts.',
    icon: Smartphone,
    color: 'from-amber-500 to-orange-600',
  },
];

export const LandingPage = () => {
  const { isDark, toggleTheme } = useTheme();
  const [activeSuiteId, setActiveSuiteId] = useState('crm_logistics');
  const [animTick, setAnimTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setAnimTick((t) => (t + 1) % 4);
    }, 1800);
    return () => clearInterval(timer);
  }, []);

  const gpsSteps = [
    { x: '18%', y: '68%', label: 'Route Active • 340m to Shop' },
    { x: '38%', y: '48%', label: 'Approaching • 210m' },
    { x: '58%', y: '52%', label: 'Within 500m Zone ✓' },
    { x: '76%', y: '31%', label: 'Checked In • Ledger Live ✓' },
  ];
  const currentGps = gpsSteps[animTick];

  const dataSyncSteps = [
    { label: 'Syncing Orders & Stock', value: 'Live Stream', pct: '45%', bars: [38, 68, 52, 84, 58] },
    { label: 'AI Agents & RL Active', value: 'Verified ✓', pct: '68%', bars: [62, 44, 88, 66, 92] },
    { label: 'Ledger & Payment Sync', value: 'Synced ✓', pct: '86%', bars: [50, 86, 60, 95, 72] },
    { label: 'All Portals Updated', value: '100% Live', pct: '100%', bars: [80, 58, 94, 76, 98] },
  ];
  const currentDataSync = dataSyncSteps[animTick];

  const activeSuite =
    PLATFORM_SUITES.find((f) => f.id === activeSuiteId) || PLATFORM_SUITES[0];
  const ActiveSuiteIcon = activeSuite.icon;

  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-blue-500/20 overflow-x-hidden transition-colors duration-300">
      {/* Layered Ambient Backdrop */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10">
        <div className="absolute -top-48 -left-40 w-[600px] h-[600px] rounded-full bg-blue-500/10 dark:bg-blue-600/15 blur-[130px] animate-pulse-slow" />
        <div className="absolute top-1/3 -right-40 w-[540px] h-[540px] rounded-full bg-emerald-500/10 dark:bg-emerald-500/12 blur-[130px] animate-pulse-slow" />
        <div className="absolute bottom-0 left-1/3 w-[480px] h-[480px] rounded-full bg-indigo-500/5 dark:bg-indigo-500/10 blur-[120px]" />
        <div
          className="absolute inset-0 opacity-[0.035] dark:opacity-[0.055]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)',
            backgroundSize: '26px 26px',
          }}
        />
      </div>

      {/* 1. Sticky Glassmorphic Navbar */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 via-blue-500 to-emerald-500 flex items-center justify-center text-white font-bold text-sm shadow-md shadow-blue-500/25 group-hover:scale-105 transition-transform">
              S
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-heading font-extrabold text-base tracking-tight">
                  SETU
                </span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/25">
                  CRM
                </span>
              </div>
              <p className="text-[10px] text-muted-foreground leading-none hidden sm:block">
                Enterprise AI CRM &amp; Logistics Suite
              </p>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-xs font-semibold text-muted-foreground">
            <a href="#capabilities" className="hover:text-foreground transition">
              All Features
            </a>
            <a href="#platform-suites" className="hover:text-foreground transition">
              Platform Suites
            </a>
            <a href="#roles" className="hover:text-foreground transition">
              Roles &amp; Portals
            </a>
            <a href="#workflow" className="hover:text-foreground transition">
              Workflow
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition active:scale-95"
            >
              {isDark ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-blue-600" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <Link
              to="/auth/login"
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-md shadow-blue-600/25 transition active:scale-95"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </Link>
          </div>
        </div>
      </header>

      {/* 2. Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Hero Copy */}
          <div className="lg:col-span-6 space-y-6 animate-fade-up">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/25 text-blue-600 dark:text-blue-400 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              <Sparkles className="w-3.5 h-3.5" />
              <span>SETU v2.4 • Enterprise AI CRM, Logistics &amp; Field Ops</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.4rem] font-heading font-extrabold tracking-tight leading-[1.06]">
              One Intelligent Platform for{' '}
              <span className="bg-gradient-to-r from-blue-600 via-sky-500 to-emerald-500 bg-clip-text text-transparent">
                CRM, Supply Chain &amp; Field Sales
              </span>
              .
            </h1>

            <p className="text-base sm:text-lg text-muted-foreground leading-relaxed max-w-xl">
              Connect inventory, suppliers, AI decision agents, customer ordering, seller
              dispatch, Tally receivables, and 500m GPS salesman tracking — tailored for
              every role in your organization.
            </p>

            {/* Primary Sign In & Explore CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/auth/login"
                className="inline-flex items-center justify-center gap-2 h-12 px-7 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-lg shadow-blue-600/25 transition hover:-translate-y-0.5 active:translate-y-0"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In to Workspace</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <a
                href="#roles"
                className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl border border-border bg-card hover:bg-muted font-semibold text-sm text-foreground transition hover:-translate-y-0.5"
              >
                <Users className="w-4 h-4 text-blue-500" />
                <span>Explore Roles &amp; Portals</span>
              </a>
            </div>

            {/* Platform Highlights */}
            <div className="grid grid-cols-3 gap-4 pt-5 border-t border-border/70 max-w-lg">
              <div>
                <p className="text-xl sm:text-2xl font-bold font-heading">5 Roles</p>
                <p className="text-xs text-muted-foreground">Isolated Portals</p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-bold font-heading text-emerald-500">
                  AI + RL
                </p>
                <p className="text-xs text-muted-foreground">Autonomous Decisions</p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-bold font-heading text-blue-500">
                  Live Sync
                </p>
                <p className="text-xs text-muted-foreground">Tally, Artha &amp; GPS</p>
              </div>
            </div>
          </div>

          {/* Hero Visual Frame with Moving Location Animation */}
          <div className="lg:col-span-6 relative">
            <div className="rounded-[1.75rem] bg-gradient-to-br from-blue-500/30 via-border to-emerald-500/30 p-[1.5px] shadow-2xl animate-scale-in">
              <div className="rounded-[1.68rem] bg-card/90 backdrop-blur-xl p-2.5 relative">
                <div className="flex items-center justify-between px-3 py-2 mb-2 rounded-xl bg-muted/40 border border-border/60 text-[11px] text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
                  </div>
                  <span className="font-mono font-medium flex items-center gap-1.5">
                    <Activity className="w-3 h-3 text-emerald-500" />
                    setu-enterprise • live telemetry
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 font-semibold">
                    Online
                  </span>
                </div>

                <div className="rounded-2xl overflow-hidden bg-slate-950 relative">
                  <img
                    src="/setu-hero-visual.jpg"
                    alt="SETU Enterprise AI CRM, Logistics and Field Operations Command Center"
                    className="w-full h-[290px] sm:h-[370px] object-cover transition-transform duration-700 hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent pointer-events-none" />

                  {/* Animated GPS Route & Moving Location Marker */}
                  <div className="absolute inset-0 pointer-events-none">
                    <svg
                      viewBox="0 0 400 220"
                      className="w-full h-full opacity-90"
                      preserveAspectRatio="none"
                    >
                      <path
                        d="M 75 155 Q 150 95 225 125 T 315 70"
                        fill="none"
                        stroke="rgba(56, 189, 248, 0.25)"
                        strokeWidth="3"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 75 155 Q 150 95 225 125 T 315 70"
                        fill="none"
                        stroke="#34d399"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        className="animate-dash-flow"
                      />
                    </svg>

                    <div className="absolute right-[18%] top-[27%] flex items-center justify-center">
                      <span className="w-11 h-11 rounded-full border-2 border-emerald-400/70 bg-emerald-500/15 animate-radar-ping" />
                      <span className="absolute w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-white shadow-[0_0_12px_#34d399]" />
                    </div>

                    <div
                      style={{
                        left: currentGps.x,
                        top: currentGps.y,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className="absolute transition-all duration-1000 ease-in-out"
                    >
                      <div className="relative flex items-center justify-center">
                        <span className="w-8 h-8 rounded-full bg-blue-500/40 animate-ping absolute" />
                        <span className="w-4 h-4 rounded-full bg-blue-500 border-2 border-white shadow-[0_0_16px_#3b82f6] flex items-center justify-center">
                          <span className="w-1.5 h-1.5 rounded-full bg-white" />
                        </span>
                      </div>
                    </div>

                    <div className="absolute bottom-3 left-3 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 backdrop-blur-md border border-slate-700/80 text-[11px] text-white shadow-lg">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span className="font-mono text-slate-200 transition-all duration-500">
                        {currentGps.label}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bottom Telemetry Cards (Zero overlap with image or window chrome) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2.5">
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-muted/40 border border-border/70">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-500 flex-shrink-0">
                      <Bot className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">
                        AI &amp; RL Orchestration
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        Smart restock, dispatch &amp; Mitra Q&amp;A
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-muted/40 border border-border/70">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500 flex-shrink-0">
                      <IndianRupee className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">
                        Orders, Invoices &amp; Field Pay
                      </p>
                      <p className="text-[11px] text-emerald-500 font-semibold truncate">
                        Synced across all portals ✓
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Complete Features & Modules Grid (All 8 Capabilities) */}
      <section
        id="capabilities"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 border-t border-border/60"
      >
        <Reveal>
          <div className="text-center max-w-2xl mx-auto space-y-2 mb-10">
            <span className="text-xs font-bold uppercase tracking-widest text-blue-500">
              Complete Feature Suite
            </span>
            <h2 className="text-2xl sm:text-3xl font-heading font-bold">
              Every Module You Need Across Operations, Finance &amp; Field
            </h2>
            <p className="text-sm text-muted-foreground">
              SETU brings together CRM, warehouse inventory, autonomous AI agents, customer
              commerce, seller dispatch, Tally ledgers, and field sales tracking.
            </p>
          </div>
        </Reveal>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {CAPABILITY_CARDS.map((card, i) => {
            const Icon = card.icon;
            return (
              <Reveal key={card.title} delay={i * 60}>
                <div className="group h-full p-5 rounded-2xl border border-border/80 bg-card hover:border-blue-500/40 hover:-translate-y-1 transition-all duration-300 shadow-card">
                  <div
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center mb-4 group-hover:scale-110 transition-transform ${card.tone}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-heading font-bold text-base mb-1.5">{card.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{card.desc}</p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* 4. Interactive Platform Suite Showcase */}
      <section
        id="platform-suites"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 border-t border-border/60"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <Reveal className="lg:col-span-6 space-y-5">
            <span className="text-xs font-bold uppercase tracking-widest text-emerald-500">
              Platform Deep Dive
            </span>
            <h2 className="text-2xl sm:text-3xl font-heading font-bold">
              Connected Intelligence Across Every Department
            </h2>

            <div className="flex flex-wrap gap-2">
              {PLATFORM_SUITES.map((f) => {
                const active = f.id === activeSuiteId;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActiveSuiteId(f.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                    }`}
                  >
                    {f.badge}
                  </button>
                );
              })}
            </div>

            <div
              key={activeSuite.id}
              className="p-6 rounded-2xl border border-border/80 bg-card shadow-card space-y-4 animate-fade-in"
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center ${activeSuite.accent}`}
                >
                  <ActiveSuiteIcon className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-heading font-bold">{activeSuite.title}</h3>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {activeSuite.description}
              </p>
              <ul className="space-y-2 pt-1">
                {activeSuite.bullets.map((b) => (
                  <li key={b} className="flex items-center gap-2 text-xs font-medium">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>

          <Reveal className="lg:col-span-6" delay={120}>
            <div className="rounded-[1.75rem] bg-gradient-to-br from-emerald-500/25 via-border to-blue-500/25 p-[1.5px] shadow-2xl group">
              <div className="rounded-[1.68rem] bg-card p-2.5 overflow-hidden">
                <div className="rounded-2xl overflow-hidden bg-slate-950 relative">
                  <img
                    src="/setu-field-tracking.jpg"
                    alt="SETU Cloud Sync, Orders, Payments and Field Telemetry"
                    className="w-full h-[300px] sm:h-[380px] object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/15 to-transparent pointer-events-none" />

                  <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2 pointer-events-none">
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 backdrop-blur-md border border-slate-700/80 text-[11px] text-white shadow-lg">
                      <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping" />
                      <span className="font-mono">SETU Cloud → Real-Time Sync</span>
                    </div>
                    <div className="px-2.5 py-1 rounded-xl bg-emerald-500/20 backdrop-blur-md border border-emerald-400/40 text-[11px] font-bold text-emerald-300 shadow-lg">
                      All Modules Active
                    </div>
                  </div>

                  {/* Animated Data Stream + Wave Bars */}
                  <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-3 pointer-events-none">
                    <div className="flex-1 rounded-xl bg-slate-900/90 backdrop-blur-md border border-slate-700/80 p-2.5 text-white shadow-lg space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] text-slate-300 font-mono">
                        <span>{currentDataSync.label}</span>
                        <span className="text-emerald-400 font-bold">
                          {currentDataSync.value}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden relative">
                        <div
                          style={{ width: currentDataSync.pct }}
                          className="h-full rounded-full bg-gradient-to-r from-blue-500 via-sky-400 to-emerald-400 transition-all duration-1000 ease-out"
                        />
                      </div>
                    </div>

                    <div className="flex items-end gap-1.5 px-3 py-2 rounded-xl bg-slate-900/90 backdrop-blur-md border border-slate-700/80 h-12 shadow-lg">
                      {currentDataSync.bars.map((heightPct, idx) => (
                        <span
                          key={idx}
                          style={{ height: `${Math.round((heightPct / 100) * 28)}px` }}
                          className={`w-1.5 rounded-full transition-all duration-700 ease-out ${
                            idx % 2 === 0 ? 'bg-blue-400' : 'bg-emerald-400'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 5. Detailed Role-Based Portals Showcase */}
      <section
        id="roles"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 border-t border-border/60"
      >
        <Reveal>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div className="space-y-2 max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-widest text-indigo-500">
                Role-Based Architecture
              </span>
              <h2 className="text-2xl sm:text-3xl font-heading font-bold">
                Dedicated Workspaces &amp; Permissions for Every Role
              </h2>
              <p className="text-sm text-muted-foreground">
                One unified login automatically routes each user to their role-restricted
                portal with strict data boundaries.
              </p>
            </div>
            <Link
              to="/auth/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex-shrink-0"
            >
              <span>Sign in with your role credentials</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </Reveal>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {ROLE_CARDS.map((rc, i) => {
            const Icon = rc.icon;
            return (
              <Reveal key={rc.role} delay={i * 75}>
                <div className="h-full p-6 rounded-2xl border border-border/80 bg-card hover:border-blue-500/40 transition-all hover:-translate-y-1 shadow-card space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-11 h-11 rounded-xl border flex items-center justify-center flex-shrink-0 ${rc.tone}`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-heading font-bold text-lg">{rc.role}</h3>
                        <p className="text-xs text-muted-foreground">{rc.desc}</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-muted text-muted-foreground whitespace-nowrap">
                      {rc.tag}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-border/60">
                    {rc.items.map((it) => (
                      <div
                        key={it}
                        className="text-xs text-muted-foreground flex items-start gap-2"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0 mt-0.5" />
                        <span>{it}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* 6. 3-Step Workflow */}
      <section
        id="workflow"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 border-t border-border/60"
      >
        <Reveal>
          <div className="text-center max-w-xl mx-auto space-y-2 mb-10">
            <span className="text-xs font-bold uppercase tracking-widest text-blue-500">
              End-to-End Flow
            </span>
            <h2 className="text-2xl sm:text-3xl font-heading font-bold">
              How SETU Runs Your Entire Operation
            </h2>
          </div>
        </Reveal>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {WORKFLOW_STEPS.map((item, i) => {
            const Icon = item.icon;
            return (
              <Reveal key={item.step} delay={i * 90}>
                <div className="h-full p-6 rounded-2xl border border-border/80 bg-card hover:border-blue-500/40 transition-all hover:-translate-y-1 shadow-card space-y-3">
                  <div className="flex items-center justify-between">
                    <div
                      className={`w-11 h-11 rounded-xl bg-gradient-to-br ${item.color} text-white flex items-center justify-center shadow-md`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="font-mono text-2xl font-extrabold text-muted-foreground/30">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="font-heading font-bold text-base">{item.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{item.desc}</p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* 7. Bottom CTA Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <Reveal>
          <div className="rounded-3xl border border-border/80 bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950 text-white p-8 sm:p-12 shadow-2xl relative overflow-hidden">
            <div className="absolute -right-20 -top-20 w-72 h-72 rounded-full bg-blue-500/20 blur-3xl pointer-events-none" />
            <div className="absolute -left-16 -bottom-16 w-64 h-64 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />
            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  <Building2 className="w-4 h-4" />
                  <span>SETU Enterprise Suite • Ready to Deploy</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-heading font-extrabold">
                  Access Your SETU Workspace Now
                </h2>
                <p className="text-sm text-slate-300">
                  Sign in with your Admin, Manager, Salesman, Customer, or Seller credentials
                  to enter your dedicated portal.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 flex-shrink-0">
                <Link
                  to="/auth/login"
                  className="inline-flex items-center gap-2 h-12 px-7 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm shadow-lg shadow-blue-600/30 transition hover:-translate-y-0.5"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Sign In Now</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Footer */}
      <footer className="border-t border-border/70 py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} SETU CRM — Enterprise AI CRM, Logistics &amp; Field Operations.</p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={toggleTheme}
              className="hover:text-foreground transition inline-flex items-center gap-1"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{isDark ? 'Light Theme' : 'Dark Theme'}</span>
            </button>
            <Link to="/auth/login" className="hover:text-foreground transition">
              Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
