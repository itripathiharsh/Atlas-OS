/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type KrMeasurementType = 'percentage' | 'numeric' | 'milestone' | 'binary';

export interface PerfKeyResult {
  id: string;
  goal_id: string;
  title: string;
  measurement_type: KrMeasurementType;
  start_value: number;
  target_value: number;
  current_value: number;
  unit: string | null;
  milestones: Array<{ label: string; done: boolean }>;
  binary_completed: boolean;
  progress_pct: number;
}

export interface PerfOkrsDashboard {
  cycles: Array<{ id: string; name: string; cadence: string; start_date: string; end_date: string; status: string }>;
  goals: Array<{
    id: string;
    owner_id: string;
    owner_name: string;
    title: string;
    description: string | null;
    goal_level: 'organisation' | 'department' | 'team' | 'individual';
    cycle: string;
    cycle_id: string | null;
    priority: string;
    status: string;
    approval_status: string;
    progress: number;
    target_date: string | null;
    krs: PerfKeyResult[];
  }>;
  reviews: Array<{
    id: string;
    employee_id: string;
    employee_name: string;
    cycle: string;
    self_status: string;
    manager_status: string;
    rating: string | null;
    goal_achievement_pct: number | null;
    self_assessment: string | null;
    manager_assessment: string | null;
    final_summary: string | null;
    due_date: string | null;
  }>;
  competencies: Array<{ id: string; code: string; name: string; category: string; expected_level: number }>;
  my_360_pending: Array<{ request_id: string; subject_name: string; reviewer_role: string; is_anonymous: boolean; due_date: string | null }>;
  pips: Array<{
    id: string;
    employee_name: string;
    manager_name: string;
    title: string;
    objectives: string;
    expected_outcomes: string;
    review_date: string;
    status: string;
    progress_notes: string | null;
  }>;
}

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const perfOkrsService = {
  async getDashboard(): Promise<PerfOkrsDashboard> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_perf_okrs_dashboard');
    if (error) throw error;
    return data as PerfOkrsDashboard;
  },

  async createCycle(input: { name: string; cadence: 'quarterly' | 'half_yearly' | 'annual' | 'custom'; startDate: string; endDate: string }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('perf_cycles').insert({
      name: input.name,
      cadence: input.cadence,
      start_date: input.startDate,
      end_date: input.endDate,
    });
    if (error) throw error;
  },

  async createGoal(input: {
    ownerId: string;
    title: string;
    description?: string;
    goalLevel: 'organisation' | 'department' | 'team' | 'individual';
    cycle: string;
    cycleId?: string | null;
    priority?: string;
    targetDate?: string | null;
    parentGoalId?: string | null;
  }): Promise<string> {
    ensureDb();
    const { data, error } = await supabase.from('performance_goals').insert({
      owner_id: input.ownerId,
      title: input.title,
      description: input.description || null,
      goal_level: input.goalLevel,
      scope: input.goalLevel,
      cycle: input.cycle,
      cycle_id: input.cycleId || null,
      priority: input.priority || 'medium',
      target_date: input.targetDate || null,
      parent_goal_id: input.parentGoalId || null,
    }).select('id').single();
    if (error) throw error;
    return String(data.id);
  },

  async addKeyResult(input: {
    goalId: string;
    ownerId: string;
    title: string;
    measurementType: KrMeasurementType;
    startValue?: number;
    targetValue?: number;
    currentValue?: number;
    unit?: string;
    milestones?: Array<{ label: string; done: boolean }>;
    binaryCompleted?: boolean;
  }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('perf_key_results').insert({
      goal_id: input.goalId,
      owner_id: input.ownerId,
      title: input.title,
      measurement_type: input.measurementType,
      start_value: input.startValue ?? 0,
      target_value: input.targetValue ?? 100,
      current_value: input.currentValue ?? 0,
      unit: input.unit || null,
      milestones: input.milestones || [],
      binary_completed: input.binaryCompleted ?? false,
    });
    if (error) throw error;
  },

  async updateKeyResult(krId: string, patch: Partial<{ current_value: number; milestones: Array<{ label: string; done: boolean }>; binary_completed: boolean }>): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('perf_key_results').update(patch).eq('id', krId);
    if (error) throw error;
  },

  async create360Request(input: { subjectUserId: string; reviewerIds: string[]; reviewerRole: 'manager' | 'peer' | 'direct_report' | 'cross_functional'; isAnonymous: boolean; dueDate?: string }): Promise<void> {
    ensureDb();
    const { data: reqRow, error } = await supabase.from('perf_feedback_360_requests').insert({
      subject_user_id: input.subjectUserId,
      reviewer_role: input.reviewerRole,
      is_anonymous: input.isAnonymous,
      due_date: input.dueDate || null,
    }).select('id').single();
    if (error) throw error;
    if (input.reviewerIds.length) {
      const { error: aErr } = await supabase.from('perf_feedback_360_assignments').insert(
        input.reviewerIds.map((rid) => ({ request_id: reqRow.id, reviewer_id: rid }))
      );
      if (aErr) throw aErr;
    }
  },

  async submit360(requestId: string, rating: number, strengths: string, improvements: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('submit_360_feedback', {
      p_request_id: requestId,
      p_rating: rating,
      p_strengths: strengths,
      p_improvements: improvements,
    });
    if (error) throw error;
  },

  async get360Aggregated(subjectUserId?: string): Promise<any[]> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_360_aggregated_feedback', { p_subject_user_id: subjectUserId || null });
    if (error) throw error;
    return (data || []) as any[];
  },

  async createCompetency(input: { code: string; name: string; category: string; expectedLevel: number }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('perf_competencies').insert({
      code: input.code.toUpperCase(),
      name: input.name,
      category: input.category,
      expected_level: input.expectedLevel,
    });
    if (error) throw error;
  },

  async assessCompetency(input: { userId: string; competencyId: string; currentLevel: number; expectedLevel: number; notes?: string }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('perf_competency_assessments').insert({
      user_id: input.userId,
      competency_id: input.competencyId,
      current_level: input.currentLevel,
      expected_level: input.expectedLevel,
      notes: input.notes || null,
    });
    if (error) throw error;
  },

  async getCompetencyGaps(userId?: string): Promise<any[]> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_competency_gaps', { p_user_id: userId || null });
    if (error) throw error;
    return (data || []) as any[];
  },

  async createPip(input: { employeeId: string; managerId: string; title: string; objectives: string; expectedOutcomes: string; reviewDate: string }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('perf_pips').insert({
      employee_id: input.employeeId,
      manager_id: input.managerId,
      title: input.title,
      objectives: input.objectives,
      expected_outcomes: input.expectedOutcomes,
      review_date: input.reviewDate,
    });
    if (error) throw error;
  },

  async submitSelfReview(reviewId: string, selfAssessment: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('performance_reviews').update({ self_assessment: selfAssessment, self_status: 'submitted' }).eq('id', reviewId);
    if (error) throw error;
  },

  async getEmployeeDevProgress(userId?: string): Promise<{
    lms_enabled: boolean;
    note?: string;
    items: Array<{
      competency_code: string;
      competency_name: string;
      current_level: number;
      expected_level: number;
      gap: number;
      course_id: string | null;
      course_title: string | null;
      enrollment_status: string | null;
      progress_pct: number;
    }>;
  }> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_employee_dev_progress', { p_user_id: userId || null });
    if (error) throw error;
    return data as any;
  },

  async getContinuousFeedback(): Promise<Array<{ id: string; from_user_id: string; to_user_id: string; kind: string; visibility: string; message: string; created_at: string }>> {
    ensureDb();
    const { data, error } = await supabase.from('perf_continuous_feedback').select('*').order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    return (data || []) as any[];
  },

  async submitContinuousFeedback(input: { fromUserId: string; toUserId: string; kind: 'appreciation' | 'recognition' | 'development' | 'suggestion'; visibility: 'private' | 'manager_and_employee' | 'public'; message: string }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('perf_continuous_feedback').insert({
      from_user_id: input.fromUserId,
      to_user_id: input.toUserId,
      kind: input.kind,
      visibility: input.visibility,
      message: input.message,
    });
    if (error) throw error;
  },
};
