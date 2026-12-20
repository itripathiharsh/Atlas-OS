export type AnomalyStatus =
  | 'open'
  | 'reviewed'
  | 'valid'
  | 'confirmed_issue'
  | 'false_positive'
  | 'closed';

export type AnomalySeverity = 'low' | 'medium' | 'high' | 'critical';

export interface IntelRulesConfig {
  organisation_id: string;
  salary_variance_pct: number;
  salary_drop_pct: number;
  mom_run_variance_pct: number;
  dept_payroll_spike_pct: number;
  ot_basic_pct: number;
  deduction_gross_pct: number;
  lop_alert_days: number;
  receipt_required_above: number;
  single_claim_threshold: number;
  duplicate_lookback_days: number;
  submission_deadline_days: number;
  reimbursement_overdue_days: number;
  notify_on_critical: boolean;
  notify_on_high: boolean;
  start_workflow_on_critical: boolean;
  updated_by?: string | null;
  updated_at?: string;
}

export interface IntelPayrollRun {
  id: string;
  period: string;
  pay_date: string;
  status: string;
  employees_count: number;
  gross_total: number;
  tax_total: number;
  net_total: number;
  basic_total: number;
  hra_total: number;
  allowances_total: number;
  ot_total: number;
  lop_total: number;
  reimb_total: number;
  employer_contrib_total: number;
}

export interface IntelPayrollComponents {
  basic?: number;
  hra?: number;
  allowances?: number;
  bonus?: number;
  arrears?: number;
  overtime_pay?: number;
  reimbursements_in_payroll?: number;
  lop_deduction?: number;
  epf_employee?: number;
  esi_employee?: number;
  pt_deduction?: number;
  tds_deduction?: number;
  other_deductions?: number;
  epf_employer?: number;
  esi_employer?: number;
}

export interface IntelAnomaly {
  id: string;
  fingerprint?: string;
  rule_key?: string | null;
  domain: 'payroll' | 'expense';
  category: string;
  severity: AnomalySeverity;
  period: string | null;
  employee_id?: string | null;
  employee_name: string | null;
  department_id?: string | null;
  department_name: string | null;
  entity_type?: string;
  entity_id?: string | null;
  detected_value: string;
  reference_value: string | null;
  reason: string;
  status: AnomalyStatus;
  assigned_reviewer_id?: string | null;
  assigned_reviewer_name?: string | null;
  review_comment: string | null;
  resolution_notes?: string | null;
  corrective_action?: string | null;
  workflow_instance_id?: string | null;
  alert_sent_at?: string | null;
  closed_at?: string | null;
  detected_at: string;
}

export interface IntelAnomalyReview {
  id: string;
  anomaly_id: string;
  reviewer_id: string | null;
  previous_status: string;
  new_status: string;
  comment: string | null;
  created_at: string;
}

export interface IntelReimbursementDetail {
  id: string;
  title: string;
  category: string;
  amount: number;
  status: string;
  reimbursement_status: string;
  submitted_at: string;
  expense_date: string | null;
  paid_at: string | null;
  utr_reference: string | null;
  receipt_ref: string | null;
  receipt_file_id: string | null;
  employee_name: string | null;
  department_name: string;
  age_days: number;
}

export interface IntelPolicyRule {
  code: string;
  name: string;
  monthly_cap: number | null;
  annual_cap: number | null;
  requires_receipt: boolean;
  active: boolean;
}

export interface IntelForecastSnapshot {
  id: string;
  target_period: string;
  forecast_payroll: number;
  forecast_expense: number;
  confidence: string;
  methodology: string;
  created_by: string | null;
  created_at: string;
}

export interface IntelReviewer {
  id: string;
  name: string;
  role: string;
  department_id: string | null;
}

export interface PayrollExpenseIntelV2Dashboard {
  access_scope: 'organisation' | 'department';
  rules: IntelRulesConfig;
  runs: IntelPayrollRun[];
  components: IntelPayrollComponents;
  reimbursement_ageing: Array<{ bucket: string; claims: number; amount: number }>;
  reimbursement_details: IntelReimbursementDetail[];
  policy_rules: IntelPolicyRule[];
  anomaly_trend: Array<{ ym: string; critical: number; high: number; medium: number; low: number }>;
  reviewers: IntelReviewer[];
  by_department: Array<{
    department: string;
    payroll_gross: number;
    payroll_net: number;
    employer_contrib: number;
    employees: number;
  }>;
  by_branch: Array<{ branch: string; payroll_gross: number }>;
  expense_by_department: Array<{ department: string; claims: number; total_amount: number }>;
  expense_monthly: Array<{ ym: string; claims: number; total: number }>;
  expenses: {
    total_claims: number;
    submitted_amount: number;
    approved_amount: number;
    pending_count: number;
    pending_amount: number;
    approved_unpaid_amount: number;
    paid_amount: number;
    rejected_count: number;
    overdue_reimbursements: number;
    by_category: Array<{ category: string; total: number; count: number }>;
  };
  budgets: Array<{
    id: string;
    period: string;
    payroll_budget: number;
    expense_budget: number;
    department: string | null;
    branch: string | null;
  }>;
  anomalies: IntelAnomaly[];
  forecast_snapshots: IntelForecastSnapshot[];
  forecast: {
    is_estimate: true;
    payroll_periods_available: number;
    expense_months_available: number;
    next_month_payroll_est: number;
    next_month_expense_est: number;
    next_quarter_total_est: number;
    confidence: string;
    methodology: string;
  };
  atlas_flow_enabled: boolean;
}

export interface PayrollPeriodComparison {
  error?: string;
  period_a?: { period: string; gross: number; net: number; tax: number; headcount: number };
  period_b?: { period: string; gross: number; net: number; tax: number; headcount: number };
  deltas?: { gross_diff: number; gross_pct: number; net_diff: number; tax_diff: number; headcount_diff: number };
  employee_deltas?: Array<{
    employee_name: string;
    department: string;
    gross_a: number;
    gross_b: number;
    gross_diff: number;
    ot_diff: number;
    lop_diff: number;
    movement: 'joined' | 'exited' | 'continuing';
  }>;
  department_deltas?: Array<{
    department: string;
    gross_a: number;
    gross_b: number;
    gross_diff: number;
  }>;
}
