import { colorsFor, monthsToShow, pivot, CHART_COLORS, OTHER_COLOR, type Series } from '../components/charts/chartMath';

export interface IntelPayrollRow {
  ym: string; department_id: string | null; department: string; branch_id: string | null; branch: string; paid: boolean; people: number;
  gross: number; net: number; basic: number; hra: number; allowances: number; bonus: number; arrears: number; overtime: number;
  reimbursed: number; unpaid_leave: number; tds: number; epf: number; esi: number; pt: number; other: number; employer: number;
}
export type ExpenseStage = 'waiting' | 'approved' | 'paid' | 'rejected';
export interface IntelExpenseRow {
  ym: string; department_id: string | null; department: string; branch_id: string | null; branch: string;
  category: string; stage: ExpenseStage; claims: number; amount: number;
}
export interface IntelSeries { payroll: IntelPayrollRow[]; expenses: IntelExpenseRow[] }

export interface IntelFilter { months: number; departmentId: string; branchId: string; today: string }

type Part = [name: string, color: string, value: (r: IntelPayrollRow) => number];
const n = (v: unknown) => Number(v || 0);

/** What salaries are made of. Adds up to gross pay plus anything cut for unpaid leave. */
export const PAY_PARTS: Part[] = [
  ['Basic', CHART_COLORS[0], (r) => n(r.basic)], ['HRA', CHART_COLORS[1], (r) => n(r.hra)], ['Allowances', CHART_COLORS[2], (r) => n(r.allowances)],
  ['Bonus', CHART_COLORS[3], (r) => n(r.bonus)], ['Arrears', CHART_COLORS[4], (r) => n(r.arrears)], ['Overtime', CHART_COLORS[5], (r) => n(r.overtime)],
];
/** Where gross pay goes. Claims paid back with the salary are not salary, so they are left out of take-home. */
export const GROSS_PARTS: Part[] = [
  ['Take-home', CHART_COLORS[0], (r) => n(r.net) - n(r.reimbursed)], ['Income tax', CHART_COLORS[1], (r) => n(r.tds)], ['Provident fund', CHART_COLORS[2], (r) => n(r.epf)],
  ['ESI', CHART_COLORS[3], (r) => n(r.esi)], ['Professional tax', CHART_COLORS[4], (r) => n(r.pt)], ['Other deductions', OTHER_COLOR, (r) => n(r.other)],
];
export const STAGES: Array<[ExpenseStage, string, string]> = [
  ['paid', 'Paid back', CHART_COLORS[2]], ['approved', 'Approved, not paid yet', CHART_COLORS[1]], ['waiting', 'Waiting for approval', CHART_COLORS[3]], ['rejected', 'Rejected', OTHER_COLOR],
];

export function buildIntel(data: IntelSeries, f: IntelFilter) {
  const keep = (r: { department_id: string | null; branch_id: string | null }) =>
    (!f.departmentId || r.department_id === f.departmentId) && (!f.branchId || r.branch_id === f.branchId);
  const all = [...data.payroll, ...data.expenses].map((r) => r.ym);
  const months = monthsToShow(all, all.length ? all.reduce((a, b) => (b > a ? b : a)) : f.today.slice(0, 7), f.months);
  // A month whose payroll has not been run yet is left out of the pay charts: it is not a month of zero pay.
  const ran = months.filter((m) => data.payroll.some((r) => r.ym === m));
  const payMonths = ran.length ? months.slice(months.indexOf(ran[0]), months.indexOf(ran[ran.length - 1]) + 1) : [];
  const payroll = data.payroll.filter((r) => keep(r) && payMonths.includes(r.ym));
  const expenses = data.expenses.filter((r) => keep(r) && months.includes(r.ym));

  // Colours come from everything we have, not from what is filtered, so a department keeps its colour.
  const deptColors = colorsFor([
    ...data.payroll.map((r) => ({ name: r.department, value: n(r.gross) })), ...data.expenses.map((r) => ({ name: r.department, value: n(r.amount) }))]);
  const branchColors = colorsFor(data.payroll.map((r) => ({ name: r.branch, value: n(r.gross) })));
  const categoryColors = colorsFor(data.expenses.map((r) => ({ name: r.category, value: n(r.amount) })));

  const sumOver = <T extends { ym: string }>(over: string[], rows: T[], v: (r: T) => number) => over.map((m) => rows.reduce((s, r) => (r.ym === m ? s + n(v(r)) : s), 0));
  const pay = (v: (r: IntelPayrollRow) => number) => sumOver(payMonths, payroll, v);
  const exp = (v: (r: IntelExpenseRow) => number) => sumOver(months, expenses, v);
  const parts = (list: Part[]): Series[] => list.map(([name, color, v]) => ({ key: name, name, color, values: pay(v) })).filter((s) => s.values.some((x) => x !== 0));

  return {
    /** Months for the pay charts, and for the expense charts. */
    payMonths, expMonths: months,
    gross: pay((r) => r.gross),
    net: pay((r) => r.net),
    employer: pay((r) => r.employer),
    reimbursed: pay((r) => r.reimbursed),
    unpaidLeave: pay((r) => r.unpaid_leave),
    people: pay((r) => r.people),
    /** Months whose payroll is worked out but not paid yet. */
    unpaidMonths: payMonths.filter((m) => payroll.some((r) => r.ym === m && !r.paid)),
    payParts: parts(PAY_PARTS),
    grossParts: parts(GROSS_PARTS),
    grossByDepartment: pivot(payroll, payMonths, (r) => r.department, (r) => r.gross, deptColors),
    costByDepartment: pivot(payroll, payMonths, (r) => r.department, (r) => n(r.gross) + n(r.employer), deptColors),
    peopleByDepartment: pivot(payroll, payMonths, (r) => r.department, (r) => r.people, deptColors),
    costByBranch: pivot(payroll, payMonths, (r) => r.branch, (r) => n(r.gross) + n(r.employer), branchColors),
    claims: exp((r) => r.claims),
    claimed: exp((r) => r.amount),
    approved: exp((r) => (r.stage === 'approved' || r.stage === 'paid' ? r.amount : 0)),
    expensesByCategory: pivot(expenses, months, (r) => r.category, (r) => r.amount, categoryColors),
    expensesByDepartment: pivot(expenses, months, (r) => r.department, (r) => r.amount, deptColors),
    expensesByStage: STAGES.map(([stage, name, color]) => ({ key: stage, name, color, values: exp((r) => (r.stage === stage ? r.amount : 0)) })).filter((s) => s.values.some((v) => v !== 0)),
  };
}
export type Intel = ReturnType<typeof buildIntel>;

/** What was really spent against each saved budget, matched on its month, department and branch. */
export function budgetActuals(data: IntelSeries, budgets: Array<{ id: string; period: string; payroll_budget: number; expense_budget: number; department: string | null; branch: string | null }>) {
  return budgets.map((b) => {
    const match = (r: { ym: string; department: string; branch: string }) => r.ym === b.period && (!b.department || r.department === b.department) && (!b.branch || r.branch === b.branch);
    return {
      ...b,
      payroll: data.payroll.filter(match).reduce((s, r) => s + n(r.gross), 0),
      expense: data.expenses.filter((r) => match(r) && (r.stage === 'approved' || r.stage === 'paid')).reduce((s, r) => s + n(r.amount), 0),
    };
  });
}
