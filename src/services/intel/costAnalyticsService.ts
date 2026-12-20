import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import type { PayrollExpenseIntelV2Dashboard } from './types';

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const costAnalyticsService = {
  /**
   * Computes combined employee-related expenditure while separating
   * `reimbursements_in_payroll` so expenses reimbursed through payroll
   * are never silently double-counted.
   */
  computeCombinedSpend(dash: PayrollExpenseIntelV2Dashboard) {
    const payrollGrossTotal = dash.runs.reduce((s, r) => s + Number(r.gross_total || 0), 0);
    const employerContribTotal = dash.runs.reduce((s, r) => s + Number(r.employer_contrib_total || 0), 0);
    const reimbursementsInPayroll = Number(dash.components.reimbursements_in_payroll || 0);
    const expenseApproved = Number(dash.expenses.approved_amount || 0);
    const expenseSubmitted = Number(dash.expenses.submitted_amount || 0);
    const totalUniqueHeadcount = dash.by_department.reduce((s, d) => s + Number(d.employees || 0), 0);
    const netCombinedSpend =
      payrollGrossTotal + employerContribTotal + Math.max(0, expenseApproved - reimbursementsInPayroll);
    const hasPotentialOverlap = reimbursementsInPayroll > 0 && expenseApproved > 0;
    const costPerEmployee =
      totalUniqueHeadcount > 0 ? netCombinedSpend / totalUniqueHeadcount : 0;

    return {
      payrollGrossTotal,
      employerContribTotal,
      reimbursementsInPayroll,
      expenseApproved,
      expenseSubmitted,
      netCombinedSpend,
      hasPotentialOverlap,
      totalUniqueHeadcount,
      costPerEmployee,
    };
  },

  buildMonthlySeries(dash: PayrollExpenseIntelV2Dashboard) {
    const byMonth = new Map<string, { period: string; payroll: number; expense: number }>();
    for (const r of dash.runs) {
      const key = r.pay_date ? r.pay_date.slice(0, 7) : r.period;
      const cur = byMonth.get(key) || { period: key, payroll: 0, expense: 0 };
      cur.payroll += Number(r.gross_total || 0);
      byMonth.set(key, cur);
    }
    for (const e of dash.expense_monthly) {
      const cur = byMonth.get(e.ym) || { period: e.ym, payroll: 0, expense: 0 };
      cur.expense += Number(e.total || 0);
      byMonth.set(e.ym, cur);
    }
    return [...byMonth.values()].sort((a, b) => a.period.localeCompare(b.period));
  },

  async upsertBudget(input: {
    period: string;
    departmentId?: string | null;
    branchId?: string | null;
    payrollBudget: number;
    expenseBudget: number;
    notes?: string;
  }): Promise<void> {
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
};
