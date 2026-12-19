import React, { useEffect, useState } from 'react';
import { Check, X, Inbox, Send, AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { workflowService, WorkflowInstance } from '../services/workflowService';
import { AtlasDialog } from '../components/AtlasDialog';

interface ApprovalsScreenProps {
  navigate: (path: string) => void;
}

export const ApprovalsScreen: React.FC<ApprovalsScreenProps> = () => {
  const { user } = useAuth();
  const [instances, setInstances] = useState<WorkflowInstance[]>([]);
  const [tab, setTab] = useState<'inbox' | 'mine'>('inbox');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<WorkflowInstance | null>(null);
  const [rejectComment, setRejectComment] = useState('');

  const load = async () => {
    setLoading(true);
    setErr(null);
    try {
      setInstances(await workflowService.getInstances());
    } catch (e: any) {
      setErr(e?.message || 'Failed to load approvals');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const inbox = instances.filter(
    (i) =>
      (i.status === 'pending' || i.status === 'escalated') &&
      i.requester_id !== user?.id &&
      (i.steps || []).some((s) => s.step_order === i.current_step_order && s.decision === 'pending' && (s.assigned_approver_id === user?.id || ['super_admin', 'admin'].includes(user?.role || '')))
  );
  const mine = instances.filter((i) => i.requester_id === user?.id);

  const decide = async (inst: WorkflowInstance, decision: 'approved' | 'rejected', comment?: string) => {
    setBusyId(inst.id);
    setErr(null);
    setMsg(null);
    try {
      const next = await workflowService.decideStep(inst.id, decision, comment);
      setMsg(`Decision saved (${next}).`);
      setRejectTarget(null);
      setRejectComment('');
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Failed to record decision');
    } finally {
      setBusyId(null);
    }
  };

  const rows = tab === 'inbox' ? inbox : mine;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>
          <span className="badge badge-yellow"><Inbox size={11} /> Unified Approvals</span>
          <h1 className="hero-title">Approvals &amp; <em>requests</em></h1>
          <p className="hero-subtitle">Review multi-step leave, expense, attendance regularisation, and payroll approvals in one place.</p>
        </div>
      </section>

      <div className="page-container">
        {msg && <div role="status" className="list-row" style={{ marginBottom: 12 }}><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
        {err && <div role="alert" className="list-row tone-danger" style={{ marginBottom: 12 }}><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

        <div className="seg" role="tablist" style={{ marginBottom: 14 }}>
          <button type="button" role="tab" aria-selected={tab === 'inbox'} onClick={() => setTab('inbox')}><Inbox size={14} /> Pending my approval ({inbox.length})</button>
          <button type="button" role="tab" aria-selected={tab === 'mine'} onClick={() => setTab('mine')}><Send size={14} /> My submissions ({mine.length})</button>
        </div>

        <div className="atlas-card card-body stack">
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Loader2 size={15} className="animate-spin" /> Loading workflows…</div>
          ) : rows.length === 0 ? (
            <div className="empty-state">{tab === 'inbox' ? 'All caught up — no pending approvals.' : 'You have not submitted any workflow requests yet.'}</div>
          ) : (
            rows.map((inst) => (
              <div key={inst.id} className="list-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div className="list-row-main">
                  <div className="list-row-title" style={{ textTransform: 'capitalize' }}>
                    {inst.entity_type.replace(/_/g, ' ')} · <span className="card-sub">{inst.entity_id}</span>
                  </div>
                  <div className="card-sub">
                    Step {inst.current_step_order} · Submitted {new Date(inst.submitted_at).toLocaleDateString('en-IN')} · {(inst.steps || []).map((s) => `${s.label}: ${s.decision}`).join(' → ')}
                  </div>
                </div>
                <span className={`badge ${inst.status === 'approved' ? 'badge-success' : inst.status === 'rejected' ? 'badge-danger' : 'badge-yellow'}`}>{inst.status}</span>
                {tab === 'inbox' && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-primary btn-sm" disabled={busyId === inst.id} onClick={() => decide(inst, 'approved')}>
                      <Check size={13} /> Approve
                    </button>
                    <button type="button" className="btn btn-outline btn-sm" disabled={busyId === inst.id} onClick={() => { setRejectTarget(inst); setRejectComment(''); }}>
                      <X size={13} /> Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <AtlasDialog
        isOpen={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject Request"
        subtitle={rejectTarget ? `${rejectTarget.entity_type.replace(/_/g, ' ')} (${rejectTarget.entity_id})` : undefined}
        maxWidth={440}
      >
        <div className="stack">
          <label className="atlas-label" htmlFor="wf-reject-reason">Reason (required)</label>
          <textarea id="wf-reject-reason" className="atlas-input" rows={3} value={rejectComment} onChange={(e) => setRejectComment(e.target.value)} placeholder="Explain why this request is rejected…" />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setRejectTarget(null)}>Cancel</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!rejectComment.trim() || !rejectTarget || busyId === rejectTarget.id} onClick={() => rejectTarget && decide(rejectTarget, 'rejected', rejectComment.trim())}>
              Confirm Reject
            </button>
          </div>
        </div>
      </AtlasDialog>
    </div>
  );
};
