import React, { useEffect, useState } from 'react';
import { KeyRound, Webhook, Blocks, Plus, Check, AlertCircle, Copy } from 'lucide-react';
import { supabase } from '../../lib/supabase';

async function sha256Hex(raw: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const IntegrationsTab: React.FC = () => {
  const [keys, setKeys] = useState<any[]>([]);
  const [hooks, setHooks] = useState<any[]>([]);
  const [plugins, setPlugins] = useState<any[]>([]);
  const [orgPlugins, setOrgPlugins] = useState<any[]>([]);
  const [keyName, setKeyName] = useState('');
  const [newRawKey, setNewRawKey] = useState<string | null>(null);
  const [hookForm, setHookForm] = useState({ name: '', url: '', event: 'workflow.approved' });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    try {
      const [k, h, p, op] = await Promise.all([
        supabase.from('api_keys').select('id, name, key_prefix, scopes, rate_limit_per_min, last_used_at, revoked_at, created_at').order('created_at', { ascending: false }),
        supabase.from('webhook_subscriptions').select('id, name, url, events, active, created_at').order('created_at', { ascending: false }),
        supabase.from('plugin_registry').select('*').order('category').order('name'),
        supabase.from('org_plugins').select('*'),
      ]);
      if (k.error) throw k.error;
      if (h.error) throw h.error;
      if (p.error) throw p.error;
      setKeys(k.data || []);
      setHooks(h.data || []);
      setPlugins(p.data || []);
      setOrgPlugins(op.data || []);
    } catch (e: any) {
      setErr(e?.message || 'Failed to load integrations');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const createApiKey = async () => {
    setErr(null); setMsg(null);
    try {
      const randBytes = new Uint8Array(24);
      crypto.getRandomValues(randBytes);
      const raw = 'atl_' + Array.from(randBytes).map((b) => b.toString(16).padStart(2, '0')).join('');
      const hash = await sha256Hex(raw);
      const { error } = await supabase.from('api_keys').insert({
        name: keyName.trim(),
        key_prefix: raw.slice(0, 10),
        key_hash: hash,
        scopes: ['employees:read', 'org:read', 'attendance:read', 'leave:read'],
      });
      if (error) throw error;
      setNewRawKey(raw);
      setKeyName('');
      setMsg('API key created. Copy it now — only its SHA-256 hash is stored.');
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Failed to create API key');
    }
  };

  const createWebhook = async () => {
    setErr(null); setMsg(null);
    try {
      const secretBytes = new Uint8Array(16);
      crypto.getRandomValues(secretBytes);
      const secretHash = await sha256Hex(Array.from(secretBytes).map((b) => b.toString(16).padStart(2, '0')).join(''));
      const { error } = await supabase.from('webhook_subscriptions').insert({
        name: hookForm.name.trim(),
        url: hookForm.url.trim(),
        events: [hookForm.event],
        signing_secret_hash: secretHash,
        active: true,
      });
      if (error) throw error;
      setHookForm({ name: '', url: '', event: 'workflow.approved' });
      setMsg('Webhook subscription added.');
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Failed to create webhook');
    }
  };

  return (
    <div className="stack">
      {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
      {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

      {newRawKey && (
        <div className="atlas-card card-body" style={{ borderColor: 'var(--kesar-500)' }}>
          <strong>One-time API Key</strong>
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <code style={{ flex: 1, padding: '6px 10px', background: 'var(--surface-subtle)', borderRadius: 6 }}>{newRawKey}</code>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigator.clipboard?.writeText(newRawKey)}><Copy size={13} /> Copy</button>
          </div>
        </div>
      )}

      <div className="panel-grid-2">
        <div className="atlas-card card-body stack">
          <h3><KeyRound size={15} /> Inbound API v1 Keys</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="atlas-input" placeholder="Key label (e.g. Tally Sync)" value={keyName} onChange={(e) => setKeyName(e.target.value)} />
            <button type="button" className="btn btn-primary btn-sm" disabled={!keyName.trim()} onClick={createApiKey}><Plus size={13} /> Generate</button>
          </div>
          {keys.map((k) => (
            <div key={k.id} className="list-row">
              <div className="list-row-main">
                <div className="list-row-title">{k.name} <code>{k.key_prefix}…</code></div>
                <div className="card-sub">{(k.scopes || []).join(', ')} · {k.rate_limit_per_min}/min</div>
              </div>
              {k.revoked_at ? <span className="badge badge-danger">Revoked</span> : (
                <button type="button" className="btn btn-ghost btn-sm" onClick={async () => {
                  await supabase.from('api_keys').update({ revoked_at: new Date().toISOString() }).eq('id', k.id);
                  await load();
                }}>Revoke</button>
              )}
            </div>
          ))}
        </div>

        <div className="atlas-card card-body stack">
          <h3><Webhook size={15} /> Outbound Webhooks</h3>
          <div className="stack">
            <input className="atlas-input" placeholder="Webhook name" value={hookForm.name} onChange={(e) => setHookForm({ ...hookForm, name: e.target.value })} />
            <input className="atlas-input" placeholder="https://example.com/webhooks/atlas" value={hookForm.url} onChange={(e) => setHookForm({ ...hookForm, url: e.target.value })} />
            <button type="button" className="btn btn-primary btn-sm" disabled={!hookForm.name.trim() || !hookForm.url.startsWith('https://')} onClick={createWebhook}><Plus size={13} /> Subscribe</button>
          </div>
          {hooks.map((h) => (
            <div key={h.id} className="list-row">
              <div className="list-row-main"><div className="list-row-title">{h.name}</div><div className="card-sub">{h.url} · {(h.events || []).join(', ')}</div></div>
              <span className={`badge ${h.active ? 'badge-success' : 'badge-outline'}`}>{h.active ? 'Active' : 'Paused'}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="atlas-card card-body stack">
        <h3><Blocks size={15} /> Plugin Registry ({plugins.length})</h3>
        <div className="table-scroll">
          <table className="atlas-table">
            <thead><tr><th>Plugin</th><th>Category</th><th>Version</th><th>Status</th></tr></thead>
            <tbody>
              {plugins.map((p) => {
                const state = orgPlugins.find((o) => o.plugin_id === p.id);
                return (
                  <tr key={p.id}>
                    <td><strong>{p.name}</strong><div className="card-sub">{p.description}</div></td>
                    <td>{p.category.replace(/_/g, ' ')}</td>
                    <td>{p.version}</td>
                    <td><span className={`badge ${state?.enabled ? 'badge-success' : 'badge-outline'}`}>{state?.enabled ? 'Enabled' : 'Available'}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
