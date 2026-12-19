/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface EmployeeRecord {
  id: string;
  profile_id: string;
  employee_code: string;
  legal_entity_id?: string | null;
  branch_id?: string | null;
  department_id?: string | null;
  team_id?: string | null;
  designation_id?: string | null;
  job_grade_id?: string | null;
  manager_id?: string | null;
  employment_type: 'full_time' | 'part_time' | 'contract' | 'intern' | 'consultant';
  joining_date?: string | null;
  probation_months: number;
  confirmation_date?: string | null;
  notice_period_days: number;
  work_location?: string | null;
  lifecycle_status: string;
  resignation_date?: string | null;
  last_working_date?: string | null;
  exit_reason?: string | null;
  fnf_handed_off: boolean;
}

export interface EmploymentHistoryEntry {
  id: string;
  employee_id: string;
  event_type: string;
  effective_date: string;
  old_values: Record<string, any>;
  new_values: Record<string, any>;
  reason?: string | null;
  created_at: string;
}

export interface MaskedSensitiveSummary {
  employee_code: string;
  pan_masked?: string | null;
  uan_masked?: string | null;
  esic_masked?: string | null;
  pf_account_masked?: string | null;
  tax_regime: 'new' | 'old';
  bank_name?: string | null;
  account_number_masked?: string | null;
  account_last4?: string | null;
  ifsc_code?: string | null;
}

function ensureDb(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export function maskValue(raw: string, keepEnd = 4): string {
  const clean = raw.trim();
  if (clean.length <= keepEnd) return clean;
  return 'X'.repeat(clean.length - keepEnd) + clean.slice(-keepEnd);
}

export const employeeCoreService = {
  async getEmployeeByProfile(profileId: string): Promise<EmployeeRecord | null> {
    ensureDb();
    const { data, error } = await supabase.from('employees').select('*').eq('profile_id', profileId).maybeSingle();
    if (error) throw error;
    return data as EmployeeRecord | null;
  },

  async ensureEmployee(profileId: string): Promise<EmployeeRecord> {
    ensureDb();
    const existing = await this.getEmployeeByProfile(profileId);
    if (existing) return existing;
    const { data, error } = await supabase.from('employees').insert({ profile_id: profileId }).select('*').single();
    if (error) throw error;
    return data as EmployeeRecord;
  },

  async getAllEmployees(): Promise<EmployeeRecord[]> {
    ensureDb();
    const { data, error } = await supabase.from('employees').select('*').order('employee_code');
    if (error) throw error;
    return (data || []) as EmployeeRecord[];
  },

  async getSensitiveMasked(profileId: string): Promise<MaskedSensitiveSummary | null> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_employee_sensitive_masked', { p_profile_id: profileId });
    if (error) throw error;
    return (data || null) as MaskedSensitiveSummary | null;
  },

  async savePersonalDetails(employeeId: string, details: Record<string, any>): Promise<void> {
    ensureDb();
    const { error } = await supabase
      .from('employee_personal_details')
      .upsert({ ...details, employee_id: employeeId, updated_at: new Date().toISOString() });
    if (error) throw error;
  },

  async saveStatutoryIds(employeeId: string, input: { pan?: string; uan?: string; esic?: string; pfAccount?: string; taxRegime: 'new' | 'old' }): Promise<void> {
    ensureDb();
    const payload: Record<string, any> = {
      employee_id: employeeId,
      tax_regime: input.taxRegime,
      updated_at: new Date().toISOString(),
    };
    if (input.pan) payload.pan_masked = maskValue(input.pan, 4);
    if (input.uan) payload.uan_masked = maskValue(input.uan, 4);
    if (input.esic) payload.esic_masked = maskValue(input.esic, 4);
    if (input.pfAccount) payload.pf_account_masked = maskValue(input.pfAccount, 4);
    const { error } = await supabase.from('employee_statutory_ids').upsert(payload);
    if (error) throw error;
  },

  async saveBankAccount(employeeId: string, input: { holderName: string; bankName: string; branchName?: string; accountNumber: string; ifscCode: string }): Promise<void> {
    ensureDb();
    const last4 = input.accountNumber.replace(/\s+/g, '').slice(-4);
    const { error } = await supabase.from('employee_bank_accounts').insert({
      employee_id: employeeId,
      account_holder_name: input.holderName,
      bank_name: input.bankName,
      branch_name: input.branchName || null,
      account_number_masked: maskValue(input.accountNumber.replace(/\s+/g, ''), 4),
      account_last4: last4,
      ifsc_code: input.ifscCode.toUpperCase(),
      is_primary: true,
    });
    if (error) throw error;
  },

  async getEmploymentHistory(employeeId: string): Promise<EmploymentHistoryEntry[]> {
    ensureDb();
    const { data, error } = await supabase
      .from('employment_history')
      .select('*')
      .eq('employee_id', employeeId)
      .order('effective_date', { ascending: false });
    if (error) throw error;
    return (data || []) as EmploymentHistoryEntry[];
  },

  async recordLifecycleEvent(params: {
    profileId: string;
    eventType: string;
    effectiveDate: string;
    newValues: Record<string, any>;
    reason?: string;
  }): Promise<string> {
    ensureDb();
    const { data, error } = await supabase.rpc('record_lifecycle_event', {
      p_profile_id: params.profileId,
      p_event_type: params.eventType,
      p_effective_date: params.effectiveDate,
      p_new_values: params.newValues,
      p_reason: params.reason || null,
    });
    if (error) throw error;
    return String(data);
  },

  async getOnboardingTemplates() {
    ensureDb();
    const { data, error } = await supabase.from('onboarding_templates').select('*, onboarding_template_items(*)').order('name');
    if (error) throw error;
    return data || [];
  },
};
