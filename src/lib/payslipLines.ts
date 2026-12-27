import type { PayslipItem } from '../services/hrms2026Service';
import type { PayrollRunItemDetail } from '../services/payrollEngineService';

export type PayLine = [label: string, amount: number];

export interface PayslipBreakdown {
  earnings: PayLine[];
  cuts: PayLine[];
  gross: number;
  deductions: number;
  tds: number;
  /** Employee and employer PF. Null when only the payslip totals are known. */
  pf: { employee: number; employer: number } | null;
}

const some = (lines: PayLine[]) => lines.filter(([, v]) => v > 0);

/**
 * Payslip lines from the payroll run itself. Without them (older payslips) only the saved
 * totals are shown: how much of a total was Basic or PF is never guessed.
 */
export function payslipBreakdown(slip: PayslipItem, item?: PayrollRunItemDetail | null): PayslipBreakdown {
  const n = (v: unknown) => Number(v) || 0;
  const tds = n(slip.tax_deduction);
  const gross = n(slip.base_salary) + n(slip.allowances) + n(slip.bonus);
  const deductions = tds + n(slip.benefits_deduction);
  if (!item) {
    return {
      earnings: [['Basic and HRA', n(slip.base_salary)], ...some([['Allowances', n(slip.allowances)], ['Bonus and other pay', n(slip.bonus)]])],
      cuts: some([['Income tax (TDS)', tds], ['PF, professional tax and other', n(slip.benefits_deduction)]]),
      gross, deductions, tds, pf: null,
    };
  }
  return {
    earnings: [
      ['Basic', n(item.basic)],
      ...some([
        ['House rent allowance', n(item.hra)],
        ['Allowances', n(item.allowances)],
        ['Overtime', n(item.overtime_pay)],
        ['Bonus and arrears', n(item.bonus) + n(item.arrears)],
        ['Expenses paid back', n(item.reimbursements)],
      ]),
    ],
    cuts: some([
      [`Unpaid leave (${n(item.lop_days)} day${n(item.lop_days) === 1 ? '' : 's'})`, n(item.lop_deduction)],
      ['Income tax (TDS)', tds],
      ['Provident fund', n(item.epf_employee)],
      ['ESI', n(item.esi_employee)],
      ['Professional tax', n(item.pt_deduction)],
      ['Other deductions', n(item.other_deductions)],
    ]),
    gross, deductions, tds, pf: { employee: n(item.epf_employee), employer: n(item.epf_employer) },
  };
}
