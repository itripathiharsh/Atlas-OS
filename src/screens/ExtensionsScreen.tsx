import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowUpRight, Check, CheckCircle2, KeyRound, Link2, Loader2, Lock, Plug, Settings2, Sparkles, Unplug } from 'lucide-react';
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
import { echoService } from '../services/echoService';
import { EchoAdminConsole } from '../components/echo/EchoAdminConsole';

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
  const [echoEnabled, setEchoEnabled] = useState<boolean>(false);
  const [echoLoading, setEchoLoading] = useState<boolean>(true);
  const [echoBusy, setEchoBusy] = useState<boolean>(false);
  const [confirmEchoOff, setConfirmEchoOff] = useState<boolean>(false);
  const [echoConsoleOpen, setEchoConsoleOpen] = useState<boolean>(false);

  const load = useCallback(async () => {
    setLoadError(null);
    setEchoLoading(true);
    try {
      const [extRes, echoOn] = await Promise.allSettled([
        extensionsService.getStatus(),
        echoService.isEnabled(),
      ]);
      if (extRes.status === 'fulfilled') {
        setStatus(extRes.value);
      } else {
        const e = extRes.reason;
        setLoadError(e instanceof ExtensionError && e.code === 'NOT_CONFIGURED'
          ? 'External integrations need the "extensions" server function to be deployed.'
          : (e as Error)?.message || 'Could not load integrations.');
        setStatus({ leadwise: undefined, recap: undefined });
      }
      setEchoEnabled(echoOn.status === 'fulfilled' ? echoOn.value : false);
    } finally {
      setEchoLoading(false);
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

  const toggleEcho = async (next: boolean) => {
    setEchoBusy(true);
    setNotice(null);
    try {
      const saved = await echoService.toggleEnabled(next);
      setEchoEnabled(saved);
      setConfirmEchoOff(false);
      setNotice(saved ? 'Atlas Echo is now active for your organisation.' : 'Atlas Echo has been deactivated and hidden across Atlas.');
    } catch (err) {
      setLoadError((err as Error).message || 'Could not update Atlas Echo status.');
    } finally {
      setEchoBusy(false);
    }
  };

  const connectedCount = EXTENSIONS.filter((x) => status?.[x.id]?.enabled).length + (echoEnabled ? 1 : 0);

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
          <div style={{ flex: '1 1 420px' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow"><Sparkles size={11} /> Premium add-ons</span>
              <span className="badge">{connectedCount} of {EXTENSIONS.length + 1} connected</span>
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
          {/* Atlas Echo optional add-on (disabled by default; manual dev-stage entitlement) */}
          <article className={`atlas-card ext-card${echoEnabled ? ' is-on' : ''}`}>
            <div className="ext-card-head">
              <div style={{ width: 44, height: 44, borderRadius: 12, background: 'var(--surface-stage)', color: '#FFB070', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                <Sparkles size={20} />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h2 style={{ fontSize: '1.15rem', letterSpacing: '-0.02em' }}>Atlas Echo</h2>
                  <span className="badge badge-yellow" style={{ fontSize: '0.64rem' }}>Optional add-on</span>
                </div>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                  AI-powered workplace assistant with Groq streaming &amp; confirmed actions
                </div>
              </div>
              {echoLoading ? (
                <span className="skeleton" style={{ width: 90, height: 24, borderRadius: 99 }} />
              ) : echoEnabled ? (
                <span className="health-pill ok"><span className="live-dot" /> Active</span>
              ) : (
                <span className="health-pill">Disabled</span>
              )}
            </div>

            <ul className="ext-adds">
              <li><Check size={14} /> Role-scoped employee, manager, HR &amp; admin queries</li>
              <li><Check size={14} /> Company document &amp; policy intelligence with citations</li>
              <li><Check size={14} /> Streaming floating chat replaces Ask Atlas when active</li>
              <li><Check size={14} /> Confirmation-gated leave, expense &amp; draft actions</li>
            </ul>

            <div className="ext-meta">
              <span>Development-stage entitlement · Server-side GROQ_API_KEY required</span>
            </div>

            <div className="ext-actions">
              {echoEnabled ? (
                isAdmin ? (
                  <>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setEchoConsoleOpen(true)}>
                      <Settings2 size={13} /> Configure Echo
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={echoBusy} onClick={() => setConfirmEchoOff(true)}>
                      <Unplug size={13} /> Deactivate Echo
                    </button>
                  </>
                ) : (
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Active for your organisation.</span>
                )
              ) : isAdmin ? (
                <button type="button" className="btn btn-primary btn-sm" disabled={echoBusy || echoLoading} onClick={() => toggleEcho(true)}>
                  {echoBusy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={13} />} Activate Atlas Echo
                </button>
              ) : (
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>An admin can activate this add-on.</span>
              )}
            </div>
          </article>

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
        isOpen={confirmEchoOff}
        onClose={() => !echoBusy && setConfirmEchoOff(false)}
        title="Deactivate Atlas Echo?"
        subtitle="Its floating chatbot button and Ask Atlas entry point will disappear for everyone in your organisation until re-activated."
        maxWidth={440}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn btn-outline btn-sm" disabled={echoBusy} onClick={() => setConfirmEchoOff(false)}>Cancel</button>
          <button type="button" className="btn btn-primary btn-sm" disabled={echoBusy} onClick={() => toggleEcho(false)}>
            {echoBusy ? <Loader2 size={14} className="animate-spin" /> : <Unplug size={13} />} Deactivate
          </button>
        </div>
      </AtlasDialog>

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
      <EchoAdminConsole open={echoConsoleOpen} onClose={() => setEchoConsoleOpen(false)} />
    </div>
  );
};
