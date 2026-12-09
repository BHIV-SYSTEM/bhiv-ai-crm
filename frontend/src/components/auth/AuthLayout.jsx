import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Sun,
  Moon,
  Truck,
  Bot,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';

const AuthLayout = ({ children, title, subtitle }) => {
  const { isDark, toggleTheme } = useTheme();

  const highlights = [
    {
      icon: Truck,
      title: 'Unified CRM & Logistics',
      desc: 'Orders, inventory, suppliers, and dispatch in real time',
      tone: 'bg-blue-500/15 border-blue-500/25 text-blue-500',
    },
    {
      icon: MapPin,
      title: '500m Salesman Field Tracking',
      desc: 'Live shop check-ins, photo proofs, payments & order notes',
      tone: 'bg-emerald-500/15 border-emerald-500/25 text-emerald-500',
    },
    {
      icon: Bot,
      title: 'AI Agents, RL & Mitra Intelligence',
      desc: 'Autonomous workflows, restock alerts & ledger Q&A',
      tone: 'bg-indigo-500/15 border-indigo-500/25 text-indigo-500',
    },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between p-4 sm:p-6 relative overflow-hidden transition-colors duration-300">
      {/* Subtle Ambient Background */}
      <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden">
        <div className="absolute -top-40 -left-32 w-[480px] h-[480px] rounded-full bg-blue-500/10 dark:bg-blue-600/15 blur-[120px]" />
        <div className="absolute bottom-0 -right-32 w-[460px] h-[460px] rounded-full bg-emerald-500/10 dark:bg-emerald-500/12 blur-[120px]" />
      </div>

      {/* Top Bar */}
      <div className="w-full max-w-6xl mx-auto flex items-center justify-between">
        <Link
          to="/welcome"
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-muted-foreground hover:text-foreground transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-border bg-card hover:bg-muted text-xs font-semibold text-foreground transition"
        >
          {isDark ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span>Light</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-blue-600" />
              <span>Dark</span>
            </>
          )}
        </button>
      </div>

      {/* Main Split Card Area */}
      <div className="w-full max-w-6xl mx-auto grid lg:grid-cols-12 gap-8 lg:gap-12 items-center my-8">
        {/* Left side - Branding */}
        <div className="hidden lg:block lg:col-span-6 space-y-7">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 via-blue-500 to-emerald-500 shadow-lg shadow-blue-500/25 flex items-center justify-center text-white font-heading font-extrabold text-2xl">
              S
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-heading font-extrabold tracking-tight">SETU</h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-500/15 text-blue-500 border border-blue-500/25">
                  ENTERPRISE
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                AI CRM, Logistics &amp; Field Operations
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-4xl font-heading font-extrabold tracking-tight leading-tight">
              {title || 'Welcome Back'}
            </h2>
            <p className="text-base text-muted-foreground leading-relaxed max-w-md">
              {subtitle ||
                'Sign in to access your role-isolated workspace across operations, inventory, and field sales.'}
            </p>
          </div>

          <div className="space-y-3.5 pt-2">
            {highlights.map((h) => {
              const Icon = h.icon;
              return (
                <div
                  key={h.title}
                  className="flex items-center gap-4 p-3.5 rounded-2xl border border-border/70 bg-card/60 backdrop-blur-sm"
                >
                  <div
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center flex-shrink-0 ${h.tone}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm">{h.title}</h3>
                    <p className="text-xs text-muted-foreground">{h.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right side - Auth Form Card */}
        <div className="w-full lg:col-span-6">
          <div className="rounded-[1.5rem] bg-gradient-to-br from-blue-500/20 via-border to-emerald-500/20 p-[1px] shadow-2xl">
            <div className="bg-card rounded-[1.45rem] p-6 sm:p-9">
              {/* Mobile Logo */}
              <div className="lg:hidden flex items-center justify-center gap-3 mb-6">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-blue-600 to-emerald-500 shadow-md flex items-center justify-center text-white font-heading font-extrabold text-lg">
                  S
                </div>
                <div>
                  <h1 className="text-xl font-heading font-extrabold tracking-tight">SETU</h1>
                  <p className="text-xs text-muted-foreground">Enterprise CRM</p>
                </div>
              </div>

              {children}
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="w-full max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          Role-isolated JWT authentication
        </span>
        <span>© {new Date().getFullYear()} SETU CRM. All rights reserved.</span>
      </div>
    </div>
  );
};

export default AuthLayout;
