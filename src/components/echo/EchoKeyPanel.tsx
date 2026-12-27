import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, ExternalLink, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { openSafeExternalUrl } from '../../lib/urlSafety';
import { echoService, type EchoCompany, type EchoKeyStatus } from '../../services/echoService';

const n = (v: number) => Number(v).toLocaleString('en-IN');
const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

const Used: React.FC<{ label: string; used: number; max: number }> = ({ label, used, max }) => {
  const pct = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 100;
  return (
    <div>
      <div className="ek-used"><span>{label}</span><span className="tabular-nums">{n(used)} of {n(max)}</span></div>
      <div className={`meter ${pct >= 100 ? 'danger' : pct >= 80 ? 'warn' : ''}`}><span style={{ width: `${pct}%` }} /></div>
    </div>
  );
};

/** The first tab of Configure Echo: whose AI key answers, and where an admin adds their own. */
export const EchoKeyPanel: React.FC<{ status: EchoKeyStatus | null; onStatus: (s: EchoKeyStatus) => void }> = ({ status, onStatus }) => {
  const [key, setKey] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [companies, setCompanies] = useState<EchoCompany[] | null>(null);

  useEffect(() => {
    echoService.keyAction('key_status').then(onStatus).catch((e) => setErr(messageOf(e)));
    echoService.getCompanies().then(setCompanies).catch(() => setCompanies(null));
  }, [onStatus]);

  const run = async (what: 'save' | 'remove') => {
    setBusy(what); setErr(''); setDone('');
    try {
      onStatus(await echoService.keyAction(what === 'save' ? 'key_save' : 'key_remove', what === 'save' ? key : undefined));
      setKey(''); setAdding(false); setConfirmRemove(false);
      setDone(what === 'save' ? 'The key works and is saved. Echo uses it from now on.' : 'Your key is removed.');
    } catch (e) {
      setErr(messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  if (!status) return err ? <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertTriangle size={14} /></span><span>{err}</span></div> : <div className="skeleton" style={{ height: 180, borderRadius: 'var(--radius-md)' }} />;

  const { own, included, maximum, used } = status;
  const refused = Boolean(own?.refused_at);
  const usedUp = !own && (used.today_tokens >= maximum.daily_tokens ? 'today' : used.month_chats >= maximum.monthly_chats ? 'this month' : null);
  const state = own
    ? refused
      ? { tone: 'danger', title: 'Your API key does not work any more', text: `Groq stopped accepting the key ending in ${own.last4}. Echo cannot answer until you add a new key or remove this one.` }
      : { tone: 'teal', title: `Echo uses your company's own key, ending in ${own.last4}`, text: `Added${own.added_by ? ` by ${own.added_by}` : ''} on ${day(own.added_at)}. Groq bills your company directly.` }
    : included && usedUp
      ? { tone: 'warn', title: `Your company has used all of the Echo included for ${usedUp}`, text: `Echo answers again ${usedUp === 'today' ? 'tomorrow' : 'next month'}. To go on now, add your own key from Groq.` }
    : included
      ? { tone: 'teal', title: 'Echo uses the key that comes with Atlas', text: 'You do not need to do anything. The amount below is included for your whole company.' }
      : { tone: 'warn', title: 'Echo has no API key yet', text: 'Add a key from Groq and Echo can start answering.' };
  const showForm = adding || refused || (!own && !included);

  return (
    <div className="ek">
      <section className="ek-card">
        <div className="ek-state">
          <span className={`tone-icon ${state.tone}`}>{state.tone === 'teal' ? <Check size={15} /> : <AlertTriangle size={15} />}</span>
          <div>
            <h3>{state.title}</h3>
            <p>{state.text}</p>
          </div>
          {!showForm && <button type="button" className="btn btn-outline btn-sm" onClick={() => { setAdding(true); setDone(''); setErr(''); }}><KeyRound size={13} /> {own ? 'Replace key' : 'Use your own key'}</button>}
        </div>

        {!own && included && (
          <div className="ek-uses">
            <Used label="Tokens today" used={used.today_tokens} max={maximum.daily_tokens} />
            <Used label="Chats this month" used={used.month_chats} max={maximum.monthly_chats} />
          </div>
        )}

        {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertTriangle size={14} /></span><span>{err}</span></div>}
        {done && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{done}</span></div>}

        {showForm && (
          <form className="ek-form" onSubmit={(e) => { e.preventDefault(); void run('save'); }}>
            <label className="atlas-field">
              <span className="atlas-label">Your Groq API key</span>
              <input className="atlas-input" type="password" autoComplete="off" spellCheck={false} name="groq-api-key" placeholder="Paste the key here" value={key} onChange={(e) => setKey(e.target.value)} disabled={busy !== null} />
            </label>
            <div className="ek-actions">
              <button type="submit" className="btn btn-primary btn-sm" disabled={!key.trim() || busy !== null}>{busy === 'save' ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Test and save</button>
              {adding && <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => { setAdding(false); setKey(''); setErr(''); }}>Cancel</button>}
              <button type="button" className="btn btn-ghost btn-sm ek-get" onClick={() => openSafeExternalUrl('https://console.groq.com/keys')}>Get a key from Groq <ExternalLink size={12} /></button>
            </div>
          </form>
        )}

        <p className="ek-safe"><ShieldCheck size={14} /> A saved key is locked on the server. Nobody can read it again, not even an admin: Atlas only shows the last 4 characters.</p>

        {own && !adding && (confirmRemove
          ? <div className="ek-remove"><span>{included ? 'Remove it? Echo goes back to the key that comes with Atlas.' : 'Remove it? Echo stops answering until you add another key.'}</span>
            <button type="button" className="btn btn-danger btn-sm" disabled={busy !== null} onClick={() => void run('remove')}>{busy === 'remove' && <Loader2 size={13} className="animate-spin" />} Remove key</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== null} onClick={() => setConfirmRemove(false)}>Keep it</button></div>
          : <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmRemove(true)}>Remove this key</button></div>)}
      </section>

      {companies && <Maximums companies={companies} ownerKey={status.owner_key} onSaved={() => { void echoService.getCompanies().then(setCompanies); void echoService.keyAction('key_status').then(onStatus).catch(() => undefined); }} />}
    </div>
  );
};

/** Only the owner of Atlas gets this part. */
const Maximums: React.FC<{ companies: EchoCompany[]; ownerKey: boolean; onSaved: () => void }> = ({ companies, ownerKey, onSaved }) => (
  <section className="ek-card">
    <div>
      <h3>How much of your key each company may use</h3>
      <p>Only you see this, as the owner of Atlas. When a company reaches its maximum, Echo stops there until the next day or month, or until they add their own key.</p>
    </div>
    {!ownerKey && <p className="ek-note">Your key is not on this server yet, so every company needs its own. Put it in the server settings as <code>GROQ_API_KEY</code> and restart. The deployment guide shows where.</p>}
    <div className="ek-companies">{companies.map((c) => <Maximum key={c.id} company={c} onSaved={onSaved} />)}</div>
  </section>
);

const Maximum: React.FC<{ company: EchoCompany; onSaved: () => void }> = ({ company, onSaved }) => {
  const [included, setIncluded] = useState(company.maximum.included);
  const [tokens, setTokens] = useState(String(company.maximum.daily_tokens));
  const [chats, setChats] = useState(String(company.maximum.monthly_chats));
  const [state, setState] = useState<'idle' | 'busy' | 'saved'>('idle');
  const [err, setErr] = useState('');
  const changed = included !== company.maximum.included || tokens !== String(company.maximum.daily_tokens) || chats !== String(company.maximum.monthly_chats);
  const valid = [[tokens, 1_000_000_000], [chats, 100_000_000]].every(([v, top]) => /^\d+$/.test(String(v)) && Number(v) <= Number(top));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('busy'); setErr('');
    try {
      await echoService.setMaximum(company.id, { included, daily_tokens: Number(tokens), monthly_chats: Number(chats) });
      setState('saved');
      onSaved();
    } catch (x) {
      setErr(messageOf(x)); setState('idle');
    }
  };
  return (
    <form className="ek-company" onSubmit={save}>
      <div className="ek-company-name">
        <strong>{company.name}</strong>
        <span>{company.own_key ? 'Uses its own key' : !company.echo_on ? 'Echo is off' : `${n(company.used.today_tokens)} tokens today, ${n(company.used.month_chats)} chats this month`}</span>
      </div>
      <label className="ek-check"><input type="checkbox" checked={included} onChange={(e) => { setIncluded(e.target.checked); setState('idle'); }} /> May use your key</label>
      <label className="atlas-field"><span className="atlas-label">Tokens a day</span><input className="atlas-input tabular-nums" inputMode="numeric" value={tokens} disabled={!included} onChange={(e) => { setTokens(e.target.value.trim()); setState('idle'); }} /></label>
      <label className="atlas-field"><span className="atlas-label">Chats a month</span><input className="atlas-input tabular-nums" inputMode="numeric" value={chats} disabled={!included} onChange={(e) => { setChats(e.target.value.trim()); setState('idle'); }} /></label>
      <button type="submit" className="btn btn-outline btn-sm" disabled={!changed || !valid || state === 'busy'}>{state === 'saved' && !changed ? <><Check size={13} /> Saved</> : 'Save'}</button>
      {(err || !valid) && <p role="alert" className="ek-company-error">{err || 'Use whole numbers only.'}</p>}
    </form>
  );
};
