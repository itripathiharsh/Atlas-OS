import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Download, IndianRupee, Loader2, Paperclip, Plus, Receipt, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { expensesService, ExpenseCategory, FullExpenseClaim } from '../services/expensesService';
import { filesService } from '../services/filesService';
import { usersService } from '../services/usersService';
import { workflowService, WorkflowInstance } from '../services/workflowService';
import { Person } from '../data/atlasData';
import { ApprovalTrail } from '../components/ApprovalTrail';
import { AtlasDialog } from '../components/AtlasDialog';
import { UserAvatar } from '../components/UserAvatar';
import { canStepIn, waitsFor } from '../lib/approvalText';
import { canPayPerson, NO_PAY_RIGHTS, payerFor, PayRights } from '../lib/payRights';
import { payrollEngineService } from '../services/payrollEngineService';
import { formatINR } from '../lib/indiaLocale';
import { formatDay, getLocalDateString } from '../lib/dateUtils';

interface ExpensesScreenProps {
  navigate: (path: string) => void;
}

const sum = (list: FullExpenseClaim[]) => list.reduce((t, c) => t + Number(c.amount), 0);
const plural = (n: number) => `${n} claim${n === 1 ? '' : 's'}`;

export const ExpensesScreen: React.FC<ExpensesScreenProps> = () => {
  const { user } = useAuth();
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [claims, setClaims] = useState<FullExpenseClaim[]>([]);
  const [instances, setInstances] = useState<WorkflowInstance[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [rights, setRights] = useState<PayRights>(NO_PAY_RIGHTS);
  // Finance comes here to handle other people's claims; everyone else to send their own.
  const [tab, setTab] = useState<'mine' | 'team'>(user?.is_finance ? 'team' : 'mine');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [form, setForm] = useState({ title: '', categoryId: '', amount: '', expenseDate: getLocalDateString() });
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [rejectTarget, setRejectTarget] = useState<FullExpenseClaim | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [payTarget, setPayTarget] = useState<FullExpenseClaim | null>(null);
  const [utr, setUtr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [c, cl, wf, staff, pay] = await Promise.all([
        expensesService.getCategories(),
        expensesService.getClaims(),
        workflowService.getInstances(),
        usersService.getStaffDirectory().catch(() => [] as Person[]),
        payrollEngineService.getPayRights(),
      ]);
      setCategories(c.filter((x) => x.active !== false));
      setClaims(cl);
      setInstances(wf.filter((i) => i.entity_type === 'expense_claim'));
      setPeople(staff);
      setRights(pay);
    } catch (e: any) {
      setErr(e?.message || 'Could not load the claims.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const instOf = (c: FullExpenseClaim) => instances.find((i) => i.entity_id === c.id);
  const canDecide = (c: FullExpenseClaim) => {
    const inst = instOf(c);
    return c.status === 'pending' && c.user_id !== user?.id && Boolean(inst && (waitsFor(inst, user) || canStepIn(inst, user)));
  };

  const mine = claims.filter((c) => c.user_id === user?.id);
  const team = claims.filter((c) => c.user_id !== user?.id);
  const view = team.length ? tab : 'mine';
  const canPay = (c: FullExpenseClaim) => c.status === 'approved' && c.reimbursement_status === 'unpaid' && c.user_id !== user?.id && canPayPerson(rights, user, c.user_id);
  // What this person can act on comes first.
  const turn = (c: FullExpenseClaim) => { const inst = instOf(c); return inst && waitsFor(inst, user) ? 0 : canPay(c) ? 1 : 2; };
  const rows = view === 'mine' ? mine : [...team].sort((a, b) => turn(a) - turn(b));
  const waiting = rows.filter((c) => c.status === 'pending');
  const toPay = rows.filter((c) => c.status === 'approved' && c.reimbursement_status !== 'paid');
  const paid = rows.filter((c) => c.reimbursement_status === 'paid');
  const forMe = team.filter((c) => turn(c) < 2).length;
  const chosen = categories.find((c) => c.id === form.categoryId);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      setMsg(await fn());
      await load();
      window.dispatchEvent(new Event('atlas:refresh-data'));
    } catch (e: any) {
      setErr(e?.message || 'That was not saved.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || busy) return;
    setBusy(true);
    setFormErr(null);
    try {
      let receiptFileId: string | null = null;
      if (receiptFile) {
        const up = await filesService.uploadFile(receiptFile, 'Receipts', 'Confidential');
        if (up.error) throw new Error(up.error);
        receiptFileId = up.data?.id || null;
      }
      await expensesService.submitClaim({
        userId: user.id,
        title: form.title.trim(),
        category: chosen?.name || 'General',
        categoryId: chosen?.id || null,
        amount: Number(form.amount),
        expenseDate: form.expenseDate,
        receiptFileId,
        receiptRef: receiptFile ? receiptFile.name : null,
      });
      setForm({ title: '', categoryId: '', amount: '', expenseDate: getLocalDateString() });
      setReceiptFile(null);
      setFormOpen(false);
      setTab('mine');
      setMsg('Claim sent for approval.');
      await load();
    } catch (ex: any) {
      setFormErr(ex?.message || 'The claim was not sent.');
    } finally {
      setBusy(false);
    }
  };

  const openReceipt = async (c: FullExpenseClaim) => {
    const res = await filesService.downloadFile(c.receipt_file_id!);
    if (res.url) window.open(res.url, '_blank', 'noopener');
    else setErr(res.error || 'The bill could not be opened.');
  };

  const statusOf = (c: FullExpenseClaim): { text: string; badge: string } => {
    if (c.status === 'pending') return { text: 'Waiting for approval', badge: 'badge-yellow' };
    if (c.status === 'rejected') return { text: 'Rejected', badge: 'badge-danger' };
    if (c.reimbursement_status === 'paid') return { text: 'Paid', badge: 'badge-success' };
    return { text: c.reimbursement_status === 'queued_in_payroll' ? 'Approved, paid with next salary' : 'Approved, not paid yet', badge: 'badge-indigo' };
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <span className="badge badge-yellow"><Receipt size={11} /> Expenses</span>
            <h1 className="hero-title">Get your <em>money back</em></h1>
            <p className="hero-subtitle">Paid for something for work? Claim it here with the bill. {rights.finance.length ? 'Your manager approves it, then finance checks and pays it.' : 'Your manager approves it, then it is paid to you.'}</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {team.length > 0 && <button type="button" className="btn btn-outline" onClick={() => expensesService.exportFinanceCsv(claims, (id) => byId.get(id)?.name || 'Former colleague')}><Download size={14} /> Download all</button>}
            <button type="button" className="btn btn-primary" onClick={() => { setFormErr(null); setFormOpen(true); }}><Plus size={15} /> New claim</button>
          </div>
        </div>
      </section>

      <div className="page-container">
        {msg && <div role="status" className="list-row" style={{ marginBottom: 12 }}><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
        {err && <div role="alert" className="list-row tone-danger" style={{ marginBottom: 12 }}><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

        {team.length > 0 && (
          <div className="seg" role="tablist" aria-label="Whose claims" style={{ marginBottom: 14 }}>
            <button type="button" role="tab" aria-selected={view === 'mine'} onClick={() => setTab('mine')}><Receipt size={14} /> My claims ({mine.length})</button>
            <button type="button" role="tab" aria-selected={view === 'team'} onClick={() => setTab('team')}><Users size={14} /> Other people’s claims ({team.length}){forMe > 0 ? ` · ${forMe} for you` : ''}</button>
          </div>
        )}

        <div className="kpi-grid">
          {([['Waiting for approval', waiting], ['Approved, not paid yet', toPay], ['Paid', paid]] as const).map(([label, list]) => (
            <div key={label} className="kpi-card">
              <div className="kpi-label"><span>{label}</span><IndianRupee size={15} /></div>
              <div className="kpi-value">{formatINR(sum(list))}</div>
              <div className="kpi-meta">{plural(list.length)}</div>
            </div>
          ))}
        </div>

        {loading ? (
          <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading claims…</div>
        ) : rows.length === 0 ? (
          <div className="empty-state">
            <strong>You have no claims yet.</strong>
            <span>Travel, client meals, courses and work-from-home gear can be claimed.</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setFormOpen(true)}><Plus size={13} /> New claim</button>
          </div>
        ) : (
          <div className="stack">
            {rows.map((c) => {
              const st = statusOf(c);
              const inst = instOf(c);
              const person = byId.get(c.user_id);
              return (
                <article key={c.id} className="atlas-card request-card">
                  {view === 'team' ? <UserAvatar name={person?.name || 'Former colleague'} src={person?.avatar} size={40} /> : <span className="tone-icon kesar"><Receipt size={16} /></span>}
                  <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{c.title}</div>
                    <div className="card-sub">
                      {view === 'team' ? `${person?.name || 'Former colleague'} · ` : ''}{c.category} · spent {formatDay(c.expense_date || c.submitted_at)}
                      {c.receipt_file_id && (
                        <button type="button" className="link-btn" onClick={() => openReceipt(c)}><Paperclip size={11} /> View bill</button>
                      )}
                    </div>
                    {inst && <ApprovalTrail inst={inst} nameOf={(id) => byId.get(id)?.name} me={user?.id} />}
                    {c.status === 'rejected' && !inst && c.review_comment && <div className="card-sub">“{c.review_comment}”</div>}
                    {c.status === 'approved' && c.reimbursement_status === 'unpaid' && !canPay(c) && <div className="card-sub">{payerFor(rights, c.user_id)} pays this.</div>}
                    {c.reimbursement_status === 'paid' && <div className="card-sub">{c.paid_at ? `Paid ${formatDay(c.paid_at)}` : 'Paid'}{c.utr_reference ? ` · bank reference ${c.utr_reference}` : ''}</div>}
                  </div>
                  <div style={{ textAlign: 'right', display: 'grid', gap: 6, justifyItems: 'end' }}>
                    <div className="tabular-nums" style={{ fontSize: '1.05rem', fontWeight: 600 }}>{formatINR(Number(c.amount))}</div>
                    <span className={`badge ${st.badge}`}>{st.text}</span>
                    {canDecide(c) && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => run(async () => ((await workflowService.decideStep(inst!.id, 'approved')) === 'pending' ? 'Approved. Finance has to approve it too.' : 'Claim approved.'))}><Check size={13} /> Approve</button>
                        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => { setRejectTarget(c); setRejectReason(''); }}><X size={13} /> Reject</button>
                      </div>
                    )}
                    {canPay(c) && (
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => { setPayTarget(c); setUtr(''); }}>Mark as paid</button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <AtlasDialog isOpen={formOpen} onClose={() => setFormOpen(false)} title="New expense claim" subtitle="It goes to your manager first" maxWidth={520} titleId="claim-dialog">
        <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
          {formErr && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{formErr}</span></div>}
          <label className="atlas-field"><span className="atlas-label">What did you pay for?</span><input className="atlas-input" required maxLength={160} placeholder="Cab to the client office" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <div className="form-grid">
            <label className="atlas-field"><span className="atlas-label">Amount (₹)</span><input className="atlas-input" type="number" min={1} step="0.01" required inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">Date on the bill</span><input className="atlas-input" type="date" required max={getLocalDateString()} value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} /></label>
          </div>
          <label className="atlas-field">
            <span className="atlas-label">Category</span>
            <select className="atlas-select" required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">Choose one</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {chosen?.monthly_cap ? <span className="card-sub">Up to {formatINR(chosen.monthly_cap)} a month.</span> : null}
          </label>
          <label className="atlas-field"><span className="atlas-label">Bill or receipt{chosen?.requires_receipt ? '' : ' (optional)'}</span><input className="atlas-input" type="file" required={Boolean(chosen?.requires_receipt)} accept="image/*,application/pdf" onChange={(e) => setReceiptFile(e.target.files?.[0] || null)} /></label>
          <div className="form-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setFormOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Sending…' : 'Send claim'}</button>
          </div>
        </form>
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(rejectTarget)} onClose={() => setRejectTarget(null)} title="Reject this claim?" subtitle={rejectTarget?.title} maxWidth={420} titleId="claim-reject">
        <div className="stack">
          <label className="atlas-field"><span className="atlas-label">Reason (they will see this)</span><textarea className="atlas-input" rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} /></label>
          <div className="form-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setRejectTarget(null)}>Cancel</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!rejectReason.trim() || busy} onClick={() => { const t = rejectTarget!; setRejectTarget(null); void run(async () => { await workflowService.decideStep(instOf(t)!.id, 'rejected', rejectReason.trim()); return 'Claim rejected.'; }); }}>Reject</button>
          </div>
        </div>
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(payTarget)} onClose={() => setPayTarget(null)} title="Mark as paid" subtitle={payTarget ? `${payTarget.title}, ${formatINR(Number(payTarget.amount))}` : undefined} maxWidth={420} titleId="claim-paid">
        <div className="stack">
          <label className="atlas-field"><span className="atlas-label">Bank reference (UTR) of the transfer</span><input className="atlas-input" value={utr} onChange={(e) => setUtr(e.target.value)} /></label>
          <span className="card-sub">Atlas only records the payment. It does not send money.</span>
          <div className="form-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setPayTarget(null)}>Cancel</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!utr.trim() || busy} onClick={() => { const t = payTarget!; setPayTarget(null); void run(async () => { await expensesService.markReimbursed(t.id, utr.trim()); return 'Marked as paid.'; }); }}>Save</button>
          </div>
        </div>
      </AtlasDialog>
    </div>
  );
};
