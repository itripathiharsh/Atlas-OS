/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';

function ensureDb(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export interface StatutoryRuleVersion {
  id: string;
  country: string;
  state: string;
  rule_type: 'pf' | 'esi' | 'pt' | 'tds_new' | 'tds_old';
  version_label: string;
  effective_from: string;
  effective_to?: string | null;
  config: Record<string, any>;
  active: boolean;
}

export interface PayrollRunItemDetail {
  id: string;
  payroll_run_id: string;
  user_id: string;
  basic: number;
  hra: number;
  allowances: number;
  overtime_pay: number;
  reimbursements: number;
  lop_days: number;
  lop_deduction: number;
  gross_earnings: number;
  epf_employee: number;
  epf_employer: number;
  esi_employee: number;
  esi_employer: number;
  pt_deduction: number;
  tds_deduction: number;
  other_deductions: number;
  net_pay: number;
}

export interface SalaryStructure {
  id: string;
  name: string;
  description?: string | null;
  basic_pct: number;
  hra_pct_of_basic: number;
  active: boolean;
}

/**
 * Generates a valid downloadable PDF 1.4 binary Blob containing structured
 * payslip lines (pure TypeScript, zero external dependencies, no window.print()).
 */
export function buildSimplePdfBlob(title: string, lines: string[]): Blob {
  const esc = (s: string) => s.replace(/[^\x20-\x7E]/g, ' ').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const contentOps = [
    'BT',
    '/F1 16 Tf',
    '48 760 Td',
    `(${esc(title)}) Tj`,
    '/F1 10 Tf',
    '0 -26 Td',
    ...lines.flatMap((line) => [`(${esc(line)}) Tj`, '0 -16 Td']),
    'ET',
  ].join('\n');

  const objs = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${contentOps.length} >> stream\n${contentOps}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objs) {
    offsets.push(pdf.length);
    pdf += obj + '\n';
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildCsvBlob(headers: string[], rows: Array<Array<string | number | null | undefined>>): Blob {
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\n');
  return new Blob([csv], { type: 'text/csv;charset=utf-8;' });
}

export const payrollEngineService = {
  async getStatutoryRules(): Promise<StatutoryRuleVersion[]> {
    ensureDb();
    const { data, error } = await supabase.from('statutory_rule_versions').select('*').order('rule_type').order('effective_from', { ascending: false });
    if (error) throw error;
    return (data || []) as StatutoryRuleVersion[];
  },

  async saveStatutoryRule(rule: Omit<StatutoryRuleVersion, 'id'>): Promise<StatutoryRuleVersion> {
    ensureDb();
    const { data, error } = await supabase.from('statutory_rule_versions').insert(rule).select('*').single();
    if (error) throw error;
    return data as StatutoryRuleVersion;
  },

  async getSalaryStructures(): Promise<SalaryStructure[]> {
    ensureDb();
    const { data, error } = await supabase.from('salary_structures').select('*').order('name');
    if (error) throw error;
    return (data || []) as SalaryStructure[];
  },

  async assignSalary(payload: {
    employee_id: string;
    annual_ctc: number;
    monthly_basic: number;
    monthly_hra: number;
    monthly_allowances: number;
    monthly_fixed_deductions?: number;
    effective_from: string;
    reason?: string;
  }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('employee_salary_assignments').insert(payload);
    if (error) throw error;
  },

  async calculatePayrollRun(params: {
    period: string;
    periodStart: string;
    periodEnd: string;
    payDate: string;
    legalEntityId?: string | null;
  }): Promise<string> {
    ensureDb();
    const { data, error } = await supabase.rpc('calculate_payroll_run', {
      p_period: params.period,
      p_period_start: params.periodStart,
      p_period_end: params.periodEnd,
      p_pay_date: params.payDate,
      p_legal_entity_id: params.legalEntityId || null,
    });
    if (error) throw error;
    return String(data);
  },

  async getRunItems(runId: string): Promise<PayrollRunItemDetail[]> {
    ensureDb();
    const { data, error } = await supabase.from('payroll_run_items').select('*').eq('payroll_run_id', runId);
    if (error) throw error;
    return (data || []) as PayrollRunItemDetail[];
  },

  async createFnFSettlement(payload: {
    employee_id: string;
    last_working_date: string;
    pending_salary: number;
    leave_encashment: number;
    gratuity: number;
    reimbursements: number;
    notice_recovery: number;
    other_deductions: number;
    notes?: string;
  }) {
    ensureDb();
    const net =
      payload.pending_salary + payload.leave_encashment + payload.gratuity + payload.reimbursements -
      payload.notice_recovery - payload.other_deductions;
    const { data, error } = await supabase
      .from('fnf_settlements')
      .insert({ ...payload, net_payable: net, status: 'draft' })
      .select('*')
      .single();
    if (error) throw error;
    return data;
  },

  exportPayrollRegisterCsv(period: string, items: PayrollRunItemDetail[]): void {
    const blob = buildCsvBlob(
      ['User ID', 'Basic', 'HRA', 'Allowances', 'OT Pay', 'Reimbursements', 'LOP Days', 'Gross', 'EPF (Emp)', 'EPF (Er)', 'ESI (Emp)', 'PT', 'TDS', 'Net Pay'],
      items.map((i) => [i.user_id, i.basic, i.hra, i.allowances, i.overtime_pay, i.reimbursements, i.lop_days, i.gross_earnings, i.epf_employee, i.epf_employer, i.esi_employee, i.pt_deduction, i.tds_deduction, i.net_pay])
    );
    triggerDownload(blob, `payroll-register-${period.replace(/\s+/g, '-')}.csv`);
  },

  exportBankTransferCsv(period: string, items: PayrollRunItemDetail[]): void {
    const blob = buildCsvBlob(
      ['Beneficiary Ref', 'Amount (INR)', 'Currency', 'Narration', 'Mode'],
      items.map((i) => [i.user_id, i.net_pay, 'INR', `Salary ${period}`, 'NEFT'])
    );
    triggerDownload(blob, `neft-batch-${period.replace(/\s+/g, '-')}.csv`);
  },
};
