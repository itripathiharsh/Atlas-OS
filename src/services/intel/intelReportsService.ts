import type { PayrollExpenseIntelV2Dashboard, PayrollPeriodComparison } from './types';
import { getLocalDateString } from '../../lib/dateUtils';

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const csv = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const stamp = () => getLocalDateString();

export const intelReportsService = {
  exportValidationSummary(dash: PayrollExpenseIntelV2Dashboard) {
    const payrollFlags = dash.anomalies.filter((a) => a.domain === 'payroll');
    downloadCsv(
      `atlas-payroll-validation-${stamp()}.csv`,
      ['Period', 'Severity', 'Category', 'Rule Key', 'Employee', 'Department', 'Detected', 'Reference', 'Status', 'Corrective Action', 'Reason'],
      payrollFlags.map((a) => [
        a.period || '', a.severity, a.category, a.rule_key || '', a.employee_name || 'Restricted',
        a.department_name || '', a.detected_value, a.reference_value || '', a.status, a.corrective_action || '', a.reason,
      ])
    );
  },

  exportMomComparison(comparison: PayrollPeriodComparison | null) {
    if (!comparison || !comparison.period_a || !comparison.period_b) {
      throw new Error('Run a period comparison in Payroll Intelligence before exporting.');
    }
    downloadCsv(
      `atlas-payroll-comparison-${comparison.period_a.period}-vs-${comparison.period_b.period}.csv`,
      ['Employee', 'Department', 'Gross A', 'Gross B', 'Gross Diff', 'OT Diff', 'LOP Diff', 'Movement'],
      (comparison.employee_deltas || []).map((e) => [
        e.employee_name, e.department, e.gross_a, e.gross_b, e.gross_diff, e.ot_diff, e.lop_diff, e.movement,
      ])
    );
  },

  exportDepartmentPayroll(dash: PayrollExpenseIntelV2Dashboard) {
    downloadCsv(
      `atlas-department-payroll-${stamp()}.csv`,
      ['Department', 'Employees', 'Payroll Gross (INR)', 'Payroll Net (INR)', 'Employer Contrib (INR)'],
      dash.by_department.map((d) => [d.department, d.employees, d.payroll_gross, d.payroll_net, d.employer_contrib])
    );
  },

  exportSalaryComponents(dash: PayrollExpenseIntelV2Dashboard) {
    const c = dash.components;
    downloadCsv(
      `atlas-salary-components-${stamp()}.csv`,
      ['Component', 'Total (INR)'],
      Object.entries(c).map(([k, v]) => [k, Number(v || 0)])
    );
  },

  exportDeductionsAndOvertime(dash: PayrollExpenseIntelV2Dashboard) {
    downloadCsv(
      `atlas-deductions-overtime-${stamp()}.csv`,
      ['Period', 'Pay Date', 'Status', 'Headcount', 'Gross', 'Tax', 'LOP', 'Overtime', 'Reimbursements In Payroll', 'Employer Contrib', 'Net'],
      dash.runs.map((r) => [
        r.period, r.pay_date, r.status, r.employees_count, r.gross_total, r.tax_total, r.lop_total, r.ot_total, r.reimb_total, r.employer_contrib_total, r.net_total,
      ])
    );
  },

  exportAnomalies(dash: PayrollExpenseIntelV2Dashboard) {
    downloadCsv(
      `atlas-payroll-expense-anomalies-${stamp()}.csv`,
      ['Domain', 'Severity', 'Category', 'Rule Key', 'Period', 'Employee', 'Department', 'Detected', 'Reference', 'Status', 'Assigned Reviewer', 'Reason', 'Review Comment'],
      dash.anomalies.map((a) => [
        a.domain, a.severity, a.category, a.rule_key || '', a.period || '', a.employee_name || '',
        a.department_name || '', a.detected_value, a.reference_value || '', a.status, a.assigned_reviewer_name || '', a.reason, a.review_comment || '',
      ])
    );
  },

  exportReimbursements(dash: PayrollExpenseIntelV2Dashboard) {
    downloadCsv(
      `atlas-reimbursements-${stamp()}.csv`,
      ['Title', 'Category', 'Department', 'Employee', 'Amount (INR)', 'Claim Status', 'Reimbursement Status', 'Age (Days)', 'Submitted', 'Paid At', 'UTR', 'Receipt Ref'],
      dash.reimbursement_details.map((d) => [
        d.title, d.category, d.department_name, d.employee_name || 'Restricted', d.amount, d.status,
        d.reimbursement_status, d.age_days, d.submitted_at, d.paid_at || '', d.utr_reference || '', d.receipt_ref || (d.receipt_file_id ? 'uploaded' : ''),
      ])
    );
  },
};
