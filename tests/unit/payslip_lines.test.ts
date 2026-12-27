import { describe, expect, it } from 'vitest';
import { payslipBreakdown } from '../../src/lib/payslipLines';
import { describeRequest } from '../../src/lib/approvalText';

const slip: any = { base_salary: 40000, allowances: 5000, bonus: 1500, tax_deduction: 1000, benefits_deduction: 6000, net_pay: 39500 };
const item: any = { basic: 25000, hra: 15000, allowances: 5000, overtime_pay: 1000, reimbursements: 500, lop_days: 1, lop_deduction: 2000, epf_employee: 1800, epf_employer: 1900, esi_employee: 0, pt_deduction: 200, tds_deduction: 1000, other_deductions: 2000 };
const sum = (l: Array<[string, number]>) => l.reduce((a, [, v]) => a + v, 0);

describe('payslip lines', () => {
  it('uses the real payroll lines, which add up to the take-home', () => {
    const b = payslipBreakdown(slip, item);
    expect(Object.fromEntries(b.earnings)).toMatchObject({ Basic: 25000, Overtime: 1000, 'Expenses paid back': 500 });
    expect(sum(b.earnings)).toBe(b.gross);
    expect(sum(b.cuts)).toBe(b.deductions);
    expect(b.gross - b.deductions).toBe(slip.net_pay);
    expect(b.pf).toEqual({ employee: 1800, employer: 1900 });
  });
  it('does not guess Basic or PF when only totals are known', () => {
    const b = payslipBreakdown(slip, null);
    expect(b.earnings[0]).toEqual(['Basic and HRA', 40000]);
    expect(b.pf).toBeNull();
    expect(sum(b.cuts)).toBe(7000);
  });
});

describe('approval wording', () => {
  it('describes a request in plain words', () => {
    expect(describeRequest({ entity_type: 'leave_request', payload: { leave_type: 'casual', start_date: '2026-11-02', end_date: '2026-11-03', days: 2, reason: 'Family' } }))
      .toEqual({ title: 'Casual leave, 2 Nov 2026 to 3 Nov 2026 (2 working days)', detail: 'Family' });
    expect(describeRequest({ entity_type: 'expense_claim', payload: { title: 'Hotel', amount: 4000 } }).title).toContain('Hotel');
    expect(describeRequest({ entity_type: 'payroll_run', payload: {} }).title).toBe('Payroll run');
  });
});
