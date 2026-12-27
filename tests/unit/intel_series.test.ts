import { describe, expect, it } from 'vitest';
import { CHART_COLORS, colorsFor, monthsToShow, niceTicks, OTHER_COLOR, pivot, shortInr, slicesOf } from '../../src/components/charts/chartMath';
import { budgetActuals, buildIntel, type IntelExpenseRow, type IntelPayrollRow, type IntelSeries } from '../../src/lib/intelSeries';

const pay = (ym: string, department: string, gross: number, more: Partial<IntelPayrollRow> = {}): IntelPayrollRow => ({
  ym, department, department_id: department, branch: 'Pune', branch_id: 'pune', paid: true, people: 2, gross, net: gross * 0.8, basic: gross * 0.6, hra: gross * 0.4, allowances: 0, bonus: 0, arrears: 0,
  overtime: 0, reimbursed: 0, unpaid_leave: 0, tds: gross * 0.2, epf: 0, esi: 0, pt: 0, other: 0, employer: 100, ...more });
const claim = (ym: string, department: string, amount: number, stage: IntelExpenseRow['stage'], category = 'Travel'): IntelExpenseRow => ({ ym, department, department_id: department, branch: 'Pune', branch_id: 'pune', category, stage, claims: 1, amount });
const data: IntelSeries = {
  payroll: [pay('2026-10', 'Eng', 1000), pay('2026-11', 'Eng', 1200, { reimbursed: 50, net: 1010 }), pay('2026-11', 'Sales', 500, { paid: false, branch: 'Delhi', branch_id: 'delhi' })],
  expenses: [claim('2026-11', 'Eng', 50, 'paid'), claim('2026-12', 'Sales', 90, 'waiting', 'Food'), claim('2026-12', 'Eng', 70, 'approved')],
};
const all = { months: 6, departmentId: '', branchId: '', today: '2026-12-25' };

describe('payroll intel numbers', () => {
  it('adds up each month and leaves a month with no payroll yet out of the pay charts', () => {
    const i = buildIntel(data, all);
    expect(i.payMonths).toEqual(['2026-10', '2026-11']);
    expect(i.expMonths).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(i.gross).toEqual([1000, 1700]);
    expect(i.people).toEqual([2, 4]);
    expect(i.unpaidMonths).toEqual(['2026-11']);
    expect([i.claimed, i.approved]).toEqual([[0, 50, 160], [0, 50, 70]]);
  });

  it('every split adds up to the same total', () => {
    const i = buildIntel(data, all);
    const total = (s: Array<{ values: number[] }>) => i.payMonths.map((_, k) => Math.round(s.reduce((a, x) => a + x.values[k], 0)));
    for (const s of [i.grossByDepartment, i.payParts, i.grossParts]) expect(total(s)).toEqual([1000, 1700]);
    expect(total(i.costByDepartment)).toEqual([1100, 1900]);
    expect(total(i.costByBranch)).toEqual([1100, 1900]);
  });

  it('filters by department, branch and months, and never changes a department’s colour', () => {
    const whole = buildIntel(data, all);
    const sales = buildIntel(data, { ...all, departmentId: 'Sales' });
    expect(sales.gross).toEqual([0, 500]);
    expect(sales.grossByDepartment[0].color).toBe(whole.grossByDepartment.find((s) => s.name === 'Sales')!.color);
    expect(buildIntel(data, { ...all, branchId: 'pune' }).gross).toEqual([1000, 1200]);
    expect(buildIntel(data, { ...all, months: 2 })).toMatchObject({ payMonths: ['2026-11'], expMonths: ['2026-11', '2026-12'] });
    expect(buildIntel({ payroll: [], expenses: [] }, all)).toMatchObject({ payMonths: [], gross: [], expMonths: ['2026-12'] });
  });

  it('matches spending to each budget', () => {
    const [company, eng] = budgetActuals(data, [
      { id: '1', period: '2026-11', payroll_budget: 1, expense_budget: 1, department: null, branch: null },
      { id: '2', period: '2026-12', payroll_budget: 1, expense_budget: 1, department: 'Sales', branch: null }]);
    expect(company).toMatchObject({ payroll: 1700, expense: 50 });
    expect(eng).toMatchObject({ payroll: 0, expense: 0 }); // a claim still waiting is not spent
  });
});

describe('chart maths', () => {
  it('picks round axis steps, starting at zero unless told not to', () => {
    expect(niceTicks(0, 27)).toEqual([0, 10, 20, 30]);
    expect(niceTicks(2670000, 2701129, false)[0]).toBeGreaterThan(2600000);
    for (const [a, b] of [[0, 0], [5, 5], [0.2, 0.9]] as const) for (const zero of [true, false]) {
      const t = niceTicks(a, b, zero);
      expect(t[0]).toBeLessThanOrEqual(a);
      expect(t[t.length - 1]).toBeGreaterThanOrEqual(b);
      expect(t.length).toBeGreaterThan(1);
    }
  });

  it('puts small names together as Other when there are more than seven', () => {
    const rows = 'abcdefghi'.split('').map((name, i) => ({ name, value: 100 - i, ym: '2026-01' }));
    const colors = colorsFor(rows);
    expect([colors.get('a'), colors.get('f'), colors.get('g'), colors.get('i')]).toEqual([CHART_COLORS[0], CHART_COLORS[5], OTHER_COLOR, OTHER_COLOR]);
    const s = pivot(rows, ['2026-01'], (r) => r.name, (r) => r.value, colors);
    expect(s).toHaveLength(7);
    expect(s[6]).toMatchObject({ name: 'Other', values: [94 + 93 + 92] });
    expect(slicesOf(s, 0).reduce((a, x) => a + x.value, 0)).toBe(rows.reduce((a, r) => a + r.value, 0));
  });

  it('writes rupees the Indian way', () => {
    expect([2701129, 12000000, 9320, -150000].map(shortInr)).toEqual(['₹27.01 L', '₹1.2 Cr', '₹9,320', '−₹1.5 L']);
    expect(monthsToShow(['2026-01'], '2026-02', 3)).toEqual(['2026-01', '2026-02']);
  });
});
