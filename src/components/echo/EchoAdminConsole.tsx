import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Check,
  FileCode2,
  KeyRound,
  Loader2,
  MessageSquareHeart,
  RefreshCw,
  Settings2,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { AtlasDialog } from '../AtlasDialog';
import {
  ECHO_CAPABILITY_LIST,
  ECHO_MODEL_OPTIONS,
  ECHO_ROLE_LIST,
  EchoAnalytics,
  EchoOrgSettings,
  EchoPromptVersion,
  EchoKeyStatus,
  echoService,
} from '../../services/echoService';
import { EchoKeyPanel } from './EchoKeyPanel';

interface EchoAdminConsoleProps {
  open: boolean;
  startWith?: TabKey;
  onClose: () => void;
}

type TabKey = 'key' | 'analytics' | 'settings' | 'prompts' | 'feedback';

export const EchoAdminConsole: React.FC<EchoAdminConsoleProps> = ({ open, onClose, startWith = 'analytics' }) => {
  const [tab, setTab] = useState<TabKey>(startWith);
  const [keyStatus, setKeyStatus] = useState<EchoKeyStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<EchoAnalytics | null>(null);
  const [settings, setSettings] = useState<EchoOrgSettings | null>(null);
  const [prompts, setPrompts] = useState<EchoPromptVersion[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [activateNow, setActivateNow] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [an, st, pv] = await Promise.all([
        echoService.getAnalytics(30),
        echoService.getOrgSettings(),
        echoService.getPromptVersions(),
      ]);
      setKeyStatus(await echoService.keyAction('key_status').catch(() => null));
      setAnalytics(an);
      setSettings(st);
      setPrompts(pv);
    } catch (e: any) {
      setError(e?.message || 'Failed to load Echo admin console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) void loadAll();
  }, [open, loadAll]);
  useEffect(() => { if (open) setTab(startWith); }, [open, startWith]);

  const handleSaveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await echoService.saveOrgSettings(settings);
      setSettings(saved);
      setNotice('Saved.');
    } catch (e: any) {
      setError(e?.message || 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPrompt.trim().length < 10) {
      setError('Prompt guidance must be at least 10 characters.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const nextVer = (prompts[0]?.version || 0) + 1;
      await echoService.createPromptVersion(newLabel, newPrompt, nextVer, activateNow);
      setNewLabel('');
      setNewPrompt('');
      setNotice(`Saved prompt v${nextVer}${activateNow ? ' and activated it' : ''}.`);
      setPrompts(await echoService.getPromptVersions());
    } catch (err: any) {
      setError(err?.message || 'Could not save prompt version.');
    } finally {
      setSaving(false);
    }
  };

  const handleActivatePrompt = async (id: string, version: number) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await echoService.activatePromptVersion(id);
      setPrompts(await echoService.getPromptVersions());
      setNotice(`Activated prompt v${version} (audit logged).`);
    } catch (err: any) {
      setError(err?.message || 'Could not activate prompt.');
    } finally {
      setSaving(false);
    }
  };

  const tot = analytics?.totals;
  const fbPos = analytics?.feedback.positive || 0;
  const fbNeg = analytics?.feedback.negative || 0;
  const fbTotal = fbPos + fbNeg;
  // On the key that comes with Atlas, the lower of the two limits is the real one.
  const cap = keyStatus && !keyStatus.own ? keyStatus.maximum : null;
  const dailyLimit = settings ? Math.min(settings.daily_token_limit, cap?.daily_tokens ?? Infinity) : 0;
  const monthlyLimit = settings ? Math.min(settings.monthly_request_limit, cap?.monthly_chats ?? Infinity) : 0;
  const todayTokens = keyStatus?.used.today_tokens ?? tot?.today_tokens ?? 0;
  const dailyPct = tot ? Math.min(100, Math.round((todayTokens / Math.max(1, dailyLimit)) * 100)) : 0;

  return (
    <AtlasDialog
      isOpen={open}
      onClose={onClose}
      title="Configure Echo"
      subtitle="The API key, what Echo uses, and what it may do"
      titleId="atlas-echo-console-title"
      maxWidth={860}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Tab bar */}
        <div className="ek-bar">
          <div className="ek-tabs">
            {([
              ['key', 'API key', KeyRound],
              ['analytics', 'Usage and cost', BarChart3],
              ['settings', 'Models and limits', Settings2],
              ['prompts', 'Instructions', FileCode2],
              ['feedback', 'Ratings and errors', MessageSquareHeart],
            ] as Array<[TabKey, string, React.FC<{ size?: number }>]>).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                className={`btn btn-sm ${tab === key ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => { setTab(key); setNotice(null); setError(null); }}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-outline btn-sm" disabled={loading} aria-label="Refresh" onClick={() => void loadAll()}>
            <RefreshCw size={12} className={loading ? 'animate-spin' : undefined} /> <span>Refresh</span>
          </button>
        </div>

        {(error || notice) && (
          <div role="status" className={`list-row ${error ? 'tone-danger' : ''}`}>
            <span className={`tone-icon ${error ? 'danger' : 'teal'}`}>{error ? <AlertTriangle size={14} /> : <Check size={14} />}</span>
            <span className="list-row-main" style={{ fontSize: '0.8rem', whiteSpace: 'normal' }}>{error || notice}</span>
          </div>
        )}

        {tab === 'key' ? <EchoKeyPanel status={keyStatus} onStatus={setKeyStatus} /> : loading && !analytics ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
            <Loader2 size={16} className="animate-spin" style={{ marginRight: 6, verticalAlign: 'middle' }} /> Loading…
          </div>
        ) : (
          <>
            {tab === 'analytics' && analytics && tot && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 10 }}>
                  {[
                    ['Chats in 30 days', tot.chats],
                    ['Tokens in 30 days', Number(tot.total_tokens).toLocaleString('en-IN')],
                    ['Estimated cost', `$${Number(tot.total_cost_usd).toFixed(4)}`],
                    ['Average time to answer', `${(tot.avg_latency_ms / 1000).toFixed(1)} s`],
                    ['Errors', tot.errors],
                    ['Found helpful', fbTotal ? `${Math.round((fbPos / fbTotal) * 100)}% (${fbPos}/${fbTotal})` : 'No ratings'],
                  ].map(([lbl, val]) => (
                    <div key={String(lbl)} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border-subtle)', background: 'var(--surface-subtle)' }}>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{lbl}</div>
                      <div className="tabular-nums" style={{ fontSize: '1.05rem', fontWeight: 700, marginTop: 2 }}>{val}</div>
                    </div>
                  ))}
                </div>

                {settings && (
                  <div style={{ padding: 12, borderRadius: 10, border: '1px solid var(--border-subtle)', background: 'var(--surface-subtle)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', marginBottom: 6 }}>
                      <span>Tokens used today</span>
                      <span className="tabular-nums">{Number(todayTokens).toLocaleString('en-IN')} / {dailyLimit.toLocaleString('en-IN')} ({dailyPct}%)</span>
                    </div>
                    <div style={{ height: 7, borderRadius: 99, background: 'var(--border-subtle)', overflow: 'hidden' }}>
                      <div style={{ width: `${dailyPct}%`, height: '100%', background: dailyPct >= 90 ? 'var(--status-danger)' : 'var(--kesar-500)', transition: 'width 0.3s' }} />
                    </div>
                    <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: 6 }}>
                      Chats this month: {keyStatus?.used.month_chats ?? tot.month_chats} / {monthlyLimit.toLocaleString('en-IN')} · People using it: {tot.unique_users} · Look-ups: {tot.tool_calls} · Confirmed actions: {tot.actions_confirmed}
                    </div>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                  <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 10, padding: 10 }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 650, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Activity size={13} color="var(--kesar-500)" /> What Echo looked up in 30 days
                    </div>
                    {analytics.top_tools.length === 0 ? (
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Nothing yet.</div>
                    ) : (
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                        <tbody>
                          {analytics.top_tools.map((t) => (
                            <tr key={t.tool_name} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                              <td style={{ padding: '4px 2px', fontFamily: 'ui-monospace, monospace', fontSize: '0.7rem' }}>{t.tool_name}</td>
                              <td className="tabular-nums" style={{ padding: '4px 2px', textAlign: 'right', fontWeight: 600 }}>{t.calls}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>

                  <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 10, padding: 10 }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 650, marginBottom: 8 }}>Day by day</div>
                    {analytics.daily.length === 0 ? (
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>No chats recorded yet.</div>
                    ) : (
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
                        <thead>
                          <tr style={{ color: 'var(--text-muted)', textAlign: 'left' }}>
                            <th style={{ padding: '3px 2px' }}>Date</th>
                            <th style={{ padding: '3px 2px', textAlign: 'right' }}>Chats</th>
                            <th style={{ padding: '3px 2px', textAlign: 'right' }}>Tokens</th>
                            <th style={{ padding: '3px 2px', textAlign: 'right' }}>Errors</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analytics.daily.slice(-7).map((d) => (
                            <tr key={d.day} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                              <td className="tabular-nums" style={{ padding: '4px 2px' }}>{d.day}</td>
                              <td className="tabular-nums" style={{ padding: '4px 2px', textAlign: 'right' }}>{d.chats}</td>
                              <td className="tabular-nums" style={{ padding: '4px 2px', textAlign: 'right' }}>{Number(d.tokens).toLocaleString('en-IN')}</td>
                              <td className="tabular-nums" style={{ padding: '4px 2px', textAlign: 'right', color: d.errors ? 'var(--status-danger)' : undefined }}>{d.errors}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </div>
            )}

            {tab === 'settings' && settings && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                  <label className="atlas-field">
                    <span className="atlas-label">First model</span>
                    <select className="atlas-input" value={settings.primary_model} onChange={(e) => setSettings({ ...settings, primary_model: e.target.value })}>
                      {ECHO_MODEL_OPTIONS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                    </select>
                  </label>
                  <label className="atlas-field">
                    <span className="atlas-label">Second model (when the first is busy)</span>
                    <select className="atlas-input" value={settings.fallback_model} onChange={(e) => setSettings({ ...settings, fallback_model: e.target.value })}>
                      {ECHO_MODEL_OPTIONS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                    </select>
                  </label>
                  <label className="atlas-field">
                    <span className="atlas-label">Most tokens in a day</span>
                    <input type="number" min={1000} step={1000} className="atlas-input" value={settings.daily_token_limit} onChange={(e) => setSettings({ ...settings, daily_token_limit: Number(e.target.value) })} />
                  </label>
                  <label className="atlas-field">
                    <span className="atlas-label">Most chats in a month</span>
                    <input type="number" min={10} step={10} className="atlas-input" value={settings.monthly_request_limit} onChange={(e) => setSettings({ ...settings, monthly_request_limit: Number(e.target.value) })} />
                  </label>
                  <label className="atlas-field">
                    <span className="atlas-label">Cost of 1,000 tokens read ($)</span>
                    <input type="number" step="0.00001" min={0} className="atlas-input" value={settings.cost_per_1k_input_usd} onChange={(e) => setSettings({ ...settings, cost_per_1k_input_usd: Number(e.target.value) })} />
                  </label>
                  <label className="atlas-field">
                    <span className="atlas-label">Cost of 1,000 tokens written ($)</span>
                    <input type="number" step="0.00001" min={0} className="atlas-input" value={settings.cost_per_1k_output_usd} onChange={(e) => setSettings({ ...settings, cost_per_1k_output_usd: Number(e.target.value) })} />
                  </label>
                </div>

                {cap && (settings.daily_token_limit > cap.daily_tokens || settings.monthly_request_limit > cap.monthly_chats) && (
                  <p className="ek-note">You are using the key that comes with Atlas. It allows {cap.daily_tokens.toLocaleString('en-IN')} tokens a day and {cap.monthly_chats.toLocaleString('en-IN')} chats a month, so Echo stops there even if your own limit is higher. With your own API key, only your own limits count.</p>
                )}

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={settings.notify_on_action} onChange={(e) => setSettings({ ...settings, notify_on_action: e.target.checked })} />
                  <span>Send a notification when Echo finishes something a person confirmed</span>
                </label>

                <div>
                  <div style={{ fontSize: '0.76rem', fontWeight: 650, marginBottom: 8 }}>What Echo may do</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                    {ECHO_CAPABILITY_LIST.map((cap) => {
                      const on = settings.enabled_capabilities?.[cap.key] !== false;
                      return (
                        <label key={cap.key} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '8px 10px', borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--surface-subtle)', cursor: 'pointer', fontSize: '0.78rem' }}>
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={(e) => setSettings({
                              ...settings,
                              enabled_capabilities: { ...settings.enabled_capabilities, [cap.key]: e.target.checked },
                            })}
                          />
                          <span>
                            <div style={{ fontWeight: 600 }}>{cap.label}</div>
                            <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)' }}>{cap.desc}</div>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.76rem', fontWeight: 650, marginBottom: 8 }}>Who may use Echo</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {ECHO_ROLE_LIST.map((r) => {
                      const locked = r === 'super_admin';
                      const on = locked || settings.role_access?.[r] !== false;
                      return (
                        <label key={r} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 99, border: '1px solid var(--border-subtle)', background: 'var(--surface-subtle)', fontSize: '0.76rem', cursor: locked ? 'not-allowed' : 'pointer', opacity: locked ? 0.7 : 1 }}>
                          <input
                            type="checkbox"
                            checked={on}
                            disabled={locked}
                            onChange={(e) => setSettings({
                              ...settings,
                              role_access: { ...settings.role_access, [r]: e.target.checked },
                            })}
                          />
                          {r.replace(/_/g, ' ')}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => void handleSaveSettings()}>
                    {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Save
                  </button>
                </div>
              </div>
            )}

            {tab === 'prompts' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 9, background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                  <ShieldCheck size={14} color="var(--kesar-500)" />
                  Immutable RBAC, anti-injection, and confirmation guardrails stay locked at the server level regardless of custom prompt wording.
                </div>

                <form onSubmit={handleCreatePrompt} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRadius: 10, border: '1px solid var(--border-subtle)' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 650 }}>New Prompt Version</div>
                  <input className="atlas-input" placeholder="Label (e.g. Executive concise tone)" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
                  <textarea className="atlas-input" rows={3} placeholder="Enter system guidance appended ahead of Echo’s locked security rules…" value={newPrompt} onChange={(e) => setNewPrompt(e.target.value)} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <label style={{ fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input type="checkbox" checked={activateNow} onChange={(e) => setActivateNow(e.target.checked)} /> Activate immediately
                    </label>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                      {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Save version
                    </button>
                  </div>
                </form>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {prompts.map((pv) => (
                    <div key={pv.id} style={{ padding: 10, borderRadius: 10, border: `1px solid ${pv.is_active ? 'var(--kesar-500)' : 'var(--border-subtle)'}`, background: 'var(--surface-subtle)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontWeight: 700, fontSize: '0.82rem' }}>v{pv.version} · {pv.label}</span>
                          {pv.is_active && <span className="badge badge-success" style={{ fontSize: '0.64rem' }}>Active</span>}
                        </div>
                        {!pv.is_active && (
                          <button type="button" className="btn btn-outline btn-sm" disabled={saving} onClick={() => void handleActivatePrompt(pv.id, pv.version)}>
                            Activate
                          </button>
                        )}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>{pv.prompt_text}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'feedback' && analytics && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
                <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 10, padding: 12 }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 650, marginBottom: 8 }}>
                    Recent Ratings ({fbPos} helpful · {fbNeg} not helpful)
                  </div>
                  <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                    Private user chat transcripts are never exposed here.
                  </div>
                  {analytics.feedback.recent.length === 0 ? (
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>No feedback submitted yet.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {analytics.feedback.recent.map((f) => (
                        <div key={f.id} style={{ padding: 8, borderRadius: 8, background: 'var(--surface-subtle)', fontSize: '0.76rem', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                          {f.rating === 1 ? <ThumbsUp size={13} color="var(--kesar-500)" /> : <ThumbsDown size={13} color="var(--status-danger)" />}
                          <div style={{ flex: 1 }}>
                            <div>{f.comment || (f.rating === 1 ? 'Marked helpful' : 'Marked not helpful')}</div>
                            <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', marginTop: 2 }}>{new Date(f.created_at).toLocaleString('en-IN')}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 10, padding: 12 }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 650, marginBottom: 8 }}>Recent Runtime Errors</div>
                  {analytics.recent_errors.length === 0 ? (
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>No errors logged in this window.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {analytics.recent_errors.map((er, i) => (
                        <div key={i} style={{ padding: 8, borderRadius: 8, background: 'var(--surface-subtle)', fontSize: '0.75rem' }}>
                          <div style={{ fontWeight: 650, color: 'var(--status-danger)' }}>{er.error_code}</div>
                          <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{er.error_message}</div>
                          <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', marginTop: 2 }}>{new Date(er.created_at).toLocaleString('en-IN')}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AtlasDialog>
  );
};
