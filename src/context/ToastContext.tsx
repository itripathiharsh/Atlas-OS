import React, { createContext, useContext, useState, useCallback } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}

interface ToastContextType {
  showToast: (toast: Omit<ToastItem, 'id'>) => string;
  success: (title: string, message?: string) => string;
  error: (title: string, message?: string) => string;
  warning: (title: string, message?: string) => string;
  info: (title: string, message?: string) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const showToast = useCallback(({ type, title, message, duration = 4000 }: Omit<ToastItem, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const newToast: ToastItem = { id, type, title, message, duration };

    setToasts(prev => [...prev, newToast]);

    if (duration > 0) {
      setTimeout(() => {
        dismissToast(id);
      }, duration);
    }

    return id;
  }, [dismissToast]);

  const success = useCallback((title: string, message?: string) => showToast({ type: 'success', title, message }), [showToast]);
  const error = useCallback((title: string, message?: string) => showToast({ type: 'error', title, message }), [showToast]);
  const warning = useCallback((title: string, message?: string) => showToast({ type: 'warning', title, message }), [showToast]);
  const info = useCallback((title: string, message?: string) => showToast({ type: 'info', title, message }), [showToast]);

  return (
    <ToastContext.Provider value={{ showToast, success, error, warning, info, dismissToast }}>
      {children}
      {/* Toast Floating Viewport */}
      <div
        style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          zIndex: 9999,
          maxWidth: 380,
          width: 'calc(100% - 48px)',
          pointerEvents: 'none'
        }}
        aria-live="polite"
      >
        {toasts.map(toast => {
          const config = {
            success: { icon: CheckCircle2, color: 'var(--status-active)', bg: 'var(--atlas-white)', border: 'var(--status-active)' },
            error: { icon: AlertCircle, color: 'var(--status-danger)', bg: 'var(--atlas-white)', border: 'var(--status-danger)' },
            warning: { icon: AlertTriangle, color: 'var(--status-warning)', bg: 'var(--atlas-white)', border: 'var(--status-warning)' },
            info: { icon: Info, color: 'var(--status-info)', bg: 'var(--atlas-white)', border: 'var(--status-info)' }
          }[toast.type];

          const Icon = config.icon;

          return (
            <div
              key={toast.id}
              style={{
                pointerEvents: 'auto',
                background: config.bg,
                border: `1px solid var(--atlas-grey)`,
                borderLeft: `4px solid ${config.color}`,
                borderRadius: 8,
                padding: '12px 14px',
                boxShadow: '0 8px 24px -4px rgba(20, 33, 61, 0.15)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                animation: 'fadeIn 180ms ease'
              }}
            >
              <Icon size={18} color={config.color} style={{ flexShrink: 0, marginTop: 2 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)' }}>
                  {toast.title}
                </div>
                {toast.message && (
                  <div style={{ fontSize: 12, color: 'var(--atlas-text-secondary)', marginTop: 2, lineHeight: 1.4 }}>
                    {toast.message}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--atlas-text-muted)',
                  cursor: 'pointer',
                  padding: 2,
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextType => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};
