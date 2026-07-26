import { createContext, useCallback, useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, X } from 'lucide-react';
import { cn } from '../../lib/cn.js';

interface ToastInput {
  title: string;
  description?: string;
  actionLabel?: string;
  actionTo?: string;
}

interface ToastItem extends ToastInput {
  id: number;
}

let nextId = 1;

const ToastContext = createContext<((toast: ToastInput) => void) | null>(null);

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast must be used within a ToastProvider');
  return show;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  const show = useCallback(
    (toast: ToastInput) => {
      const id = nextId++;
      setToasts((prev) => [...prev, { ...toast, id }]);
      setTimeout(() => dismiss(id), 6000);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-full max-w-sm flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              'pointer-events-auto flex items-start gap-2.5 rounded-2xl border border-neutral-200 bg-white p-4 shadow-floating dark:border-neutral-700 dark:bg-neutral-900',
            )}
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-neutral-900 dark:text-white">{t.title}</p>
              {t.description && <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">{t.description}</p>}
              {t.actionLabel && t.actionTo && (
                <Link to={t.actionTo} onClick={() => dismiss(t.id)} className="mt-1.5 inline-block text-xs font-medium text-primary-600 underline dark:text-primary-300">
                  {t.actionLabel}
                </Link>
              )}
            </div>
            <button onClick={() => dismiss(t.id)} className="shrink-0 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200" aria-label="Dismiss">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
