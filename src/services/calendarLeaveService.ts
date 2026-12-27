import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { createChannelName, safeUnsubscribe } from '../lib/realtime';
import { CalendarEventRow, LeaveRequestRow, HolidayRow, LeaveStatus, LeaveType } from '../types/database';
import { auditService } from './auditService';
import { formatDay, getLocalDateString } from '../lib/dateUtils';
import { isDayOff, type WorkWeek } from '../lib/workWeek';

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access calendar/leave');
}

async function requireUser(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data?.user?.id) throw new Error('Not authenticated');
  return data.user.id;
}

function computeDays(startDate: string, endDate: string): number {
  const s = new Date(startDate);
  const e = new Date(endDate);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) throw new Error('Invalid dates provided.');
  if (e < s) throw new Error('End date cannot be before start date.');
  return Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
}

/**
 * Working days inclusive of both endpoints, using the company's own working week.
 * Pure calendar rule — organization holidays are NOT subtracted because the
 * leave model stores total_days as calendar days and has no holiday-exemption
 * business rule; days off are never silently counted as working days.
 */
export function computeWorkingDays(startDate: string, endDate: string, week?: WorkWeek[]): number {
  const s = new Date(startDate + 'T00:00:00');
  const e = new Date(endDate + 'T00:00:00');
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return 0;
  if (e < s) return 0;
  let count = 0;
  const cursor = new Date(s);
  while (cursor <= e) {
    if (!isDayOff(getLocalDateString(cursor), week)) count++;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

/**
 * True when [aStart, aEnd] and [bStart, bEnd] overlap (inclusive).
 */
export function leaveRangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export const calendarEventsService = {
  async getEvents(): Promise<CalendarEventRow[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('calendar_events')
      .select('*')
      .order('start_date', { ascending: true });

    if (error) throw error;
    return data || [];
  },

  /** HR, admins, the CEO and finance: they see and add dates such as a payroll lock. The database enforces it. */
  async seesHrFinanceDates(): Promise<boolean> {
    ensureSupabase();
    const { data, error } = await supabase.rpc('sees_hr_finance_dates');
    return !error && data === true;
  },

  async createEvent(input: {
    title: string;
    description?: string;
    eventType?: 'deadline' | 'personal' | 'company';
    startDate: string;
    endDate?: string;
    projectId?: string;
  }): Promise<CalendarEventRow> {
    ensureSupabase();
    const userId = await requireUser();

    const title = input.title?.trim();
    if (!title) throw new Error('Event title is required.');

    if (!input.startDate) throw new Error('Start date is required.');
    if (input.endDate && input.endDate < input.startDate) {
      throw new Error('End date cannot be before start date.');
    }

    let projectId: string | null = null;
    if (input.projectId) {
      const { data: proj, error: projErr } = await supabase
        .from('projects')
        .select('id')
        .eq('id', input.projectId)
        .maybeSingle();
      if (projErr) throw projErr;
      if (!proj) throw new Error('Project not found or not accessible');
      projectId = input.projectId;
    }

    // RLS enforces owner_id = auth.uid(); explicit here for clarity.
    const { data, error } = await supabase
      .from('calendar_events')
      .insert({
        title,
        description: input.description?.trim() || null,
        event_type: input.eventType || 'personal',
        start_date: input.startDate,
        end_date: input.endDate || null,
        owner_id: userId,
        project_id: projectId
      })
      .select()
      .single();

    if (error) throw error;
    if (!data) throw new Error('Event creation failed: no data returned');
    return data as CalendarEventRow;
  },

  async updateEvent(
    id: string,
    updates: { title?: string; description?: string; eventType?: string; startDate?: string; endDate?: string | null }
  ): Promise<CalendarEventRow> {
    ensureSupabase();
    await requireUser();

    const payload: any = {};
    if (updates.title !== undefined) {
      const t = updates.title.trim();
      if (!t) throw new Error('Event title is required.');
      payload.title = t;
    }
    if (updates.description !== undefined) payload.description = updates.description?.trim() || null;
    if (updates.eventType !== undefined) payload.event_type = updates.eventType;
    if (updates.startDate !== undefined) payload.start_date = updates.startDate;
    if (updates.endDate !== undefined) payload.end_date = updates.endDate || null;
    if (Object.keys(payload).length === 0) throw new Error('No updates provided');
    payload.updated_at = new Date().toISOString();

    // Row-count check so unauthorized updates surface as errors (RLS filters to 0 rows)
    const { data, error } = await supabase
      .from('calendar_events')
      .update(payload)
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Event not found or not authorized');
    const { data: row, error: rowErr } = await supabase.from('calendar_events').select('*').eq('id', id).maybeSingle();
    if (rowErr) throw rowErr;
    return row as CalendarEventRow;
  },

  async deleteEvent(id: string): Promise<void> {
    ensureSupabase();
    await requireUser();

    const { data, error } = await supabase.from('calendar_events').delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Event not found or not authorized');
  }
};

export const leaveService = {
  async getMyLeaveRequests(): Promise<LeaveRequestRow[]> {
    ensureSupabase();
    const userId = await requireUser();
    const { data, error } = await supabase
      .from('leave_requests')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []) as LeaveRequestRow[];
  },

  /**
   * Own requests enriched with the reviewer's display name where a decision
   * has been recorded. Employees see only their own rows (RLS).
   */
  async getMyLeaveRequestsWithReviewer(): Promise<(LeaveRequestRow & { reviewerName?: string | null })[]> {
    ensureSupabase();
    const userId = await requireUser();
    const { data, error } = await supabase
      .from('leave_requests')
      .select('*, reviewer:profiles!reviewed_by(name)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map((r: any) => ({ ...r, reviewerName: r.reviewer?.name ?? null }));
  },

  /**
   * Realtime subscription to the authenticated user's own leave requests.
   * Requires leave_requests in the supabase_realtime publication (migration 028).
   * Returns an unsubscribe function; RLS scopes delivered events to own rows.
   */
  subscribeToMyLeaveRequests(
    onEvent: (eventType: 'INSERT' | 'UPDATE' | 'DELETE') => void
  ): () => void {
    if (!isSupabaseConfigured) return () => {};
    const channel = supabase
      .channel(createChannelName('leave-requests'))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'leave_requests' },
        (payload: any) => {
          if (payload?.eventType) onEvent(payload.eventType);
        }
      )
      .subscribe();
    return () => safeUnsubscribe(channel);
  },

  async getAllVisibleLeaveRequests(): Promise<(LeaveRequestRow & { requesterName?: string })[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('leave_requests')
      .select('*, requester:profiles!user_id(name)')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map((r: any) => ({ ...r, requesterName: r.requester?.name }));
  },

  /**
   * Submit a leave request as the authenticated user (identity is always
   * derived from auth.uid(), never from client-supplied ids).
   * Enforces conflict detection against the requester's own active requests;
   * the database adds a second, authoritative overlap exclusion constraint.
   */
  async submitLeave(input: {
    leaveType: LeaveType;
    reason: string;
    startDate: string;
    endDate: string;
  }): Promise<LeaveRequestRow> {
    ensureSupabase();
    const userId = await requireUser();

    const reason = input.reason?.trim();
    if (!reason) throw new Error('A reason is required to submit a leave request.');
    if (!input.startDate || !input.endDate) throw new Error('Start and end dates are required.');
    const totalDays = computeDays(input.startDate, input.endDate); // also rejects reversed ranges

    // Duplicate/conflicting request detection against own pending/approved rows.
    // Employees can only ever see their own rows here (RLS), so this check is
    // complete for the requester's perspective.
    const { data: conflicts, error: conflictErr } = await supabase
      .from('leave_requests')
      .select('id, status, start_date, end_date')
      .eq('user_id', userId)
      .in('status', ['pending', 'approved'])
      .lte('start_date', input.endDate)
      .gte('end_date', input.startDate);

    if (conflictErr) throw conflictErr;
    if (conflicts && conflicts.length > 0) {
      const c = conflicts[0];
      throw new Error(
        `You already have ${c.status === 'approved' ? 'approved leave' : 'a request waiting'} for ${formatDay(c.start_date)}${c.end_date !== c.start_date ? ` to ${formatDay(c.end_date)}` : ''}. Choose other dates or cancel that one.`
      );
    }

    const { data, error } = await supabase
      .from('leave_requests')
      .insert({
        user_id: userId,
        leave_type: input.leaveType,
        reason,
        start_date: input.startDate,
        end_date: input.endDate,
        total_days: totalDays
      })
      .select()
      .single();

    if (error) throw error;
    if (!data) throw new Error('Leave submission failed: no data returned');
    const request = data as LeaveRequestRow;

    auditService.logAuditEvent({
      action: 'LEAVE_REQUESTED',
      entityType: 'leave',
      entityId: request.id,
      details: {
        userId,
        leaveType: request.leave_type,
        startDate: request.start_date,
        endDate: request.end_date,
        totalDays: request.total_days
      }
    });

    // The database tells the approver.
    return request;
  },

  async cancelLeave(id: string): Promise<void> {
    ensureSupabase();
    const userId = await requireUser();

    const { data, error } = await supabase
      .from('leave_requests')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .eq('status', 'pending')
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Leave request not found, already decided, or not authorized');

    auditService.logAuditEvent({
      action: 'LEAVE_CANCELLED',
      entityType: 'leave',
      entityId: id,
      details: { userId }
    });
  }
};

export const holidaysService = {
  async getHolidays(): Promise<HolidayRow[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('holidays')
      .select('*')
      .order('holiday_date', { ascending: true });

    if (error) throw error;
    return data || [];
  },

  async createHoliday(input: { name: string; holiday_date: string; region?: string }): Promise<HolidayRow> {
    ensureSupabase();
    await requireUser();
    const { data, error } = await supabase
      .from('holidays')
      .insert({
        name: input.name.trim(),
        holiday_date: input.holiday_date,
        region: input.region?.trim() || 'Global',
      })
      .select()
      .single();
    if (error) throw error;
    return data as HolidayRow;
  },

  async deleteHoliday(id: string): Promise<void> {
    ensureSupabase();
    await requireUser();
    const { error } = await supabase.from('holidays').delete().eq('id', id);
    if (error) throw error;
  }
};
