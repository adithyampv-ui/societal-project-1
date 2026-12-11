import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  title: string;
  message?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  showToast: (input: { title: string; message?: string; tone?: ToastTone; durationMs?: number }) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const recentKeysRef = useRef<Map<string, number>>(new Map());
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const t = timersRef.current.get(id);
    if (t) {
      clearTimeout(t);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    ({
      title,
      message,
      tone = 'success',
      durationMs = 4500,
    }: {
      title: string;
      message?: string;
      tone?: ToastTone;
      durationMs?: number;
    }) => {
      const dedupeKey = `${tone}:${title}:${message ?? ''}`;
      const now = Date.now();
      const lastShown = recentKeysRef.current.get(dedupeKey);
      if (lastShown && now - lastShown < 1200) {
        return;
      }
      recentKeysRef.current.set(dedupeKey, now);

      const id = `${now}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [{ id, title, message, tone }, ...prev].slice(0, 4));

      if (durationMs > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }
    },
    [dismissToast],
  );

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      >
        {toasts.map((t) => {
          const toneClasses =
            t.tone === 'error'
              ? 'bg-white border-red-300 text-slate-900'
              : t.tone === 'warning'
                ? 'bg-white border-amber-300 text-slate-900'
                : t.tone === 'info'
                  ? 'bg-white border-blue-300 text-slate-900'
                  : 'bg-white border-emerald-300 text-slate-900';

          const Icon =
            t.tone === 'error' || t.tone === 'warning'
              ? AlertTriangle
              : t.tone === 'info'
                ? Info
                : CheckCircle2;

          const iconColor =
            t.tone === 'error'
              ? 'text-red-600'
              : t.tone === 'warning'
                ? 'text-amber-600'
                : t.tone === 'info'
                  ? 'text-blue-700'
                  : 'text-emerald-700';

          return (
            <div
              key={t.id}
              role="status"
              data-testid="portal-toast"
              className={`pointer-events-auto border rounded-lg shadow-lg px-3.5 py-3 flex items-start gap-2.5 text-xs ${toneClasses}`}
            >
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-slate-900 leading-snug">{t.title}</p>
                {t.message && <p className="text-slate-600 mt-0.5 leading-snug">{t.message}</p>}
              </div>
              <button
                type="button"
                aria-label={`Dismiss notification: ${t.title}`}
                onClick={() => dismissToast(t.id)}
                className="p-0.5 text-slate-400 hover:text-slate-700 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
