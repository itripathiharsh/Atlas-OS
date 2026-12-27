import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CalendarClock, Check, FileText, Inbox, Loader2, Paperclip, Plane, Receipt, Send, Timer, Wallet, X, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { hrService } from '../services/hrService';
import { workflowService, WorkflowInstance } from '../services/workflowService';
import { usersService } from '../services/usersService';
import { expensesService } from '../services/expensesService';
import { filesService } from '../services/filesService';
import { Person } from '../data/atlasData';
import { AtlasDialog } from '../components/AtlasDialog';
import { UserAvatar } from '../components/UserAvatar';
import { ApprovalTrail } from '../components/ApprovalTrail';
import { canStepIn, describeRequest, requestKind, waitsFor } from '../lib/approvalText';
import { showInMenu } from '../lib/pageAccess';
import { formatDay } from '../lib/dateUtils';

interface ApprovalsScreenProps {
  navigate: (path: string) => void;
}

const KIND_ICON: Record<string, React.ComponentType<{ size?: number }>> = {
  leave_request: Plane,
  expense_claim: Receipt,
  attendance_regularisation: CalendarClock,
  overtime_request: Timer,
  payroll_run: Wallet,
};
const STATUS_WORD: Record<string, string> = { pending: 'Waiting', escalated: 'Waiting', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled' };
const STATUS_BADGE: Record<string, string> = { approved: 'badge-success', rejected: 'badge-danger', cancelled: 'badge-outline' };

export const ApprovalsScreen: React.FC<ApprovalsScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const [instances, setInstances] = useState<WorkflowInstance[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  /** The bill of each expense claim, by claim id. */
  const [bills, setBills] = useState<Map<string, string>>(new Map());
  const [tab, setTab] = useState<'inbox' | 'others' | 'mine'>('inbox');
  const [kind, setKind] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<WorkflowInstance | null>(null);
  const [rejectComment, setRejectComment] = useState('');

  const load = async () => {
    setErr(null);
    try {
      const [list, staff] = await Promise.all([workflowService.getInstances(), usersService.getStaffDirectory().catch(() => [] as Person[])]);
      setInstances(list);
      setPeople(staff);
      if (list.some((i) => i.entity_type === 'expense_claim')) {
        const claims = await expensesService.getClaims().catch(() => []);
        setBills(new Map(claims.filter((c) => c.receipt_file_id).map((c) => [c.id, c.receipt_file_id!])));
      }
    } catch (e: any) {
      setErr(e?.message || 'Could not load the requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const openBill = async (fileId: string) => {
    const res = await filesService.downloadFile(fileId);
    if (res.url) window.open(res.url, '_blank', 'noopener');
    else setErr(res.error || 'The bill could not be opened.');
  };

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const inbox = instances.filter((i) => waitsFor(i, user));
  const others = instances.filter((i) => canStepIn(i, user));
  const mine = instances.filter((i) => i.requester_id === user?.id);
  // Someone who never approves anything only needs to follow their own requests.
  const approves = showInMenu(user, '/approvals') || inbox.length > 0;
  const view = approves ? tab : 'mine';
  const all = view === 'inbox' ? inbox : view === 'others' ? others : mine;
  const kinds = Array.from(new Set(all.map((i) => i.entity_type)));
  const rows = kinds.includes(kind as any) ? all.filter((i) => i.entity_type === kind) : all;

  const decide = async (inst: WorkflowInstance, decision: 'approved' | 'rejected', comment?: string) => {
    setBusyId(inst.id);
    setErr(null);
    setMsg(null);
    try {
      const who = byId.get(inst.requester_id)?.name || inst.payload?.requester_name || 'They';
      // HR answers leave on the request itself; the approval closes with it.
      const next = user?.role === 'hr' && canStepIn(inst, user)
        ? (await hrService.decideLeaveRequest(inst.entity_id, decision, comment), decision)
        : await workflowService.decideStep(inst.id, decision, comment);
      setMsg(next === 'pending' ? 'Approved. It now goes to the next approver.' : next === 'approved' ? `Approved. ${who} can see it now.` : `Rejected. ${who} can see your reason.`);
      setRejectTarget(null);
      setRejectComment('');
      await load();
      window.dispatchEvent(new Event('atlas:refresh-data'));
    } catch (e: any) {
      setErr(e?.message || 'Your decision was not saved.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>
          <span className="badge badge-yellow"><Inbox size={11} /> Approvals</span>
          <h1 className="hero-title">{approves ? <>Waiting for your <em>yes or no</em></> : <>Your <em>requests</em></>}</h1>
          <p className="hero-subtitle">
            {approves
              ? 'Leave, expenses, attendance corrections and overtime from the people you approve for. Your own are under My requests.'
              : 'The leave, expenses, attendance corrections and overtime you asked for, and who has each one now.'}
          </p>
        </div>
      </section>

      <div className="page-container">
        {msg && <div role="status" className="list-row" style={{ marginBottom: 12 }}><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
        {err && <div role="alert" className="list-row tone-danger" style={{ marginBottom: 12 }}><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          {approves && (
            <div className="seg" role="tablist" aria-label="Requests">
              <button type="button" role="tab" aria-selected={view === 'inbox'} onClick={() => setTab('inbox')}><Inbox size={14} /> For me to approve ({inbox.length})</button>
              {others.length > 0 && <button type="button" role="tab" aria-selected={view === 'others'} onClick={() => setTab('others')}><Users size={14} /> With other approvers ({others.length})</button>}
              <button type="button" role="tab" aria-selected={view === 'mine'} onClick={() => setTab('mine')}><Send size={14} /> My requests ({mine.length})</button>
            </div>
          )}
          {kinds.length > 1 && (
            <div className="seg" role="group" aria-label="Kind of request">
              <button type="button" aria-pressed={!kinds.includes(kind as any)} onClick={() => setKind('all')}>All</button>
              {kinds.map((k) => (
                <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{requestKind(k)} ({all.filter((i) => i.entity_type === k).length})</button>
              ))}
            </div>
          )}
        </div>

        {view === 'others' && <p className="card-sub" style={{ margin: '0 0 12px' }}>These belong to someone else. Answer one only if that person is away.</p>}

        {loading ? (
          <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading requests…</div>
        ) : rows.length === 0 ? (
          <div className="empty-state">
            <strong>{view === 'inbox' ? 'Nothing is waiting for you.' : 'You have not asked for anything yet.'}</strong>
            <span>{view === 'inbox' ? 'New requests from your people show up here.' : 'Apply for leave, claim an expense or fix a missed punch, and follow it here.'}</span>
            {view === 'mine' && (
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/leave')}>Leave</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/expenses')}>Expenses</button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/attendance')}>Attendance</button>
              </span>
            )}
          </div>
        ) : (
          <div className="stack">
            {rows.map((inst) => {
              const { title, detail } = describeRequest(inst);
              const Icon = KIND_ICON[inst.entity_type] || FileText;
              const requester = byId.get(inst.requester_id);
              const name = requester?.name || inst.payload?.requester_name || 'Colleague';
              return (
                <article key={inst.id} className="atlas-card request-card">
                  {view !== 'mine' ? <UserAvatar name={name} src={requester?.avatar} size={40} /> : <span className="tone-icon kesar"><Icon size={16} /></span>}
                  <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                    {view !== 'mine' && <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}><strong style={{ color: 'var(--text-primary)' }}>{name}</strong>{requester?.title ? `, ${requester.title}` : ''}</div>}
                    <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, marginTop: view !== 'mine' ? 2 : 0 }}>{view !== 'mine' && <Icon size={14} />} {title}</div>
                    {detail && <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: 3 }}>{detail}</div>}
                    <div className="card-sub">Sent {formatDay(inst.submitted_at)}{inst.entity_type === 'expense_claim' && bills.has(inst.entity_id) && <button type="button" className="link-btn" onClick={() => openBill(bills.get(inst.entity_id)!)}><Paperclip size={11} /> View bill</button>}</div>
                    <ApprovalTrail inst={inst} nameOf={(id) => byId.get(id)?.name} me={user?.id} />
                  </div>
                  {view !== 'mine' ? (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-primary btn-sm" disabled={busyId === inst.id} onClick={() => decide(inst, 'approved')}><Check size={13} /> Approve</button>
                      <button type="button" className="btn btn-outline btn-sm" disabled={busyId === inst.id} onClick={() => { setRejectTarget(inst); setRejectComment(''); }}><X size={13} /> Reject</button>
                    </div>
                  ) : (
                    <span className={`badge ${STATUS_BADGE[inst.status] || 'badge-yellow'}`}>{STATUS_WORD[inst.status] || inst.status}</span>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <AtlasDialog isOpen={Boolean(rejectTarget)} onClose={() => setRejectTarget(null)} title="Reject this request?" subtitle={rejectTarget ? describeRequest(rejectTarget).title : undefined} maxWidth={440}>
        <div className="stack">
          <label className="atlas-field">
            <span className="atlas-label">Reason (they will see this)</span>
            <textarea className="atlas-input" rows={3} value={rejectComment} onChange={(e) => setRejectComment(e.target.value)} placeholder="For example: the client demo is that week, can you move it?" />
          </label>
          <div className="form-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setRejectTarget(null)}>Cancel</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!rejectComment.trim() || !rejectTarget || busyId === rejectTarget.id} onClick={() => rejectTarget && decide(rejectTarget, 'rejected', rejectComment.trim())}>Reject</button>
          </div>
        </div>
      </AtlasDialog>
    </div>
  );
};
