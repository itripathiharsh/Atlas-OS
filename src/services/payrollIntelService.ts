/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface PayrollExpenseIntelDashboard {
  runs: Array<{
    id: string;
    period: string;
    pay_date: string;
    status: string;
    employees_count: number;
    gross_total: number;
    tax_total: number;
    net_total: number;
    ot_total: number;
    lop_total: number;
    reimb_total: number;
  }>;
  by_department: Array<{ department: string; payroll_gross: number; payroll_net: number; employees: number }>;
  by_branch: Array<{ branch: string; payroll_gross: number }>;
  expenses: {
    total_claims: number;
    submitted_amount: number;
    pending_count: number;
    pending_amount: number;
    approved_unpaid_amount: number;
    paid_amount: number;
    rejected_count: number;
    overdue_reimbursements: number;
    by_category: Array<{ category: string; total: number; count: number }>;
  };
  budgets: Array<{ id: string; period: string; payroll_budget: number; expense_budget: number; department: string | null; branch: string | null }>;
  anomalies: Array<{
    id: string;
    domain: 'payroll' | 'expense';
    category: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    period: string | null;
    employee_name: string | null;
    department_name: string | null;
    detected_value: string;
    reference_value: string | null;
    reason: string;
    status: 'open' | 'reviewed' | 'valid' | 'false_positive';
    review_comment: string | null;
    detected_at: string;
  }>;
  forecast: {
    is_estimate: true;
    next_month_payroll_est: number;
    next_month_expense_est: number;
    next_quarter_total_est: number;
    methodology: string;
  };
}

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const payrollIntelService = {
  async getDashboard(months = 6): Promise<PayrollExpenseIntelDashboard> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_payroll_expense_intel_dashboard', { p_months: months });
    if (error) throw error;
    return data as PayrollExpenseIntelDashboard;
  },

  async runScan(): Promise<{ checks_evaluated: number; open_anomalies: number }> {
    ensureDb();
    const { data, error } = await supabase.rpc('run_payroll_expense_anomaly_scan');
    if (error) throw error;
    return data as any;
  },

  async reviewAnomaly(anomalyId: string, status: 'open' | 'reviewed' | 'valid' | 'false_positive', comment?: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('review_intel_anomaly', {
      p_anomaly_id: anomalyId,
      p_status: status,
      p_comment: comment || null,
    });
    if (error) throw error;
  },

  async upsertBudget(input: { period: string; departmentId?: string | null; branchId?: string | null; payrollBudget: number; expenseBudget: number; notes?: string }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('intel_budgets').insert({
      period: input.period,
      department_id: input.departmentId || null,
      branch_id: input.branchId || null,
      payroll_budget: input.payrollBudget,
      expense_budget: input.expenseBudget,
      notes: input.notes || null,
    });
    if (error) throw error;
  },

  async getReviewHistory(anomalyId: string): Promise<any[]> {
    ensureDb();
    const { data, error } = await supabase
      .from('intel_anomaly_reviews')
      .select('*')
      .eq('anomaly_id', anomalyId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  exportCsv(dashboard: PayrollExpenseIntelDashboard): void {
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = dashboard.anomalies.map((a) =>
      [a.domain, a.severity, a.category, a.period || '', a.employee_name || '', a.detected_value, a.reference_value || '', a.status, a.reason].map(esc).join(',')
    );
    const csv = ['Domain,Severity,Category,Period,Employee,Detected,Reference,Status,Reason', ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `atlas-payroll-expense-intel-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
