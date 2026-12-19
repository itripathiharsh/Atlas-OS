import React, { useEffect, useState } from 'react';
import { Receipt, Plus, Upload, Check, X, Download, AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { expensesService, ExpenseCategory, FullExpenseClaim } from '../services/expensesService';
import { filesService } from '../services/filesService';
import { AtlasDialog } from '../components/AtlasDialog';
import { formatINR } from '../lib/indiaLocale';
import { getLocalDateString } from '../lib/dateUtils';

interface ExpensesScreenProps {
  navigate: (path: string) => void;
}

export const ExpensesScreen: React.FC<ExpensesScreenProps> = () => {
  const { user } = useAuth();
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [claims, setClaims] = useState<FullExpenseClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({ title: '', categoryId: '', amount: '', expenseDate: getLocalDateString() });
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [rejectTarget, setRejectTarget] = useState<FullExpenseClaim | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [utrTarget, setUtrTarget] = useState<FullExpenseClaim | null>(null);
  const [utrValue, setUtrValue] = useState('');
  const [busy, setBusy] = useState(false);

  const isHR = accessControlService.isHR(user);
  const canDecide = isHR || accessControlService.isManagerOrAbove(user?.role);

  const load = async () => {
    setLoading(true);
    try {
      const [c, cl] = await Promise.all([expensesService.getCategories(), expensesService.getClaims()]);
      setCategories(c);
      setClaims(cl);
      if (!form.categoryId && c.length > 0) setForm((f) => ({ ...f, categoryId: c[0].id }));
    } catch (e: any) {
      setErr(e?.message || 'Failed to load expenses');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      let receiptFileId: string | null = null;
      if (receiptFile) {
        const up = await filesService.uploadFile(receiptFile, 'Receipts', 'Confidential');
        if (up.error) throw new Error(up.error);
        receiptFileId = up.data?.id || null;
      }
      const cat = categories.find((c) => c.id === form.categoryId);
      await expensesService.submitClaim({
        userId: user.id,
        title: form.title.trim(),
        category: cat?.name || 'General',
        categoryId: cat?.id || null,
        amount: Number(form.amount),
        expenseDate: form.expenseDate,
        receiptFileId,
        receiptRef: receiptFile ? receiptFile.name : null,
      });
      setForm({ title: '', categoryId: categories[0]?.id || '', amount: '', expenseDate: getLocalDateString() });
      setReceiptFile(null);
      setMsg('Expense claim submitted.');
      await load();
    } catch (ex: any) {
      setErr(ex?.message || 'Failed to submit claim');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <span className="badge badge-yellow"><Receipt size={11} /> Expenses &amp; Reimbursements</span>
            <h1 className="hero-title">Expense <em>claims</em></h1>
            <p className="hero-subtitle">Upload receipts to secure storage, enforce category caps, track approvals, and export finance batches.</p>
          </div>
          {canDecide && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => expensesService.exportFinanceCsv(claims)}>
              <Download size={14} /> Export Finance CSV
            </button>
          )}
        </div>
      </section>

      <div className="page-container stack">
        {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
        {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

        <form className="atlas-card card-body" onSubmit={submit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, alignItems: 'end' }}>
          <div><label className="atlas-label">Description</label><input className="atlas-input" required placeholder="Client lunch, cab…" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div><label className="atlas-label">Category</label>
            <select className="atlas-select" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.monthly_cap ? ` (cap ${formatINR(c.monthly_cap)}/mo)` : ''}</option>)}
            </select>
          </div>
          <div><label className="atlas-label">Amount (INR)</label><input className="atlas-input" type="number" min={1} required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
          <div><label className="atlas-label">Date</label><input className="atlas-input" type="date" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} /></div>
          <div><label className="atlas-label"><Upload size={11} /> Receipt File</label><input className="atlas-input" type="file" accept="image/*,application/pdf" onChange={(e) => setReceiptFile(e.target.files?.[0] || null)} /></div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !form.title || !form.amount}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Submit Claim
          </button>
        </form>

        <div className="atlas-card" style={{ overflow: 'hidden' }}>
          {loading ? <div className="card-body"><Loader2 size={15} className="animate-spin" /> Loading claims…</div> : (
            <div className="table-scroll">
              <table className="atlas-table">
                <thead><tr><th>Claim</th><th>Category</th><th>Amount</th><th>Status</th><th>Reimbursement</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
                <tbody>
                  {claims.length === 0 ? <tr><td colSpan={6} className="empty-state">No expense claims submitted yet.</td></tr> : claims.map((c) => (
                    <tr key={c.id}>
                      <td><strong>{c.title}</strong><div className="card-sub">{c.expense_date || c.submitted_at}{c.receipt_ref ? ` · ${c.receipt_ref}` : ''}</div></td>
                      <td>{c.category}</td>
                      <td className="tabular-nums">{formatINR(Number(c.amount))}</td>
                      <td>
                        <span className={`badge ${c.status === 'approved' ? 'badge-success' : c.status === 'rejected' ? 'badge-danger' : 'badge-yellow'}`}>{c.status}</span>
                        {c.review_comment && <div className="card-sub">{c.review_comment}</div>}
                      </td>
                      <td>{c.reimbursement_status}{c.utr_reference ? ` · ${c.utr_reference}` : ''}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          {canDecide && c.status === 'pending' && c.user_id !== user?.id && (
                            <>
                              <button type="button" className="btn btn-primary btn-sm" onClick={async () => {
                                try { await expensesService.decideClaim(c.id, 'approved'); setMsg('Claim approved.'); await load(); } catch (e: any) { setErr(e?.message); }
                              }}><Check size={13} /> Approve</button>
                              <button type="button" className="btn btn-outline btn-sm" onClick={() => { setRejectTarget(c); setRejectReason(''); }}><X size={13} /> Reject</button>
                            </>
                          )}
                          {isHR && c.status === 'approved' && c.reimbursement_status !== 'paid' && (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => { setUtrTarget(c); setUtrValue(''); }}>Mark Paid</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <AtlasDialog isOpen={Boolean(rejectTarget)} onClose={() => setRejectTarget(null)} title="Reject Expense Claim" maxWidth={420}>
        <div className="stack">
          <label className="atlas-label">Rejection reason</label>
          <textarea className="atlas-input" rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setRejectTarget(null)}>Cancel</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!rejectReason.trim() || !rejectTarget} onClick={async () => {
              try {
                await expensesService.decideClaim(rejectTarget!.id, 'rejected', rejectReason.trim());
                setRejectTarget(null); setMsg('Claim rejected.'); await load();
              } catch (e: any) { setErr(e?.message); }
            }}>Confirm Reject</button>
          </div>
        </div>
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(utrTarget)} onClose={() => setUtrTarget(null)} title="Record Reimbursement Payout" maxWidth={420}>
        <div className="stack">
          <label className="atlas-label">Bank UTR / Reference Number</label>
          <input className="atlas-input" placeholder="UTR..." value={utrValue} onChange={(e) => setUtrValue(e.target.value)} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setUtrTarget(null)}>Cancel</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={!utrValue.trim() || !utrTarget} onClick={async () => {
              try {
                await expensesService.markReimbursed(utrTarget!.id, utrValue.trim());
                setUtrTarget(null); setMsg('Reimbursement marked paid.'); await load();
              } catch (e: any) { setErr(e?.message); }
            }}>Confirm Paid</button>
          </div>
        </div>
      </AtlasDialog>
    </div>
  );
};
