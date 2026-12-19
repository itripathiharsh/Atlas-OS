/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase } from '../lib/supabase';
import { getLocalDateString } from '../lib/dateUtils';

export type WorkMode = 'remote' | 'office' | 'focus' | 'field';
export type CandidateStage = 'applied' | 'screening' | 'technical' | 'offer' | 'hired';

export interface AttendanceLog {
  id: string;
  user_id: string;
  work_date: string;
  clock_in: string;
  clock_out: string | null;
  work_mode: WorkMode;
  hours_worked: number;
  status: 'clocked_in' | 'completed';
  location: string;
}

export interface LeaveBalanceItem {
  id: string;
  user_id: string;
  leave_type: 'annual' | 'sick' | 'casual' | 'unpaid';
  total_days: number;
  used_days: number;
  pending_days: number;
}

export interface PayrollRunItem {
  id: string;
  period: string;
  pay_date: string;
  employees_count: number;
  gross_total: number;
  tax_total: number;
  net_total: number;
  status: 'draft' | 'ready_for_approval' | 'disbursed';
  approved_by: string | null;
}

export interface PayslipItem {
  id: string;
  user_id: string;
  period: string;
  pay_date: string;
  base_salary: number;
  bonus: number;
  allowances: number;
  tax_deduction: number;
  benefits_deduction: number;
  net_pay: number;
  currency: string;
  status: 'scheduled' | 'paid';
  bank_last4: string;
}

export interface PerformanceGoal {
  id: string;
  owner_id: string;
  title: string;
  cycle: string;
  scope: string;
  progress: number;
  status: 'on_track' | 'at_risk' | 'completed';
  key_results: string[];
}

export interface PerformanceReview {
  id: string;
  employee_id: string;
  reviewer_id: string;
  cycle: string;
  self_status: string;
  manager_status: string;
  rating: string;
  due_date: string;
}

export interface KudosItem {
  id: string;
  from_id: string;
  to_id: string;
  badge: string;
  message: string;
  created_at: string;
}

export interface JobOpening {
  id: string;
  title: string;
  department: string;
  location: string;
  type: string;
  applicants_count: number;
  status: string;
  hiring_manager: string;
}

export interface CandidateItem {
  id: string;
  name: string;
  email: string;
  role_title: string;
  job_id: string;
  stage: CandidateStage;
  score: number;
  experience: string;
  applied_at: string;
}

export interface ExpenseClaim {
  id: string;
  user_id: string;
  title: string;
  category: string;
  amount: number;
  currency: string;
  submitted_at: string;
  status: 'pending' | 'approved' | 'rejected';
  receipt_ref: string;
}

export interface ITAsset {
  id: string;
  tag: string;
  name: string;
  category: string;
  assigned_to: string | null;
  serial: string;
  status: 'assigned' | 'in_stock' | 'maintenance';
  warranty_end: string;
}

export interface HRDocumentItem {
  id: string;
  user_id: string;
  title: string;
  category: string;
  updated_at: string;
  status: 'acknowledged' | 'pending_signature';
  mandatory: boolean;
}

/** Hours between two HH:MM stamps on the same day (handles past-midnight shifts). */
export function hoursBetween(start: string, end: string): number {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
  let mins = eh * 60 + em - (sh * 60 + sm);
  if (mins < 0) mins += 24 * 60;
  return Math.round((mins / 60) * 10) / 10;
}

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const hrms2026Service = {
  async getAttendanceLogs(): Promise<AttendanceLog[]> {
    const { data, error } = await supabase
      .from('attendance_logs')
      .select('*')
      .order('work_date', { ascending: false });
    if (error) throw new Error(error.message || 'Failed to load attendance logs');
    return (data || []) as AttendanceLog[];
  },

  async clockIn(userId: string, workMode: WorkMode, location = 'Remote'): Promise<AttendanceLog> {
    const today = getLocalDateString();
    const { data: existing, error: lookupErr } = await supabase
      .from('attendance_logs')
      .select('*')
      .eq('user_id', userId)
      .eq('work_date', today)
      .maybeSingle();
    if (lookupErr) throw new Error(lookupErr.message || 'Failed to check today attendance');

    if (existing) {
      const { data, error } = await supabase
        .from('attendance_logs')
        .update({ status: 'clocked_in', work_mode: workMode, clock_out: null, location })
        .eq('id', existing.id)
        .select()
        .single();
      if (error || !data) throw new Error(error?.message || 'Failed to resume shift');
      return data as AttendanceLog;
    }

    const { data, error } = await supabase
      .from('attendance_logs')
      .insert({
        user_id: userId,
        work_date: today,
        clock_in: nowHHMM(),
        clock_out: null,
        work_mode: workMode,
        hours_worked: 0,
        status: 'clocked_in',
        location,
      })
      .select()
      .single();
    if (error || !data) throw new Error(error?.message || 'Failed to clock in');
    return data as AttendanceLog;
  },

  async clockOut(logId: string): Promise<void> {
    const { data: log, error: lookupErr } = await supabase
      .from('attendance_logs')
      .select('clock_in')
      .eq('id', logId)
      .maybeSingle();
    if (lookupErr) throw new Error(lookupErr.message || 'Failed to load attendance entry');
    const out = nowHHMM();
    const { error } = await supabase
      .from('attendance_logs')
      .update({
        clock_out: out,
        status: 'completed',
        hours_worked: log?.clock_in ? hoursBetween(log.clock_in, out) : 0,
      })
      .eq('id', logId);
    if (error) throw new Error(error.message || 'Failed to clock out');
  },

  async switchWorkMode(logId: string, workMode: WorkMode): Promise<void> {
    const { error } = await supabase.from('attendance_logs').update({ work_mode: workMode }).eq('id', logId);
    if (error) throw new Error(error.message || 'Failed to update work mode');
  },

  async getLeaveBalances(userId: string): Promise<LeaveBalanceItem[]> {
    const [balRes, reqRes] = await Promise.all([
      supabase.from('leave_balances').select('*').eq('user_id', userId),
      supabase.from('leave_requests').select('leave_type, total_days, status').eq('user_id', userId),
    ]);
    if (balRes.error) throw new Error(balRes.error.message || 'Failed to load leave balances');
    if (reqRes.error) throw new Error(reqRes.error.message || 'Failed to load leave requests');

    const base: LeaveBalanceItem[] =
      balRes.data && balRes.data.length > 0
        ? (balRes.data as LeaveBalanceItem[])
        : [];

    const reqs = (reqRes.data || []) as any[];
    return base.map((b) => {
      const sumFor = (status: string) =>
        reqs
          .filter((r) => r.leave_type === b.leave_type && r.status === status)
          .reduce((sum, r) => sum + Number(r.total_days || 0), 0);
      return { ...b, pending_days: sumFor('pending') };
    });
  },

  async getPayrollRuns(): Promise<PayrollRunItem[]> {
    const { data, error } = await supabase.from('payroll_runs').select('*').order('pay_date', { ascending: false });
    if (error) throw new Error(error.message || 'Failed to load payroll runs');
    return (data || []) as PayrollRunItem[];
  },

  async getMyPayslips(userId: string): Promise<PayslipItem[]> {
    const { data, error } = await supabase
      .from('payslips')
      .select('*')
      .eq('user_id', userId)
      .order('pay_date', { ascending: false });
    if (error) throw new Error(error.message || 'Failed to load payslips');
    return (data || []) as PayslipItem[];
  },

  async disbursePayrollRun(runId: string, approverName: string): Promise<void> {
    const { data: run, error } = await supabase
      .from('payroll_runs')
      .update({ status: 'disbursed', approved_by: approverName })
      .eq('id', runId)
      .select('id, period')
      .single();
    if (error || !run) throw new Error(error?.message || 'Payroll run not found');
    const { error: slipErr } = await supabase
      .from('payslips')
      .update({ status: 'paid' })
      .eq('payroll_run_id', run.id)
      .eq('status', 'scheduled');
    if (slipErr) {
      // Fall back to period only if legacy rows lack payroll_run_id
      const { error: legacyErr } = await supabase
        .from('payslips')
        .update({ status: 'paid' })
        .eq('period', run.period)
        .eq('status', 'scheduled');
      if (legacyErr) throw new Error(legacyErr.message || 'Failed to settle payslips');
    }
  },

  async getPerformanceGoals(): Promise<PerformanceGoal[]> {
    const { data, error } = await supabase.from('performance_goals').select('*');
    if (error) throw new Error(error.message || 'Failed to load performance goals');
    return (data || []) as PerformanceGoal[];
  },

  async createPerformanceGoal(input: {
    owner_id: string;
    title: string;
    cycle: string;
    scope: string;
    key_results: string[];
  }): Promise<void> {
    const { error } = await supabase.from('performance_goals').insert({
      ...input,
      progress: 0,
      status: 'on_track',
    });
    if (error) throw new Error(error.message || 'Failed to create goal');
  },

  async updateGoalProgress(goalId: string, progress: number): Promise<void> {
    const clamped = Math.max(0, Math.min(100, progress));
    const status = clamped >= 100 ? 'completed' : clamped < 45 ? 'at_risk' : 'on_track';
    const { error } = await supabase.from('performance_goals').update({ progress: clamped, status }).eq('id', goalId);
    if (error) throw new Error(error.message || 'Failed to update goal progress');
  },

  async getPerformanceReviews(): Promise<PerformanceReview[]> {
    const { data, error } = await supabase.from('performance_reviews').select('*');
    if (error) throw new Error(error.message || 'Failed to load performance reviews');
    return (data || []) as PerformanceReview[];
  },

  async getKudos(): Promise<KudosItem[]> {
    const { data, error } = await supabase.from('kudos').select('*').order('created_at', { ascending: false });
    if (error) throw new Error(error.message || 'Failed to load kudos');
    return (data || []) as KudosItem[];
  },

  async sendKudos(fromId: string, toId: string, badge: string, message: string): Promise<void> {
    const { error } = await supabase.from('kudos').insert({
      from_id: fromId,
      to_id: toId,
      badge,
      message,
      created_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message || 'Failed to send kudos');
  },

  async getJobOpenings(): Promise<JobOpening[]> {
    const { data, error } = await supabase.from('job_openings').select('*');
    if (error) throw new Error(error.message || 'Failed to load job openings');
    return (data || []) as JobOpening[];
  },

  async getCandidates(): Promise<CandidateItem[]> {
    const { data, error } = await supabase.from('candidates').select('*');
    if (error) throw new Error(error.message || 'Failed to load candidates');
    return (data || []) as CandidateItem[];
  },

  async moveCandidateStage(candidateId: string, stage: CandidateStage): Promise<void> {
    const { error } = await supabase.from('candidates').update({ stage }).eq('id', candidateId);
    if (error) throw new Error(error.message || 'Failed to move candidate stage');
  },

  async getExpenses(): Promise<ExpenseClaim[]> {
    const { data, error } = await supabase.from('expense_claims').select('*').order('submitted_at', { ascending: false });
    if (error) throw new Error(error.message || 'Failed to load expense claims');
    return (data || []) as ExpenseClaim[];
  },

  async submitExpense(input: {
    user_id: string;
    title: string;
    category: string;
    amount: number;
    receipt_ref?: string;
  }): Promise<void> {
    const { error } = await supabase.from('expense_claims').insert({
      ...input,
      currency: 'INR',
      submitted_at: getLocalDateString(),
      status: 'pending',
      receipt_ref: input.receipt_ref || `REC-${Math.floor(1000 + Math.random() * 9000)}`,
    });
    if (error) throw new Error(error.message || 'Failed to submit expense claim');
  },

  async decideExpense(expenseId: string, status: 'approved' | 'rejected', reviewComment?: string): Promise<void> {
    const { error } = await supabase
      .from('expense_claims')
      .update({ status, review_comment: reviewComment?.trim() || null })
      .eq('id', expenseId);
    if (error) throw new Error(error.message || 'Failed to record expense decision');
  },

  async getITAssets(): Promise<ITAsset[]> {
    const { data, error } = await supabase.from('it_assets').select('*');
    if (error) throw new Error(error.message || 'Failed to load IT assets');
    return (data || []) as ITAsset[];
  },

  async assignAsset(assetId: string, userId: string | null): Promise<void> {
    const { error } = await supabase
      .from('it_assets')
      .update({ assigned_to: userId, status: userId ? 'assigned' : 'in_stock' })
      .eq('id', assetId);
    if (error) throw new Error(error.message || 'Failed to assign asset');
  },

  async getHRDocuments(userId: string): Promise<HRDocumentItem[]> {
    const { data, error } = await supabase.from('hr_documents').select('*').eq('user_id', userId);
    if (error) throw new Error(error.message || 'Failed to load HR documents');
    return (data || []) as HRDocumentItem[];
  },

  async acknowledgeHRDocument(docId: string): Promise<void> {
    const { error } = await supabase.from('hr_documents').update({ status: 'acknowledged' }).eq('id', docId);
    if (error) throw new Error(error.message || 'Failed to acknowledge document');
  },
};
