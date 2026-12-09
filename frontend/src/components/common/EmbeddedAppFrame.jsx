import React, { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Maximize2,
  Minimize2,
  RefreshCw,
  Cpu,
  Loader2,
  Monitor,
} from 'lucide-react';
import Button from './ui/Button';
import { cn } from '@/utils/helpers';

export const EmbeddedAppFrame = ({
  id,
  title,
  subtitle,
  badgeText,
  icon: HeaderIcon = Cpu,
  src,
  loading: externalLoading = false,
  onReload,
  onOpenNewTab,
  footerNote = null,
  extraBadges = null,
  allow = 'fullscreen; clipboard-write; storage-access',
}) => {
  const containerRef = useRef(null);
  const iframeRef = useRef(null);

  const [isTheaterFullscreen, setIsTheaterFullscreen] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [frameLoaded, setFrameLoaded] = useState(false);

  // Reset loaded indicator whenever src changes
  useEffect(() => {
    setFrameLoaded(false);
  }, [src]);

  // Escape key exits theater fullscreen cleanly
  useEffect(() => {
    if (!isTheaterFullscreen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsTheaterFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isTheaterFullscreen]);

  // Sync native browser fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleReload = () => {
    if (onReload) {
      onReload();
      return;
    }
    setFrameLoaded(false);
    const frame = iframeRef.current;
    if (frame) {
      try {
        if (frame.contentWindow) {
          frame.contentWindow.location.reload();
          return;
        }
      } catch {
        // Cross-origin fallback: reset src
      }
      const current = frame.src;
      frame.src = '';
      frame.src = current;
    }
  };

  const handleOpenTab = () => {
    if (onOpenNewTab) {
      onOpenNewTab();
      return;
    }
    window.open(src, '_blank', 'noopener,noreferrer');
  };

  const toggleTheaterFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    setIsTheaterFullscreen((prev) => !prev);
  };

  const toggleNativeFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback to theater fullscreen if native Fullscreen API is blocked
      setIsTheaterFullscreen(true);
    }
  };

  const isExpanded = isTheaterFullscreen || isNativeFullscreen;
  const showSpinner = externalLoading || !frameLoaded;

  return (
    <div
      ref={containerRef}
      className={cn(
        'flex flex-col animate-fade-in',
        isTheaterFullscreen
          ? 'fixed inset-0 z-[100] bg-slate-950 p-2 sm:p-3 h-screen w-screen'
          : isNativeFullscreen
          ? 'bg-slate-950 p-2 h-screen w-screen'
          : 'space-y-3'
      )}
    >
      {/* Sleek Compact Toolbar */}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 shadow-sm transition-colors',
          isExpanded
            ? 'bg-slate-900/95 border-slate-800 text-slate-100'
            : 'bg-white/95 dark:bg-slate-900/90 border-slate-200/80 dark:border-slate-800/90'
        )}
      >
        {/* Left: App Icon + Title + Badges */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-blue-600/20 to-indigo-600/20 border border-blue-500/30 flex items-center justify-center shrink-0">
            <HeaderIcon className="h-4 w-4 text-blue-500" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1
                className={cn(
                  'text-sm sm:text-base font-heading font-bold tracking-tight truncate',
                  isExpanded ? 'text-white' : 'text-foreground'
                )}
              >
                {title}
              </h1>
              {badgeText && (
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-500 border border-emerald-500/25 whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  {badgeText}
                </span>
              )}
              {extraBadges}
            </div>
            {subtitle && !isExpanded && (
              <p className="text-[11px] text-muted-foreground truncate hidden md:block">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleReload}
            disabled={externalLoading}
            className="h-8 px-2.5 text-xs gap-1.5"
            title="Reload embedded dashboard"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', externalLoading && 'animate-spin')} />
            <span className="hidden sm:inline">Reload</span>
          </Button>

          <Button
            variant={isExpanded ? 'default' : 'outline'}
            size="sm"
            onClick={toggleTheaterFullscreen}
            className="h-8 px-2.5 text-xs gap-1.5"
            title={isExpanded ? 'Exit Full Screen (Esc)' : 'Expand to Full Screen'}
          >
            {isExpanded ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" />
                <span>Exit Full Screen</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" />
                <span>Full Screen</span>
              </>
            )}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleNativeFullscreen}
            className="hidden sm:inline-flex h-8 w-8 p-0"
            title="Browser Fullscreen (F11 mode)"
            aria-label="Browser Fullscreen"
          >
            <Monitor className="h-3.5 w-3.5" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleOpenTab}
            className="h-8 px-2.5 text-xs gap-1.5"
            title="Open in dedicated browser tab"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span className="hidden md:inline">New Tab</span>
          </Button>
        </div>
      </div>

      {/* Responsive Iframe Container */}
      <div
        className={cn(
          'relative rounded-xl border overflow-hidden shadow-lg bg-slate-950 transition-all',
          isExpanded
            ? 'flex-1 min-h-0 border-slate-800'
            : 'border-slate-200/80 dark:border-slate-800 h-[calc(100vh-8.75rem)] min-h-[600px]'
        )}
      >
        {showSpinner && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-950/90 backdrop-blur-xs text-slate-300 pointer-events-none">
            <div className="w-11 h-11 rounded-xl bg-blue-500/10 border border-blue-500/25 flex items-center justify-center">
              <Loader2 className="h-5 w-5 text-blue-500 animate-spin" />
            </div>
            <div className="text-center space-y-1 px-4">
              <p className="text-xs font-semibold text-white">Loading {title}...</p>
              <p className="text-[11px] text-slate-400">
                Use Full Screen or Open in New Tab for the full-width workspace
              </p>
            </div>
          </div>
        )}

        <iframe
          ref={iframeRef}
          id={id}
          title={title}
          src={src}
          onLoad={() => setFrameLoaded(true)}
          className="w-full h-full border-0 bg-background"
          allow={allow}
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>

      {footerNote && !isExpanded && footerNote}
    </div>
  );
};

export default EmbeddedAppFrame;

