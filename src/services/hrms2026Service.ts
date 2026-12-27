/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isLocalMock } from '../lib/supabase';
import { getLocalDateString } from '../lib/dateUtils';
import type { LeaveType } from '../types/database';
import type { CandidateStage } from '../lib/hiringPipeline';

export type WorkMode = 'remote' | 'office' | 'focus' | 'field';
export type { CandidateStage };

export interface AttendanceLog {
  attendance_status?: 'present' | 'late' | 'half_day' | 'absent' | 'missing_punch' | 'on_leave' | 'holiday' | 'weekly_off';
  late_minutes?: number;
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
  leave_type: LeaveType;
  total_days: number;
  used_days: number;
  pending_days: number;
}

export interface PayrollRunItem {
  id: string;
  legal_entity_id?: string | null;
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
  payroll_run_id?: string | null;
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

export type GoalLevel = 'organisation' | 'department' | 'team' | 'individual';

export interface PerformanceGoal {
  id: string;
  owner_id: string;
  title: string;
  cycle: string;
  scope: string;
  /** Everything except "individual" is visible to the whole company. */
  goal_level?: GoalLevel;
  progress: number;
  status: 'on_track' | 'at_risk' | 'completed';
  key_results: string[];
  /** Results measured in the Performance and OKRs add-on. Its progress then comes from them. */
  perf_key_results?: Array<{ id: string }>;
}

export interface PerformanceReview {
  id: string;
  employee_id: string;
  reviewer_id: string;
  cycle: string;
  self_status: string;
  manager_status: string;
  self_assessment?: string | null;
  manager_assessment?: string | null;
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
  status: 'open' | 'closed';
  hiring_manager: string | null;
  hiring_manager_id: string | null;
  description: string | null;
  pay_range: string | null;
  hirewise_id: string | null;
}

export type JobInput = Pick<JobOpening, 'title' | 'department' | 'location' | 'type' | 'description' | 'pay_range' | 'hiring_manager_id'>;

/** Someone this person referred, or their own application. */
export interface MyHiringItem {
  id: string;
  job_id: string | null;
  job_title: string;
  kind: 'referral' | 'application';
  name: string;
  stage: CandidateStage;
  applied_at: string;
  /** When it last moved. Empty for people added before we kept this. */
  stage_changed_at: string | null;
  /** How far they had got when it ended. */
  closed_from: string | null;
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
  referred_by: string | null;
  referrer?: { name: string } | null;
  /** Set when the candidate is a colleague who already works here. */
  applicant_id: string | null;
  note: string | null;
  profile_url: string | null;
  /** From the accepted offer in Hirewise. */
  joining_date: string | null;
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
  body?: string | null;
  file_id?: string | null;
  acknowledged_at?: string | null;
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
  /** Your own days, plus your reporting line's if you manage people (the database decides). */
  async getAttendanceLogs(filter: { userId?: string; from?: string; to?: string } = {}): Promise<AttendanceLog[]> {
    let query = supabase.from('attendance_logs').select('*').order('work_date', { ascending: false });
    if (filter.userId) query = query.eq('user_id', filter.userId);
    if (filter.from) query = query.gte('work_date', filter.from);
    if (filter.to) query = query.lte('work_date', filter.to);
    const { data, error } = await query;
    if (error) throw new Error(error.message || 'Failed to load attendance logs');
    return (data || []) as AttendanceLog[];
  },

  async clockIn(userId: string, workMode: WorkMode, location = 'Remote'): Promise<AttendanceLog> {
    const today = getLocalDateString();
    const { data: existing, error: lookupErr } = await supabase
      .from('attendance_logs')
      .select('id')
      .eq('user_id', userId)
      .eq('work_date', today)
      .maybeSingle();
    if (lookupErr) throw new Error(lookupErr.message || 'Failed to check today attendance');

    if (existing) throw new Error('You already clocked in today. To change the times, ask for a correction on the Attendance page.');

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
      supabase.from('leave_requests').select('leave_type, total_days, working_days_count, status').eq('user_id', userId),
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
          .reduce((sum, r) => sum + Number(r.working_days_count ?? r.total_days ?? 0), 0);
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
    // The database settles the run's payslips and expenses in the same step, then locks it (migration 062).
    const { data: run, error } = await supabase
      .from('payroll_runs')
      .update({ status: 'disbursed', approved_by: approverName })
      .eq('id', runId)
      .select('id')
      .single();
    if (error || !run) throw new Error(error?.message || 'Payroll run not found');
    if (isLocalMock) await supabase.from('payslips').update({ status: 'paid' }).eq('payroll_run_id', runId);
  },

  async getPerformanceGoals(): Promise<PerformanceGoal[]> {
    const { data, error } = await supabase.from('performance_goals').select('*, perf_key_results(id)');
    if (error) throw new Error(error.message || 'Failed to load performance goals');
    return (data || []) as PerformanceGoal[];
  },

  async createPerformanceGoal(input: {
    owner_id: string;
    title: string;
    cycle: string;
    scope: string;
    goal_level: GoalLevel;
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
    const status = clamped >= 100 ? 'completed' : clamped < 40 ? 'at_risk' : 'on_track';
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
    const { data, error } = await supabase.from('job_openings').select('*').order('title');
    if (error) throw new Error(error.message || 'Failed to load job openings');
    return (data || []) as JobOpening[];
  },

  async createJobOpening(input: JobInput): Promise<void> {
    const { error } = await supabase.from('job_openings').insert({ ...input, status: 'open', applicants_count: 0 });
    if (error) throw new Error(error.message || 'Could not add the job');
  },

  async updateJobOpening(id: string, change: Partial<JobInput & Pick<JobOpening, 'status'>>): Promise<void> {
    const { data, error } = await supabase.from('job_openings').update(change).eq('id', id).select('id');
    if (error) throw new Error(error.message || 'Could not save the job');
    if (!data?.length) throw new Error('This job could not be changed. Refresh the page and try again.');
  },

  async referCandidate(input: { jobId: string; name: string; email: string; note: string; profileUrl: string }): Promise<void> {
    const { error } = await supabase.rpc('refer_candidate', { p_job: input.jobId, p_name: input.name, p_email: input.email, p_note: input.note || null, p_profile_url: input.profileUrl || null });
    if (error) throw new Error(error.message || 'Could not send the referral');
  },

  async applyForJob(jobId: string, note: string): Promise<void> {
    const { error } = await supabase.rpc('apply_for_job', { p_job: jobId, p_note: note || null });
    if (error) throw new Error(error.message || 'Could not send your application');
  },

  async withdrawMyApplication(id: string): Promise<void> {
    const { error } = await supabase.rpc('withdraw_my_application', { p_id: id });
    if (error) throw new Error(error.message || 'Could not take it back');
  },

  async getMyHiring(): Promise<MyHiringItem[]> {
    const { data, error } = await supabase.rpc('my_referrals_and_applications');
    if (error) throw new Error(error.message || 'Could not load your referrals');
    return (data || []) as MyHiringItem[];
  },

  async getCandidates(): Promise<CandidateItem[]> {
    const { data, error } = await supabase.from('candidates').select('*, referrer:referred_by(name)');
    if (error) throw new Error(error.message || 'Failed to load candidates');
    return (data || []) as CandidateItem[];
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
      receipt_ref: input.receipt_ref?.trim() || null,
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

  /** HR only: what was sent to other people, so HR can see who still has to confirm. */
  async getPapersSent(exceptUserId: string): Promise<HRDocumentItem[]> {
    const { data, error } = await supabase.from('hr_documents').select('id, user_id, title, category, updated_at, status, mandatory, acknowledged_at').neq('user_id', exceptUserId);
    if (error) throw new Error(error.message || 'Could not load the papers.');
    return ((data || []) as HRDocumentItem[]).filter((d) => !d.title.startsWith('LMS Certificate: '));
  },

  async sendPaper(paper: { user_id: string; title: string; category: string; body: string | null; file_id: string | null; mustConfirm: boolean }): Promise<void> {
    const { mustConfirm, ...rest } = paper;
    const { error } = await supabase.from('hr_documents').insert({ ...rest, mandatory: mustConfirm, status: 'pending_signature', updated_at: getLocalDateString() });
    if (error) throw new Error(error.message || 'It was not sent.');
  },

  async acknowledgeHRDocument(docId: string): Promise<void> {
    const { error } = await supabase.from('hr_documents').update({ status: 'acknowledged' }).eq('id', docId);
    if (error) throw new Error(error.message || 'Failed to acknowledge document');
  },
};
