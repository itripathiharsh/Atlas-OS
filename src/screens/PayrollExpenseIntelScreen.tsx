import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  GitCompare,
  History,
  Loader2,
  PieChart,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  ScanSearch,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import {
  anomalyService,
  costAnalyticsService,
  expenseAnalysisService,
  forecastingService,
  intelReportsService,
  payrollAnalysisService,
  payrollIntelService,
  type AnomalyStatus,
  type IntelAnomaly,
  type IntelAnomalyReview,
  type IntelRulesConfig,
  type PayrollExpenseIntelV2Dashboard,
  type PayrollPeriodComparison,
} from '../services/payrollIntelService';
import {
  AnomalySeverityBars,
  AnomalyTrendChart,
  HorizontalBarChart,
  PayrollExpenseTrendChart,
  ReimbursementAgeingChart,
  SalaryComponentStackedBar,
} from '../components/intel/IntelCharts';

interface PayrollExpenseIntelScreenProps {
  navigate: (path: string) => void;
}

type TabKey =
  | 'overview'
  | 'payroll'
  | 'expenses'
  | 'anomalies'
  | 'cost'
  | 'forecasts'
  | 'reports'
  | 'settings';

const inr = (n: number | null | undefined) =>
  `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

const SEV_BADGE: Record<string, string> = {
  critical: 'badge-danger',
  high: 'badge-danger',
  medium: 'badge-yellow',
  low: 'badge-outline',
};

const STATUS_BADGE: Record<string, string> = {
  open: 'badge-yellow',
  reviewed: 'badge-outline',
  valid: 'badge-success',
  confirmed_issue: 'badge-danger',
  false_positive: 'badge-outline',
  closed: 'badge-success',
};

export const PayrollExpenseIntelScreen: React.FC<PayrollExpenseIntelScreenProps> = () => {
  const { user } = useAuth();
  const [tab, setTab] = useState<TabKey>('overview');
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [dash, setDash] = useState<PayrollExpenseIntelV2Dashboard | null>(null);
  const [depts, setDepts] = useState<Array<{ id: string; name: string }>>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Global filters
  const [months, setMonths] = useState(6);
  const [deptFilter, setDeptFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');

  // Period comparison
  const [periodA, setPeriodA] = useState('');
  const [periodB, setPeriodB] = useState('');
  const [comparison, setComparison] = useState<PayrollPeriodComparison | null>(null);
  const [comparing, setComparing] = useState(false);

  // Anomaly filters & review drawer
  const [fDomain, setFDomain] = useState('');
  const [fSeverity, setFSeverity] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fSearch, setFSearch] = useState('');
  const [fSort, setFSort] = useState<'newest' | 'severity'>('newest');
  const [selectedAnomaly, setSelectedAnomaly] = useState<IntelAnomaly | null>(null);
  const [reviewStatus, setReviewStatus] = useState<AnomalyStatus>('reviewed');
  const [reviewAssignee, setReviewAssignee] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewAction, setReviewAction] = useState('');
  const [reviewHistory, setReviewHistory] = useState<IntelAnomalyReview[]>([]);
  const [reviewSaving, setReviewSaving] = useState(false);

  // Budget form
  const [bPeriod, setBPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [bDept, setBDept] = useState('');
  const [bBranch, setBBranch] = useState('');
  const [bPay, setBPay] = useState(500000);
  const [bExp, setBExp] = useState(50000);

  // Forecast snapshot
  const [fcPeriod, setFcPeriod] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 7);
  });
  const [fcSaving, setFcSaving] = useState(false);

  // Rules config form
  const [rulesDraft, setRulesDraft] = useState<IntelRulesConfig | null>(null);
  const [rulesSaving, setRulesSaving] = useState(false);

  const isFullAccess = dash?.access_scope === 'organisation';
  const canEditRules = user?.role === 'hr' || user?.role === 'admin' || user?.role === 'super_admin';

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, depRes, brRes] = await Promise.all([
        payrollIntelService.getDashboardV2({
          months,
          departmentId: deptFilter || null,
          branchId: branchFilter || null,
        }),
        supabase.from('departments').select('id, name').order('name'),
        supabase.from('branches').select('id, name').order('name'),
      ]);
      setDash(dRes);
      setRulesDraft(dRes.rules);
      setDepts(depRes.data || []);
      setBranches(brRes.data || []);
      if (dRes.runs.length >= 2) {
        setPeriodA((prev) => prev || dRes.runs[1].period);
        setPeriodB((prev) => prev || dRes.runs[0].period);
      } else if (dRes.runs.length === 1) {
        setPeriodB((prev) => prev || dRes.runs[0].period);
      }
    } catch (e: any) {
      setError(e?.message || 'Restricted or unavailable: Manager, Finance, HR, CEO, or Admin role required.');
    } finally {
      setLoading(false);
    }
  }, [months, deptFilter, branchFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // If manager lands on a restricted tab, redirect back to overview
  useEffect(() => {
    if (dash && !isFullAccess && (tab === 'payroll' || tab === 'forecasts' || tab === 'settings')) {
      setTab('overview');
    }
  }, [dash, isFullAccess, tab]);

  const handleScan = async () => {
    setScanning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await anomalyService.runScan();
      setNotice(
        `Scan complete (read-only): ${res.checks_evaluated} checks evaluated · ${res.open_anomalies} open · ${res.alerts_sent} new alert(s) · ${res.workflows_started} Core workflow(s) started.`
      );
      await loadAll();
    } catch (e: any) {
      setError(e?.message || 'Scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleCompare = async () => {
    if (!periodA || !periodB) return;
    setComparing(true);
    setError(null);
    try {
      const res = await payrollAnalysisService.comparePeriods(periodA, periodB);
      if (res.error) setError(res.error);
      setComparison(res);
    } catch (e: any) {
      setError(e?.message || 'Could not compare payroll periods.');
    } finally {
      setComparing(false);
    }
  };

  const openAnomalyDetail = async (a: IntelAnomaly) => {
    setSelectedAnomaly(a);
    setReviewStatus(a.status);
    setReviewAssignee(a.assigned_reviewer_id || '');
    setReviewComment(a.review_comment || '');
    setReviewAction(a.corrective_action || '');
    try {
      setReviewHistory(await anomalyService.getReviewHistory(a.id));
    } catch {
      setReviewHistory([]);
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAnomaly) return;
    setReviewSaving(true);
    setError(null);
    try {
      await anomalyService.reviewAnomalyV2({
        anomalyId: selectedAnomaly.id,
        status: reviewStatus,
        comment: reviewComment.trim() || undefined,
        assignedReviewerId: reviewAssignee || null,
        correctiveAction: reviewAction.trim() || undefined,
      });
      setNotice(`Anomaly updated to "${reviewStatus.replace('_', ' ')}" (audit logged).`);
      const hist = await anomalyService.getReviewHistory(selectedAnomaly.id);
      setReviewHistory(hist);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not save review decision.');
    } finally {
      setReviewSaving(false);
    }
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rulesDraft) return;
    setRulesSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await anomalyService.updateRules({
        salary_variance_pct: rulesDraft.salary_variance_pct,
        salary_drop_pct: rulesDraft.salary_drop_pct,
        mom_run_variance_pct: rulesDraft.mom_run_variance_pct,
        dept_payroll_spike_pct: rulesDraft.dept_payroll_spike_pct,
        ot_basic_pct: rulesDraft.ot_basic_pct,
        deduction_gross_pct: rulesDraft.deduction_gross_pct,
        lop_alert_days: rulesDraft.lop_alert_days,
        receipt_required_above: rulesDraft.receipt_required_above,
        single_claim_threshold: rulesDraft.single_claim_threshold,
        duplicate_lookback_days: rulesDraft.duplicate_lookback_days,
        submission_deadline_days: rulesDraft.submission_deadline_days,
        reimbursement_overdue_days: rulesDraft.reimbursement_overdue_days,
        notify_on_critical: rulesDraft.notify_on_critical,
        notify_on_high: rulesDraft.notify_on_high,
        start_workflow_on_critical: rulesDraft.start_workflow_on_critical,
      });
      setRulesDraft(updated);
      setNotice('Detection rules saved and audit-logged.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to save detection thresholds.');
    } finally {
      setRulesSaving(false);
    }
  };

  const handleSaveForecast = async () => {
    if (!dash) return;
    setFcSaving(true);
    setError(null);
    try {
      await forecastingService.saveSnapshot({
        targetPeriod: fcPeriod,
        forecastPayroll: Number(dash.forecast.next_month_payroll_est || 0),
        forecastExpense: Number(dash.forecast.next_month_expense_est || 0),
        confidence: dash.forecast.confidence,
        methodology: dash.forecast.methodology,
      });
      setNotice(`Forecast snapshot saved for ${fcPeriod} (estimate only).`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not save forecast snapshot.');
    } finally {
      setFcSaving(false);
    }
  };

  const monthlySeries = useMemo(() => (dash ? costAnalyticsService.buildMonthlySeries(dash) : []), [dash]);
  const combinedCost = useMemo(() => (dash ? costAnalyticsService.computeCombinedSpend(dash) : null), [dash]);
  const compSummary = useMemo(() => (dash ? payrollAnalysisService.summarizeComponents(dash.components) : null), [dash]);
  const ageingBuckets = useMemo(
    () => (dash ? expenseAnalysisService.orderedAgeingBuckets(dash.reimbursement_ageing) : []),
    [dash]
  );
  const reimbSummary = useMemo(
    () => (dash ? expenseAnalysisService.summarizeReimbursements(dash.reimbursement_details, dash.rules.reimbursement_overdue_days) : null),
    [dash]
  );
  const latestDelta = useMemo(() => (dash ? payrollAnalysisService.latestRunDelta(dash.runs) : null), [dash]);
  const forecastComparisons = useMemo(() => (dash ? forecastingService.compareActualVsForecast(dash) : []), [dash]);
  const sufficientForecast = useMemo(() => (dash ? forecastingService.isDataSufficient(dash) : false), [dash]);

  const sevCounts = useMemo(() => {
    const out = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const a of dash?.anomalies || []) {
      if (a.status === 'open' || a.status === 'reviewed' || a.status === 'confirmed_issue') {
        out[a.severity] = (out[a.severity] || 0) + 1;
      }
    }
    return out;
  }, [dash]);

  const filteredAnomalies = useMemo(() => {
    const q = fSearch.trim().toLowerCase();
    const rank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    return (dash?.anomalies || [])
      .filter((a) => (!fDomain || a.domain === fDomain) && (!fSeverity || a.severity === fSeverity) && (!fStatus || a.status === fStatus))
      .filter(
        (a) =>
          !q ||
          `${a.category} ${a.detected_value} ${a.reference_value || ''} ${a.reason} ${a.employee_name || ''} ${a.department_name || ''} ${a.period || ''}`
            .toLowerCase()
            .includes(q)
      )
      .sort((a, b) =>
        fSort === 'severity'
          ? (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9)
          : (b.detected_at || '').localeCompare(a.detected_at || '')
      );
  }, [dash, fDomain, fSeverity, fStatus, fSearch, fSort]);

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode; show: boolean }> = [
    { key: 'overview', label: 'Overview', icon: <BarChart3 size={13} />, show: true },
    { key: 'payroll', label: 'Payroll Intelligence', icon: <GitCompare size={13} />, show: Boolean(isFullAccess) },
    { key: 'expenses', label: 'Expense Intelligence', icon: <Receipt size={13} />, show: true },
    { key: 'anomalies', label: `Anomalies & Alerts (${dash?.anomalies.length || 0})`, icon: <AlertTriangle size={13} />, show: true },
    { key: 'cost', label: 'Cost Analysis', icon: <PieChart size={13} />, show: true },
    { key: 'forecasts', label: 'Forecasts', icon: <TrendingUp size={13} />, show: Boolean(isFullAccess) },
    { key: 'reports', label: 'Reports', icon: <FileSpreadsheet size={13} />, show: true },
    { key: 'settings', label: 'Settings', icon: <Settings2 size={13} />, show: Boolean(isFullAccess) },
  ];

  const reportErrorGuard = (fn: () => void) => {
    try {
      setError(null);
      fn();
      setNotice('Report CSV exported.');
    } catch (e: any) {
      setError(e?.message || 'Report export failed.');
    }
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow"><ShieldAlert size={11} /> Payroll &amp; Expense Intelligence</span>
              <span className="badge">Read-only layer · Never alters Core payroll</span>
              {dash && (
                <span className={`badge ${isFullAccess ? 'badge-outline' : 'badge-yellow'}`}>
                  {isFullAccess ? 'Organisation scope' : 'Department scope · Salaries hidden'}
                </span>
              )}
            </div>
            <h1 className="hero-title">Payroll &amp; Expense <em>Intel</em></h1>
            <p className="hero-subtitle">
              Deterministic validation, duplicate &amp; policy checks, reimbursement ageing, expenditure trends, and explainable forecasts over Atlas Core records.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {isFullAccess && (
              <button type="button" className="btn btn-primary btn-sm" disabled={scanning} onClick={() => void handleScan()}>
                {scanning ? <Loader2 size={13} className="animate-spin" /> : <ScanSearch size={13} />} Run Validation Scan
              </button>
            )}
            <button type="button" className="btn btn-outline btn-sm" disabled={loading} onClick={() => void loadAll()}>
              <RefreshCw size={13} className={loading ? 'animate-spin' : undefined} /> Refresh
            </button>
          </div>
        </div>
      </section>

      <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 96 }}>
        {/* Role-scoped 8-section navigation */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="Payroll and Expense Intelligence sections">
          {navItems.filter((n) => n.show).map((n) => (
            <button
              key={n.key}
              type="button"
              role="tab"
              aria-selected={tab === n.key}
              className={`btn btn-sm ${tab === n.key ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setTab(n.key)}
            >
              {n.icon} {n.label}
            </button>
          ))}
        </div>

        {/* Global Filters */}
        <div className="atlas-card" style={{ padding: '8px 12px', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: 600 }}>Filters:</span>
          <select className="atlas-input" style={{ width: 'auto', fontSize: '0.78rem' }} value={months} onChange={(e) => setMonths(Number(e.target.value))}>
            <option value={3}>Last 3 cycles</option>
            <option value={6}>Last 6 cycles</option>
            <option value={12}>Last 12 cycles</option>
          </select>
          {isFullAccess && (
            <select className="atlas-input" style={{ width: 'auto', fontSize: '0.78rem' }} value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
              <option value="">All departments</option>
              {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          )}
          <select className="atlas-input" style={{ width: 'auto', fontSize: '0.78rem' }} value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)}>
            <option value="">All branches</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          {dash && !dash.atlas_flow_enabled && isFullAccess && (
            <span style={{ marginLeft: 'auto', fontSize: '0.71rem', color: 'var(--text-muted)' }}>
              Workflow engine: Atlas Core built-in approvals (Atlas Flow removed in 041)
            </span>
          )}
        </div>

        {(notice || error) && (
          <div role="status" className={`list-row ${error ? 'tone-danger' : ''}`}>
            <span className={`tone-icon ${error ? 'danger' : 'teal'}`}>{error ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}</span>
            <span className="list-row-main" style={{ fontSize: '0.8rem', whiteSpace: 'normal' }}>{error || notice}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNotice(null); setError(null); }}><X size={12} /></button>
          </div>
        )}

        {loading ? (
          <div className="skeleton" style={{ height: 280, borderRadius: 'var(--radius-xl)' }} />
        ) : !dash ? null : tab === 'overview' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 10 }}>
              {isFullAccess && [
                ['Latest Payroll', latestDelta ? inr(latestDelta.latest.gross_total) : dash.runs[0] ? inr(dash.runs[0].gross_total) : '₹0', latestDelta ? `${latestDelta.pct >= 0 ? '+' : ''}${latestDelta.pct.toFixed(1)}% vs ${latestDelta.previous.period}` : dash.runs[0]?.period || 'No runs yet'],
                ['Payroll Headcount', dash.runs[0]?.employees_count ?? 0, 'Latest Core cycle'],
              ].map(([lbl, val, sub]) => (
                <div key={String(lbl)} className="atlas-card" style={{ padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{lbl}</div>
                  <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: 3 }}>{val}</div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', marginTop: 2 }}>{sub}</div>
                </div>
              ))}
              {[
                ['Expense Claims', dash.expenses.total_claims, `${inr(dash.expenses.submitted_amount)} submitted`],
                ['Approved Expenses', inr(dash.expenses.approved_amount), `${dash.expenses.rejected_count} rejected`],
                ['Pending Liability', inr(dash.expenses.approved_unpaid_amount), `${dash.expenses.overdue_reimbursements} overdue`],
                ['Confirmed Paid', inr(dash.expenses.paid_amount), 'UTR / paid_at verified'],
                ['Open Anomalies', dash.anomalies.filter((a) => a.status === 'open').length, `${sevCounts.critical} critical · ${sevCounts.high} high`],
                ['Resolved Flags', dash.anomalies.filter((a) => ['valid', 'false_positive', 'closed'].includes(a.status)).length, 'Audit logged'],
              ].map(([lbl, val, sub]) => (
                <div key={String(lbl)} className="atlas-card" style={{ padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{lbl}</div>
                  <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: 3 }}>{val}</div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', marginTop: 2 }}>{sub}</div>
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 12 }}>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 8 }}>Monthly Payroll vs Expense Trend</div>
                <PayrollExpenseTrendChart data={monthlySeries} showPayroll={Boolean(isFullAccess)} />
              </div>
              <div className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Alerts Summary (Active Unresolved)</div>
                <AnomalySeverityBars counts={sevCounts} />
                <div style={{ fontWeight: 650, fontSize: '0.8rem', marginTop: 4 }}>Monthly Anomaly Trend</div>
                <AnomalyTrendChart data={dash.anomaly_trend} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Department Payroll Spend</div>
                <HorizontalBarChart
                  items={dash.by_department.map((d) => ({ label: d.department, value: d.payroll_gross, meta: `(${d.employees})` }))}
                  emptyText="No payroll records for current scope."
                />
              </div>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Expense Categories</div>
                <HorizontalBarChart
                  color="#2DD4BF"
                  items={dash.expenses.by_category.map((c) => ({ label: c.category, value: c.total, meta: `(${c.count})` }))}
                  emptyText="No expense claims found."
                />
              </div>
              {isFullAccess && compSummary && (
                <div className="atlas-card card-body">
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Salary Component Distribution</div>
                  <SalaryComponentStackedBar items={compSummary.earnings} />
                </div>
              )}
            </div>
          </div>
        ) : tab === 'payroll' && isFullAccess ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="atlas-card card-body">
              <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 8 }}>Period-to-Period Payroll Comparison</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <label className="atlas-field">
                  <span className="atlas-label">Baseline Period (A)</span>
                  <select className="atlas-input" value={periodA} onChange={(e) => setPeriodA(e.target.value)}>
                    <option value="">Select period</option>
                    {dash.runs.map((r) => <option key={r.id} value={r.period}>{r.period}</option>)}
                  </select>
                </label>
                <label className="atlas-field">
                  <span className="atlas-label">Comparison Period (B)</span>
                  <select className="atlas-input" value={periodB} onChange={(e) => setPeriodB(e.target.value)}>
                    <option value="">Select period</option>
                    {dash.runs.map((r) => <option key={r.id} value={r.period}>{r.period}</option>)}
                  </select>
                </label>
                <button type="button" className="btn btn-primary btn-sm" disabled={comparing || !periodA || !periodB} onClick={() => void handleCompare()}>
                  {comparing ? <Loader2 size={13} className="animate-spin" /> : <GitCompare size={13} />} Compare Periods
                </button>
                {comparison?.period_a && (
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => reportErrorGuard(() => intelReportsService.exportMomComparison(comparison))}>
                    <Download size={13} /> Export Comparison CSV
                  </button>
                )}
              </div>

              {comparison?.deltas && comparison.period_a && comparison.period_b && (
                <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                    {[
                      ['Gross Delta', `${comparison.deltas.gross_diff >= 0 ? '+' : ''}${inr(comparison.deltas.gross_diff)}`, `${comparison.deltas.gross_pct}%`],
                      ['Net Delta', `${comparison.deltas.net_diff >= 0 ? '+' : ''}${inr(comparison.deltas.net_diff)}`, `${comparison.period_a.period} → ${comparison.period_b.period}`],
                      ['Tax Delta', `${comparison.deltas.tax_diff >= 0 ? '+' : ''}${inr(comparison.deltas.tax_diff)}`, 'TDS / statutory'],
                      ['Headcount Delta', `${comparison.deltas.headcount_diff >= 0 ? '+' : ''}${comparison.deltas.headcount_diff}`, `${comparison.period_a.headcount} → ${comparison.period_b.headcount}`],
                    ].map(([l, v, s]) => (
                      <div key={String(l)} className="atlas-card" style={{ padding: '10px 12px' }}>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{l}</div>
                        <div className="tabular-nums" style={{ fontSize: '1.05rem', fontWeight: 700 }}>{v}</div>
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>{s}</div>
                      </div>
                    ))}
                  </div>

                  <div style={{ fontWeight: 650, fontSize: '0.82rem' }}>Department Deltas</div>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.79rem' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' }}>
                          <th style={{ padding: 6 }}>Department</th><th style={{ textAlign: 'right' }}>{comparison.period_a.period}</th><th style={{ textAlign: 'right' }}>{comparison.period_b.period}</th><th style={{ textAlign: 'right' }}>Variance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(comparison.department_deltas || []).map((dd) => (
                          <tr key={dd.department} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                            <td style={{ padding: 6 }}>{dd.department}</td>
                            <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(dd.gross_a)}</td>
                            <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(dd.gross_b)}</td>
                            <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 650 }}>{dd.gross_diff >= 0 ? '+' : ''}{inr(dd.gross_diff)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div style={{ fontWeight: 650, fontSize: '0.82rem' }}>Employee-Level Movements &amp; Deltas (Restricted HR/CEO/Admin)</div>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' }}>
                          <th style={{ padding: 6 }}>Employee</th><th>Department</th><th>Movement</th><th style={{ textAlign: 'right' }}>Gross A</th><th style={{ textAlign: 'right' }}>Gross B</th><th style={{ textAlign: 'right' }}>Gross Δ</th><th style={{ textAlign: 'right' }}>OT Δ</th><th style={{ textAlign: 'right' }}>LOP Δ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(comparison.employee_deltas || []).map((ed, i) => (
                          <tr key={`${ed.employee_name}-${i}`} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                            <td style={{ padding: 6, fontWeight: 600 }}>{ed.employee_name}</td>
                            <td>{ed.department}</td>
                            <td><span className={`badge ${ed.movement === 'continuing' ? 'badge-outline' : 'badge-yellow'}`}>{ed.movement}</span></td>
                            <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(ed.gross_a)}</td>
                            <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(ed.gross_b)}</td>
                            <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 650 }}>{ed.gross_diff >= 0 ? '+' : ''}{inr(ed.gross_diff)}</td>
                            <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(ed.ot_diff)}</td>
                            <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(ed.lop_diff)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="atlas-card card-body">
              <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 8 }}>Atlas Core Payroll Runs &amp; Components</div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.79rem' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' }}>
                      <th style={{ padding: 6 }}>Period</th><th>Status</th><th style={{ textAlign: 'right' }}>HC</th><th style={{ textAlign: 'right' }}>Gross</th><th style={{ textAlign: 'right' }}>Tax</th><th style={{ textAlign: 'right' }}>LOP</th><th style={{ textAlign: 'right' }}>OT</th><th style={{ textAlign: 'right' }}>Reimb.</th><th style={{ textAlign: 'right' }}>Emp. Contrib</th><th style={{ textAlign: 'right' }}>Net</th>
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
                        <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(r.reimb_total)}</td>
                        <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(r.employer_contrib_total)}</td>
                        <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 700 }}>{inr(r.net_total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {compSummary && (
                <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                  <div className="atlas-card" style={{ padding: 12 }}>
                    <div style={{ fontWeight: 650, fontSize: '0.8rem', marginBottom: 6 }}>Deductions Breakdown</div>
                    {Object.entries(compSummary.deductions).map(([k, v]) => (
                      <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', padding: '2px 0' }}>
                        <span>{k.toUpperCase()}</span><strong className="tabular-nums">{inr(v)}</strong>
                      </div>
                    ))}
                  </div>
                  <div className="atlas-card" style={{ padding: 12 }}>
                    <div style={{ fontWeight: 650, fontSize: '0.8rem', marginBottom: 6 }}>Employer Statutory Contributions</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', padding: '2px 0' }}>
                      <span>Employer EPF</span><strong className="tabular-nums">{inr(compSummary.epfEmployer)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', padding: '2px 0' }}>
                      <span>Employer ESI</span><strong className="tabular-nums">{inr(compSummary.esiEmployer)}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', paddingTop: 6, marginTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
                      <span>Total Employer Contrib</span><strong className="tabular-nums">{inr(compSummary.employerContributions)}</strong>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : tab === 'expenses' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="atlas-card card-body">
              <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 10 }}>Reimbursement Ageing (Approved &amp; Unpaid Liabilities)</div>
              <ReimbursementAgeingChart buckets={ageingBuckets} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Department Expense Spend</div>
                <HorizontalBarChart
                  color="#2DD4BF"
                  items={dash.expense_by_department.map((d) => ({ label: d.department, value: d.total_amount, meta: `(${d.claims})` }))}
                  emptyText="No expense records for this scope."
                />
              </div>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Active Core Expense Policies</div>
                {dash.policy_rules.length === 0 ? (
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No Core expense categories configured yet.</div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.76rem' }}>
                      <thead>
                        <tr style={{ textAlign: 'left', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' }}>
                          <th style={{ padding: '6px 10px' }}>Category</th><th style={{ padding: '6px 10px', textAlign: 'right' }}>Monthly Cap</th><th style={{ padding: '6px 10px', textAlign: 'right' }}>Annual Cap</th><th style={{ padding: '6px 10px' }}>Receipt</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dash.policy_rules.map((p) => (
                          <tr key={p.code} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                            <td style={{ padding: '6px 10px', fontWeight: 600 }}>{p.name}</td>
                            <td className="tabular-nums" style={{ padding: '6px 10px', textAlign: 'right' }}>{p.monthly_cap ? inr(p.monthly_cap) : '—'}</td>
                            <td className="tabular-nums" style={{ padding: '6px 10px', textAlign: 'right' }}>{p.annual_cap ? inr(p.annual_cap) : '—'}</td>
                            <td style={{ padding: '6px 10px' }}>{p.requires_receipt ? <span className="badge badge-yellow">Required</span> : <span className="badge badge-outline">Optional</span>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="atlas-card card-body">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
                <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                  Reimbursement &amp; Receipt Tracker ({dash.reimbursement_details.length})
                </div>
                {reimbSummary && (
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    {reimbSummary.overdue.length} overdue (&gt;{dash.rules.reimbursement_overdue_days}d) · {reimbSummary.missingReceipt.length} missing receipt
                  </span>
                )}
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.77rem' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' }}>
                      <th style={{ padding: '6px 10px' }}>Claim</th><th style={{ padding: '6px 10px' }}>Category</th><th style={{ padding: '6px 10px' }}>Department</th>{isFullAccess && <th style={{ padding: '6px 10px' }}>Employee</th>}<th style={{ padding: '6px 10px', textAlign: 'right' }}>Amount</th><th style={{ padding: '6px 10px' }}>Status</th><th style={{ padding: '6px 10px' }}>Payment Truth</th><th style={{ padding: '6px 10px' }}>Age</th><th style={{ padding: '6px 10px' }}>Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dash.reimbursement_details.map((rd) => {
                      const paidConfirmed = expenseAnalysisService.isConfirmedPaid(rd);
                      return (
                        <tr key={rd.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td style={{ padding: '6px 10px', fontWeight: 600 }}>{rd.title}</td>
                          <td style={{ padding: '6px 10px' }}>{rd.category}</td>
                          <td style={{ padding: '6px 10px' }}>{rd.department_name}</td>
                          {isFullAccess && <td style={{ padding: '6px 10px' }}>{rd.employee_name || '—'}</td>}
                          <td className="tabular-nums" style={{ padding: '6px 10px', textAlign: 'right' }}>{inr(rd.amount)}</td>
                          <td style={{ padding: '6px 10px' }}><span className={`badge ${rd.status === 'approved' ? 'badge-success' : rd.status === 'rejected' ? 'badge-danger' : 'badge-yellow'}`}>{rd.status}</span></td>
                          <td style={{ padding: '6px 10px' }}>
                            {paidConfirmed ? (
                              <span className="badge badge-success"><ShieldCheck size={10} /> Paid {rd.utr_reference ? `(${rd.utr_reference})` : ''}</span>
                            ) : (
                              <span className="badge badge-outline">{rd.reimbursement_status.replace(/_/g, ' ')}</span>
                            )}
                          </td>
                          <td className="tabular-nums" style={{ padding: '6px 10px' }}>{rd.age_days}d</td>
                          <td style={{ padding: '6px 10px' }}>{rd.receipt_file_id || rd.receipt_ref ? <span className="badge badge-outline">Attached</span> : <span className="badge badge-yellow">Missing</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : tab === 'anomalies' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="atlas-card" style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                className="atlas-input"
                style={{ minWidth: 200, flex: 1 }}
                placeholder="Search category, reason, employee, period..."
                value={fSearch}
                onChange={(e) => setFSearch(e.target.value)}
              />
              {isFullAccess && (
                <select className="atlas-input" style={{ width: 'auto' }} value={fDomain} onChange={(e) => setFDomain(e.target.value)}>
                  <option value="">All domains</option><option value="payroll">Payroll</option><option value="expense">Expense</option>
                </select>
              )}
              <select className="atlas-input" style={{ width: 'auto' }} value={fSeverity} onChange={(e) => setFSeverity(e.target.value)}>
                <option value="">All severities</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
              </select>
              <select className="atlas-input" style={{ width: 'auto' }} value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
                <option value="">All statuses</option>
                <option value="open">Open</option>
                <option value="reviewed">Reviewed</option>
                <option value="valid">Valid</option>
                <option value="confirmed_issue">Confirmed issue</option>
                <option value="false_positive">False positive</option>
                <option value="closed">Closed</option>
              </select>
              <select className="atlas-input" style={{ width: 'auto' }} value={fSort} onChange={(e) => setFSort(e.target.value as 'newest' | 'severity')}>
                <option value="newest">Newest first</option>
                <option value="severity">Highest severity</option>
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: selectedAnomaly ? '1.35fr 1fr' : '1fr', gap: 12, alignItems: 'start' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {filteredAnomalies.length === 0 ? (
                  <div className="atlas-card card-body" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No anomalies match these filters. {isFullAccess ? 'Click "Run Validation Scan" to analyze Core payroll & expense records.' : ''}
                  </div>
                ) : filteredAnomalies.map((a) => (
                  <div
                    key={a.id}
                    className="atlas-card"
                    style={{
                      padding: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      borderColor: selectedAnomaly?.id === a.id ? 'var(--kesar-500)' : undefined,
                      cursor: 'pointer',
                    }}
                    onClick={() => void openAnomalyDetail(a)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span className={`badge ${SEV_BADGE[a.severity] || 'badge-outline'}`}>{a.severity}</span>
                        <span className="badge badge-outline">{a.domain}</span>
                        <strong>{a.category.replace(/_/g, ' ')}</strong>
                        {a.employee_name && <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>· {a.employee_name}</span>}
                        {a.department_name && <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>· {a.department_name}</span>}
                        {a.period && <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>({a.period})</span>}
                      </div>
                      <span className={`badge ${STATUS_BADGE[a.status] || 'badge-outline'}`}>{a.status.replace('_', ' ')}</span>
                    </div>
                    <div style={{ fontSize: '0.8rem' }}>
                      <strong>Detected:</strong> {a.detected_value}{' '}
                      <span style={{ color: 'var(--text-muted)' }}>vs {a.reference_value || 'baseline'}</span>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{a.reason}</div>
                    <div style={{ display: 'flex', gap: 8, fontSize: '0.71rem', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                      {a.rule_key && <span>Rule: <code>{a.rule_key}</code></span>}
                      {a.assigned_reviewer_name && <span>Assignee: {a.assigned_reviewer_name}</span>}
                      {a.alert_sent_at && <span>Alert notified</span>}
                      {a.workflow_instance_id && <span>Core workflow linked</span>}
                    </div>
                  </div>
                ))}
              </div>

              {selectedAnomaly && (
                <div className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10, position: 'sticky', top: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.9rem' }}>Review &amp; Audit Panel</strong>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedAnomaly(null)}><X size={13} /></button>
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    <strong>Note:</strong> Reviewing flags never modifies Core payroll or expense records. Apply actual corrections through Core HR/Payroll workflows.
                  </div>
                  <form onSubmit={(e) => void submitReview(e)} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <label className="atlas-field">
                      <span className="atlas-label">Decision Status</span>
                      <select className="atlas-input" value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value as AnomalyStatus)}>
                        <option value="open">Open</option>
                        <option value="reviewed">Under review</option>
                        <option value="valid">Valid / expected</option>
                        <option value="confirmed_issue">Confirmed issue</option>
                        <option value="false_positive">False positive</option>
                        <option value="closed">Closed</option>
                      </select>
                    </label>
                    {isFullAccess && (
                      <label className="atlas-field">
                        <span className="atlas-label">Assign Reviewer</span>
                        <select className="atlas-input" value={reviewAssignee} onChange={(e) => setReviewAssignee(e.target.value)}>
                          <option value="">Unassigned</option>
                          {dash.reviewers.map((rv) => (
                            <option key={rv.id} value={rv.id}>{rv.name} ({rv.role})</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="atlas-field">
                      <span className="atlas-label">Review / Resolution Notes</span>
                      <textarea className="atlas-input" rows={3} value={reviewComment} onChange={(e) => setReviewComment(e.target.value)} placeholder="Explain verification findings..." />
                    </label>
                    <label className="atlas-field">
                      <span className="atlas-label">Corrective Action Taken</span>
                      <textarea className="atlas-input" rows={2} value={reviewAction} onChange={(e) => setReviewAction(e.target.value)} placeholder="Reference Core payroll/expense ticket if any..." />
                    </label>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={reviewSaving}>
                      {reviewSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save Decision (Audit Logged)
                    </button>
                  </form>

                  <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 650, fontSize: '0.8rem', marginBottom: 6 }}>
                      <History size={13} /> Immutable Review History ({reviewHistory.length})
                    </div>
                    {reviewHistory.length === 0 ? (
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>No review transitions logged yet.</div>
                    ) : reviewHistory.map((rh) => (
                      <div key={rh.id} style={{ fontSize: '0.74rem', padding: '5px 0', borderBottom: '1px solid var(--border-subtle)' }}>
                        <div><strong>{rh.previous_status}</strong> → <strong>{rh.new_status}</strong> <span style={{ color: 'var(--text-muted)' }}>({String(rh.created_at).slice(0, 16).replace('T', ' ')})</span></div>
                        {rh.comment && <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{rh.comment}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : tab === 'cost' && combinedCost ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {combinedCost.hasPotentialOverlap && (
              <div className="list-row" role="note">
                <span className="tone-icon teal"><AlertTriangle size={14} /></span>
                <span className="list-row-main" style={{ fontSize: '0.79rem', whiteSpace: 'normal' }}>
                  <strong>Anti-double-count protection active:</strong> Core payroll runs include {inr(combinedCost.reimbursementsInPayroll)} in reimbursed expenses. Combined employee cost subtracts payroll reimbursements from approved expense claims to avoid double-counting.
                </span>
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
              {[
                ...(isFullAccess ? [
                  ['Payroll Gross Total', inr(combinedCost.payrollGrossTotal)],
                  ['Employer Contributions', inr(combinedCost.employerContribTotal)],
                  ['Reimb. Inside Payroll', inr(combinedCost.reimbursementsInPayroll)],
                ] : []),
                ['Approved Expenses', inr(combinedCost.expenseApproved)],
                ['Net Combined Cost', inr(combinedCost.netCombinedSpend)],
                ['Cost per Employee', inr(combinedCost.costPerEmployee)],
              ].map(([l, v]) => (
                <div key={String(l)} className="atlas-card" style={{ padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{l}</div>
                  <div className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: 3 }}>{v}</div>
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Department Cost Breakdown</div>
                <HorizontalBarChart items={dash.by_department.map((d) => ({ label: d.department, value: d.payroll_gross + d.employer_contrib, meta: `(${d.employees} emp)` }))} />
              </div>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Branch Payroll Spend</div>
                <HorizontalBarChart color="#60A5FA" items={dash.by_branch.map((b) => ({ label: b.branch, value: b.payroll_gross }))} />
              </div>
            </div>

            {canEditRules && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await costAnalyticsService.upsertBudget({
                      period: bPeriod,
                      departmentId: bDept || null,
                      branchId: bBranch || null,
                      payrollBudget: bPay,
                      expenseBudget: bExp,
                    });
                    setNotice('Monthly budget saved.');
                    await loadAll();
                  } catch (err: any) {
                    setError(err?.message || 'Could not save budget.');
                  }
                }}
                className="atlas-card card-body"
                style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}
              >
                <label className="atlas-field"><span className="atlas-label">Period</span><input className="atlas-input" type="month" value={bPeriod} onChange={(e) => setBPeriod(e.target.value)} /></label>
                <label className="atlas-field"><span className="atlas-label">Department</span><select className="atlas-input" value={bDept} onChange={(e) => setBDept(e.target.value)}><option value="">Organisation-wide</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
                <label className="atlas-field"><span className="atlas-label">Branch</span><select className="atlas-input" value={bBranch} onChange={(e) => setBBranch(e.target.value)}><option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
                <label className="atlas-field"><span className="atlas-label">Payroll Budget (₹)</span><input className="atlas-input" type="number" value={bPay} onChange={(e) => setBPay(Number(e.target.value))} /></label>
                <label className="atlas-field"><span className="atlas-label">Expense Budget (₹)</span><input className="atlas-input" type="number" value={bExp} onChange={(e) => setBExp(Number(e.target.value))} /></label>
                <button type="submit" className="btn btn-primary btn-sm"><Plus size={13} /> Save Budget</button>
              </form>
            )}

            <div className="atlas-card card-body">
              <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Budget vs Actual Targets</div>
              {dash.budgets.length === 0 ? (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No monthly budgets configured yet.</div>
              ) : dash.budgets.map((b) => (
                <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border-subtle)', fontSize: '0.8rem', flexWrap: 'wrap', gap: 6 }}>
                  <span><strong>{b.period}</strong> · {b.department || 'All departments'} · {b.branch || 'All branches'}</span>
                  <span className="tabular-nums">Payroll: {inr(b.payroll_budget)} · Expense: {inr(b.expense_budget)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : tab === 'forecasts' && isFullAccess ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.94rem' }}>Explainable Expenditure Forecast</strong>
                <span className={`badge ${sufficientForecast ? 'badge-yellow' : 'badge-danger'}`}>ESTIMATE · {dash.forecast.confidence}</span>
              </div>
              {!sufficientForecast && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Historical data is insufficient (&lt;2 payroll runs or expense months). Estimates shown below carry low confidence and must not be treated as committed financial budgets.
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                <div className="atlas-card" style={{ padding: 12 }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Next-Month Payroll Estimate</div>
                  <div className="tabular-nums" style={{ fontSize: '1.2rem', fontWeight: 700 }}>{inr(dash.forecast.next_month_payroll_est)}</div>
                </div>
                <div className="atlas-card" style={{ padding: 12 }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Next-Month Expense Estimate</div>
                  <div className="tabular-nums" style={{ fontSize: '1.2rem', fontWeight: 700 }}>{inr(dash.forecast.next_month_expense_est)}</div>
                </div>
                <div className="atlas-card" style={{ padding: 12 }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Next-Quarter Total Estimate</div>
                  <div className="tabular-nums" style={{ fontSize: '1.2rem', fontWeight: 700 }}>{inr(dash.forecast.next_quarter_total_est)}</div>
                </div>
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                <strong>Methodology:</strong> {dash.forecast.methodology} (Payroll runs available: {dash.forecast.payroll_periods_available}; Expense months available: {dash.forecast.expense_months_available}.)
              </div>
              {canEditRules && (
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 4 }}>
                  <label className="atlas-field">
                    <span className="atlas-label">Target Month</span>
                    <input className="atlas-input" type="month" value={fcPeriod} onChange={(e) => setFcPeriod(e.target.value)} />
                  </label>
                  <button type="button" className="btn btn-primary btn-sm" disabled={fcSaving} onClick={() => void handleSaveForecast()}>
                    {fcSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save Forecast Snapshot
                  </button>
                </div>
              )}
            </div>

            <div className="atlas-card card-body">
              <div style={{ fontWeight: 700, fontSize: '0.9rem', marginBottom: 8 }}>Actual vs Forecast Variance History</div>
              {forecastComparisons.length === 0 ? (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No forecast snapshots saved yet. Save one above to compare against actuals once the cycle closes.</div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.79rem' }}>
                    <thead>
                      <tr style={{ textAlign: 'left', color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)' }}>
                        <th style={{ padding: 6 }}>Target Period</th><th style={{ textAlign: 'right' }}>Forecast Total</th><th style={{ textAlign: 'right' }}>Actual Total</th><th style={{ textAlign: 'right' }}>Variance</th><th>Confidence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {forecastComparisons.map((fc) => (
                        <tr key={fc.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td style={{ padding: 6, fontWeight: 600 }}>{fc.target_period}</td>
                          <td className="tabular-nums" style={{ textAlign: 'right' }}>{inr(fc.totalForecast)}</td>
                          <td className="tabular-nums" style={{ textAlign: 'right' }}>{fc.totalActual !== null ? inr(fc.totalActual) : 'Pending'}</td>
                          <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 650 }}>{fc.variance !== null ? `${fc.variance >= 0 ? '+' : ''}${inr(fc.variance)}` : '—'}</td>
                          <td><span className="badge badge-outline">{fc.confidence}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : tab === 'reports' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
            {[
              { title: 'Payroll Validation Report', desc: 'All payroll anomaly flags with rule keys, detected values, baselines & corrective actions.', disabled: !isFullAccess, action: () => intelReportsService.exportValidationSummary(dash) },
              { title: 'Month-on-Month Comparison', desc: 'Employee-level & period deltas from the active Payroll Intelligence comparison.', disabled: !isFullAccess || !comparison?.period_a, action: () => intelReportsService.exportMomComparison(comparison) },
              { title: 'Department Payroll Report', desc: 'Gross, net, headcount & employer contribution aggregates by department.', disabled: false, action: () => intelReportsService.exportDepartmentPayroll(dash) },
              { title: 'Salary Component Analysis', desc: 'Basic, HRA, allowances, bonus, arrears, overtime, statutory & other deductions.', disabled: !isFullAccess, action: () => intelReportsService.exportSalaryComponents(dash) },
              { title: 'Deductions & Overtime Report', desc: 'Cycle-by-cycle tax, LOP, overtime, reimbursements & employer contributions.', disabled: !isFullAccess, action: () => intelReportsService.exportDeductionsAndOvertime(dash) },
              { title: 'Anomalies & Alerts Export', desc: 'Complete anomaly queue with statuses, assignees, reasons & review comments.', disabled: false, action: () => intelReportsService.exportAnomalies(dash) },
              { title: 'Reimbursement Ageing Export', desc: 'Claim status, payment truth (UTR / paid_at), receipt metadata & ageing days.', disabled: false, action: () => intelReportsService.exportReimbursements(dash) },
            ].map((rp) => (
              <div key={rp.title} className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{rp.title}</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', flex: 1 }}>{rp.desc}</div>
                <button type="button" className="btn btn-outline btn-sm" disabled={rp.disabled} onClick={() => reportErrorGuard(rp.action)}>
                  <Download size={13} /> Export CSV
                </button>
              </div>
            ))}
          </div>
        ) : tab === 'settings' && isFullAccess && rulesDraft ? (
          <form onSubmit={(e) => void handleSaveRules(e)} className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>Configurable Anomaly Rules &amp; Alert Thresholds</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Stored per organisation in PostgreSQL (`intel_rules_config`). Zero hardcoded thresholds.</div>
              </div>
              {canEditRules && (
                <button type="submit" className="btn btn-primary btn-sm" disabled={rulesSaving}>
                  {rulesSaving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save Thresholds
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
              {([
                ['salary_variance_pct', 'Salary Increase Alert (%)'],
                ['salary_drop_pct', 'Salary Drop Alert (%)'],
                ['mom_run_variance_pct', 'MoM Total Payroll Shift (%)'],
                ['dept_payroll_spike_pct', 'Dept Payroll Spike (%)'],
                ['ot_basic_pct', 'Overtime vs Basic Limit (%)'],
                ['deduction_gross_pct', 'Total Deductions vs Gross (%)'],
                ['lop_alert_days', 'LOP Alert Threshold (days)'],
                ['receipt_required_above', 'Receipt Required Above (₹)'],
                ['single_claim_threshold', 'Single Claim Review Above (₹)'],
                ['duplicate_lookback_days', 'Near-Duplicate Window (days)'],
                ['submission_deadline_days', 'Submission Deadline (days)'],
                ['reimbursement_overdue_days', 'Reimbursement Overdue (days)'],
              ] as Array<[keyof IntelRulesConfig, string]>).map(([field, label]) => (
                <label key={field} className="atlas-field">
                  <span className="atlas-label">{label}</span>
                  <input
                    className="atlas-input"
                    type="number"
                    step="0.5"
                    disabled={!canEditRules}
                    value={Number(rulesDraft[field] ?? 0)}
                    onChange={(e) => setRulesDraft((prev) => (prev ? { ...prev, [field]: Number(e.target.value) } : prev))}
                  />
                </label>
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
                <input type="checkbox" disabled={!canEditRules} checked={rulesDraft.notify_on_critical} onChange={(e) => setRulesDraft((p) => (p ? { ...p, notify_on_critical: e.target.checked } : p))} />
                Send Atlas notifications on new unresolved <strong>Critical</strong> anomalies (anti-duplicate guard active)
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
                <input type="checkbox" disabled={!canEditRules} checked={rulesDraft.notify_on_high} onChange={(e) => setRulesDraft((p) => (p ? { ...p, notify_on_high: e.target.checked } : p))} />
                Send Atlas notifications on new unresolved <strong>High</strong> anomalies (anti-duplicate guard active)
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
                <input type="checkbox" disabled={!canEditRules} checked={rulesDraft.start_workflow_on_critical} onChange={(e) => setRulesDraft((p) => (p ? { ...p, start_workflow_on_critical: e.target.checked } : p))} />
                Auto-start existing Atlas Core approval workflow instance when a <strong>Critical</strong> anomaly is detected (requires active workflow definition)
              </label>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
};
