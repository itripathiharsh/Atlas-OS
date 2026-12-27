import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Meeting, Decision } from '../data/atlasData';
import { getLocalDateString, isMeetingOver } from '../lib/dateUtils';
import { nextCode } from './nextCode';
import { auditService } from './auditService';
import { notificationsService } from './notificationsService';

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access meetings');
}

// ---------------------------------------------------------------------------
// Time foundation helpers (Phase 1 — Google Calendar/Meet readiness).
// The legacy `time`/`duration` columns are display strings ("10:00 AM UTC",
// "45 mins"); `starts_at`/`duration_minutes` are the canonical representations
// added by migration 013. These helpers keep both in sync on write.
// ---------------------------------------------------------------------------

/** Parse a legacy time string ("10:00 AM UTC", "9:30 PM", "14:05") to minutes since midnight. */
function parseTimeToMinutes(raw?: string | null): number | null {
  let s = (raw ?? '').trim();
  if (!s) return null;
  s = s.replace(/\s*(UTC|GMT|IST|PST|EST|CET|AEDT|AEST)\s*$/i, '').trim();

  const ampm = s.match(/^(\d{1,2})(?:[:.](\d{1,2}))?\s*(AM|PM)$/i);
  if (ampm) {
    const hours = (parseInt(ampm[1], 10) % 12) + (/pm/i.test(ampm[3]) ? 12 : 0);
    return hours * 60 + (ampm[2] ? parseInt(ampm[2], 10) : 0);
  }

  const h24 = s.match(/^(\d{1,2})(?:[:.](\d{1,2}))?$/);
  if (h24) {
    const hours = parseInt(h24[1], 10);
    if (hours >= 0 && hours <= 23) return hours * 60 + (h24[2] ? parseInt(h24[2], 10) : 0);
  }
  return null;
}

/** Parse a legacy duration string ("45 mins", "90 min", "1 hour", "1.5 hours") to minutes. */
function parseDurationToMinutes(raw?: string | null): number | null {
  const s = raw ?? '';
  const mins = s.match(/(\d+(?:\.\d+)?)\s*min/i);
  if (mins) return Math.min(Math.max(Math.round(parseFloat(mins[1])), 1), 1440);
  const hrs = s.match(/(\d+(?:\.\d+)?)\s*h/i);
  if (hrs) return Math.min(Math.max(Math.round(parseFloat(hrs[1]) * 60), 1), 1440);
  return null;
}

/** Canonical UTC start instant from a YYYY-MM-DD date plus legacy time string (midnight-UTC fallback). */
/** Minutes east of UTC for the zone suffix on a legacy time string ("10:00 AM IST"). Unknown/none → UTC. */
const ZONE_OFFSET_MINUTES: Record<string, number> = { UTC: 0, GMT: 0, IST: 330, CET: 60, AEST: 600, AEDT: 660, EST: -300, PST: -480 };
function zoneOffsetMinutes(raw?: string | null): number {
  const m = (raw ?? '').trim().match(/\b(UTC|GMT|IST|PST|EST|CET|AEDT|AEST)\s*$/i);
  return m ? ZONE_OFFSET_MINUTES[m[1].toUpperCase()] ?? 0 : 0;
}

function computeStartsAt(date?: string | null, time?: string | null): string | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(`${date}T00:00:00.000Z`);
  // Wall-clock time in the stated zone → UTC instant (e.g. 10:00 IST is 04:30 UTC).
  d.setUTCMinutes(d.getUTCMinutes() + (parseTimeToMinutes(time) ?? 0) - zoneOffsetMinutes(time));
  return d.toISOString();
}

interface MeetingRowLike {
  id: string;
  title: string;
  project_id?: string | null;
  project?: { name?: string | null } | null;
  date: string;
  time: string;
  duration?: string | null;
  status?: string | null;
  lead_id?: string | null;
  lead?: { name?: string | null } | null;
  agenda?: string[] | null;
  decisions?: { code: string }[] | null;
  meeting_link?: string | null;
  recording_url?: string | null;
  summary?: string | null;
  starts_at?: string | null;
  duration_minutes?: number | null;
  integration_status?: Meeting['integrationStatus'] | null;
}

/** Single source of truth for row -> app-model mapping (legacy-safe). */
function mapMeetingRow(m: MeetingRowLike, attendees: string[] = []): Meeting {
  const startsAt = m.starts_at || computeStartsAt(m.date, m.time) || undefined;
  const durationMinutes = m.duration_minutes ?? parseDurationToMinutes(m.duration);
  return {
    id: m.id,
    title: m.title,
    projectId: m.project_id || undefined,
    projectName: m.project?.name || '',
    date: m.date,
    time: m.time,
    duration: m.duration || '45 mins',
    status: m.status !== 'completed' && isMeetingOver({ startsAt, date: m.date, durationMinutes }) ? 'completed' : (m.status as Meeting['status']) || 'upcoming',
    leadId: m.lead_id || '',
    leadName: m.lead?.name || '',
    attendees,
    agenda: m.agenda || [],
    decisionsMade: m.decisions?.map((d: any) => d.code) || [],
    actionItemIds: [],
    meetingLink: m.meeting_link || m.recording_url || undefined,
    recordingUrl: m.recording_url || undefined,
    summary: m.summary || '',
    startsAt,
    durationMinutes,
    integrationStatus: m.integration_status || 'none'
  };
}

const MEETING_SELECT = '*, project:projects(name), lead:profiles!lead_id(name), decisions(*)';

export const meetingsService = {
  async getMeetings(): Promise<Meeting[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('meetings')
      .select(MEETING_SELECT)
      .order('date', { ascending: false });

    if (error) throw error;
    return (data || []).map((m) => mapMeetingRow(m));
  },

  /** Meetings this person leads or is invited to. getMeetings() also returns ones they may only look at. */
  async getMyMeetingIds(userId: string, meetings: Meeting[]): Promise<Set<string>> {
    ensureSupabase();
    const { data, error } = await supabase.from('meeting_participants').select('meeting_id').eq('user_id', userId);
    if (error) throw error;
    const mine = new Set<string>((data || []).map((row: { meeting_id: string }) => row.meeting_id));
    for (const m of meetings) if (m.leadId === userId) mine.add(m.id);
    return mine;
  },

  async getMyMeetings(userId?: string): Promise<Meeting[]> {
    if (!userId) return [];
    const all = await this.getMeetings();
    const mine = await this.getMyMeetingIds(userId, all);
    return all.filter((m) => mine.has(m.id));
  },

  async getMeetingById(meetingId: string): Promise<Meeting | null> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('meetings')
      .select('*, project:projects(name), lead:profiles!lead_id(name), decisions(*), meeting_participants(user_id)')
      .eq('id', meetingId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    // Fetch participants separately for full profiles
    const { data: parts } = await supabase.from('meeting_participants').select('user_id').eq('meeting_id', meetingId);
    return mapMeetingRow(data, parts?.map((p: any) => p.user_id) || []);
  },

  async getMeetingsByProject(projectId: string): Promise<Meeting[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('meetings')
      .select(MEETING_SELECT)
      .eq('project_id', projectId)
      .order('date', { ascending: false });
    if (error) throw error;
    return (data || []).map((m) => mapMeetingRow(m));
  },

  async createMeeting(meeting: Partial<Meeting>): Promise<Meeting> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    const effectiveLeadId = user?.id || meeting.leadId || null;
    const isValidUuid = effectiveLeadId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(effectiveLeadId);

    if (!isValidUuid || !effectiveLeadId) {
      throw new Error('Not authenticated: cannot create meeting without a valid lead');
    }

    // Validate project exists if provided
    if (meeting.projectId) {
      const { data: proj, error: projErr } = await supabase.from('projects').select('id').eq('id', meeting.projectId).maybeSingle();
      if (projErr) throw projErr;
      if (!proj) throw new Error('Project not found or not accessible');
    }

    const date = meeting.date || getLocalDateString();

    const { data, error } = await supabase
      .from('meetings')
      .insert({
        title: meeting.title || 'Untitled Meeting',
        date,
        time: meeting.time || '10:00 AM IST',
        duration: meeting.duration || '45 mins',
        status: meeting.status || 'upcoming',
        lead_id: effectiveLeadId,
        project_id: meeting.projectId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(meeting.projectId) ? meeting.projectId : null,
        meeting_link: meeting.meetingLink || null,
        summary: meeting.summary || '',
        agenda: meeting.agenda || [],
        // Canonical time representation (migration 013)
        starts_at: meeting.startsAt || computeStartsAt(date, meeting.time || '10:00 AM IST'),
        duration_minutes: meeting.durationMinutes ?? parseDurationToMinutes(meeting.duration || '45 mins') ?? 45
      })
      .select('*, project:projects(name), lead:profiles!lead_id(name)')
      .single();

    if (error) throw error;
    if (!data) throw new Error('Meeting creation failed: no data returned');

    await auditService.logAuditEvent({
      action: 'MEETING_SCHEDULED',
      entityType: 'meeting',
      entityId: data.id,
      details: { title: data.title }
    });

    // Auto-add lead as participant
    const attendeesList = new Set<string>([effectiveLeadId]);
    try {
      await supabase.from('meeting_participants').insert({ meeting_id: data.id, user_id: effectiveLeadId });
    } catch (partErr) {
      console.warn('[meetingsService] Failed to auto-add meeting lead as participant:', partErr);
    }

    // Add and invite initial participants (§Feature 5)
    if (meeting.attendees && meeting.attendees.length > 0) {
      for (const attendeeId of meeting.attendees) {
        if (!attendeeId || attendeeId === effectiveLeadId) continue;
        try {
          const { error: partErr } = await supabase.from('meeting_participants').insert({
            meeting_id: data.id,
            user_id: attendeeId
          });
          if (!partErr) {
            attendeesList.add(attendeeId);
            await notificationsService.createNotification({
              userId: attendeeId,
              title: `Meeting Invitation: ${data.title}`,
              subtitle: `Scheduled for ${data.date} at ${data.time}`,
              linkUrl: `/meeting/${data.id}`,
              type: 'meeting_invite',
              contextType: 'meeting',
              contextId: data.id,
              dedupeKey: `meeting_invite:${data.id}:${attendeeId}`
            }).catch(notifErr => console.warn('[MeetingsService] initial invite notify warning:', notifErr?.message));
          }
        } catch (e) {
          console.warn('[MeetingsService] add initial attendee warning:', e);
        }
      }
    }

    return mapMeetingRow(data, Array.from(attendeesList));
  },

  async updateMeeting(
    meetingId: string,
    updates: Partial<{
      title: string; date: string; time: string; duration: string; status: Meeting['status'];
      projectId: string | null; meetingLink: string | null; summary: string; agenda: string[];
      startsAt: string | null; durationMinutes: number | null; integrationStatus: Meeting['integrationStatus'];
    }>
  ): Promise<Meeting> {
    ensureSupabase();
    const payload: any = {};
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.date !== undefined) payload.date = updates.date;
    if (updates.time !== undefined) payload.time = updates.time;
    if (updates.duration !== undefined) payload.duration = updates.duration;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.projectId !== undefined) payload.project_id = updates.projectId;
    if (updates.meetingLink !== undefined) payload.meeting_link = updates.meetingLink;
    if (updates.summary !== undefined) payload.summary = updates.summary;
    if (updates.agenda !== undefined) payload.agenda = updates.agenda;

    // Keep the canonical start instant in sync when scheduling inputs change
    if (updates.startsAt !== undefined && updates.date === undefined && updates.time === undefined) {
      payload.starts_at = updates.startsAt;
    } else if (updates.date !== undefined || updates.time !== undefined) {
      const { data: current } = await supabase.from('meetings').select('date, time').eq('id', meetingId).single();
      payload.starts_at = computeStartsAt(updates.date ?? current?.date, updates.time ?? current?.time);
    }
    if (updates.durationMinutes !== undefined) {
      payload.duration_minutes = updates.durationMinutes;
    } else if (updates.duration !== undefined) {
      payload.duration_minutes = parseDurationToMinutes(updates.duration) ?? 45;
    }
    // Honest Google-integration state transitions (no external calls in Phase 1)
    if (updates.integrationStatus !== undefined) payload.integration_status = updates.integrationStatus;

    payload.updated_at = new Date().toISOString();

    const { data, error } = await supabase.from('meetings').update(payload).eq('id', meetingId).select('*, project:projects(name), lead:profiles!lead_id(name)').single();
    if (error) throw error;
    if (!data) throw new Error('Meeting update failed');
    return mapMeetingRow(data);
  },

  // Participants
  async deleteMeeting(meetingId: string): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase.from('meetings').delete().eq('id', meetingId).select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Meeting not found or not authorized');

    await auditService.logAuditEvent({
      action: 'MEETING_DELETED',
      entityType: 'meeting',
      entityId: meetingId
    });
  },

  async getParticipants(meetingId: string): Promise<{ id: string; name: string; avatar: string }[]> {
    ensureSupabase();
    const { data, error } = await supabase.from('meeting_participants').select('user_id, profiles!user_id(id, name, avatar_url)').eq('meeting_id', meetingId);
    if (error) throw error;
    return (data || []).map((p: any) => ({
      id: p.profiles?.id || p.user_id,
      name: p.profiles?.name || 'Participant',
      avatar: p.profiles?.avatar_url || ''
    }));
  },

  async addParticipant(meetingId: string, userId: string): Promise<void> {
    ensureSupabase();
    const { data: prof, error: profErr } = await supabase.from('profiles').select('id, account_status').eq('id', userId).maybeSingle();
    if (profErr) throw profErr;
    if (!prof) throw new Error('User not found');
    if (prof.account_status !== 'active') throw new Error('User not active');
    const { error } = await supabase.from('meeting_participants').insert({ meeting_id: meetingId, user_id: userId });
    if (error) throw error;
    // Delivery is part of the invite contract — surface failures honestly
    // (the participant row itself has already been committed by RLS-checked insert above).
    const { data: meeting } = await supabase.from('meetings').select('title').eq('id', meetingId).maybeSingle();
    try {
      await notificationsService.createNotification({
        userId,
        title: `Added to meeting: ${meeting?.title || 'A meeting'}`,
        subtitle: 'You have been added as a participant',
        linkUrl: `/meeting/${meetingId}`,
        type: 'meeting_invite',
        contextType: 'meeting',
        contextId: meetingId,
        dedupeKey: `meeting_invite:${meetingId}:${userId}`
      });
    } catch (notifErr: any) {
      console.warn('[MeetingsService] invite notification delivery failed:', notifErr?.message);
      throw new Error(`Participant added, but the invitation notification could not be delivered: ${notifErr?.message || 'unknown error'}`);
    }
  },

  async removeParticipant(meetingId: string, userId: string): Promise<void> {
    ensureSupabase();
    const { error } = await supabase.from('meeting_participants').delete().eq('meeting_id', meetingId).eq('user_id', userId);
    if (error) throw error;
  },

  async getDecisions(): Promise<Decision[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('decisions')
      .select('*, author:profiles!author_id(name), project:projects(name)')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map((d: any) => ({
      id: d.id,
      code: d.code,
      title: d.title,
      context: d.context,
      impact: d.impact,
      status: d.status,
      date: d.formalized_at ? new Date(d.formalized_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Pending',
      authorId: d.author_id || '',
      authorName: d.author?.name || 'Author',
      projectId: d.project_id || '',
      projectName: d.project?.name || 'General',
      meetingId: d.meeting_id || ''
    }));
  },

  async getDecisionsByMeeting(meetingId: string): Promise<Decision[]> {
    ensureSupabase();
    const { data, error } = await supabase.from('decisions').select('*, author:profiles!author_id(name)').eq('meeting_id', meetingId).order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map((d: any) => ({
      id: d.id,
      code: d.code,
      title: d.title,
      context: d.context,
      impact: d.impact,
      status: d.status,
      date: d.formalized_at ? new Date(d.formalized_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Pending',
      authorId: d.author_id || '',
      authorName: d.author?.name || 'Author',
      projectId: d.project_id || '',
      projectName: d.project?.name || 'General',
      meetingId: d.meeting_id || ''
    }));
  },

  async formalizeDecision(decision: Partial<Decision>): Promise<Decision> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated: cannot formalize decision');
    if (!decision.title?.trim()) throw new Error('Decision title is required');
    const proposed = decision.status === 'proposed';
    const code = decision.code || (await nextCode('decisions', 'DEC'));
    const { data, error } = await supabase
      .from('decisions')
      .insert({
        code,
        title: decision.title.trim(),
        context: decision.context || '',
        impact: decision.impact || '',
        status: proposed ? 'proposed' : 'formalized',
        meeting_id: decision.meetingId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(decision.meetingId) ? decision.meetingId : null,
        project_id: (decision.projectId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(decision.projectId)) ? decision.projectId : null,
        formalized_at: proposed ? null : new Date().toISOString(),
        author_id: user.id
      })
      .select()
      .single();

    if (error) throw error;
    if (!data) throw new Error('Failed to formalize decision: no data returned');

    await auditService.logAuditEvent({
      action: proposed ? 'DECISION_PROPOSED' : 'DECISION_FORMALIZED',
      entityType: 'decision',
      entityId: data.id,
      details: { code, title: data.title }
    });

    return data as any;
  },

  async updateDecision(decisionId: string, updates: Partial<{ title: string; context: string; impact: string }>): Promise<void> {
    ensureSupabase();
    const payload: any = {};
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.context !== undefined) payload.context = updates.context;
    if (updates.impact !== undefined) payload.impact = updates.impact;
    payload.updated_at = new Date().toISOString();
    const { error } = await supabase.from('decisions').update(payload).eq('id', decisionId);
    if (error) throw error;
  },

  /** Leadership says yes to a proposal. From then on it is a decision. */
  async agreeDecision(decision: { id: string; code: string; title: string }): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase.from('decisions').update({ status: 'formalized', formalized_at: new Date().toISOString() }).eq('id', decision.id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('You cannot agree this decision.');
    await auditService.logAuditEvent({ action: 'DECISION_FORMALIZED', entityType: 'decision', entityId: decision.id, details: { code: decision.code, title: decision.title } });
  },

  async deleteDecision(decisionId: string): Promise<void> {
    ensureSupabase();
    const { error } = await supabase.from('decisions').delete().eq('id', decisionId);
    if (error) throw error;
  }
};
