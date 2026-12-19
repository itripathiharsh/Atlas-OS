import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
  TrendingUp,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  PayrollExpenseIntelDashboard,
  payrollIntelService,
} from '../services/payrollIntelService';

interface PayrollExpenseIntelScreenProps {
  navigate: (path: string) => void;
}

type TabKey = 'overview' | 'anomalies' | 'budgets';

const inr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
const SEV_BADGE: Record<string, string> = { critical: 'badge-danger', high: 'badge-danger', medium: 'badge-yellow', low: 'badge-outline' };

export const PayrollExpenseIntelScreen: React.FC<PayrollExpenseIntelScreenProps> = () => {
  const [tab, setTab] = useState<TabKey>('overview');
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [dash, setDash] = useState<PayrollExpenseIntelDashboard | null>(null);
  const [depts, setDepts] = useState<Array<{ id: string; name: string }>>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fDomain, setFDomain] = useState('');
  const [fStatus, setFStatus] = useState('');

  // Budget form
  const [bPeriod, setBPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [bDept, setBDept] = useState('');
  const [bPay, setBPay] = useState(500000);
  const [bExp, setBExp] = useState(50000);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, depRes] = await Promise.all([
        payrollIntelService.getDashboard(6),
        supabase.from('departments').select('id, name').order('name'),
      ]);
      setDash(dRes);
      setDepts(depRes.data || []);
    } catch (e: any) {
      setError(e?.message || 'Restricted or unavailable: Finance, HR, CEO, or Admin role required.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleScan = async () => {
    setScanning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await payrollIntelService.runScan();
      setNotice(`Scan complete (read-only): ${res.checks_evaluated} checks evaluated · ${res.open_anomalies} open anomaly flag(s).`);
      await loadAll();
    } catch (e: any) {
      setError(e?.message || 'Scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleReview = async (id: string, status: 'reviewed' | 'valid' | 'false_positive') => {
    const comment = window.prompt(`Add review comment (${status}):`) || undefined;
    try {
      await payrollIntelService.reviewAnomaly(id, status, comment);
      setNotice(`Marked anomaly as ${status} (audit logged).`);
      await loadAll();
    } catch (e: any) {
      setError(e?.message || 'Could not save review.');
    }
  };

  const anomalies = (dash?.anomalies || []).filter((a) => (!fDomain || a.domain === fDomain) && (!fStatus || a.status === fStatus));

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 20 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow"><ShieldAlert size={11} /> Payroll &amp; Expense Intelligence</span>
              <span className="badge">Read-only layer · Never alters Core payroll</span>
            </div>
            <h1 className="hero-title">Payroll &amp; Expense <em>Intel</em></h1>
            <p className="hero-subtitle">Catch salary variance, duplicate claims, missing receipts, and reimbursement liabilities with full audit history.</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={scanning} onClick={() => void handleScan()}>
              {scanning ? <Loader2 size={13} className="animate-spin" /> : <ScanSearch size={13} />} Run Validation Scan
            </button>
            {dash && (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => payrollIntelService.exportCsv(dash)}>
                <Download size={13} /> Export CSV
              </button>
            )}
            <button type="button" className="btn btn-outline btn-sm" disabled={loading} onClick={() => void loadAll()}>
              <RefreshCw size={13} className={loading ? 'animate-spin' : undefined} /> Refresh
            </button>
          </div>
        </div>
      </section>

      <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className={`btn btn-sm ${tab === 'overview' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('overview')}><BarChart3 size={13} /> Variance &amp; Forecast</button>
          <button type="button" className={`btn btn-sm ${tab === 'anomalies' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('anomalies')}><AlertTriangle size={13} /> Anomalies ({dash?.anomalies.length || 0})</button>
          <button type="button" className={`btn btn-sm ${tab === 'budgets' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('budgets')}><TrendingUp size={13} /> Budgets</button>
        </div>

        {(notice || error) && (
          <div role="status" className={`list-row ${error ? 'tone-danger' : ''}`}>
            <span className={`tone-icon ${error ? 'danger' : 'teal'}`}>{error ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}</span>
            <span className="list-row-main" style={{ fontSize: '0.8rem', whiteSpace: 'normal' }}>{error || notice}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNotice(null); setError(null); }}><X size={12} /></button>
          </div>
        )}

        {loading ? (
          <div className="skeleton" style={{ height: 260, borderRadius: 'var(--radius-xl)' }} />
        ) : !dash ? null : tab === 'overview' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
              {[
                ['Open Anomalies', dash.anomalies.filter((a) => a.status === 'open').length],
                ['Submitted Claims', inr(dash.expenses.submitted_amount)],
                ['Pending Claims', `${dash.expenses.pending_count} (${inr(dash.expenses.pending_amount)})`],
                ['Unpaid Liability', inr(dash.expenses.approved_unpaid_amount)],
                ['Overdue Reimb.', dash.expenses.overdue_reimbursements],
                ['Est. Next Month*', inr(dash.forecast.next_month_payroll_est + dash.forecast.next_month_expense_est)],
              ].map(([lbl, val]) => (
                <div key={String(lbl)} className="atlas-card" style={{ padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{lbl}</div>
                  <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: 3 }}>{val}</div>
                </div>
              ))}
            </div>

            <div className="atlas-card card-body">
              <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 8 }}>Month-on-Month Payroll Comparison (Atlas Core Actuals)</div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' }}>
                      <th style={{ padding: 6 }}>Period</th><th>Status</th><th style={{ textAlign: 'right' }}>Headcount</th><th style={{ textAlign: 'right' }}>Gross</th><th style={{ textAlign: 'right' }}>Tax</th><th style={{ textAlign: 'right' }}>LOP</th><th style={{ textAlign: 'right' }}>OT</th><th style={{ textAlign: 'right' }}>Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dash.runs.map((r) => (
                      <tr key={r.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: 6, fontWeight: 600 }}>{r.period}</td>
                        <td><span className="badge badge-outline">{r.status}</span></td>
                        <td className="tabular-nums" style={{ textAlign: 'right' }}>{r.employees_count}</td>
                        <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(r.gross_total)}</td>
                        <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(r.tax_total)}</td>
                        <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(r.lop_total)}</td>
                        <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(r.ot_total)}</td>
                        <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 650 }}>{inr(r.net_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Department Spend</div>
                {dash.by_department.map((d) => (
                  <div key={d.department} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', padding: '4px 0', borderBottom: '1px solid var(--border-subtle)' }}>
                    <span>{d.department} ({d.employees})</span><strong className="tabular-nums">{inr(d.payroll_gross)}</strong>
                  </div>
                ))}
              </div>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Expenses by Category</div>
                {dash.expenses.by_category.map((c) => (
                  <div key={c.category} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', padding: '4px 0', borderBottom: '1px solid var(--border-subtle)' }}>
                    <span>{c.category} ({c.count})</span><strong className="tabular-nums">{inr(c.total)}</strong>
                  </div>
                ))}
              </div>
              <div className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.88rem' }}>Forecast <span className="badge badge-yellow" style={{ fontSize: '0.62rem' }}>ESTIMATE</span></div>
                <div style={{ fontSize: '0.8rem' }}>Next month payroll: <strong className="tabular-nums">{inr(dash.forecast.next_month_payroll_est)}</strong></div>
                <div style={{ fontSize: '0.8rem' }}>Next month expenses: <strong className="tabular-nums">{inr(dash.forecast.next_month_expense_est)}</strong></div>
                <div style={{ fontSize: '0.8rem' }}>Next quarter total: <strong className="tabular-nums">{inr(dash.forecast.next_quarter_total_est)}</strong></div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 4 }}>{dash.forecast.methodology}</div>
              </div>
            </div>
          </div>
        ) : tab === 'anomalies' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="atlas-card" style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select className="atlas-input" style={{ width: 'auto' }} value={fDomain} onChange={(e) => setFDomain(e.target.value)}>
                <option value="">All domains</option><option value="payroll">Payroll</option><option value="expense">Expense</option>
              </select>
              <select className="atlas-input" style={{ width: 'auto' }} value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
                <option value="">All statuses</option><option value="open">Open</option><option value="reviewed">Reviewed</option><option value="valid">Valid</option><option value="false_positive">False positive</option>
              </select>
            </div>
            {anomalies.length === 0 ? (
              <div className="atlas-card card-body" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>No anomalies found. Click "Run Validation Scan" to analyze Core payroll &amp; expense records.</div>
            ) : anomalies.map((a) => (
              <div key={a.id} className="atlas-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className={`badge ${SEV_BADGE[a.severity] || 'badge-outline'}`}>{a.severity}</span>
                    <span className="badge badge-outline">{a.domain}</span>
                    <strong>{a.category.replace(/_/g, ' ')}</strong>
                    {a.employee_name && <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>· {a.employee_name}</span>}
                    {a.period && <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>({a.period})</span>}
                  </div>
                  <span className={`badge ${a.status === 'open' ? 'badge-yellow' : 'badge-success'}`}>{a.status.replace('_', ' ')}</span>
                </div>
                <div style={{ fontSize: '0.8rem' }}><strong>Detected:</strong> {a.detected_value} <span style={{ color: 'var(--text-muted)' }}>vs {a.reference_value || 'baseline'}</span></div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{a.reason}</div>
                {a.review_comment && <div style={{ fontSize: '0.72rem', color: 'var(--kesar-500)' }}>Review note: {a.review_comment}</div>}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void handleReview(a.id, 'reviewed')}>Mark Reviewed</button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleReview(a.id, 'valid')}>Mark Valid</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleReview(a.id, 'false_positive')}>False Positive</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                await payrollIntelService.upsertBudget({ period: bPeriod, departmentId: bDept || null, payrollBudget: bPay, expenseBudget: bExp });
                setNotice('Monthly budget added.');
                await loadAll();
              } catch (err: any) { setError(err?.message || 'Could not save budget.'); }
            }} className="atlas-card card-body" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <label className="atlas-field"><span className="atlas-label">Period</span><input className="atlas-input" type="month" value={bPeriod} onChange={(e) => setBPeriod(e.target.value)} /></label>
              <label className="atlas-field"><span className="atlas-label">Department</span><select className="atlas-input" value={bDept} onChange={(e) => setBDept(e.target.value)}><option value="">Organisation-wide</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
              <label className="atlas-field"><span className="atlas-label">Payroll Budget (₹)</span><input className="atlas-input" type="number" value={bPay} onChange={(e) => setBPay(Number(e.target.value))} /></label>
              <label className="atlas-field"><span className="atlas-label">Expense Budget (₹)</span><input className="atlas-input" type="number" value={bExp} onChange={(e) => setBExp(Number(e.target.value))} /></label>
              <button type="submit" className="btn btn-primary btn-sm"><Plus size={13} /> Save Budget</button>
            </form>
            <div className="atlas-card card-body">
              <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Configured Budgets</div>
              {dash.budgets.length === 0 ? <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No monthly budgets configured yet.</div> : dash.budgets.map((b) => (
                <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border-subtle)', fontSize: '0.8rem' }}>
                  <span><strong>{b.period}</strong> · {b.department || 'All departments'}</span>
                  <span className="tabular-nums">Payroll: {inr(b.payroll_budget)} · Expense: {inr(b.expense_budget)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
