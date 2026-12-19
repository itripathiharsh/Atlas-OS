import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface LeaveTypeRecord {
  id: string;
  code: string;
  name: string;
  is_paid: boolean;
  is_statutory: boolean;
  allow_half_day: boolean;
  requires_attachment: boolean;
  color: string;
  active: boolean;
}

export interface LeavePolicyRecord {
  id: string;
  leave_type_id: string;
  name: string;
  accrual_frequency: 'monthly' | 'quarterly' | 'annual' | 'none';
  annual_entitlement: number;
  carry_forward_cap: number;
  encashment_allowed: boolean;
  max_balance?: number | null;
  allow_negative_balance: boolean;
  probation_allowed: boolean;
  exclude_holidays: boolean;
  exclude_weekends: boolean;
  sandwich_rule: boolean;
  active: boolean;
}

export interface LeaveLedgerEntry {
  id: string;
  user_id: string;
  leave_type_code: string;
  entry_type: string;
  days: number;
  balance_after: number;
  reason?: string | null;
  created_at: string;
}

function ensureDb(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const leaveOpsService = {
  async getLeaveTypes(): Promise<LeaveTypeRecord[]> {
    ensureDb();
    const { data, error } = await supabase.from('leave_types').select('*').order('name');
    if (error) throw error;
    return (data || []) as LeaveTypeRecord[];
  },

  async saveLeaveType(payload: Partial<LeaveTypeRecord> & { code: string; name: string }): Promise<LeaveTypeRecord> {
    ensureDb();
    const q = payload.id
      ? supabase.from('leave_types').update(payload).eq('id', payload.id)
      : supabase.from('leave_types').insert(payload);
    const { data, error } = await q.select('*').single();
    if (error) throw error;
    return data as LeaveTypeRecord;
  },

  async getLeavePolicies(): Promise<LeavePolicyRecord[]> {
    ensureDb();
    const { data, error } = await supabase.from('leave_policies').select('*').order('name');
    if (error) throw error;
    return (data || []) as LeavePolicyRecord[];
  },

  async saveLeavePolicy(payload: Partial<LeavePolicyRecord> & { leave_type_id: string; name: string }): Promise<LeavePolicyRecord> {
    ensureDb();
    const q = payload.id
      ? supabase.from('leave_policies').update(payload).eq('id', payload.id)
      : supabase.from('leave_policies').insert(payload);
    const { data, error } = await q.select('*').single();
    if (error) throw error;
    return data as LeavePolicyRecord;
  },

  async calculateWorkingDays(userId: string, startDate: string, endDate: string, isHalfDay = false): Promise<number> {
    ensureDb();
    const { data, error } = await supabase.rpc('calculate_leave_working_days', {
      p_user_id: userId,
      p_start: startDate,
      p_end: endDate,
      p_is_half_day: isHalfDay,
      p_exclude_holidays: true,
      p_exclude_weekends: true,
      p_sandwich: false,
    });
    if (error) throw error;
    return Number(data || 0);
  },

  async adjustBalance(params: { userId: string; leaveTypeCode: string; days: number; entryType: 'opening' | 'accrual' | 'hr_adjustment' | 'encashment' | 'carry_forward' | 'lapse'; reason: string }): Promise<number> {
    ensureDb();
    const { data, error } = await supabase.rpc('adjust_leave_balance', {
      p_user_id: params.userId,
      p_leave_type_code: params.leaveTypeCode,
      p_days: params.days,
      p_entry_type: params.entryType,
      p_reason: params.reason,
    });
    if (error) throw error;
    return Number(data || 0);
  },

  async getLedger(userId?: string): Promise<LeaveLedgerEntry[]> {
    ensureDb();
    let q = supabase.from('leave_balance_ledger').select('*').order('created_at', { ascending: false }).limit(100);
    if (userId) q = q.eq('user_id', userId);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []) as LeaveLedgerEntry[];
  },

  async getTeamLeaveCalendar(startDate: string, endDate: string): Promise<Array<{ user_id: string; user_name: string; start_date: string; end_date: string; leave_type_code: string; status: string }>> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_team_leave_calendar', { p_start: startDate, p_end: endDate });
    if (error) throw error;
    return data || [];
  },

  async selectOptionalHoliday(userId: string, holidayId: string, year: number): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('optional_holiday_selections').upsert({ user_id: userId, holiday_id: holidayId, year }, { onConflict: 'user_id,holiday_id' });
    if (error) throw error;
  },
};
