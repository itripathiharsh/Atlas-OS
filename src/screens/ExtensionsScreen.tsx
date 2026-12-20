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
  Search,
  Settings2,
  ShieldAlert,
  ScanSearch,
  Target,
  Sparkles,
  Unplug,
  UserPlus,
  Video,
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
  'calendar-clock': CalendarClock,
  'user-plus': UserPlus,
  'heart-pulse': HeartPulse,
  building: Building,
  'message-square-text': MessageSquareText,
  'graduation-cap': GraduationCap,
  'line-chart': LineChart,
  'shield-alert': ShieldAlert,
  'scan-search': ScanSearch,
  target: Target,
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
  const [search, setSearch] = useState('');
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

  // Native registry add-ons vs external connectors (Leadwise/Recap)
  const productAddons = useMemo(
    () => catalog.filter((a) => a.category !== 'integration' || a.id === 'integration_hub'),
    [catalog]
  );

  const filteredAddons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return productAddons.filter((a) => {
      if (filter === 'active' && !a.runtime_access) return false;
      if (filter === 'inactive' && a.runtime_access) return false;
      if (filter === 'available' && a.availability_status !== 'available') return false;
      if (!q) return true;
      return `${a.name} ${a.tagline || ''} ${a.description || ''} ${a.category || ''} ${(a.features || []).join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [productAddons, filter, search]);

  const activeAddonsCount = productAddons.filter((a) => a.runtime_access).length;
  const connectedExtCount = EXTENSIONS.filter((x) => extStatus?.[x.id]?.enabled).length;
  const humanCategory = (cat: string) => {
    const map: Record<string, string> = {
      ai: 'AI',
      ai_assistant: 'AI Assistant',
      hr: 'HR & People',
      hr_lifecycle: 'HR Lifecycle',
      finance_intel: 'Finance Intel',
      operations: 'Operations',
      analytics: 'Intelligence',
      learning: 'Learning',
      performance: 'Performance',
      integration: 'Connectivity',
      compliance: 'Compliance',
      productivity: 'Productivity',
    };
    return map[cat] || cat.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 24 }}>
          <div style={{ flex: '1 1 440px' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow"><Sparkles size={11} /> Central Add-on Registry</span>
              <span className="badge">{activeAddonsCount} of {productAddons.length} add-ons active</span>
            </div>
            <h1 className="hero-title">Plug in <em>more</em></h1>
            <p className="hero-subtitle">
              Activate or deactivate each Atlas add-on independently per organisation. Disabling never deletes data and enforces server-side access checks immediately.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'stretch' }}>
            <div className="hero-stat" style={{ minWidth: 128 }}>
              <div className="hero-stat-label">Add-ons</div>
              <div className="tabular-nums" style={{ fontSize: '1.35rem', fontWeight: 700, marginTop: 2 }}>{activeAddonsCount}/{productAddons.length}</div>
              <div className="hero-stat-meta">Enabled now</div>
            </div>
            <div className="hero-stat" style={{ minWidth: 128 }}>
              <div className="hero-stat-label">Integrations</div>
              <div className="tabular-nums" style={{ fontSize: '1.35rem', fontWeight: 700, marginTop: 2 }}>{connectedExtCount}/{EXTENSIONS.length}</div>
              <div className="hero-stat-meta">External links</div>
            </div>
            {!isAdmin && (
              <div className="hero-stat" style={{ maxWidth: 240 }}>
                <div className="hero-stat-label"><Lock size={12} /> Admins manage</div>
                <div className="hero-stat-meta" style={{ marginTop: 4 }}>Ask an admin to toggle modules for your org.</div>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="page-container" style={{ paddingBottom: 112 }}>
        {(notice || errorMsg) && (
          <div role="status" className={`list-row ${errorMsg ? 'tone-danger' : ''}`} style={{ marginBottom: 14 }}>
            <span className={`tone-icon ${errorMsg ? 'danger' : 'teal'}`}>{errorMsg ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}</span>
            <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{errorMsg || notice}</span></span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNotice(null); setErrorMsg(null); }}>Dismiss</button>
          </div>
        )}

        {/* Unified Toolbar: Filters + Search + Entitlement note */}
        <div className="addons-toolbar">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {([
              ['all', `All add-ons (${productAddons.length})`],
              ['active', `Active (${activeAddonsCount})`],
              ['inactive', `Inactive (${productAddons.length - activeAddonsCount})`],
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
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginLeft: 'auto', flex: '1 1 260px', justifyContent: 'flex-end' }}>
            <div className="addons-search">
              <Search size={14} />
              <input
                type="search"
                className="atlas-input"
                placeholder="Search add-ons or capabilities…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search add-ons"
              />
            </div>
          </div>
        </div>

        <div className="addons-section-head">
          <h2>Atlas Add-ons <span className="badge badge-outline tabular-nums" style={{ fontSize: '0.68rem' }}>{filteredAddons.length}</span></h2>
          <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
            Development-stage entitlement · Manual activation (subscription-ready)
          </span>
        </div>

        {loadingCatalog ? (
          <div className="addons-grid">
            {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton" style={{ height: 268, borderRadius: 'var(--radius-xl)' }} />)}
          </div>
        ) : filteredAddons.length === 0 ? (
          <div className="atlas-card card-body" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '36px 20px', marginBottom: 24 }}>
            No add-ons match your current filter or search.
          </div>
        ) : (
          <div className="addons-grid">
            {filteredAddons.map((addon) => {
              const Icon = ICON_MAP[addon.icon] || Blocks;
              const isEcho = addon.id === 'atlas_echo';
              const on = addon.runtime_access;
              const busyThis = busyId === addon.id;
              const primaryRoute = addon.route_paths?.[0];
              const cleanTag = (addon.tagline || '').trim();
              const cleanDesc = (addon.description || '').trim();
              const descText = cleanDesc || cleanTag;
              const hasFeatures = (addon.features || []).length > 0;
              const statusNote = addon.connected_at && on
                ? `Enabled ${relTime(addon.connected_at)}`
                : addon.disabled_at && !on
                  ? `Paused ${relTime(addon.disabled_at)} · data preserved`
                  : addon.entitlement_source === 'dev_manual'
                    ? 'Manual · data preserved when off'
                    : addon.entitlement_source;

              return (
                <article key={addon.id} className={`ext-card${on ? ' is-on' : ''}`}>
                  <div className="ext-card-head">
                    <div className={`ext-icon-tile${on ? ' is-on' : ''}`}>
                      <Icon size={19} />
                    </div>
                    <div className="ext-card-title-row">
                      <h3 className="ext-card-title">{addon.name}</h3>
                      {on ? (
                        <span className="health-pill ok">Active</span>
                      ) : (
                        <span className="health-pill">Inactive</span>
                      )}
                    </div>
                  </div>

                  <div className="ext-pill-row">
                    <span className="badge badge-yellow" style={{ fontSize: '0.6rem' }}>Optional add-on</span>
                    <span className="badge badge-outline" style={{ fontSize: '0.6rem' }}>{humanCategory(addon.category)}</span>
                    {addon.availability_status === 'beta' && (
                      <span className="badge badge-indigo" style={{ fontSize: '0.6rem' }}>Beta</span>
                    )}
                    <span className="badge badge-outline tabular-nums" style={{ fontSize: '0.6rem' }}>v{addon.version}</span>
                  </div>

                  <p className="ext-desc">{descText}</p>

                  {hasFeatures ? (
                    <ul className="ext-adds">
                      {(addon.features || []).slice(0, 4).map((f) => (
                        <li key={f}><Check size={13} /><span>{f}</span></li>
                      ))}
                    </ul>
                  ) : (
                    <div className="ext-empty-features">
                      Optional module ready for organisation-level activation.
                    </div>
                  )}

                  <div className="ext-footer">
                    <div className="ext-meta">
                      <span>{statusNote}</span>
                      {addon.dependencies?.length > 0 && <span>Requires: {addon.dependencies.join(', ')}</span>}
                    </div>

                    <div className="ext-actions">
                      {on ? (
                        <>
                          <div className="ext-actions-group">
                            {isEcho && isAdmin && (
                              <button type="button" className="btn btn-primary btn-sm" onClick={() => setEchoConsoleOpen(true)}>
                                <Settings2 size={13} /> Configure Echo
                              </button>
                            )}
                            {!isEcho && primaryRoute && (
                              <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate(primaryRoute)}>
                                <ArrowUpRight size={13} /> Manage
                              </button>
                            )}
                          </div>
                          {isAdmin ? (
                            <button type="button" className="btn btn-ghost btn-sm" disabled={busyThis} onClick={() => setConfirmDisable(addon)}>
                              <Unplug size={13} /> {isEcho ? 'Deactivate Echo' : 'Disable'}
                            </button>
                          ) : (
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Active</span>
                          )}
                        </>
                      ) : isAdmin ? (
                        <button type="button" className="btn btn-primary btn-sm" disabled={busyThis} onClick={() => void toggleAddon(addon, true)}>
                          {busyThis ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                          {isEcho ? 'Activate Atlas Echo' : `Enable ${addon.name}`}
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Admin activation required</span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* External Integrations section */}
        <div className="addons-section-head" style={{ marginTop: 28 }}>
          <h2>External Integrations <span className="badge badge-outline tabular-nums" style={{ fontSize: '0.68rem' }}>{EXTENSIONS.length}</span></h2>
          <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>Connected workspace apps</span>
        </div>
        <div className="ext-grid">
          {EXTENSIONS.map((ext) => {
            const row = extStatus?.[ext.id];
            const on = !!row?.enabled;
            return (
              <article key={ext.id} className={`ext-card${on ? ' is-on' : ''}`}>
                <div className="ext-card-head">
                  <ExtensionLogo id={ext.id} />
                  <div className="ext-card-title-row">
                    <div>
                      <h3 className="ext-card-title">{ext.name}</h3>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>{ext.tagline}</div>
                    </div>
                    {extStatus === null ? (
                      <span className="skeleton" style={{ width: 90, height: 22, borderRadius: 99 }} />
                    ) : on ? (
                      <span className="health-pill ok">Connected</span>
                    ) : (
                      <span className="health-pill">Not connected</span>
                    )}
                  </div>
                </div>
                <div className="ext-pill-row">
                  <span className="badge badge-outline" style={{ fontSize: '0.6rem' }}>Integration</span>
                  <span className="badge badge-outline" style={{ fontSize: '0.6rem' }}>External App</span>
                </div>
                <ul className="ext-adds">
                  {ext.adds.map((a) => (
                    <li key={a}><Check size={13} /><span>{a}</span></li>
                  ))}
                </ul>
                <div className="ext-footer">
                  <div className="ext-meta">
                    {on && row ? (
                      <>
                        <span><Link2 size={12} /> {row.workspace_url?.replace(/^https:\/\//, '')}</span>
                        {row.connected_at && <span>Connected {relTime(row.connected_at)}</span>}
                      </>
                    ) : (
                      <span>Encrypted credentials · Org-level connection</span>
                    )}
                  </div>
                  <div className="ext-actions">
                    {on ? (
                      <>
                        <div className="ext-actions-group">
                          {ext.surfaces.map((s) => (
                            <button key={s.path} type="button" className="btn btn-primary btn-sm" onClick={() => navigate(s.path)}>
                              <ArrowUpRight size={13} /> {s.label}
                            </button>
                          ))}
                        </div>
                        {isAdmin && (
                          <div className="ext-actions-group">
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => openConnect(ext)}>Reconnect</button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => disconnect(ext)}><Unplug size={13} /> Disconnect</button>
                          </div>
                        )}
                      </>
                    ) : isAdmin ? (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => openConnect(ext)}>
                        <Plug size={13} /> Connect {ext.name}
                      </button>
                    ) : (
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Admin connection required</span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <div style={{ marginTop: 32, display: 'flex', justifyContent: 'center' }}><ByHVT /></div>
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
