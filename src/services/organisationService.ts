/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';

function ensureDb(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export interface Organisation {
  id: string;
  name: string;
  slug: string;
  logo_url?: string | null;
  industry?: string | null;
  size_band?: string | null;
  country: string;
  state?: string | null;
  city?: string | null;
  address?: string | null;
  postal_code?: string | null;
  timezone: string;
  currency: string;
  locale: string;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  status: 'active' | 'trial' | 'suspended';
  plan_tier: string;
  max_employees: number;
}

export interface OrgSettings {
  organisation_id: string;
  financial_year_start_month: number;
  weekly_off_days: number[];
  working_days_per_week: number;
  default_work_start: string;
  default_work_end: string;
  default_working_hours: number;
  date_format: string;
  branding: Record<string, any>;
  notification_defaults: { in_app: boolean; email: boolean; push: boolean; daily_digest: boolean };
}

export interface LegalEntity {
  id: string;
  organisation_id: string;
  name: string;
  legal_name: string;
  code: string;
  cin?: string | null;
  tan?: string | null;
  pan?: string | null;
  gstin?: string | null;
  pf_code?: string | null;
  esic_code?: string | null;
  address?: string | null;
  country: string;
  state?: string | null;
  city?: string | null;
  currency: string;
  is_primary: boolean;
  active: boolean;
}

export interface Branch {
  id: string;
  organisation_id: string;
  legal_entity_id?: string | null;
  name: string;
  code: string;
  address?: string | null;
  country: string;
  state?: string | null;
  city?: string | null;
  postal_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius_m?: number | null;
  timezone: string;
  admin_user_id?: string | null;
  working_hours_start?: string | null;
  working_hours_end?: string | null;
  weekly_off_days?: number[] | null;
  active: boolean;
}

export interface JobGrade {
  id: string;
  code: string;
  name: string;
  level_rank: number;
  description?: string | null;
  active: boolean;
}

export interface Designation {
  id: string;
  code: string;
  title: string;
  description?: string | null;
  job_category?: string | null;
  employment_classification?: string | null;
  grade_id?: string | null;
  active: boolean;
}

export interface SalaryBand {
  id: string;
  grade_id?: string | null;
  designation_id?: string | null;
  currency: string;
  min_annual: number;
  mid_annual: number;
  max_annual: number;
  effective_from: string;
  active: boolean;
}

export interface Position {
  id: string;
  code: string;
  title: string;
  department_id?: string | null;
  branch_id?: string | null;
  legal_entity_id?: string | null;
  designation_id?: string | null;
  reports_to_position_id?: string | null;
  incumbent_user_id?: string | null;
  status: 'open' | 'filled' | 'frozen' | 'closed';
}

export interface ReportingLine {
  id: string;
  employee_id: string;
  manager_id: string;
  line_type: 'primary' | 'dotted' | 'temporary';
  effective_from: string;
  effective_to?: string | null;
  reason?: string | null;
}

export const organisationService = {
  async getCurrentOrganisation(): Promise<Organisation | null> {
    ensureDb();
    const { data, error } = await supabase.from('organisations').select('*').limit(1).maybeSingle();
    if (error) throw error;
    return data as Organisation | null;
  },

  async updateOrganisation(id: string, updates: Partial<Organisation>): Promise<Organisation> {
    ensureDb();
    const { data, error } = await supabase
      .from('organisations')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    return data as Organisation;
  },

  async getOrgSettings(): Promise<OrgSettings | null> {
    ensureDb();
    const { data, error } = await supabase.from('org_settings').select('*').limit(1).maybeSingle();
    if (error) throw error;
    return data as OrgSettings | null;
  },

  async updateOrgSettings(orgId: string, updates: Partial<OrgSettings>): Promise<OrgSettings> {
    ensureDb();
    const { data, error } = await supabase
      .from('org_settings')
      .upsert({ ...updates, organisation_id: orgId, updated_at: new Date().toISOString() })
      .select('*')
      .single();
    if (error) throw error;
    return data as OrgSettings;
  },

  // Legal Entities
  async getLegalEntities(): Promise<LegalEntity[]> {
    ensureDb();
    const { data, error } = await supabase.from('legal_entities').select('*').order('name');
    if (error) throw error;
    return (data || []) as LegalEntity[];
  },

  async saveLegalEntity(payload: Partial<LegalEntity> & { name: string; legal_name: string; code: string }): Promise<LegalEntity> {
    ensureDb();
    if (payload.id) {
      const { id, ...rest } = payload;
      const { data, error } = await supabase.from('legal_entities').update({ ...rest, updated_at: new Date().toISOString() }).eq('id', id).select('*').single();
      if (error) throw error;
      return data as LegalEntity;
    }
    const { data, error } = await supabase.from('legal_entities').insert(payload).select('*').single();
    if (error) throw error;
    return data as LegalEntity;
  },

  // Branches
  async getBranches(): Promise<Branch[]> {
    ensureDb();
    const { data, error } = await supabase.from('branches').select('*').order('name');
    if (error) throw error;
    return (data || []) as Branch[];
  },

  async saveBranch(payload: Partial<Branch> & { name: string; code: string }): Promise<Branch> {
    ensureDb();
    if (payload.id) {
      const { id, ...rest } = payload;
      const { data, error } = await supabase.from('branches').update({ ...rest, updated_at: new Date().toISOString() }).eq('id', id).select('*').single();
      if (error) throw error;
      return data as Branch;
    }
    const { data, error } = await supabase.from('branches').insert(payload).select('*').single();
    if (error) throw error;
    return data as Branch;
  },

  // Departments & Teams CRUD (closes ORG-2.4-01/02)
  async saveDepartment(payload: { id?: string; name: string; code?: string | null; description?: string | null; lead_id?: string | null; parent_id?: string | null; branch_id?: string | null; legal_entity_id?: string | null; active?: boolean }) {
    ensureDb();
    if (payload.id) {
      const { id, ...rest } = payload;
      const { data, error } = await supabase.from('departments').update({ ...rest, updated_at: new Date().toISOString() }).eq('id', id).select('*').single();
      if (error) throw error;
      return data;
    }
    const { data, error } = await supabase.from('departments').insert(payload).select('*').single();
    if (error) throw error;
    return data;
  },

  async saveTeam(payload: { id?: string; department_id: string; name: string; code?: string | null; lead_id?: string | null; active?: boolean }) {
    ensureDb();
    if (payload.id) {
      const { id, ...rest } = payload;
      const { data, error } = await supabase.from('teams').update({ ...rest, updated_at: new Date().toISOString() }).eq('id', id).select('*').single();
      if (error) throw error;
      return data;
    }
    const { data, error } = await supabase.from('teams').insert(payload).select('*').single();
    if (error) throw error;
    return data;
  },

  // Job grades, Designations, Salary bands, Positions
  async getJobGrades(): Promise<JobGrade[]> {
    ensureDb();
    const { data, error } = await supabase.from('job_grades').select('*').order('level_rank');
    if (error) throw error;
    return (data || []) as JobGrade[];
  },

  async saveJobGrade(payload: Partial<JobGrade> & { code: string; name: string }): Promise<JobGrade> {
    ensureDb();
    const q = payload.id
      ? supabase.from('job_grades').update(payload).eq('id', payload.id)
      : supabase.from('job_grades').insert(payload);
    const { data, error } = await q.select('*').single();
    if (error) throw error;
    return data as JobGrade;
  },

  async getDesignations(): Promise<Designation[]> {
    ensureDb();
    const { data, error } = await supabase.from('designations').select('*').order('title');
    if (error) throw error;
    return (data || []) as Designation[];
  },

  async saveDesignation(payload: Partial<Designation> & { code: string; title: string }): Promise<Designation> {
    ensureDb();
    const q = payload.id
      ? supabase.from('designations').update({ ...payload, updated_at: new Date().toISOString() }).eq('id', payload.id)
      : supabase.from('designations').insert(payload);
    const { data, error } = await q.select('*').single();
    if (error) throw error;
    return data as Designation;
  },

  async getSalaryBands(): Promise<SalaryBand[]> {
    ensureDb();
    const { data, error } = await supabase.from('salary_bands').select('*').order('effective_from', { ascending: false });
    if (error) throw error;
    return (data || []) as SalaryBand[];
  },

  async saveSalaryBand(payload: Partial<SalaryBand> & { min_annual: number; mid_annual: number; max_annual: number }): Promise<SalaryBand> {
    ensureDb();
    const q = payload.id
      ? supabase.from('salary_bands').update(payload).eq('id', payload.id)
      : supabase.from('salary_bands').insert(payload);
    const { data, error } = await q.select('*').single();
    if (error) throw error;
    return data as SalaryBand;
  },

  async getPositions(): Promise<Position[]> {
    ensureDb();
    const { data, error } = await supabase.from('positions').select('*').order('code');
    if (error) throw error;
    return (data || []) as Position[];
  },

  async savePosition(payload: Partial<Position> & { code: string; title: string }): Promise<Position> {
    ensureDb();
    const q = payload.id
      ? supabase.from('positions').update({ ...payload, updated_at: new Date().toISOString() }).eq('id', payload.id)
      : supabase.from('positions').insert(payload);
    const { data, error } = await q.select('*').single();
    if (error) throw error;
    return data as Position;
  },

  async getReportingLines(): Promise<ReportingLine[]> {
    ensureDb();
    const { data, error } = await supabase.from('reporting_lines').select('*').order('effective_from', { ascending: false });
    if (error) throw error;
    return (data || []) as ReportingLine[];
  },

  async addReportingLine(payload: Omit<ReportingLine, 'id'>): Promise<ReportingLine> {
    ensureDb();
    const { data, error } = await supabase.from('reporting_lines').insert(payload).select('*').single();
    if (error) throw error;
    return data as ReportingLine;
  },

  async getReportingSubtree(rootUserId?: string): Promise<Array<{ user_id: string; manager_id: string | null; depth: number }>> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_reporting_subtree', rootUserId ? { p_root_user_id: rootUserId } : {});
    if (error) throw error;
    return data || [];
  },
};
