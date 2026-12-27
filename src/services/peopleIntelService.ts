/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getLocalDateString } from '../lib/dateUtils';

export interface PeopleIntelligenceDashboard {
  overview: {
    total_workforce: number;
    active_employees: number;
    new_joiners: number;
    exits: number;
    voluntary_exits: number;
    involuntary_exits: number;
    attrition_rate_pct: number;
    absenteeism_rate_pct: number;
    attendance_logs_analyzed: number;
    manager_to_employee_ratio: number;
  };
  by_department: Array<{ department: string; headcount: number; exits: number }>;
  by_branch: Array<{ branch: string; headcount: number }>;
  employment_types: Array<{ type: string; count: number }>;
  tenure_distribution: Array<{ bucket: string; count: number }>;
  leave_utilisation: Array<{ leave_type: string; days: number; requests: number }>;
  pulse_enabled: boolean;
  privacy_note: string;
  forecast: {
    is_estimate: true;
    projected_headcount_6m: number;
    estimated_exits_6m: number;
    assumptions: string;
    confidence: string;
  };
  insights: Array<{ kind: string; message: string }>;
}

export interface PeopleEcosystemV2Dashboard extends PeopleIntelligenceDashboard {
  performance_okrs_enabled: boolean;
  lms_enabled: boolean;
  doc_intel_enabled: boolean;
  payroll_intel_enabled: boolean;
  okr_summary: {
    total_goals: number;
    avg_goal_progress_pct: number;
    review_completion_pct: number;
    competency_gaps_count: number;
    by_department: Array<{ department: string; goals: number; avg_progress: number }>;
  } | null;
  lms_summary: {
    total_enrollments: number;
    completed_enrollments: number;
    mandatory_pending: number;
    completion_rate_pct: number;
    learning_hours_completed: number;
    expiring_certificates_30d: number;
    by_department: Array<{ department: string; enrolled: number; completed: number; mandatory_pending: number; completion_pct: number }>;
  } | null;
  doc_compliance: { pending_verification: number; expiring_30d: number; expired: number } | null;
  workforce_cost: { latest_period: string; latest_gross: number; headcount: number; avg_cost_per_employee: number } | null;
  workforce_plans: Array<{ id: string; target_quarter: string; planned_headcount: number; open_vacancies: number; assumptions: string | null; department_name: string }>;
  structured_insights: Array<{ kind: string; observation: string; period: string; metric: string; baseline: string; affected: string; interpretation: string }>;
}

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const peopleIntelService = {
  async getDashboard(filters?: { deptId?: string; branchId?: string; fromDate?: string; toDate?: string }): Promise<PeopleIntelligenceDashboard> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_people_intelligence_dashboard', {
      p_dept_id: filters?.deptId || null,
      p_branch_id: filters?.branchId || null,
      p_from_date: filters?.fromDate || null,
      p_to_date: filters?.toDate || null,
    });
    if (error) throw error;
    return data as PeopleIntelligenceDashboard;
  },

  async getEcosystemV2(filters?: { deptId?: string; branchId?: string; fromDate?: string; toDate?: string }): Promise<PeopleEcosystemV2Dashboard> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_people_intelligence_ecosystem_v2', {
      p_dept_id: filters?.deptId || null,
      p_branch_id: filters?.branchId || null,
      p_from_date: filters?.fromDate || null,
      p_to_date: filters?.toDate || null,
    });
    if (error) throw error;
    return data as PeopleEcosystemV2Dashboard;
  },

  async saveWorkforcePlan(input: { departmentId?: string | null; targetQuarter: string; plannedHeadcount: number; openVacancies: number; assumptions?: string }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('people_workforce_plans').upsert({
      department_id: input.departmentId || null,
      target_quarter: input.targetQuarter.trim(),
      planned_headcount: input.plannedHeadcount,
      open_vacancies: input.openVacancies,
      assumptions: input.assumptions || null,
    }, { onConflict: 'organisation_id,department_id,target_quarter' });
    if (error) throw error;
  },

  async saveSnapshot(dash: PeopleIntelligenceDashboard): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('people_intel_snapshots').upsert({
      snapshot_date: getLocalDateString(),
      headcount: dash.overview.active_employees,
      attrition_rate_pct: dash.overview.attrition_rate_pct,
      absenteeism_rate_pct: dash.overview.absenteeism_rate_pct,
      metrics: dash.overview,
    }, { onConflict: 'organisation_id,snapshot_date' });
    if (error) throw error;
  },
};
