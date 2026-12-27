import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Mail, Trash2 } from 'lucide-react';
import { usePageLabel } from '../lib/pageLabel';
import { accessRequestsService, TEAM_SIZES, type AccessRequest, type AccessStatus } from '../services/accessRequestsService';
import { SystemScreens } from './SystemScreens';

const STATUS: Record<AccessStatus, { text: string; badge: string }> = {
  new: { text: 'New', badge: 'badge-yellow' },
  talking: { text: 'In talks', badge: 'badge-indigo' },
  signed: { text: 'Agreement signed', badge: 'badge-success' },
  declined: { text: 'Declined', badge: 'badge-outline' },
};
const ORDER: AccessStatus[] = ['new', 'talking', 'signed', 'declined'];
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Who has asked to use Atlas, from the public contact page. Only the owner of the product can open it. */
const AccessRequestsScreen: React.FC<{ navigate: (path: string) => void }> = ({ navigate }) => {
  usePageLabel('Access requests');
  const [owner, setOwner] = useState<boolean | null>(null);
  const [rows, setRows] = useState<AccessRequest[]>([]);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = async () => {
    try {
      const mine = await accessRequestsService.isOwner();
      if (mine) setRows(await accessRequestsService.list());
      setOwner(mine);
    } catch (e) {
      setOwner(true);
      setErr(e instanceof Error ? e.message : 'Could not load the requests');
    }
  };
  useEffect(() => { void load(); }, []);

  if (owner === null) return <div className="page-container"><div className="skeleton" style={{ height: 320, borderRadius: 'var(--radius-lg)' }} /></div>;
  if (!owner) return <SystemScreens type="denied" navigate={navigate} />;

  const picked = rows.find((r) => r.id === pickedId) ?? null;
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
      await load();
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save that');
    } finally {
      setBusy(false);
    }
  };
  const fresh = rows.filter((r) => r.status === 'new').length;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>
          <h1 className="hero-title">Access <em>requests</em></h1>
          <p className="hero-subtitle">People who asked to use Atlas on the contact page. Only you can see this page.</p>
        </div>
      </section>

      <div className="page-container">
        {err && <div role="alert" className="list-row tone-danger" style={{ marginBottom: 12 }}><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}
        <div className={`helpdesk ${picked ? 'has-selection' : ''}`}>
          <div className="atlas-card helpdesk-list">
            <div className="card-header"><h2>Requests</h2><span className="card-sub" style={{ marginTop: 0 }}>{fresh ? `${fresh} new` : rows.length ? 'Nothing new' : ''}</span></div>
            <div className="card-body stack" style={{ gap: 8 }}>
              {!rows.length && <div className="empty-state">Nobody has asked yet. New requests show up here and in your notifications.</div>}
              {rows.map((r) => (
                <button key={r.id} type="button" className="list-row" aria-pressed={pickedId === r.id} style={pickedId === r.id ? { borderColor: 'var(--kesar-500)' } : undefined} onClick={() => setPickedId(r.id)}>
                  <span className="list-row-main">
                    <span className="list-row-title" style={{ display: 'block' }}>{r.company}</span>
                    <span className="list-row-meta" style={{ display: 'block' }}>{r.name} · {r.product} · {when(r.created_at)}</span>
                  </span>
                  <span className={`badge ${STATUS[r.status].badge}`}>{STATUS[r.status].text}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="atlas-card helpdesk-thread">
            {!picked ? <div className="card-body"><div className="empty-state">Pick a request to read it.</div></div> : (
              <>
                <div className="card-header" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <button type="button" className="btn btn-ghost btn-sm helpdesk-back" onClick={() => setPickedId(null)}><ArrowLeft size={13} /> All requests</button>
                    <h2>{picked.company}</h2>
                    <p className="card-sub">Sent {when(picked.created_at)}</p>
                  </div>
                  <a className="btn btn-primary btn-sm" href={`mailto:${encodeURIComponent(picked.email).replace('%40', '@')}?subject=${encodeURIComponent(`Your request to use ${picked.product === 'More than one' ? 'Atlas and its add-ons' : picked.product}`)}`}><Mail size={13} /> Reply by email</a>
                </div>
                <div className="card-body stack" style={{ gap: 18 }}>
                  <dl className="ask-facts">
                    <div><dt>Name</dt><dd>{picked.name}</dd></div>
                    <div><dt>Email</dt><dd>{picked.email}</dd></div>
                    <div><dt>Country</dt><dd>{picked.country || 'Not given'}</dd></div>
                    <div><dt>Team size</dt><dd>{TEAM_SIZES.find(([v]) => v === picked.team_size)?.[1] || 'Not given'}</dd></div>
                    <div><dt>Wants to use</dt><dd>{picked.product}</dd></div>
                  </dl>
                  <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: '0.92rem', lineHeight: 1.6 }}>{picked.message}</p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTop: '1px solid var(--border-subtle)', paddingTop: 14 }}>
                    <div className="seg ask-status" role="group" aria-label="Where this stands">
                      {ORDER.map((s) => <button key={s} type="button" aria-pressed={picked.status === s} disabled={busy} onClick={() => picked.status !== s && act(() => accessRequestsService.setStatus(picked.id, s))}>{STATUS[s].text}</button>)}
                    </div>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => window.confirm(`Delete the request from ${picked.company}? This cannot be undone.`) && act(async () => { await accessRequestsService.remove(picked.id); setPickedId(null); })}><Trash2 size={13} /> Delete</button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AccessRequestsScreen;
