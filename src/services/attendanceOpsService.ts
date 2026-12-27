import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface ShiftItem {
  id: string;
  code: string;
  name: string;
  shift_type: 'fixed' | 'rotating' | 'night' | 'flexible';
  start_time: string;
  end_time: string;
  crosses_midnight: boolean;
  working_hours: number;
  grace_minutes: number;
  break_minutes: number;
  active: boolean;
}

export interface AttendanceRegularisation {
  id: string;
  user_id: string;
  work_date: string;
  requested_clock_in: string;
  requested_clock_out?: string | null;
  requested_work_mode: 'office' | 'remote' | 'focus' | 'field';
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  review_comment?: string | null;
  created_at: string;
}

export interface OvertimeRequest {
  id: string;
  user_id: string;
  work_date: string;
  requested_minutes: number;
  approved_minutes?: number | null;
  multiplier: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

export interface WhoIsIn {
  user_id: string;
  work_mode: 'office' | 'remote' | 'focus' | 'field';
  on_shift: boolean;
}

function ensureDb(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const attendanceOpsService = {
  /** The shift I work today. */
  async getMyShift(): Promise<ShiftItem | null> {
    ensureDb();
    const { data, error } = await supabase.rpc('my_shift');
    if (error) throw error;
    return ((data || [])[0] as ShiftItem) || null;
  },

  /** Who has clocked in and where they work, for everyone. Clock-in times are only for managers and HR. */
  async getWhoIsIn(day: string): Promise<WhoIsIn[]> {
    ensureDb();
    const { data, error } = await supabase.rpc('who_is_in', { p_day: day });
    if (error) throw error;
    return (data || []) as WhoIsIn[];
  },

  async getShifts(): Promise<ShiftItem[]> {
    ensureDb();
    const { data, error } = await supabase.from('shifts').select('*').order('name');
    if (error) throw error;
    return (data || []) as ShiftItem[];
  },

  async saveShift(payload: Partial<ShiftItem> & { code: string; name: string }): Promise<ShiftItem> {
    ensureDb();
    const q = payload.id
      ? supabase.from('shifts').update(payload).eq('id', payload.id)
      : supabase.from('shifts').insert(payload);
    const { data, error } = await q.select('*').single();
    if (error) throw error;
    return data as ShiftItem;
  },

  async assignShift(userId: string, shiftId: string, effectiveFrom: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('shift_assignments').insert({ user_id: userId, shift_id: shiftId, effective_from: effectiveFrom });
    if (error) throw error;
  },

  async startBreak(attendanceLogId: string, userId: string, breakType: 'lunch' | 'tea' | 'personal' = 'lunch'): Promise<string> {
    ensureDb();
    const { data, error } = await supabase
      .from('attendance_breaks')
      .insert({ attendance_log_id: attendanceLogId, user_id: userId, break_type: breakType, started_at: new Date().toISOString() })
      .select('id')
      .single();
    if (error) throw error;
    return data.id;
  },

  async endBreak(breakId: string, startedAtIso: string): Promise<void> {
    ensureDb();
    const ended = new Date();
    const mins = Math.max(1, Math.round((ended.getTime() - new Date(startedAtIso).getTime()) / 60_000));
    const { error } = await supabase
      .from('attendance_breaks')
      .update({ ended_at: ended.toISOString(), duration_minutes: mins })
      .eq('id', breakId);
    if (error) throw error;
  },

  async getRegularisations(): Promise<AttendanceRegularisation[]> {
    ensureDb();
    const { data, error } = await supabase.from('attendance_regularisations').select('*').order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    return (data || []) as AttendanceRegularisation[];
  },

  async submitRegularisation(payload: {
    userId: string;
    workDate: string;
    clockIn: string;
    clockOut?: string;
    workMode: 'office' | 'remote' | 'focus' | 'field';
    reason: string;
  }): Promise<AttendanceRegularisation> {
    ensureDb();
    const { data, error } = await supabase
      .from('attendance_regularisations')
      .insert({
        user_id: payload.userId,
        work_date: payload.workDate,
        requested_clock_in: payload.clockIn,
        requested_clock_out: payload.clockOut || null,
        requested_work_mode: payload.workMode,
        reason: payload.reason,
      })
      .select('*')
      .single();
    if (error) throw error;
    return data as AttendanceRegularisation;
  },

  async decideRegularisation(id: string, status: 'approved' | 'rejected', comment?: string): Promise<void> {
    ensureDb();
    const { error } = await supabase
      .from('attendance_regularisations')
      .update({ status, review_comment: comment || null })
      .eq('id', id);
    if (error) throw error;
  },

  async getOvertimeRequests(): Promise<OvertimeRequest[]> {
    ensureDb();
    const { data, error } = await supabase.from('overtime_requests').select('*').order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    return (data || []) as OvertimeRequest[];
  },

  async submitOvertime(payload: { userId: string; workDate: string; minutes: number; reason: string }): Promise<OvertimeRequest> {
    ensureDb();
    const { data, error } = await supabase
      .from('overtime_requests')
      .insert({ user_id: payload.userId, work_date: payload.workDate, requested_minutes: payload.minutes, reason: payload.reason })
      .select('*')
      .single();
    if (error) throw error;
    return data as OvertimeRequest;
  },

  async decideOvertime(id: string, status: 'approved' | 'rejected', approvedMinutes?: number): Promise<void> {
    ensureDb();
    const { error } = await supabase
      .from('overtime_requests')
      .update({ status, approved_minutes: approvedMinutes ?? null, reviewed_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
  },
};
