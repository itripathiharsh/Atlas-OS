import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface AtlasDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  titleId?: string;
  maxWidth?: number;
  children: React.ReactNode;
}

export const AtlasDialog: React.FC<AtlasDialogProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  titleId = 'atlas-dialog-title',
  maxWidth = 600,
  children,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (isOpen) {
      if (!el.open && typeof el.showModal === 'function') {
        el.showModal();
      }
    } else if (el.open) {
      el.close();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      className="atlas-dialog"
      style={{ width: `min(${maxWidth}px, calc(100dvw - 1.5rem))` }}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          padding: '1.1rem 1.35rem',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--surface-subtle)',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <h1
            id={titleId}
            style={{
              fontSize: '1.08rem',
              fontWeight: 700,
              margin: 0,
              color: 'var(--text-primary)',
            }}
          >
            {title}
          </h1>
          {subtitle && (
            <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
              {subtitle}
            </p>
          )}
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onClose}
          aria-label="Close dialog"
          style={{ padding: '0.35rem', minWidth: 32, minHeight: 32 }}
        >
          <X size={18} />
        </button>
      </div>
      <div style={{ padding: '1.25rem 1.35rem' }}>{children}</div>
    </dialog>
  );
};
