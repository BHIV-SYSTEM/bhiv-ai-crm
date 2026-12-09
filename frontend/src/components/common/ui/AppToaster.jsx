import React, { useEffect, useCallback, useRef } from 'react';
import toast, { useToaster, resolveValue, ToastIcon } from 'react-hot-toast';
import { X } from 'lucide-react';
import { cn } from '@/utils/helpers';

const DEFAULT_TOAST_DURATION = 3500;
const MAX_VISIBLE_TOASTS = 3;

const TOAST_OPTIONS = {
  duration: DEFAULT_TOAST_DURATION,
  removeDelay: 250,
  success: {
    duration: 3000,
    iconTheme: {
      primary: '#10b981',
      secondary: '#ffffff',
    },
  },
  error: {
    duration: 4500,
    iconTheme: {
      primary: '#ef4444',
      secondary: '#ffffff',
    },
  },
};

const ToastItem = ({ item, offset, onHeight }) => {
  const observerRef = useRef(null);

  const ref = useCallback(
    (el) => {
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
      if (!el) return;
      const measure = () => onHeight(item.id, el.getBoundingClientRect().height);
      measure();
      const observer = new MutationObserver(measure);
      observer.observe(el, { subtree: true, childList: true, characterData: true });
      observerRef.current = observer;
    },
    [item.id, onHeight]
  );

  useEffect(() => {
    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
    };
  }, []);

  const isSuccess = item.type === 'success';
  const isError = item.type === 'error';

  return (
    <div
      ref={ref}
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        transform: `translateY(${offset}px)`,
        transition: 'transform 220ms cubic-bezier(.21,1.02,.73,1), opacity 200ms ease',
        opacity: item.visible ? 1 : 0,
        pointerEvents: item.visible ? 'auto' : 'none',
        zIndex: 9999,
      }}
      className={cn(
        'flex items-center gap-2.5 max-w-[360px] min-w-[240px] rounded-xl px-4 py-3 text-sm font-medium shadow-xl backdrop-blur-md border',
        'bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-slate-100',
        isSuccess && 'border-emerald-500/40',
        isError && 'border-rose-500/45',
        !isSuccess && !isError && 'border-slate-200 dark:border-slate-700/80'
      )}
      {...item.ariaProps}
    >
      <div className="shrink-0">
        <ToastIcon toast={item} />
      </div>
      <div className="flex-1 text-xs sm:text-sm leading-snug break-words">
        {resolveValue(item.message, item)}
      </div>
      <button
        type="button"
        onClick={() => toast.dismiss(item.id)}
        aria-label="Dismiss notification"
        className="shrink-0 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

/**
 * Reliable auto-dismissing toast host.
 * Avoids react-hot-toast's default container-level onMouseEnter global pause
 * trap and caps stacked toasts so alerts never accumulate indefinitely.
 */
export const AppToaster = () => {
  const { toasts, handlers } = useToaster(TOAST_OPTIONS);

  // Trim excess stacked toasts beyond MAX_VISIBLE_TOASTS
  useEffect(() => {
    const visibleToasts = toasts.filter((t) => t.visible);
    if (visibleToasts.length > MAX_VISIBLE_TOASTS) {
      visibleToasts.slice(MAX_VISIBLE_TOASTS).forEach((t) => toast.dismiss(t.id));
    }
  }, [toasts]);

  // Safety sweep: guarantee no non-loading toast ever stays pinned past expiry
  useEffect(() => {
    if (toasts.length === 0) return undefined;
    const sweep = setInterval(() => {
      const now = Date.now();
      toasts.forEach((t) => {
        if (t.type === 'loading' || t.duration === Infinity) return;
        const maxAge = (t.duration || DEFAULT_TOAST_DURATION) + 600;
        if (now - t.createdAt > maxAge) {
          toast.remove(t.id);
        }
      });
    }, 500);
    return () => clearInterval(sweep);
  }, [toasts]);

  return (
    <div
      data-setu-toaster="true"
      style={{
        position: 'fixed',
        top: 16,
        right: 16,
        left: 16,
        bottom: 16,
        zIndex: 9999,
        pointerEvents: 'none',
      }}
    >
      {toasts.map((item) => {
        const offset = handlers.calculateOffset(item, {
          reverseOrder: false,
          gutter: 10,
          defaultPosition: 'top-right',
        });
        return (
          <ToastItem
            key={item.id}
            item={item}
            offset={offset}
            onHeight={handlers.updateHeight}
          />
        );
      })}
    </div>
  );
};

export default AppToaster;
