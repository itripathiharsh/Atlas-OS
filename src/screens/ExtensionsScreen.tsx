import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Blocks,
  Building,
  CalendarClock,
  Check,
  ChevronDown,
  CheckCircle2,
  GraduationCap,
  HeartPulse,
  KeyRound,
  LineChart,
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
import { ExtensionLogo, hasBrandLogo } from '../components/extensions/ExtensionLogo';
import { AddonGlyph, hasAddonGlyph } from '../components/extensions/AddonGlyph';
import { echoService } from '../services/echoService';
import { AddonCatalogItem, addonsService } from '../services/addonsService';
import { EchoAdminConsole } from '../components/echo/EchoAdminConsole';

interface ExtensionsScreenProps {
  navigate: (path: string) => void;
}

type GroupKey = 'all' | 'builtin' | 'external';
type StatusKey = 'any' | 'on' | 'off';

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

interface AddonTileProps {
  icon: React.ReactNode;
  name: string;
  kind: string;
  beta?: boolean;
  summary: string;
  features: string[];
  on: boolean;
  /** Top-right control: a switch, a status pill or a loading placeholder. */
  control: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
}

/** One card layout for every add-on, built-in or external. */
const AddonTile: React.FC<AddonTileProps> = ({ icon, name, kind, beta, summary, features, on, control, meta, actions }) => (
  <article className={`addon-tile${on ? ' is-on' : ''}`}>
    <div className="addon-tile-head">
      {icon}
      <div className="addon-tile-name">
        <h3>{name}</h3>
        <span>{kind}{beta && <em>Beta</em>}</span>
      </div>
      {control}
    </div>
    <p className="addon-tile-summary">{summary}</p>
    {features.length > 0 && (
      <details className="addon-tile-more">
        <summary>What’s included <ChevronDown size={13} /></summary>
        <ul>
          {features.map((f) => <li key={f}><Check size={13} /><span>{f}</span></li>)}
        </ul>
      </details>
    )}
    {(meta || actions) && (
      <div className="addon-tile-foot">
        <span className="addon-tile-meta">{meta}</span>
        <div className="addon-tile-actions">{actions}</div>
      </div>
    )}
  </article>
);

interface AddonSwitchProps {
  on: boolean;
  busy: boolean;
  label: string;
  onToggle: () => void;
}

const AddonSwitch: React.FC<AddonSwitchProps> = ({ on, busy, label, onToggle }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} className="addon-switch" disabled={busy} onClick={onToggle}>
    {busy ? <Loader2 size={16} className="animate-spin" /> : <span className="switch-track"><span className="switch-thumb" /></span>}
  </button>
);

const StatePill: React.FC<{ on: boolean; onLabel?: string; offLabel?: string }> = ({ on, onLabel = 'On', offLabel = 'Off' }) => (
  <span className={`health-pill${on ? ' ok' : ''}`}>{on ? onLabel : offLabel}</span>
);

export const ExtensionsScreen: React.FC<ExtensionsScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const [group, setGroup] = useState<GroupKey>('all');
  const [status, setStatus] = useState<StatusKey>('any');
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
  // The robot in the chat and the notifications link here with ?echo=key.
  const [echoConsole, setEchoConsole] = useState<'key' | 'analytics' | null>(() => (isAdmin && new URLSearchParams(window.location.search).get('echo') === 'key' ? 'key' : null));
  useEffect(() => {
    if (!isAdmin) return undefined;
    const openKey = () => setEchoConsole('key');
    window.addEventListener('atlas:echo-key', openKey);
    return () => window.removeEventListener('atlas:echo-key', openKey);
  }, [isAdmin]);
  const closeEchoConsole = () => {
    setEchoConsole(null);
    if (window.location.search) window.history.replaceState({}, '', window.location.pathname);
  };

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

  // Built-in modules run inside Atlas; external add-ons are separate products with their own app and logo.
  const builtIn = productAddons.filter((a) => !hasBrandLogo(a.id));
  const products = productAddons.filter((a) => hasBrandLogo(a.id));

  const query = search.trim().toLowerCase();
  const matches = (on: boolean, ...text: Array<string | null | undefined>) =>
    (status === 'any' || (status === 'on') === on) && (!query || text.filter(Boolean).join(' ').toLowerCase().includes(query));
  const matchAddon = (a: AddonCatalogItem) => matches(a.runtime_access, a.name, a.tagline, a.description, humanCategory(a.category), ...(a.features || []));

  const isConnected = (id: ExtensionId) => !!extStatus?.[id]?.enabled;
  const shownBuiltIn = group === 'external' ? [] : builtIn.filter(matchAddon);
  const shownProducts = group === 'builtin' ? [] : products.filter(matchAddon);
  const shownConnectors = group === 'builtin' ? [] : EXTENSIONS.filter((x) => matches(isConnected(x.id), x.name, x.tagline, ...x.adds));
  const shownExternalCount = shownProducts.length + shownConnectors.length;

  const builtInOn = builtIn.filter((a) => a.runtime_access).length;
  const externalOn = products.filter((a) => a.runtime_access).length + EXTENSIONS.filter((x) => isConnected(x.id)).length;
  const externalTotal = products.length + EXTENSIONS.length;
  const renderAddon = (addon: AddonCatalogItem) => {
    const Icon = ICON_MAP[addon.icon] || Blocks;
    const isEcho = addon.id === 'atlas_echo';
    const on = addon.runtime_access;
    const route = addon.route_paths?.[0];
    const switchLabel = isEcho
      ? (on ? 'Deactivate Echo' : 'Activate Atlas Echo')
      : `${on ? 'Turn off' : 'Turn on'} ${addon.name}`;
    const since = on && addon.connected_at
      ? `On since ${relTime(addon.connected_at)}`
      : !on && addon.disabled_at
        ? `Turned off ${relTime(addon.disabled_at)} · data kept`
        : on ? 'On for everyone' : 'Off';
    return (
      <AddonTile
        key={addon.id}
        icon={hasBrandLogo(addon.id)
          ? <ExtensionLogo id={addon.id} />
          : hasAddonGlyph(addon.id)
            ? <AddonGlyph id={addon.id} size={46} />
            : <span className={`ext-icon-tile${on ? ' is-on' : ''}`}><Icon size={19} /></span>}
        name={addon.name}
        kind={humanCategory(addon.category)}
        beta={addon.availability_status === 'beta'}
        summary={addon.tagline?.trim() || addon.description}
        features={addon.features || []}
        on={on}
        control={isAdmin
          ? <AddonSwitch on={on} busy={busyId === addon.id} label={switchLabel} onToggle={() => (on ? setConfirmDisable(addon) : void toggleAddon(addon, true))} />
          : <StatePill on={on} />}
        meta={<>{since}{addon.dependencies?.length > 0 && ` · Needs ${addon.dependencies.join(', ')}`}</>}
        actions={on && (isEcho
          ? isAdmin && <button type="button" className="btn btn-outline btn-sm" onClick={() => setEchoConsole('analytics')}><Settings2 size={13} /> Configure Echo</button>
          : route && <button type="button" className="btn btn-outline btn-sm" aria-label={`Open ${addon.name}`} onClick={() => navigate(route)}>Open <ArrowUpRight size={13} /></button>)}
      />
    );
  };

  const renderConnector = (ext: ExtensionInfo) => {
    const row = extStatus?.[ext.id];
    const on = isConnected(ext.id);
    return (
      <AddonTile
        key={ext.id}
        icon={<ExtensionLogo id={ext.id} />}
        name={ext.name}
        kind="Connected app"
        summary={ext.tagline}
        features={ext.adds}
        on={on}
        control={extStatus === null
          ? <span className="skeleton" style={{ width: 84, height: 22, borderRadius: 99 }} />
          : <StatePill on={on} onLabel="Connected" offLabel="Not connected" />}
        meta={on && row
          ? <>{row.workspace_url?.replace(/^https:\/\//, '')}{row.connected_at && ` · ${relTime(row.connected_at)}`}</>
          : isAdmin ? 'Uses your own workspace' : 'An admin can connect this'}
        actions={on ? (
          <>
            {isAdmin && (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => openConnect(ext)}>Reconnect</button>
                <button type="button" className="btn btn-ghost btn-sm" aria-label={`Disconnect ${ext.name}`} title="Disconnect" onClick={() => disconnect(ext)}><Unplug size={13} /></button>
              </>
            )}
            {ext.surfaces.map((s) => (
              <button key={s.path} type="button" className="btn btn-outline btn-sm" onClick={() => navigate(s.path)}>{s.label} <ArrowUpRight size={13} /></button>
            ))}
          </>
        ) : isAdmin && (
          <button type="button" className="btn btn-primary btn-sm" aria-label={`Connect ${ext.name}`} onClick={() => openConnect(ext)}><Plug size={13} /> Connect</button>
        )}
      />
    );
  };

  const skeletons = [0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 178, borderRadius: 'var(--radius-xl)' }} />);
  const nothingFound = !loadingCatalog && shownBuiltIn.length === 0 && shownExternalCount === 0;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 24 }}>
          <div style={{ flex: '1 1 440px' }}>
            <h1 className="hero-title" style={{ marginTop: 0 }}>Plug in <em>more</em></h1>
            <p className="hero-subtitle">
              Choose what your organisation uses. Turning something off hides it for everyone and never deletes its data.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'stretch' }}>
            {([['Built-in', builtInOn, builtIn.length, loadingCatalog], ['External', externalOn, externalTotal, loadingCatalog]] as Array<[string, number, number, boolean]>).map(([label, on, total, loading]) => (
              <div key={label} className="hero-stat" style={{ minWidth: 128 }}>
                <div className="hero-stat-label">{label}</div>
                <div className="tabular-nums" style={{ fontSize: '1.35rem', fontWeight: 700, marginTop: 2 }}>{loading ? '–' : `${on} of ${total}`}</div>
                <div className="hero-stat-meta">in use</div>
              </div>
            ))}
            {!isAdmin && (
              <div className="hero-stat" style={{ maxWidth: 240 }}>
                <div className="hero-stat-label"><Lock size={12} /> Admins manage these</div>
                <div className="hero-stat-meta" style={{ marginTop: 4 }}>Ask an admin to turn one on or off.</div>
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

        <div className="addons-toolbar">
          <div className="addons-tabs" role="group" aria-label="Show add-ons">
            {([
              ['all', 'All add-ons', builtIn.length + externalTotal],
              ['builtin', 'Built-in', builtIn.length],
              ['external', 'External', externalTotal],
            ] as Array<[GroupKey, string, number]>).map(([key, label, count]) => (
              <button key={key} type="button" aria-pressed={group === key} onClick={() => setGroup(key)}>
                {label} <span className="tabular-nums">{loadingCatalog ? '' : count}</span>
              </button>
            ))}
          </div>
          <div className="addons-tools">
            <select className="atlas-select" value={status} onChange={(e) => setStatus(e.target.value as StatusKey)} aria-label="Filter by status">
              <option value="any">On and off</option>
              <option value="on">On only</option>
              <option value="off">Off only</option>
            </select>
            <div className="addons-search">
              <Search size={14} />
              <input
                type="search"
                className="atlas-input"
                placeholder="Search add-ons"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search add-ons"
              />
            </div>
          </div>
        </div>

        {nothingFound && (
          <div className="atlas-card card-body" style={{ textAlign: 'center', padding: '40px 20px' }}>
            <p style={{ color: 'var(--text-secondary)', margin: '0 0 12px' }}>No add-ons match these filters.</p>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => { setSearch(''); setStatus('any'); setGroup('all'); }}>Clear filters</button>
          </div>
        )}

        {group !== 'external' && (loadingCatalog || shownBuiltIn.length > 0) && (
          <section className="addons-section" aria-labelledby="addons-builtin">
            <header>
              <h2 id="addons-builtin">Built-in Atlas add-ons</h2>
              <p>Optional add-ons that run inside Atlas, on your existing people and payroll data.</p>
            </header>
            <div className="addons-grid">{loadingCatalog ? skeletons : shownBuiltIn.map(renderAddon)}</div>
          </section>
        )}

        {group !== 'builtin' && (loadingCatalog || shownExternalCount > 0) && (
          <section className="addons-section" aria-labelledby="addons-external">
            <header>
              <h2 id="addons-external">External add-ons</h2>
              <p>Separate products with their own app, which work alongside Atlas.</p>
            </header>
            <div className="addons-grid">
              {loadingCatalog ? skeletons : <>{shownProducts.map(renderAddon)}{shownConnectors.map(renderConnector)}</>}
            </div>
          </section>
        )}

        <div className="addons-foot">
          <ByHVT />
          <span>Development-stage entitlement: add-ons are switched on by hand, with no billing yet.</span>
        </div>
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

      <EchoAdminConsole open={echoConsole !== null} startWith={echoConsole ?? 'analytics'} onClose={closeEchoConsole} />
    </div>
  );
};
