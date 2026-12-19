import React, { useEffect, useState } from 'react';
import { LifeBuoy, Plus, Check, AlertCircle, Loader2, MessageSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { helpdeskService, HrRequestCategory, HrRequestTicket, HrRequestComment } from '../services/helpdeskService';

interface RequestsScreenProps {
  navigate: (path: string) => void;
}

export const RequestsScreen: React.FC<RequestsScreenProps> = () => {
  const { user } = useAuth();
  const [categories, setCategories] = useState<HrRequestCategory[]>([]);
  const [tickets, setTickets] = useState<HrRequestTicket[]>([]);
  const [selected, setSelected] = useState<HrRequestTicket | null>(null);
  const [comments, setComments] = useState<HrRequestComment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [form, setForm] = useState({ categoryId: '', subject: '', description: '', priority: 'normal' as 'low' | 'normal' | 'high' | 'urgent' });
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const isHR = accessControlService.isHR(user);

  const load = async () => {
    setLoading(true);
    try {
      const [c, t] = await Promise.all([helpdeskService.getCategories(), helpdeskService.getRequests()]);
      setCategories(c);
      setTickets(t);
      if (!form.categoryId && c.length > 0) setForm((f) => ({ ...f, categoryId: c[0].id }));
    } catch (e: any) {
      setErr(e?.message || 'Failed to load HR requests');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const openTicket = async (t: HrRequestTicket) => {
    setSelected(t);
    try {
      setComments(await helpdeskService.getComments(t.id));
    } catch (e: any) {
      setErr(e?.message || 'Failed to load comments');
    }
  };

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    setErr(null); setMsg(null);
    try {
      await helpdeskService.createRequest({ requesterId: user.id, ...form });
      setForm({ categoryId: categories[0]?.id || '', subject: '', description: '', priority: 'normal' });
      setMsg('HR service request submitted.');
      await load();
    } catch (ex: any) {
      setErr(ex?.message || 'Failed to submit request');
    }
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>
          <span className="badge badge-yellow"><LifeBuoy size={11} /> HR Helpdesk</span>
          <h1 className="hero-title">HR <em>requests</em></h1>
          <p className="hero-subtitle">Request employment letters, salary certificates, profile corrections, or raise SLA-tracked HR queries.</p>
        </div>
      </section>

      <div className="page-container stack">
        {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
        {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

        <form className="atlas-card card-body stack" onSubmit={submitTicket}>
          <h3>Raise a Service Request</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
            <select className="atlas-select" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.sla_hours}h SLA)</option>)}
            </select>
            <input className="atlas-input" required placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
            <select className="atlas-select" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as any })}>
              <option value="low">Low Priority</option>
              <option value="normal">Normal Priority</option>
              <option value="high">High Priority</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <textarea className="atlas-input" rows={2} required placeholder="Describe what you need…" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div><button type="submit" className="btn btn-primary btn-sm"><Plus size={13} /> Submit Request</button></div>
        </form>

        <div className="panel-grid-2">
          <div className="atlas-card card-body stack">
            <h3>Tickets ({tickets.length})</h3>
            {loading ? <Loader2 size={15} className="animate-spin" /> : tickets.length === 0 ? <div className="empty-state">No requests raised yet.</div> : tickets.map((t) => (
              <div key={t.id} className="list-row" style={{ cursor: 'pointer', borderColor: selected?.id === t.id ? 'var(--kesar-500)' : undefined }} onClick={() => openTicket(t)}>
                <div className="list-row-main">
                  <div className="list-row-title">{t.ticket_code} · {t.subject}</div>
                  <div className="card-sub">{t.priority} priority {t.due_at ? `· SLA due ${new Date(t.due_at).toLocaleDateString('en-IN')}` : ''}</div>
                </div>
                <span className={`badge ${t.status === 'resolved' || t.status === 'closed' ? 'badge-success' : t.status === 'escalated' ? 'badge-danger' : 'badge-yellow'}`}>{t.status.replace(/_/g, ' ')}</span>
              </div>
            ))}
          </div>

          <div className="atlas-card card-body stack">
            <h3><MessageSquare size={15} /> Ticket Thread</h3>
            {!selected ? <div className="empty-state">Select a ticket to inspect details and comments.</div> : (
              <>
                <div>
                  <strong>{selected.ticket_code}: {selected.subject}</strong>
                  <p className="card-sub" style={{ marginTop: 4 }}>{selected.description}</p>
                  {isHR && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                      {(['in_progress', 'resolved', 'closed'] as const).map((st) => (
                        <button key={st} type="button" className="btn btn-outline btn-sm" onClick={async () => {
                          try { await helpdeskService.updateRequestStatus(selected.id, st); setMsg(`Updated to ${st}`); await load(); } catch (e: any) { setErr(e?.message); }
                        }}>Mark {st.replace(/_/g, ' ')}</button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="stack">
                  {comments.map((c) => (
                    <div key={c.id} className="list-row"><div className="list-row-main">{c.body}<div className="card-sub">{new Date(c.created_at).toLocaleString('en-IN')}</div></div></div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="atlas-input" placeholder="Add reply…" value={newComment} onChange={(e) => setNewComment(e.target.value)} />
                  <button type="button" className="btn btn-primary btn-sm" disabled={!newComment.trim()} onClick={async () => {
                    try {
                      await helpdeskService.addComment(selected.id, user!.id, newComment);
                      setNewComment('');
                      setComments(await helpdeskService.getComments(selected.id));
                    } catch (e: any) { setErr(e?.message); }
                  }}>Send</button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
