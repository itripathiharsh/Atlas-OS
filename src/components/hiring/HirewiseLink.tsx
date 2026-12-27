import React, { useState } from 'react';
import { Plug } from 'lucide-react';
import { AtlasDialog } from '../AtlasDialog';
import { ExtensionLogo } from '../extensions/ExtensionLogo';
import { hirewiseService, needsKey } from '../../services/hirewiseService';
import { Field, useSubmit } from './HireForms';

interface Props { onDone: (message: string) => Promise<void> }

/** Until Hirewise is connected, nobody can move a candidate along. Admins connect it; everyone else hears who to ask. */
export const ConnectHirewise: React.FC<Props & { canConnect: boolean; isHR: boolean; waiting: number }> = ({ canConnect, isHR, waiting, onDone }) => {
  const [form, setForm] = useState(false);
  const [f, setF] = useState({ url: '', key: '' });
  const { busy, err, setErr, submit } = useSubmit(() => setForm(false), onDone);
  if (!canConnect && !isHR) return null;
  const people = waiting ? `${waiting} ${waiting === 1 ? 'person is' : 'people are'} waiting. ` : '';
  const connect = (own?: { workspaceUrl: string; apiKey: string }) => void submit(async () => {
    try {
      await hirewiseService.connect(own);
    } catch (e) {
      if (!own && needsKey(e)) { setForm(true); throw new Error('Paste the address and key from Hirewise, under Settings, API keys.'); }
      throw e;
    }
    return 'Hirewise is connected. Your jobs and candidates are there now.';
  });

  return (
    <section className="ext-upsell" style={{ margin: '8px 0 22px' }} aria-label="Connect Hirewise">
      <ExtensionLogo id="hirewise" size="sm" />
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>Hirewise is not connected yet</div>
        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 2 }}>
          {people}{canConnect ? 'Connect it to run interviews and offers there. Your jobs and candidates are copied over, and no emails are sent.' : 'Ask an admin to connect it, so you can run interviews and offers there.'}
        </div>
        {err && !form && <div role="alert" style={{ fontSize: '0.82rem', color: 'var(--status-danger)', marginTop: 6 }}>{err}</div>}
      </div>
      {canConnect && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => connect()}><Plug size={13} /> {busy ? 'Connecting…' : 'Connect'}</button>}
      <AtlasDialog isOpen={form} onClose={() => { setForm(false); setErr(null); }} title="Connect Hirewise" subtitle="Use a key from your own Hirewise workspace" titleId="hw-key" maxWidth={460}>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); connect({ workspaceUrl: f.url.trim(), apiKey: f.key.trim() }); }}>
          {err && <div role="alert" className="list-row tone-danger"><span>{err}</span></div>}
          <Field id="hw-url" label="Hirewise address"><input id="hw-url" className="atlas-input" type="url" required placeholder="https://" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
          <Field id="hw-secret" label="API key"><input id="hw-secret" className="atlas-input" type="password" autoComplete="off" required value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} /></Field>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Connecting…' : 'Connect'}</button></div>
        </form>
      </AtlasDialog>
    </section>
  );
};

/** For admins, at the foot of the page. */
export const DisconnectHirewise: React.FC<Props> = ({ onDone }) => {
  const [asking, setAsking] = useState(false);
  const { busy, err, submit } = useSubmit(() => setAsking(false), onDone);
  return (
    <p className="hs-link">
      Connected to Hirewise. <button type="button" onClick={() => setAsking(true)}>Disconnect</button>
      <AtlasDialog isOpen={asking} onClose={() => setAsking(false)} title="Disconnect Hirewise?" titleId="hw-off" maxWidth={440}>
        <div className="stack">
          {err && <div role="alert" className="list-row tone-danger"><span>{err}</span></div>}
          <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.55 }}>Nothing is deleted in Atlas or in Hirewise. New referrals will wait here, and steps in Hirewise will no longer show in Atlas until you connect it again.</p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAsking(false)}>Cancel</button>
            <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => void submit(async () => { await hirewiseService.disconnect(); return 'Hirewise is disconnected.'; })}>{busy ? 'Disconnecting…' : 'Disconnect'}</button>
          </div>
        </div>
      </AtlasDialog>
    </p>
  );
};
