import React from 'react';
import { Calendar, Loader2, RotateCcw } from 'lucide-react';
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

/**
 * Compact Google Calendar connection control. Renders as a single button-sized element so it
 * sits in a toolbar (or a dark hero) next to other actions.
 */
export const GoogleConnectionControl: React.FC<GoogleConnectionControlProps> = ({
  conn,
  busy,
  onConnect,
  onDisconnect
}) => {
  if (conn.kind === 'loading') {
    return (
      <button type="button" className="btn btn-outline" disabled>
        <Loader2 size={14} className="animate-spin" />
        <span>Checking Google…</span>
      </button>
    );
  }

  if (conn.kind === 'connected') {
    return (
      <span
        className="btn btn-outline"
        style={{ cursor: 'default', gap: 8 }}
        title={`Google Calendar connected as ${conn.email || 'your Google account'}`}
      >
        <span aria-hidden className="live-dot" />
        <span style={{ maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {conn.email || 'Google Calendar connected'}
        </span>
        <button
          type="button"
          onClick={onDisconnect}
          disabled={busy}
          style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', opacity: 0.65, cursor: 'pointer', font: 'inherit', fontSize: '0.78rem', textDecoration: 'underline' }}
        >
          Disconnect
        </button>
      </span>
    );
  }

  const failed = conn.kind === 'connection_failed';
  return (
    <button
      type="button"
      className="btn btn-outline"
      onClick={onConnect}
      disabled={busy}
      title={failed ? 'The last connection attempt failed' : 'Create Calendar events and Google Meet links automatically'}
    >
      {busy ? <Loader2 size={14} className="animate-spin" /> : failed ? <RotateCcw size={14} /> : <Calendar size={14} />}
      <span>{failed ? 'Retry Google connection' : 'Connect Google Calendar'}</span>
    </button>
  );
};
