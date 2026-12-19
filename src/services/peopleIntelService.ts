/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';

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

  async saveSnapshot(dash: PeopleIntelligenceDashboard): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('people_intel_snapshots').upsert({
      snapshot_date: new Date().toISOString().slice(0, 10),
      headcount: dash.overview.active_employees,
      attrition_rate_pct: dash.overview.attrition_rate_pct,
      absenteeism_rate_pct: dash.overview.absenteeism_rate_pct,
      metrics: dash.overview,
    }, { onConflict: 'organisation_id,snapshot_date' });
    if (error) throw error;
  },
};
