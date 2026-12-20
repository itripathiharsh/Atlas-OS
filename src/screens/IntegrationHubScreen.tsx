import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  Plug,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Unplug,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { IntegrationCatalogItem, IntegrationHubDashboard, integrationHubService } from '../services/integrationHubService';
import { AtlasDialog } from '../components/AtlasDialog';

interface IntegrationHubScreenProps {
  navigate: (path: string) => void;
}

export const IntegrationHubScreen: React.FC<IntegrationHubScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const [dash, setDash] = useState<IntegrationHubDashboard | null>(null);
  const [tab, setTab] = useState<'connectors' | 'jobs' | 'logs' | 'mappings'>('connectors');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editing, setEditing] = useState<IntegrationCatalogItem | null>(null);
  const [cfgValues, setCfgValues] = useState<Record<string, string>>({});
  const [cfgEvents, setCfgEvents] = useState<string[]>([]);
  const [syncMode, setSyncMode] = useState<'event' | 'scheduled' | 'manual'>('event');
  const [conflictPolicy, setConflictPolicy] = useState<'atlas_wins' | 'external_wins' | 'manual_review'>('atlas_wins');
  const [busy, setBusy] = useState(false);

  const [tallyPreview, setTallyPreview] = useState<{ period: string; gross_total?: number; net_total?: number; total_amount?: number; xml: string } | null>(null);
  const [mapForm, setMapForm] = useState({ integrationId: 'tally_accounting', entityType: 'payroll_run', sourceField: 'gross_total', targetField: 'LEDGER_AMOUNT', transformRule: 'identity' });

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      setDash(await integrationHubService.getDashboard());
    } catch (e: any) {
      setErr(e?.message || 'Could not load Integration Hub.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const openConfig = (item: IntegrationCatalogItem) => {
    setEditing(item);
    setCfgValues({ ...(item.config || {}) });
    setCfgEvents([...(item.subscribed_events || [])]);
    setSyncMode(item.sync_mode || 'event');
    setConflictPolicy(item.conflict_policy || 'atlas_wins');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await integrationHubService.configure({
        integrationId: editing.id,
        config: cfgValues,
        subscribedEvents: cfgEvents,
        syncMode,
        conflictPolicy,
        connect: true,
      });
      setNotice(
        res.status === 'pending_credentials'
          ? `${editing.display_name} saved — status is "pending credentials" until live provider secrets are configured server-side.`
          : `${editing.display_name} is now connected.`
      );
      setEditing(null);
      await load();
    } catch (e2: any) { setErr(e2?.message); } finally { setBusy(false); }
  };

  const handleTallyExport = async () => {
    setErr(null);
    try {
      const out = await integrationHubService.generateTallyPayrollXml();
      setTallyPreview(out);
      setNotice(`Generated Tally XML voucher for ${out.period} (Gross ₹${out.gross_total}).`);
    } catch (e: any) { setErr(e?.message || 'Could not generate Tally export.'); }
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <span className="badge badge-yellow"><Plug size={11} /> Integration Hub</span>
              <span className="badge badge-outline">Core API keys: {dash?.core_api_keys_count ?? 0} · Webhooks: {dash?.core_webhooks_count ?? 0}</span>
            </div>
            <h1 className="hero-title">Connect <em>everything</em></h1>
            <p className="hero-subtitle">
              Built on Atlas Core API v1, HMAC webhooks, and server-side encrypted vaults. External providers requiring live tokens truthfully report pending credentials rather than fake connections.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/admin')}>Manage API Keys &amp; Webhooks</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={async () => {
              setErr(null);
              try {
                const out = await integrationHubService.generateTallyExpenseXml();
                setTallyPreview(out);
                setNotice(`Generated Tally Expense XML for ${out.period} (${out.claims_count} claims, ₹${out.total_amount}).`);
              } catch (e: any) { setErr(e?.message || 'Could not generate Tally expense export.'); }
            }}>
              <Download size={14} /> Tally Expense XML
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleTallyExport()}>
              <Download size={14} /> Tally Payroll XML
            </button>
          </div>
        </div>
      </section>

      <div className="page-container stack">
        {notice && (
          <div role="status" className="list-row">
            <span className="tone-icon teal"><CheckCircle2 size={15} /></span>
            <span className="list-row-main">{notice}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNotice(null)}>Dismiss</button>
          </div>
        )}
        {err && (
          <div role="alert" className="list-row tone-danger">
            <span className="tone-icon danger"><AlertCircle size={15} /></span>
            <span className="list-row-main">{err}</span>
          </div>
        )}

        <div className="list-row" style={{ borderLeft: '3px solid var(--kesar-500)' }}>
          <span className="tone-icon"><ShieldCheck size={15} /></span>
          <span className="list-row-main" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Secrets never reach the browser (`integration_secrets` has zero client RLS access). Execution logs record redacted event metadata only.
          </span>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {([
            ['connectors', `Connectors (${dash?.catalog.length ?? 0})`],
            ['jobs', `Sync Jobs (${dash?.jobs.length ?? 0})`],
            ['logs', `Execution Logs (${dash?.logs.length ?? 0})`],
            ['mappings', `Field Mappings (${dash?.mappings.length ?? 0})`],
          ] as const).map(([k, label]) => (
            <button key={k} type="button" className={`btn btn-sm ${tab === k ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>

        {loading ? (
          <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading Integration Hub…</div>
        ) : tab === 'connectors' ? (
          <div className="panel-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))' }}>
            {(dash?.catalog || []).map((item) => (
              <article key={item.id} className={`atlas-card card-body stack${item.status === 'connected' ? ' is-on' : ''}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <h3 style={{ margin: 0 }}>{item.display_name}</h3>
                    <div className="card-sub">{item.provider} · {item.category}</div>
                  </div>
                  <span className={`badge ${item.status === 'connected' ? 'badge-success' : item.status === 'pending_credentials' ? 'badge-yellow' : 'badge-outline'}`}>
                    {item.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="card-sub" style={{ margin: 0, lineHeight: 1.5 }}>{item.description}</p>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  Auth: {item.auth_types.join(', ')} · Events: {item.supported_events.length}
                  <br />
                  {item.doc_summary}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                  {isAdmin && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => openConfig(item)}>
                      <Settings2 size={13} /> Configure
                    </button>
                  )}
                  {item.id === 'tally_accounting' && (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleTallyExport()}>
                      <Download size={13} /> Tally XML
                    </button>
                  )}
                  {isAdmin && item.status !== 'disconnected' && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={async () => {
                      await integrationHubService.disconnect(item.id);
                      setNotice(`${item.display_name} disconnected & secrets cleared.`);
                      await load();
                    }}>
                      <Unplug size={13} /> Disconnect
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : tab === 'jobs' ? (
          <div className="atlas-card card-body stack">
            {(dash?.jobs || []).length === 0 ? <div className="empty-state">No sync jobs queued yet.</div> : dash!.jobs.map((j) => (
              <div key={j.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{j.integration_id} · {j.event_type}</div>
                  <div className="card-sub">Attempts: {j.attempts}/{j.max_attempts} · Mode: {j.trigger_mode} {j.last_error ? `· ${j.last_error}` : ''}</div>
                </div>
                <span className={`badge ${j.status === 'succeeded' ? 'badge-success' : j.status === 'dead_letter' || j.status === 'failed' ? 'badge-danger' : 'badge-yellow'}`}>{j.status}</span>
                {isAdmin && ['failed', 'pending_credentials'].includes(j.status) && (
                  <button type="button" className="btn btn-outline btn-sm" onClick={async () => { await integrationHubService.retryJob(j.id); await load(); }}>
                    <RefreshCw size={12} /> Retry
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : tab === 'logs' ? (
          <div className="atlas-card card-body stack">
            {(dash?.logs || []).length === 0 ? <div className="empty-state">No execution logs yet.</div> : dash!.logs.map((l) => (
              <div key={l.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{l.integration_id} · {l.event_type} ({l.outcome})</div>
                  <div className="card-sub">{l.detail}</div>
                </div>
                <span className="card-sub">{new Date(l.created_at).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="atlas-card card-body stack">
            {isAdmin && (
              <form style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }} onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await integrationHubService.addFieldMapping(mapForm);
                  setNotice('Field mapping saved.');
                  await load();
                } catch (e2: any) { setErr(e2?.message); }
              }}>
                <select className="atlas-input" style={{ width: 'auto' }} value={mapForm.integrationId} onChange={(e) => setMapForm({ ...mapForm, integrationId: e.target.value })}>
                  {(dash?.catalog || []).map((c) => <option key={c.id} value={c.id}>{c.display_name}</option>)}
                </select>
                <input className="atlas-input" style={{ width: 130 }} placeholder="Entity" value={mapForm.entityType} onChange={(e) => setMapForm({ ...mapForm, entityType: e.target.value })} />
                <input className="atlas-input" style={{ width: 140 }} placeholder="Source field" value={mapForm.sourceField} onChange={(e) => setMapForm({ ...mapForm, sourceField: e.target.value })} />
                <input className="atlas-input" style={{ width: 175 }} placeholder="Target field" value={mapForm.targetField} onChange={(e) => setMapForm({ ...mapForm, targetField: e.target.value })} />
                <button type="submit" className="btn btn-primary btn-sm">Add Mapping</button>
              </form>
            )}
            {(dash?.mappings || []).length === 0 ? <div className="empty-state">No custom field mappings configured yet.</div> : dash!.mappings.map((m) => (
              <div key={m.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{m.integration_id}: {m.entity_type}.{m.source_field} → {m.target_field}</div>
                  <div className="card-sub">Transform: {m.transform_rule}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Configure Modal */}
      <AtlasDialog isOpen={Boolean(editing)} onClose={() => setEditing(null)} title={`Configure ${editing?.display_name || ''}`} subtitle="Non-secret configuration only; tokens require server secrets" titleId="int-cfg-dlg" maxWidth={500}>
        {editing && (
          <form className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }} onSubmit={handleSave}>
            {(editing.config_schema?.fields || []).map((f) => (
              <label key={f}>
                <span className="atlas-label">{f.replace(/_/g, ' ')}</span>
                <input className="atlas-input" value={cfgValues[f] || ''} onChange={(e) => setCfgValues((p) => ({ ...p, [f]: e.target.value }))} />
              </label>
            ))}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label>
                <span className="atlas-label">Sync mode</span>
                <select className="atlas-input" value={syncMode} onChange={(e) => setSyncMode(e.target.value as any)}>
                  <option value="event">Event-driven</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="manual">Manual</option>
                </select>
              </label>
              <label>
                <span className="atlas-label">Conflict rule</span>
                <select className="atlas-input" value={conflictPolicy} onChange={(e) => setConflictPolicy(e.target.value as any)}>
                  <option value="atlas_wins">Atlas wins</option>
                  <option value="external_wins">External wins</option>
                  <option value="manual_review">Manual review</option>
                </select>
              </label>
            </div>
            <div>
              <span className="atlas-label">Subscribed Events</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                {editing.supported_events.map((ev) => {
                  const on = cfgEvents.includes(ev);
                  return (
                    <button key={ev} type="button" className={`btn btn-sm ${on ? 'btn-primary' : 'btn-outline'}`} onClick={() => setCfgEvents((prev) => on ? prev.filter((x) => x !== ev) : [...prev, ev])}>
                      {ev}
                    </button>
                  );
                })}
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              {busy ? <Loader2 size={13} className="animate-spin" /> : null} Save Configuration
            </button>
          </form>
        )}
      </AtlasDialog>

      {/* Tally XML Export Preview */}
      <AtlasDialog isOpen={Boolean(tallyPreview)} onClose={() => setTallyPreview(null)} title={`Tally XML Voucher · ${tallyPreview?.period || ''}`} subtitle={`Gross ₹${tallyPreview?.gross_total || 0} · Net ₹${tallyPreview?.net_total || 0}`} titleId="tally-xml-dlg" maxWidth={620}>
        {tallyPreview && (
          <div className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }}>
            <pre style={{ fontSize: '0.72rem', overflowX: 'auto', padding: 10, borderRadius: 8, background: 'var(--surface-subtle)' }}>{tallyPreview.xml}</pre>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => integrationHubService.downloadXml(`atlas-tally-${tallyPreview.period.replace(/\s+/g, '-')}.xml`, tallyPreview.xml)}>
                <Download size={13} /> Download XML
              </button>
            </div>
          </div>
        )}
      </AtlasDialog>
    </div>
  );
};
