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
    /** Plain lines typed on the simple Performance page. Not measured. */
    key_results?: string[];
    krs: PerfKeyResult[];
  }>;
  reviews: Array<{
    id: string;
    employee_id: string;
    employee_name: string;
    reviewer_id: string;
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
  /** Feedback asked about people I look after. How many replied, never who. */
  team_360: Array<{ request_id: string; subject_user_id: string; subject_name: string; reviewer_role: string; is_anonymous: boolean; due_date: string | null; asked_count: number; replied_count: number }>;
  pips: Array<{
    id: string;
    employee_id: string;
    manager_id: string;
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

export type ReviewerRole = 'manager' | 'peer' | 'direct_report' | 'cross_functional';

export interface Feedback360 {
  request_id: string;
  reviewer_role: string;
  is_anonymous: boolean;
  asked_count: number;
  responses_count: number;
  /** Nameless replies are held back until three people have answered. */
  waiting_for_more: boolean;
  avg_rating: number | null;
  items: Array<{ rating: number; strengths: string | null; improvements: string | null; respondent_name: string }>;
}

export interface SkillGap {
  user_id: string;
  employee_name: string;
  competency_id: string;
  code: string;
  competency_name: string;
  current_level: number;
  expected_level: number;
}

export interface FeedbackNote {
  id: string;
  from_user_id: string;
  to_user_id: string;
  kind: string;
  visibility: string;
  message: string;
  created_at: string;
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

  /** Creates the review of everyone who has a manager, and tells them. */
  async startReviewRound(input: { name: string; startDate: string; endDate: string; dueDate: string }): Promise<{ started: number; without_manager: number }> {
    ensureDb();
    const { data, error } = await supabase.rpc('start_review_round', { p_name: input.name, p_start: input.startDate, p_end: input.endDate, p_due: input.dueDate });
    if (error) throw error;
    return data as { started: number; without_manager: number };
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

  async updateGoal(goalId: string, patch: { title: string; description: string | null; cycle: string }): Promise<void> {
    ensureDb();
    const { data, error } = await supabase.from('performance_goals').update(patch).eq('id', goalId).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('You cannot change this goal.');
  },

  async removeGoal(goalId: string): Promise<void> {
    ensureDb();
    const { data, error } = await supabase.from('performance_goals').delete().eq('id', goalId).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('This goal has been worked on, so only HR can remove it.');
  },

  async removeKeyResult(krId: string): Promise<void> {
    ensureDb();
    const { data, error } = await supabase.from('perf_key_results').delete().eq('id', krId).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('You cannot remove this result.');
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

  async askForFeedback(input: { subjectId: string; reviewerIds: string[]; role: ReviewerRole; anonymous: boolean; dueDate?: string }): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('ask_for_feedback', {
      p_subject: input.subjectId,
      p_reviewers: input.reviewerIds,
      p_role: input.role,
      p_anonymous: input.anonymous,
      p_due: input.dueDate || null,
    });
    if (error) throw error;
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

  async get360Aggregated(subjectUserId?: string): Promise<Feedback360[]> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_360_aggregated_feedback', { p_subject_user_id: subjectUserId || null });
    if (error) throw error;
    return (data || []) as Feedback360[];
  },

  async getSkills(): Promise<Array<{ id: string; code: string; name: string }>> {
    ensureDb();
    const { data, error } = await supabase.from('perf_competencies').select('id, code, name').order('name');
    if (error) throw error;
    return data || [];
  },

  /** Courses are linked to a skill by its code, so the code is made from the name. */
  async addSkill(input: { name: string; expectedLevel: number }): Promise<void> {
    ensureDb();
    const code = input.name.trim().toUpperCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '_').replace(/^_|_$/g, '').slice(0, 40);
    const { error } = await supabase.from('perf_competencies').insert({ code, name: input.name.trim(), category: 'Core', expected_level: input.expectedLevel });
    if (error) throw error.code === '23505' ? new Error('That skill is already on the list.') : error;
  },

  async setSkillLevel(userId: string, competencyId: string, level: number): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('set_skill_level', { p_user: userId, p_competency: competencyId, p_level: level });
    if (error) throw error;
  },

  async getCompetencyGaps(userId?: string): Promise<SkillGap[]> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_competency_gaps', { p_user_id: userId || null });
    if (error) throw error;
    return (data || []) as SkillGap[];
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

  async finishPlan(planId: string): Promise<void> {
    ensureDb();
    const { data, error } = await supabase.from('perf_pips').update({ status: 'completed' }).eq('id', planId).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Only the manager on this plan or HR can finish it.');
  },

  async submitSelfReview(reviewId: string, selfAssessment: string): Promise<void> {
    ensureDb();
    const { data, error } = await supabase.from('performance_reviews').update({ self_assessment: selfAssessment, self_status: 'submitted' }).eq('id', reviewId).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Your part was not saved.');
  },

  async submitManagerReview(reviewId: string, assessment: string, rating: string): Promise<void> {
    ensureDb();
    const { data, error } = await supabase.from('performance_reviews').update({ manager_assessment: assessment, rating, manager_status: 'completed' }).eq('id', reviewId).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Only the reviewer or HR can write this review.');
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

  async getContinuousFeedback(): Promise<FeedbackNote[]> {
    ensureDb();
    const { data, error } = await supabase.from('perf_continuous_feedback').select('*').order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    return (data || []) as FeedbackNote[];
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
