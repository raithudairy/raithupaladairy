import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastState {
  id: number;
  tone: ToastTone;
  text: string;
}

interface ToastContextValue {
  showToast: (text: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<number | null>(null);
  const counterRef = useRef(0);

  const showToast = useCallback((text: string, tone: ToastTone = 'success') => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    const id = ++counterRef.current;
    setToast({ id, tone, text });
    timerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
      timerRef.current = null;
    }, 3200);
  }, []);

  const dismiss = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto sm:min-w-[280px] sm:max-w-md z-[100] pointer-events-none flex justify-center sm:justify-end"
        >
          <div
            className={`pointer-events-auto w-full sm:w-auto flex items-center gap-2.5 px-4 py-3 rounded-lg shadow-lg border font-label text-label-md ${
              toast.tone === 'error'
                ? 'bg-error text-on-error border-error'
                : toast.tone === 'info'
                  ? 'bg-secondary-container text-on-secondary-container border-outline-variant'
                  : 'bg-primary text-on-primary border-primary'
            }`}
          >
            <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
              {toast.tone === 'error'
                ? 'error'
                : toast.tone === 'info'
                  ? 'info'
                  : 'check_circle'}
            </span>
            <span className="flex-1 break-words">{toast.text}</span>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss notification"
              className="w-7 h-7 rounded-full flex items-center justify-center opacity-80 hover:opacity-100 shrink-0"
            >
              <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
