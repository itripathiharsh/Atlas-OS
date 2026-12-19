import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Blocks,
  Building,
  CalendarClock,
  Check,
  CheckCircle2,
  GraduationCap,
  HeartPulse,
  KeyRound,
  LineChart,
  Link2,
  Loader2,
  Lock,
  MessageSquareText,
  Plug,
  Settings2,
  Sparkles,
  Unplug,
  UserPlus,
  Video,
  Workflow,
} from 'lucide-react';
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
import { AddonCatalogItem, addonsService } from '../services/addonsService';
import { EchoAdminConsole } from '../components/echo/EchoAdminConsole';

interface ExtensionsScreenProps {
  navigate: (path: string) => void;
}

type FilterKey = 'all' | 'active' | 'inactive' | 'available';

const ICON_MAP: Record<string, React.FC<{ size?: number }>> = {
  sparkles: Sparkles,
  workflow: Workflow,
  'calendar-clock': CalendarClock,
  'user-plus': UserPlus,
  'heart-pulse': HeartPulse,
  building: Building,
  'message-square-text': MessageSquareText,
  'graduation-cap': GraduationCap,
  'line-chart': LineChart,
  plug: Plug,
  video: Video,
  blocks: Blocks,
};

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
  const [filter, setFilter] = useState<FilterKey>('all');
  const [catalog, setCatalog] = useState<AddonCatalogItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDisable, setConfirmDisable] = useState<AddonCatalogItem | null>(null);

  const [extStatus, setExtStatus] = useState<Record<ExtensionId, ExtensionStatusRow | undefined> | null>(null);
  const [connecting, setConnecting] = useState<ExtensionInfo | null>(null);
  const [url, setUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [echoConsoleOpen, setEchoConsoleOpen] = useState(false);

  const load = useCallback(async () => {
    setLoadingCatalog(true);
    setErrorMsg(null);
    try {
      const [catRes, extRes] = await Promise.allSettled([
        addonsService.getCatalog(),
        extensionsService.getStatus(),
      ]);
      if (catRes.status === 'fulfilled') {
        setCatalog(catRes.value);
      } else {
        setErrorMsg((catRes.reason as Error)?.message || 'Could not load add-on registry.');
      }
      if (extRes.status === 'fulfilled') {
        setExtStatus(extRes.value);
      } else {
        setExtStatus({ leadwise: undefined, recap: undefined });
      }
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleAddon = async (addon: AddonCatalogItem, next: boolean) => {
    setBusyId(addon.id);
    setNotice(null);
    setErrorMsg(null);
    try {
      if (addon.id === 'atlas_echo') {
        await echoService.toggleEnabled(next);
        addonsService.isEnabled('atlas_echo').catch(() => {});
      } else {
        await addonsService.setEnabled(addon.id, next);
      }
      setConfirmDisable(null);
      setNotice(
        next
          ? `${addon.name} is now active for your organisation.`
          : `${addon.name} has been deactivated. All existing data is preserved safely.`
      );
      await load();
    } catch (err) {
      setErrorMsg((err as Error).message || `Could not update ${addon.name}.`);
    } finally {
      setBusyId(null);
    }
  };

  const openConnect = (ext: ExtensionInfo) => {
    setConnecting(ext);
    setUrl(extStatus?.[ext.id]?.workspace_url || ext.defaultUrl);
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
        e2.code === 'LEADWISE_UNAUTHORIZED' ? 'Leadwise rejected that API key.'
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

  // Native registry add-ons (9 products) vs external integrations (Leadwise/Recap)
  const productAddons = useMemo(
    () => catalog.filter((a) => a.category !== 'integration'),
    [catalog]
  );

  const filteredAddons = useMemo(() => {
    return productAddons.filter((a) => {
      if (filter === 'active') return a.runtime_access;
      if (filter === 'inactive') return !a.runtime_access;
      if (filter === 'available') return a.availability_status === 'available';
      return true;
    });
  }, [productAddons, filter]);

  const activeCount = productAddons.filter((a) => a.runtime_access).length + EXTENSIONS.filter((x) => extStatus?.[x.id]?.enabled).length;
  const totalCount = productAddons.length + EXTENSIONS.length;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
          <div style={{ flex: '1 1 420px' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow"><Sparkles size={11} /> Central Add-on Registry</span>
              <span className="badge">{activeCount} of {totalCount} active</span>
            </div>
            <h1 className="hero-title">Plug in <em>more</em></h1>
            <p className="hero-subtitle">
              Activate or deactivate each Atlas add-on independently per organisation. Disabling never deletes data and enforces server-side access checks immediately.
            </p>
          </div>
          {!isAdmin && (
            <div className="hero-stat" style={{ maxWidth: 300 }}>
              <div className="hero-stat-label"><Lock size={12} /> Admins manage add-ons</div>
              <div className="hero-stat-meta" style={{ marginTop: 6 }}>Ask your Atlas administrator to enable an add-on. Navigation and screens update automatically.</div>
            </div>
          )}
        </div>
      </section>

      <div className="page-container">
        {(notice || errorMsg) && (
          <div role="status" className={`list-row ${errorMsg ? 'tone-danger' : ''}`} style={{ marginBottom: 14 }}>
            <span className={`tone-icon ${errorMsg ? 'danger' : 'teal'}`}>{errorMsg ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}</span>
            <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{errorMsg || notice}</span></span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNotice(null); setErrorMsg(null); }}>Dismiss</button>
          </div>
        )}

        {/* Filters */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {([
              ['all', `All add-ons (${productAddons.length})`],
              ['active', `Active (${productAddons.filter((a) => a.runtime_access).length})`],
              ['inactive', `Inactive (${productAddons.filter((a) => !a.runtime_access).length})`],
              ['available', `Available (${productAddons.filter((a) => a.availability_status === 'available').length})`],
            ] as Array<[FilterKey, string]>).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`btn btn-sm ${filter === k ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>
          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
            Development-stage entitlement · Manual activation (subscription-ready)
          </span>
        </div>

        {loadingCatalog ? (
          <div className="panel-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))' }}>
            {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 240, borderRadius: 'var(--radius-xl)' }} />)}
          </div>
        ) : (
          <div className="panel-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))' }}>
            {filteredAddons.map((addon) => {
              const Icon = ICON_MAP[addon.icon] || Blocks;
              const isEcho = addon.id === 'atlas_echo';
              const isFlow = addon.id === 'atlas_flow';
              const on = addon.runtime_access;
              const busyThis = busyId === addon.id;
              const primaryRoute = addon.route_paths?.[0];

              return (
                <article key={addon.id} className={`atlas-card ext-card${on ? ' is-on' : ''}`}>
                  <div className="ext-card-head">
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: on ? 'var(--surface-stage)' : 'var(--surface-subtle)',
                        color: on ? '#FFB070' : 'var(--text-secondary)',
                        border: on ? 'none' : '1px solid var(--border-subtle)',
                        display: 'grid',
                        placeItems: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Icon size={20} />
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <h2 style={{ fontSize: '1.1rem', letterSpacing: '-0.02em', margin: 0 }}>{addon.name}</h2>
                        <span className="badge badge-yellow" style={{ fontSize: '0.62rem' }}>Optional add-on</span>
                        <span className="badge badge-outline" style={{ fontSize: '0.6rem' }}>v{addon.version}</span>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                        {addon.tagline || addon.description}
                      </div>
                    </div>
                    {on ? (
                      <span className="health-pill ok"><span className="live-dot" /> Active</span>
                    ) : (
                      <span className="health-pill">Inactive</span>
                    )}
                  </div>

                  <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
                    {addon.description}
                  </p>

                  <ul className="ext-adds">
                    {(addon.features || []).map((f) => (
                      <li key={f}><Check size={13} /> {f}</li>
                    ))}
                  </ul>

                  <div className="ext-meta">
                    <span>Availability: {addon.availability_status}</span>
                    <span>Entitlement: {addon.entitlement_source === 'dev_manual' ? 'Manual (dev stage)' : addon.entitlement_source}</span>
                    {addon.dependencies?.length > 0 && <span>Requires: {addon.dependencies.join(', ')}</span>}
                    {addon.connected_at && on && <span>Enabled {relTime(addon.connected_at)}</span>}
                    {addon.disabled_at && !on && <span>Paused {relTime(addon.disabled_at)} · data preserved</span>}
                  </div>

                  <div className="ext-actions">
                    {on ? (
                      <>
                        {isEcho && isAdmin && (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEchoConsoleOpen(true)}>
                            <Settings2 size={13} /> Configure Echo
                          </button>
                        )}
                        {isFlow && (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/flow')}>
                            <ArrowUpRight size={13} /> Open Atlas Flow
                          </button>
                        )}
                        {!isEcho && !isFlow && primaryRoute && (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate(primaryRoute)}>
                            <ArrowUpRight size={13} /> Manage
                          </button>
                        )}
                        {isAdmin ? (
                          <button type="button" className="btn btn-ghost btn-sm" disabled={busyThis} onClick={() => setConfirmDisable(addon)}>
                            <Unplug size={13} /> {isEcho ? 'Deactivate Echo' : 'Disable'}
                          </button>
                        ) : (
                          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Active for your organisation</span>
                        )}
                      </>
                    ) : isAdmin ? (
                      <button type="button" className="btn btn-primary btn-sm" disabled={busyThis} onClick={() => void toggleAddon(addon, true)}>
                        {busyThis ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                        {isEcho ? 'Activate Atlas Echo' : `Enable ${addon.name}`}
                      </button>
                    ) : (
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>An admin can activate this add-on.</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* External Integrations section (existing Leadwise & Recap connectors preserved) */}
        <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '28px 0 12px' }}>External Integrations</h2>
        <div className="panel-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 400px), 1fr))' }}>
          {EXTENSIONS.map((ext) => {
            const row = extStatus?.[ext.id];
            const on = !!row?.enabled;
            return (
              <article key={ext.id} className={`atlas-card ext-card${on ? ' is-on' : ''}`}>
                <div className="ext-card-head">
                  <ExtensionLogo id={ext.id} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <h2 style={{ fontSize: '1.08rem', letterSpacing: '-0.02em', margin: 0 }}>{ext.name}</h2>
                      <span className="badge badge-outline" style={{ fontSize: '0.62rem' }}>Integration</span>
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 2 }}>{ext.tagline}</div>
                  </div>
                  {extStatus === null ? (
                    <span className="skeleton" style={{ width: 90, height: 24, borderRadius: 99 }} />
                  ) : on ? (
                    <span className="health-pill ok"><span className="live-dot" /> Connected</span>
                  ) : (
                    <span className="health-pill">Not connected</span>
                  )}
                </div>
                <ul className="ext-adds">
                  {ext.adds.map((a) => (
                    <li key={a}><Check size={13} /> {a}</li>
                  ))}
                </ul>
                {on && row && (
                  <div className="ext-meta">
                    <span><Link2 size={12} /> {row.workspace_url?.replace(/^https:\/\//, '')}</span>
                    {row.connected_at && <span>Connected {relTime(row.connected_at)}</span>}
                  </div>
                )}
                <div className="ext-actions">
                  {on ? (
                    <>
                      {ext.surfaces.map((s) => (
                        <button key={s.path} type="button" className="btn btn-primary btn-sm" onClick={() => navigate(s.path)}>
                          <ArrowUpRight size={13} /> {s.label}
                        </button>
                      ))}
                      {isAdmin && (
                        <>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => openConnect(ext)}>Reconnect</button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => disconnect(ext)}><Unplug size={13} /> Disconnect</button>
                        </>
                      )}
                    </>
                  ) : isAdmin ? (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => openConnect(ext)}>
                      <Plug size={13} /> Connect {ext.name}
                    </button>
                  ) : (
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>An admin can connect this integration.</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <div style={{ marginTop: 24, display: 'flex', justifyContent: 'center' }}><ByHVT /></div>
      </div>

      {/* Confirm Deactivation Dialog */}
      <AtlasDialog
        isOpen={Boolean(confirmDisable)}
        onClose={() => setConfirmDisable(null)}
        title={`Disable ${confirmDisable?.name || ''}?`}
        subtitle="Existing records and configurations stay preserved"
        titleId="addon-disable-title"
        maxWidth={460}
      >
        {confirmDisable && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '1.1rem 1.35rem 1.35rem' }}>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.55 }}>
              Disabling <strong>{confirmDisable.name}</strong> hides its navigation entries and blocks direct routes and APIs immediately. No data is deleted, and re-enabling restores everything.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setConfirmDisable(null)}>Cancel</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={busyId === confirmDisable.id} onClick={() => void toggleAddon(confirmDisable, false)}>
                {busyId === confirmDisable.id ? <Loader2 size={13} className="animate-spin" /> : <Unplug size={13} />} Disable {confirmDisable.name}
              </button>
            </div>
          </div>
        )}
      </AtlasDialog>

      {/* External integration connect modal */}
      <AtlasDialog
        isOpen={!!connecting}
        onClose={() => !busy && setConnecting(null)}
        title={connecting ? `Connect ${connecting.name}` : ''}
        subtitle={connecting?.tagline}
        titleId="ext-connect-title"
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
                  <KeyRound size={11} /> Keys are encrypted server-side per organisation.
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
