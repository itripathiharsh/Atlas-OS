import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  anomalyService,
  costAnalyticsService,
  expenseAnalysisService,
  forecastingService,
  intelReportsService,
  payrollAnalysisService,
  payrollIntelService,
  type PayrollExpenseIntelV2Dashboard,
} from '../../src/services/payrollIntelService';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

const sampleDash: PayrollExpenseIntelV2Dashboard = {
  access_scope: 'organisation',
  rules: {
    organisation_id: 'org-1',
    salary_variance_pct: 10,
    salary_drop_pct: 10,
    mom_run_variance_pct: 10,
    dept_payroll_spike_pct: 15,
    ot_basic_pct: 25,
    deduction_gross_pct: 50,
    lop_alert_days: 1,
    receipt_required_above: 500,
    single_claim_threshold: 10000,
    duplicate_lookback_days: 30,
    submission_deadline_days: 45,
    reimbursement_overdue_days: 15,
    notify_on_critical: true,
    notify_on_high: true,
    start_workflow_on_critical: false,
  },
  runs: [
    { id: 'r2', period: 'Nov 2026', pay_date: '2026-11-30', status: 'disbursed', employees_count: 2, gross_total: 220000, tax_total: 20000, net_total: 190000, basic_total: 110000, hra_total: 44000, allowances_total: 60000, ot_total: 6000, lop_total: 0, reimb_total: 4000, employer_contrib_total: 13200 },
    { id: 'r1', period: 'Oct 2026', pay_date: '2026-10-31', status: 'disbursed', employees_count: 2, gross_total: 200000, tax_total: 18000, net_total: 175000, basic_total: 100000, hra_total: 40000, allowances_total: 60000, ot_total: 0, lop_total: 0, reimb_total: 0, employer_contrib_total: 12000 },
  ],
  components: { basic: 210000, hra: 84000, allowances: 120000, overtime_pay: 6000, reimbursements_in_payroll: 4000, epf_employer: 25200 },
  reimbursement_ageing: [{ bucket: '30+ days', claims: 1, amount: 5000 }],
  reimbursement_details: [
    { id: 'c1', title: 'Paid Claim', category: 'travel', amount: 3000, status: 'approved', reimbursement_status: 'paid', submitted_at: '2026-10-01', expense_date: '2026-10-01', paid_at: '2026-10-10', utr_reference: 'UTR123', receipt_ref: 'inv-1', receipt_file_id: null, employee_name: 'A', department_name: 'Eng', age_days: 50 },
    { id: 'c2', title: 'Claimed Paid No Proof', category: 'travel', amount: 2000, status: 'approved', reimbursement_status: 'paid', submitted_at: '2026-11-01', expense_date: '2026-11-01', paid_at: null, utr_reference: null, receipt_ref: null, receipt_file_id: null, employee_name: 'A', department_name: 'Eng', age_days: 20 },
  ],
  policy_rules: [],
  anomaly_trend: [],
  reviewers: [],
  by_department: [{ department: 'Eng', payroll_gross: 420000, payroll_net: 365000, employer_contrib: 25200, employees: 2 }],
  by_branch: [{ branch: 'Bengaluru', payroll_gross: 420000 }],
  expense_by_department: [{ department: 'Eng', claims: 2, total_amount: 5000 }],
  expense_monthly: [{ ym: '2026-10', claims: 1, total: 3000 }, { ym: '2026-11', claims: 1, total: 2000 }],
  expenses: { total_claims: 2, submitted_amount: 5000, approved_amount: 5000, pending_count: 0, pending_amount: 0, approved_unpaid_amount: 2000, paid_amount: 3000, rejected_count: 0, overdue_reimbursements: 1, by_category: [] },
  budgets: [],
  anomalies: [],
  forecast_snapshots: [{ id: 'f1', target_period: '2026-11', forecast_payroll: 210000, forecast_expense: 2500, confidence: 'Low', methodology: 'Mean', created_by: null, created_at: '2026-10-31' }],
  forecast: { is_estimate: true, payroll_periods_available: 2, expense_months_available: 2, next_month_payroll_est: 210000, next_month_expense_est: 2500, next_quarter_total_est: 637500, confidence: 'Low (2–3 payroll runs)', methodology: 'Rolling mean' },
  atlas_flow_enabled: false,
};

describe('Payroll & Expense Intelligence v2 — scoped services, UI & Echo parity', () => {
  it('exports all 7 clearly scoped services via barrel', () => {
    expect(payrollAnalysisService.comparePeriods).toBeTypeOf('function');
    expect(expenseAnalysisService.orderedAgeingBuckets).toBeTypeOf('function');
    expect(anomalyService.runScan).toBeTypeOf('function');
    expect(anomalyService.reviewAnomalyV2).toBeTypeOf('function');
    expect(costAnalyticsService.computeCombinedSpend).toBeTypeOf('function');
    expect(forecastingService.isDataSufficient).toBeTypeOf('function');
    expect(intelReportsService.exportAnomalies).toBeTypeOf('function');
    expect(payrollIntelService.getDashboardV2).toBeTypeOf('function');
  });

  it('prevents reimbursement double-counting and enforces truthful paid verification', () => {
    const cost = costAnalyticsService.computeCombinedSpend(sampleDash);
    expect(cost.hasPotentialOverlap).toBe(true);
    // 420000 gross + 25200 employer + max(0, 5000 - 4000) = 446200 (not 450200!)
    expect(cost.netCombinedSpend).toBe(446200);

    expect(expenseAnalysisService.isConfirmedPaid(sampleDash.reimbursement_details[0])).toBe(true);
    expect(expenseAnalysisService.isConfirmedPaid(sampleDash.reimbursement_details[1])).toBe(false);

    const ageing = expenseAnalysisService.orderedAgeingBuckets(sampleDash.reimbursement_ageing);
    expect(ageing.map((b) => b.bucket)).toEqual(['0–7 days', '8–15 days', '16–30 days', '30+ days']);
    expect(ageing[3].amount).toBe(5000);
  });

  it('computes payroll run deltas, forecast sufficiency & actual-vs-forecast variance', () => {
    const delta = payrollAnalysisService.latestRunDelta(sampleDash.runs);
    expect(delta?.grossDiff).toBe(20000);
    expect(delta?.pct).toBeCloseTo(10, 1);

    expect(forecastingService.isDataSufficient(sampleDash)).toBe(true);
    expect(
      forecastingService.isDataSufficient({
        ...sampleDash,
        forecast: { ...sampleDash.forecast, payroll_periods_available: 1, expense_months_available: 1 },
      })
    ).toBe(false);

    const cmp = forecastingService.compareActualVsForecast(sampleDash);
    expect(cmp[0].totalActual).toBe(222000);
    expect(cmp[0].variance).toBe(9500);
  });

  it('includes all 8 role-scoped navigation sections and zero payment/checkout logic', () => {
    const screen = read('src/screens/PayrollExpenseIntelScreen.tsx');
    for (const label of [
      'Overview',
      'Payroll Intelligence',
      'Expense Intelligence',
      'Anomalies & Alerts',
      'Cost Analysis',
      'Forecasts',
      'Reports',
      'Settings',
    ]) {
      expect(screen).toContain(label);
    }
    expect(screen).toContain('Anti-double-count protection active');
    expect(screen).not.toMatch(/stripe|razorpay|initiateDisbursement|executePayment/i);
  });

  it('maintains parity between local Echo server and Supabase Edge Function', () => {
    const local = read('scripts/local-supabase-server.mjs');
    const edge = read('supabase/functions/atlas-echo/index.ts');
    const widget = read('src/components/echo/EchoWidget.tsx');
    for (const tool of ['get_payroll_expense_intel', 'compare_payroll_periods_intel', 'get_reimbursement_ageing_intel']) {
      expect(local).toContain(tool);
      expect(edge).toContain(tool);
      expect(widget).toContain(tool);
    }
  });
});
