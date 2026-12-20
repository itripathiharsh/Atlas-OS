import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import type { IntelPayrollComponents, IntelPayrollRun, PayrollPeriodComparison } from './types';

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const payrollAnalysisService = {
  async comparePeriods(periodA: string, periodB: string): Promise<PayrollPeriodComparison> {
    ensureDb();
    const { data, error } = await supabase.rpc('compare_payroll_periods', {
      p_period_a: periodA,
      p_period_b: periodB,
    });
    if (error) throw error;
    return data as PayrollPeriodComparison;
  },

  summarizeComponents(components: IntelPayrollComponents) {
    const basic = Number(components.basic || 0);
    const hra = Number(components.hra || 0);
    const allowances = Number(components.allowances || 0);
    const bonus = Number(components.bonus || 0);
    const arrears = Number(components.arrears || 0);
    const overtime = Number(components.overtime_pay || 0);
    const reimbursementsInPayroll = Number(components.reimbursements_in_payroll || 0);
    const epfEmployer = Number(components.epf_employer || 0);
    const esiEmployer = Number(components.esi_employer || 0);
    const deductions = {
      lop: Number(components.lop_deduction || 0),
      epfEmployee: Number(components.epf_employee || 0),
      esiEmployee: Number(components.esi_employee || 0),
      pt: Number(components.pt_deduction || 0),
      tds: Number(components.tds_deduction || 0),
      other: Number(components.other_deductions || 0),
    };
    const totalDeductions = Object.values(deductions).reduce((s, v) => s + v, 0);
    return {
      earnings: [
        { label: 'Basic', amount: basic },
        { label: 'HRA', amount: hra },
        { label: 'Allowances', amount: allowances },
        { label: 'Bonus', amount: bonus },
        { label: 'Arrears', amount: arrears },
        { label: 'Overtime', amount: overtime },
      ],
      reimbursementsInPayroll,
      deductions,
      totalDeductions,
      employerContributions: epfEmployer + esiEmployer,
      epfEmployer,
      esiEmployer,
    };
  },

  latestRunDelta(runs: IntelPayrollRun[]) {
    if (runs.length < 2) return null;
    const latest = runs[0];
    const previous = runs[1];
    const grossDiff = Number(latest.gross_total || 0) - Number(previous.gross_total || 0);
    const prevGross = Number(previous.gross_total || 0);
    const pct = prevGross > 0 ? (grossDiff / prevGross) * 100 : 0;
    return { latest, previous, grossDiff, pct };
  },
};
