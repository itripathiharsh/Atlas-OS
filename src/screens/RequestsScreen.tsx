import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, LifeBuoy, Loader2, Plus, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { helpdeskService, HrRequestCategory, HrRequestTicket, HrRequestComment } from '../services/helpdeskService';
import { usersService } from '../services/usersService';
import { Person } from '../data/atlasData';
import { AtlasDialog } from '../components/AtlasDialog';
import { UserAvatar } from '../components/UserAvatar';
import { formatDay } from '../lib/dateUtils';

interface RequestsScreenProps {
  navigate: (path: string) => void;
}

const STATUS: Record<HrRequestTicket['status'], { text: string; badge: string }> = {
  open: { text: 'New', badge: 'badge-yellow' },
  in_progress: { text: 'Being worked on', badge: 'badge-indigo' },
  waiting_on_employee: { text: 'Needs a reply', badge: 'badge-yellow' },
  escalated: { text: 'Escalated', badge: 'badge-danger' },
  resolved: { text: 'Done', badge: 'badge-success' },
  closed: { text: 'Closed', badge: 'badge-outline' },
};
const replyTime = (hours: number) => (hours < 48 ? `${hours} hours` : `${Math.round(hours / 24)} days`);
const isDone = (t: HrRequestTicket) => t.status === 'resolved' || t.status === 'closed';
const emptyForm = { categoryId: '', subject: '', description: '', urgent: false };

export const RequestsScreen: React.FC<RequestsScreenProps> = () => {
  const { user } = useAuth();
  const isHR = accessControlService.isHR(user);
  const [categories, setCategories] = useState<HrRequestCategory[]>([]);
  const [tickets, setTickets] = useState<HrRequestTicket[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [comments, setComments] = useState<HrRequestComment[]>([]);
  const [reply, setReply] = useState('');
  const [show, setShow] = useState<'open' | 'done'>('open');
  const [formOpen, setFormOpen] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    try {
      const [c, t, p] = await Promise.all([helpdeskService.getCategories(), helpdeskService.getRequests(), usersService.getStaffDirectory().catch(() => [] as Person[])]);
      setCategories(c.filter((x) => x.active !== false));
      setTickets(t);
      setPeople(p);
    } catch (e: any) {
      setErr(e?.message || 'Could not load the requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const nameOf = (id: string) => (id === user?.id ? 'You' : byId.get(id)?.name || 'Colleague');
  const selected = tickets.find((t) => t.id === selectedId) || null;
  const list = tickets.filter((t) => (show === 'done' ? isDone(t) : !isDone(t)));
  const chosen = categories.find((c) => c.id === form.categoryId);

  const open = async (t: HrRequestTicket) => {
    setSelectedId(t.id);
    setComments([]);
    setReply('');
    try {
      setComments(await helpdeskService.getComments(t.id));
    } catch (e: any) {
      setErr(e?.message || 'Could not load the replies.');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || busy) return;
    setBusy(true);
    setFormErr(null);
    try {
      const t = await helpdeskService.createRequest({ requesterId: user.id, categoryId: form.categoryId, subject: form.subject, description: form.description, priority: form.urgent ? 'urgent' : 'normal' });
      setForm(emptyForm);
      setFormOpen(false);
      setShow('open');
      setMsg('Sent to HR.');
      await load();
      await open(t);
    } catch (ex: any) {
      setFormErr(ex?.message || 'The request was not sent.');
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (status: HrRequestTicket['status']) => {
    if (!selected) return;
    setBusy(true);
    setErr(null);
    try {
      await helpdeskService.updateRequestStatus(selected.id, status);
      setMsg(`${selected.subject}: ${STATUS[status].text.toLowerCase()}.`);
      await load();
    } catch (e: any) {
      setErr(e?.message || 'That was not saved.');
    } finally {
      setBusy(false);
    }
  };

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !user?.id || !reply.trim() || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await helpdeskService.addComment(selected.id, user.id, reply);
      setReply('');
      setComments(await helpdeskService.getComments(selected.id));
    } catch (ex: any) {
      setErr(ex?.message || 'The reply was not sent.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <span className="badge badge-yellow"><LifeBuoy size={11} /> HR requests</span>
            <h1 className="hero-title">{isHR ? <>What people <em>need</em></> : <>Ask <em>HR</em></>}</h1>
            <p className="hero-subtitle">{isHR ? 'Letters, certificates and questions people sent to HR. Pick one to reply.' : 'Ask for a letter, a salary certificate, a new laptop or a change to your details. Only you and HR can see your requests.'}</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => { setFormErr(null); setFormOpen(true); }}><Plus size={15} /> New request</button>
        </div>
      </section>

      <div className="page-container">
        {msg && <div role="status" className="list-row" style={{ marginBottom: 12 }}><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
        {err && <div role="alert" className="list-row tone-danger" style={{ marginBottom: 12 }}><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

        <div className={`helpdesk ${selected ? 'has-selection' : ''}`}>
          <div className="atlas-card helpdesk-list">
            <div className="card-header">
              <h2>{isHR ? 'Requests' : 'My requests'}</h2>
              <div className="seg" role="group" aria-label="Which requests">
                <button type="button" aria-pressed={show === 'open'} onClick={() => setShow('open')}>Open ({tickets.filter((t) => !isDone(t)).length})</button>
                <button type="button" aria-pressed={show === 'done'} onClick={() => setShow('done')}>Done ({tickets.filter(isDone).length})</button>
              </div>
            </div>
            <div className="card-body stack">
              {loading ? <span><Loader2 size={15} className="animate-spin" /> Loading requests…</span> : list.length === 0 ? (
                <div className="empty-state">{show === 'done' ? 'Nothing finished yet.' : isHR ? 'No open requests.' : 'You have no open requests.'}</div>
              ) : list.map((t) => {
                const late = !isDone(t) && t.due_at && new Date(t.due_at) < new Date();
                return (
                  <button key={t.id} type="button" className="list-row" aria-pressed={selectedId === t.id} style={selectedId === t.id ? { borderColor: 'var(--kesar-500)' } : undefined} onClick={() => open(t)}>
                    {isHR && <UserAvatar name={byId.get(t.requester_id)?.name || 'Colleague'} src={byId.get(t.requester_id)?.avatar} size={32} />}
                    <span className="list-row-main">
                      <span className="list-row-title" style={{ display: 'block' }}>{t.subject}</span>
                      <span className="list-row-meta" style={{ display: 'block' }}>
                        {isHR ? `${nameOf(t.requester_id)} · ` : ''}{t.due_at && !isDone(t) ? (late ? <strong style={{ color: 'var(--atlas-danger-strong)' }}>Reply was due {formatDay(t.due_at)}</strong> : `Reply by ${formatDay(t.due_at)}`) : `Sent ${formatDay(t.created_at)}`}
                        {t.priority === 'urgent' || t.priority === 'high' ? ' · Urgent' : ''}
                      </span>
                    </span>
                    <span className={`badge ${STATUS[t.status].badge}`}>{STATUS[t.status].text}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="atlas-card helpdesk-thread">
            {!selected ? <div className="card-body"><div className="empty-state">Pick a request to read it and reply.</div></div> : (
              <>
                <div className="card-header" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <button type="button" className="btn btn-ghost btn-sm helpdesk-back" onClick={() => setSelectedId(null)}><ArrowLeft size={13} /> All requests</button>
                    <h2>{selected.subject}</h2>
                    <p className="card-sub">{categories.find((c) => c.id === selected.category_id)?.name || 'General'} · {selected.ticket_code} · sent {formatDay(selected.created_at)}</p>
                  </div>
                  <span className={`badge ${STATUS[selected.status].badge}`}>{STATUS[selected.status].text}</span>
                </div>
                <div className="card-body stack" style={{ gap: 12 }}>
                  {[{ id: 'first', author_id: selected.requester_id, body: selected.description, created_at: selected.created_at }, ...comments].map((c) => (
                    <div key={c.id} style={{ display: 'flex', gap: 10 }}>
                      <UserAvatar name={byId.get(c.author_id)?.name || user?.name || 'Colleague'} src={byId.get(c.author_id)?.avatar} size={30} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="card-sub" style={{ marginTop: 0 }}><strong style={{ color: 'var(--text-primary)' }}>{nameOf(c.author_id)}</strong> · {new Date(c.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div>
                        <div style={{ fontSize: '0.88rem', whiteSpace: 'pre-wrap', marginTop: 2 }}>{c.body}</div>
                      </div>
                    </div>
                  ))}
                  {selected.status !== 'closed' && (
                    <form onSubmit={sendReply} style={{ display: 'flex', gap: 8 }}>
                      <input className="atlas-input" aria-label="Your reply" placeholder="Write a reply" value={reply} onChange={(e) => setReply(e.target.value)} />
                      <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !reply.trim()}><Send size={13} /> Send</button>
                    </form>
                  )}
                  {isHR && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
                      {selected.status === 'open' && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setStatus('in_progress')}>Start working on it</button>}
                      {!isDone(selected) && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setStatus('waiting_on_employee')}>Ask them to reply</button>}
                      {!isDone(selected) && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => setStatus('resolved')}><Check size={13} /> Mark as done</button>}
                      {isDone(selected) && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setStatus('in_progress')}>Open it again</button>}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <AtlasDialog isOpen={formOpen} onClose={() => setFormOpen(false)} title="New request to HR" maxWidth={520} titleId="request-dialog">
        <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
          {formErr && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{formErr}</span></div>}
          <label className="atlas-field"><span className="atlas-label">What do you need?</span>
            <select className="atlas-select" required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">Choose one</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {chosen && <span className="card-sub">HR replies within {replyTime(chosen.sla_hours)}.</span>}
          </label>
          <label className="atlas-field"><span className="atlas-label">Title</span><input className="atlas-input" required maxLength={160} placeholder="Salary certificate for a home loan" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></label>
          <label className="atlas-field"><span className="atlas-label">Details</span><textarea className="atlas-input" required rows={4} placeholder="Who is it for, and what should it say?" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.86rem' }}><input type="checkbox" checked={form.urgent} onChange={(e) => setForm({ ...form, urgent: e.target.checked })} /> This is urgent</label>
          <div className="form-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setFormOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Sending…' : 'Send to HR'}</button>
          </div>
        </form>
      </AtlasDialog>
    </div>
  );
};
