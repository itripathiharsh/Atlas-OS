import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowUpRight, Check, CheckCircle2, KeyRound, Link2, Loader2, Lock, Plug, Sparkles, Unplug } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AtlasDialog } from '../components/AtlasDialog';
import { ByHVT } from '../components/ByHVT';
import {
  EXTENSIONS,
  ExtensionError,
  ExtensionId,
  ExtensionInfo,
  ExtensionStatusRow,
  extensionsService,
} from '../services/extensionsService';
import { ExtensionLogo } from '../components/extensions/ExtensionLogo';

interface ExtensionsScreenProps {
  navigate: (path: string) => void;
}

const relTime = (iso: string | null) => {
  if (!iso) return null;
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

export const ExtensionsScreen: React.FC<ExtensionsScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const [status, setStatus] = useState<Record<ExtensionId, ExtensionStatusRow | undefined> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<ExtensionInfo | null>(null);
  const [url, setUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setStatus(await extensionsService.getStatus());
    } catch (e) {
      setLoadError(e instanceof ExtensionError && e.code === 'NOT_CONFIGURED'
        ? 'Add-ons need the "extensions" server function to be deployed.'
        : (e as Error).message || 'Could not load add-ons.');
      setStatus({ leadwise: undefined, recap: undefined });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openConnect = (ext: ExtensionInfo) => {
    setConnecting(ext);
    setUrl(status?.[ext.id]?.workspace_url || ext.defaultUrl);
    setApiKey('');
    setFormError(null);
  };

  const submitConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connecting) return;
    setBusy(true);
    setFormError(null);
    try {
      await extensionsService.connect(connecting.id, url, connecting.needsApiKey ? apiKey : undefined);
      setNotice(`${connecting.name} is connected.`);
      setConnecting(null);
      setApiKey('');
      await load();
    } catch (err) {
      const e2 = err as ExtensionError;
      setFormError(
        e2.code === 'LEADWISE_UNAUTHORIZED' ? 'Leadwise rejected that API key. Check it hasn’t been revoked or expired.'
          : e2.code === 'LEADWISE_UNAVAILABLE' ? 'Couldn’t reach that Leadwise workspace. Check the URL.'
            : e2.message || 'Could not connect.'
      );
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async (ext: ExtensionInfo) => {
    if (!confirm(`Disconnect ${ext.name}? Its panels disappear from Atlas until you reconnect.`)) return;
    try {
      await extensionsService.disconnect(ext.id);
      setNotice(`${ext.name} is disconnected.`);
      await load();
    } catch (err) {
      setNotice((err as Error).message || 'Could not disconnect.');
    }
  };

  const connectedCount = EXTENSIONS.filter((x) => status?.[x.id]?.enabled).length;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
          <div style={{ flex: '1 1 420px' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow"><Sparkles size={11} /> Premium add-ons</span>
              <span className="badge">{connectedCount} of {EXTENSIONS.length} connected</span>
            </div>
            <h1 className="hero-title">Plug in <em>more</em></h1>
            <p className="hero-subtitle">
              Bring your partnership pipeline and meeting intelligence into Atlas. Each add-on is a separate product; connect the ones your team uses.
            </p>
          </div>
          {!isAdmin && (
            <div className="hero-stat" style={{ maxWidth: 300 }}>
              <div className="hero-stat-label"><Lock size={12} /> Admins connect add-ons</div>
              <div className="hero-stat-meta" style={{ marginTop: 6 }}>Ask your Atlas admin to switch one on. Everyone sees its panels once it’s connected.</div>
            </div>
          )}
        </div>
      </section>

      <div className="page-container">
        {(notice || loadError) && (
          <div role="status" className={`list-row ${loadError ? 'tone-warn' : ''}`} style={{ marginBottom: 14 }}>
            <span className={`tone-icon ${loadError ? 'warn' : 'teal'}`}>{loadError ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}</span>
            <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{loadError || notice}</span></span>
            {notice && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNotice(null)}>Dismiss</button>}
          </div>
        )}

        <div className="panel-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 440px), 1fr))' }}>
          {EXTENSIONS.map((ext) => {
            const row = status?.[ext.id];
            const on = !!row?.enabled;
            return (
              <article key={ext.id} className={`atlas-card ext-card${on ? ' is-on' : ''}`}>
                <div className="ext-card-head">
                  <ExtensionLogo id={ext.id} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <h2 style={{ fontSize: '1.15rem', letterSpacing: '-0.02em' }}>{ext.name}</h2>
                      <span className="badge badge-yellow" style={{ fontSize: '0.64rem' }}>Premium</span>
                    </div>
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 2 }}>{ext.tagline}</div>
                  </div>
                  {status === null ? (
                    <span className="skeleton" style={{ width: 90, height: 24, borderRadius: 99 }} />
                  ) : on ? (
                    <span className="health-pill ok"><span className="live-dot" /> Connected</span>
                  ) : (
                    <span className="health-pill">Not connected</span>
                  )}
                </div>

                <ul className="ext-adds">
                  {ext.adds.map((a) => (
                    <li key={a}><Check size={14} /> {a}</li>
                  ))}
                </ul>

                {on && row && (
                  <div className="ext-meta">
                    <span><Link2 size={12} /> {row.workspace_url?.replace(/^https:\/\//, '')}</span>
                    {row.connected_at && <span>Connected {relTime(row.connected_at)}</span>}
                    {row.last_sync_at && <span>Last synced {relTime(row.last_sync_at)}{row.last_sync_count != null ? ` · ${row.last_sync_count} accounts` : ''}</span>}
                  </div>
                )}

                <div className="ext-actions">
                  {on ? (
                    <>
                      {ext.surfaces.map((s) => (
                        <button key={s.path} type="button" className="btn btn-primary btn-sm" onClick={() => navigate(s.path)}>
                          See it in {s.label} <ArrowUpRight size={13} />
                        </button>
                      ))}
                      {row?.workspace_url && (
                        <a className="btn btn-outline btn-sm" href={row.workspace_url} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
                          Open {ext.name} <ArrowUpRight size={13} />
                        </a>
                      )}
                      {isAdmin && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => disconnect(ext)} style={{ marginLeft: 'auto' }}>
                          <Unplug size={13} /> Disconnect
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      {isAdmin ? (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => openConnect(ext)} disabled={status === null}>
                          <Plug size={13} /> Connect {ext.name}
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>An admin can connect this.</span>
                      )}
                      <a className="btn btn-ghost btn-sm" href={ext.defaultUrl} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
                        Learn more <ArrowUpRight size={13} />
                      </a>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <div className="ext-family">
          <span>Atlas, Leadwise and Recap are made by the same studio.</span>
          <ByHVT height={30} />
        </div>
      </div>

      <AtlasDialog
        isOpen={!!connecting}
        onClose={() => !busy && setConnecting(null)}
        title={connecting ? `Connect ${connecting.name}` : ''}
        subtitle={connecting?.needsApiKey ? 'The key is checked with Leadwise, then stored encrypted on the server. It is never shown again.' : 'Atlas links each Google Meet meeting to your Recap workspace.'}
        titleId="connect-extension-title"
        maxWidth={480}
      >
        {connecting && (
          <form onSubmit={submitConnect} style={{ display: 'grid', gap: 12, padding: '1.1rem 1.35rem 1.35rem' }}>
            {formError && (
              <div role="alert" className="list-row tone-danger">
                <span className="tone-icon danger"><AlertCircle size={14} /></span>
                <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{formError}</span></span>
              </div>
            )}
            <label>
              <span className="atlas-label">{connecting.name} workspace URL</span>
              <input className="atlas-input" type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder={connecting.defaultUrl} />
            </label>
            {connecting.needsApiKey && (
              <label>
                <span className="atlas-label">API key</span>
                <input className="atlas-input" type="password" required autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="sm_live_…" />
                <span style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 6 }}>
                  <KeyRound size={11} /> Atlas sees what the key’s owner sees in Leadwise. Use an Owner’s key for the whole pipeline.
                </span>
              </label>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setConnecting(null)} disabled={busy}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />} Connect
              </button>
            </div>
          </form>
        )}
      </AtlasDialog>
    </div>
  );
};
