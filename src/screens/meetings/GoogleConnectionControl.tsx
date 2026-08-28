import React from 'react';
import { Loader2 } from 'lucide-react';
import { GoogleConnectionState } from '../../services/googleIntegrationService';

export type GoogleUiState =
  | { kind: 'loading' }
  | { kind: GoogleConnectionState; email?: string };

export interface GoogleConnectionControlProps {
  conn: GoogleUiState;
  busy: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}

export const GoogleConnectionControl: React.FC<GoogleConnectionControlProps> = ({
  conn,
  busy,
  onConnect,
  onDisconnect
}) => {
  if (conn.kind === 'loading') {
    return (
      <button className="btn btn-outline btn-sm" disabled style={{ gap: 6, opacity: 0.7 }}>
        <Loader2 size={14} className="animate-spin" />
        <span>Checking Google…</span>
      </button>
    );
  }

  if (conn.kind === 'connected') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '5px 10px', border: '1px solid var(--atlas-grey)', borderRadius: 8, background: 'var(--atlas-white)' }}>
        <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--status-active)', flexShrink: 0 }} />
        <div style={{ lineHeight: 1.25 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--atlas-text-secondary)' }}>Google Calendar</div>
          <div style={{ fontSize: 12, color: 'var(--atlas-navy)' }}>Connected as <strong>{conn.email || 'Google account'}</strong></div>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onDisconnect} disabled={busy} style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', marginLeft: 4 }}>
          Disconnect
        </button>
      </div>
    );
  }

  const failed = conn.kind === 'connection_failed';
  return (
    <div style={{ textAlign: 'right', maxWidth: 280 }}>
      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--atlas-text-secondary)', marginBottom: 3 }}>Google Calendar</div>
      <p style={{ fontSize: 11.5, color: 'var(--atlas-text-muted)', margin: '0 0 7px', lineHeight: 1.45 }}>
        {failed
          ? 'The previous connection attempt failed.'
          : 'Automatically create Calendar events and real Google Meet links for your sessions.'}
      </p>
      <button
        className={`btn btn-sm ${failed ? 'btn-outline' : 'btn-primary'}`}
        onClick={onConnect}
        disabled={busy}
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : null}
        <span>{failed ? 'Retry connection' : 'Connect Google Calendar'}</span>
      </button>
    </div>
  );
};
