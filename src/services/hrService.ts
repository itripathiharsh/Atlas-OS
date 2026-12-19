import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  ProfileRow,
  LeaveRequestRow,
  LeaveStatus,
  LeaveType,
  EmployeeLifecycleStatus,
  HROnboardingRow,
  HROnboardingItemRow,
  HROffboardingRow,
  HROffboardingItemRow
} from '../types/database';
import { auditService } from './auditService';
import { notificationsService } from './notificationsService';
import { getLocalDateString } from '../lib/dateUtils';

const LEAVE_TYPE_LABELS: Record<string, string> = { annual: 'Earned leave', sick: 'Sick leave', casual: 'Casual leave', unpaid: 'Loss of pay' };
const leaveTypeLabel = (t?: string | null) => LEAVE_TYPE_LABELS[t || ''] || 'Leave';
const shortDateIN = (iso?: string | null) =>
  iso ? new Date(String(iso).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—';

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access HR services');
}

async function requireUser(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data?.user?.id) throw new Error('Not authenticated');
  return data.user.id;
}

export interface HROverviewMetrics {
  activeEmployees: number;
  onLeaveToday: number;
  pendingLeaveRequests: number;
  newJoiners: number;
  upcomingExits: number;
  lifecycleCounts: Record<EmployeeLifecycleStatus, number>;
  attentionRequired: HRAttentionItem[];
}

export interface HRAttentionItem {
  id: string;
  type: 'pending_leave' | 'incomplete_onboarding' | 'upcoming_exit' | 'missing_profile_info' | 'pending_activation';
  title: string;
  description: string;
  linkTab: 'people' | 'leave' | 'onboarding' | 'offboarding';
  severity: 'urgent' | 'warning' | 'info';
  createdAt?: string;
}

export interface HREmployeeItem {
  id: string;
  name: string;
  email: string;
  avatar: string;
  role: string;
  title: string;
  departmentId?: string | null;
  departmentName: string;
  teamId?: string | null;
  teamName: string;
  managerId?: string | null;
  managerName?: string;
  location: string;
  timezone: string;
  phone?: string;
  workHours?: string;
  joinedDate: string;
  accountStatus: string;
  lifecycleStatus: EmployeeLifecycleStatus;
  workStatus: string;
  skills: string[];
}

export interface HRLeaveRequestItem extends LeaveRequestRow {
  requesterName: string;
  requesterEmail: string;
  requesterAvatar?: string;
  departmentName?: string;
  reviewerName?: string;
}

export interface HROnboardingWithDetails extends HROnboardingRow {
  employeeName: string;
  employeeEmail: string;
  employeeAvatar?: string;
  employeeTitle?: string;
  departmentName?: string;
  managerName?: string;
  items: HROnboardingItemRow[];
  progressPct: number;
}

export interface HROffboardingWithDetails extends HROffboardingRow {
  employeeName: string;
  employeeEmail: string;
  employeeAvatar?: string;
  employeeTitle?: string;
  departmentName?: string;
  managerName?: string;
  items: HROffboardingItemRow[];
  progressPct: number;
}

const DEFAULT_ONBOARDING_ITEMS = [
  'Profile information completed (title, phone, location, timezone)',
  'Account active & workspace credentials verified',
  'Manager & reporting line assigned',
  'Department & team assigned',
  'Welcome message sent & onboarding materials shared',
  'First 1-on-1 scheduled with Manager',
  'Initial workspace projects & tasks assigned'
];

const DEFAULT_OFFBOARDING_ITEMS = [
  'Manager notified & handover plan prepared',
  'Active tasks & subtasks reassigned to teammates',
  'Project memberships & lead roles transitioned',
  'Meeting ownership & recurring invites updated',
  'Vault & Knowledge document ownership transferred',
  'Final HR exit interview conducted',
  'Account deactivation safely executed'
];

export const hrService = {
  /**
   * 1. Overview Dashboard Metrics (Strictly Live Database Data)
   */
  async getHROverviewMetrics(): Promise<HROverviewMetrics> {
    ensureSupabase();
    const today = getLocalDateString();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const thirtyDaysAgoStr = getLocalDateString(thirtyDaysAgo);

    const [profilesRes, leaveRes, onbRes, offRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, name, email, role, account_status, lifecycle_status, title, department_id, manager_id, phone, joined_date, created_at'),
      supabase
        .from('leave_requests')
        .select('id, user_id, leave_type, start_date, end_date, total_days, status, requester:profiles!user_id(name)'),
      supabase
        .from('hr_onboarding')
        .select('id, user_id, start_date, status, items:hr_onboarding_items(id, completed), user:profiles!user_id(name)'),
      supabase
        .from('hr_offboarding')
        .select('id, user_id, last_working_date, status, items:hr_offboarding_items(id, completed), user:profiles!user_id(name)')
    ]);

    if (profilesRes.error) throw profilesRes.error;
    const profiles = profilesRes.data || [];
    const leaves = leaveRes.data || [];
    const onboardings = onbRes.data || [];
    const offboardings = offRes.data || [];

    const activeEmployees = profiles.filter((p: any) => p.account_status === 'active').length;

    const onLeaveToday = leaves.filter((l: any) =>
      l.status === 'approved' && l.start_date <= today && l.end_date >= today
    ).length;

    const pendingLeaves = leaves.filter((l: any) => l.status === 'pending');
    const pendingLeaveCount = pendingLeaves.length;

    const newJoiners = profiles.filter((p: any) => {
      const joinDate = p.joined_date || (p.created_at ? p.created_at.split('T')[0] : '');
      return joinDate >= thirtyDaysAgoStr || p.lifecycle_status === 'joined' || p.lifecycle_status === 'onboarding';
    }).length;

    const upcomingExits = offboardings.filter((o: any) => o.status !== 'completed').length;

    const lifecycleCounts: Record<EmployeeLifecycleStatus, number> = {
      joined: 0,
      onboarding: 0,
      active: 0,
      on_leave: 0,
      offboarding: 0,
      exited: 0
    };

    profiles.forEach((p: any) => {
      const st = (p.lifecycle_status as EmployeeLifecycleStatus) || 'active';
      if (lifecycleCounts[st] !== undefined) {
        lifecycleCounts[st]++;
      }
    });

    // Real Actionable Attention Items
    const attentionRequired: HRAttentionItem[] = [];

    // 1. Pending Leave Requests
    pendingLeaves.forEach((pl: any) => {
      attentionRequired.push({
        id: `leave_${pl.id}`,
        type: 'pending_leave',
        title: `Leave request: ${(pl as any).requester?.name || 'Employee'}`,
        description: `${leaveTypeLabel(pl.leave_type)} · ${shortDateIN(pl.start_date)} – ${shortDateIN(pl.end_date)} (${pl.total_days || 1}d) awaiting approval`,
        linkTab: 'leave',
        severity: 'urgent'
      });
    });

    // 2. Pending User Activations
    profiles.filter((p: any) => p.account_status === 'pending').forEach((p: any) => {
      attentionRequired.push({
        id: `act_${p.id}`,
        type: 'pending_activation',
        title: `New user pending activation: ${p.name || p.email}`,
        description: `Registered user requires role & department approval.`,
        linkTab: 'people',
        severity: 'warning'
      });
    });

    // 3. Incomplete Onboarding
    onboardings.filter((o: any) => o.status !== 'completed').forEach((o: any) => {
      const items = (o as any).items || [];
      const completedCount = items.filter((i: any) => i.completed).length;
      const totalCount = items.length;
      const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
      if (pct < 100) {
        attentionRequired.push({
          id: `onb_${o.id}`,
          type: 'incomplete_onboarding',
          title: `Onboarding incomplete: ${(o as any).user?.name || 'New Employee'}`,
          description: `${completedCount} of ${totalCount} checklist tasks done (${pct}%) · started ${shortDateIN(o.start_date)}`,
          linkTab: 'onboarding',
          severity: 'info'
        });
      }
    });

    // 4. Upcoming Exits
    offboardings.filter((o: any) => o.status !== 'completed').forEach((o: any) => {
      attentionRequired.push({
        id: `off_${o.id}`,
        type: 'upcoming_exit',
        title: `Upcoming exit: ${(o as any).user?.name || 'Employee'}`,
        description: `Last working date: ${o.last_working_date}. Handover in progress.`,
        linkTab: 'offboarding',
        severity: 'warning'
      });
    });

    // 5. Profiles missing basic information
    profiles.filter((p: any) => p.account_status === 'active' && (!p.department_id || !p.manager_id || !p.title)).slice(0, 5).forEach((p: any) => {
      const missing: string[] = [];
      if (!p.department_id) missing.push('department');
      if (!p.manager_id) missing.push('manager');
      if (!p.title) missing.push('job title');
      attentionRequired.push({
        id: `prof_${p.id}`,
        type: 'missing_profile_info',
        title: `Missing profile details: ${p.name}`,
        description: `Unassigned ${missing.join(', ')}.`,
        linkTab: 'people',
        severity: 'info'
      });
    });

    return {
      activeEmployees,
      onLeaveToday,
      pendingLeaveRequests: pendingLeaveCount,
      newJoiners,
      upcomingExits,
      lifecycleCounts,
      attentionRequired
    };
  },

  /**
   * 2. People Tab: HR-Specific Employee Directory with Filtering
   */
  async getHREmployees(filters?: {
    search?: string;
    accountStatus?: string;
    lifecycleStatus?: string;
    departmentId?: string;
    managerId?: string;
  }): Promise<HREmployeeItem[]> {
    ensureSupabase();
    let query = supabase
      .from('profiles')
      .select(`
        *,
        departments:department_id(id, name),
        teams:team_id(id, name),
        manager:profiles!manager_id(id, name)
      `)
      .order('name');

    if (filters?.accountStatus && filters.accountStatus !== 'all') {
      query = query.eq('account_status', filters.accountStatus);
    }
    if (filters?.lifecycleStatus && filters.lifecycleStatus !== 'all') {
      query = query.eq('lifecycle_status', filters.lifecycleStatus);
    }
    if (filters?.departmentId && filters.departmentId !== 'all') {
      query = query.eq('department_id', filters.departmentId);
    }
    if (filters?.managerId && filters.managerId !== 'all') {
      query = query.eq('manager_id', filters.managerId);
    }

    const { data, error } = await query;
    if (error) throw error;

    let results = (data || []).map((p: any) => ({
      id: p.id,
      name: p.name || p.email.split('@')[0],
      email: p.email,
      avatar: p.avatar_url || '',
      role: p.role,
      title: p.title || (p.role ? String(p.role).replace(/_/g, ' ') : 'Team Member'),
      departmentId: p.department_id,
      departmentName: p.departments?.name || 'Unassigned',
      teamId: p.team_id,
      teamName: p.teams?.name || 'General',
      managerId: p.manager_id,
      managerName: p.manager?.name || undefined,
      location: p.location || 'Remote',
      timezone: p.timezone || 'UTC',
      phone: p.phone || '',
      workHours: p.work_hours || '09:00 AM – 06:00 PM',
      joinedDate: p.joined_date || (p.created_at ? p.created_at.split('T')[0] : ''),
      accountStatus: p.account_status || 'active',
      lifecycleStatus: (p.lifecycle_status as EmployeeLifecycleStatus) || 'active',
      workStatus: p.status || 'available',
      skills: p.skills || []
    }));

    if (filters?.search && filters.search.trim()) {
      const q = filters.search.toLowerCase().trim();
      results = results.filter(e =>
        e.name.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.title.toLowerCase().includes(q) ||
        e.departmentName.toLowerCase().includes(q) ||
        (e.managerName && e.managerName.toLowerCase().includes(q))
      );
    }

    return results;
  },

  /**
   * Update Profile HR Information
   */
  async updateEmployeeProfileHR(
    userId: string,
    updates: {
      title?: string;
      departmentId?: string | null;
      teamId?: string | null;
      managerId?: string | null;
      phone?: string;
      workHours?: string;
      joinedDate?: string;
      location?: string;
      timezone?: string;
      lifecycleStatus?: EmployeeLifecycleStatus;
      accountStatus?: string;
      role?: string;
    }
  ): Promise<void> {
    ensureSupabase();
    await requireUser();

    const payload: any = { updated_at: new Date().toISOString() };
    if (updates.title !== undefined) payload.title = updates.title.trim();
    if (updates.departmentId !== undefined) payload.department_id = updates.departmentId;
    if (updates.teamId !== undefined) payload.team_id = updates.teamId;
    if (updates.managerId !== undefined) payload.manager_id = updates.managerId;
    if (updates.phone !== undefined) payload.phone = updates.phone.trim();
    if (updates.workHours !== undefined) payload.work_hours = updates.workHours.trim();
    if (updates.joinedDate !== undefined) payload.joined_date = updates.joinedDate;
    if (updates.location !== undefined) payload.location = updates.location.trim();
    if (updates.timezone !== undefined) payload.timezone = updates.timezone;
    if (updates.lifecycleStatus !== undefined) payload.lifecycle_status = updates.lifecycleStatus;
    if (updates.accountStatus !== undefined) payload.account_status = updates.accountStatus;
    if (updates.role !== undefined) payload.role = updates.role;

    const { error } = await supabase.from('profiles').update(payload).eq('id', userId);
    if (error) throw error;

    await auditService.logAuditEvent({
      action: 'HR_PROFILE_UPDATED',
      entityType: 'profile',
      entityId: userId,
      details: updates
    });
  },

  /**
   * 3. Leave Tab: Workforce Leave Management
   */
  async getHRLeaveRequests(filters?: {
    status?: string;
    leaveType?: string;
    departmentId?: string;
    userId?: string;
  }): Promise<HRLeaveRequestItem[]> {
    ensureSupabase();
    let query = supabase
      .from('leave_requests')
      .select(`
        *,
        requester:profiles!user_id(id, name, email, avatar_url, department_id, departments:department_id(name)),
        reviewer:profiles!reviewed_by(name)
      `)
      .order('created_at', { ascending: false });

    if (filters?.status && filters.status !== 'all') {
      query = query.eq('status', filters.status);
    }
    if (filters?.leaveType && filters.leaveType !== 'all') {
      query = query.eq('leave_type', filters.leaveType);
    }
    if (filters?.userId && filters.userId !== 'all') {
      query = query.eq('user_id', filters.userId);
    }

    const { data, error } = await query;
    if (error) throw error;

    let items = (data || []).map((r: any) => ({
      ...r,
      requesterName: r.requester?.name || r.requester?.email?.split('@')[0] || 'Employee',
      requesterEmail: r.requester?.email || '',
      requesterAvatar: r.requester?.avatar_url || undefined,
      departmentName: r.requester?.departments?.name || 'Unassigned',
      reviewerName: r.reviewer?.name || undefined
    }));

    if (filters?.departmentId && filters.departmentId !== 'all') {
      items = items.filter(r => (r as any).requester?.department_id === filters.departmentId);
    }

    return items;
  },

  /**
   * Approve or Reject Leave with Notification & Audit Log
   */
  async decideLeaveRequest(
    leaveId: string,
    decision: Extract<LeaveStatus, 'approved' | 'rejected'>,
    comment?: string
  ): Promise<void> {
    ensureSupabase();
    const reviewerId = await requireUser();

    const { data: existing, error: fetchErr } = await supabase
      .from('leave_requests')
      .select('id, user_id, leave_type, start_date, end_date, total_days, status')
      .eq('id', leaveId)
      .maybeSingle();

    if (fetchErr) throw fetchErr;
    if (!existing) throw new Error('Leave request not found');
    if (existing.user_id === reviewerId) throw new Error('You cannot approve or reject your own leave request.');
    if (existing.status !== 'pending') throw new Error(`Leave request is already ${existing.status}`);

    const reviewComment = comment?.trim() || null;

    const { error: updErr } = await supabase
      .from('leave_requests')
      .update({
        status: decision,
        review_comment: reviewComment,
        reviewed_by: reviewerId,
        reviewed_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .eq('id', leaveId);

    if (updErr) throw updErr;

    // Send Realtime Notification to Requester via RPC
    try {
      await notificationsService.createNotification({
        userId: existing.user_id,
        title: decision === 'approved'
          ? `${leaveTypeLabel(existing.leave_type)} approved`
          : `${leaveTypeLabel(existing.leave_type)} declined`,
        subtitle: `${existing.start_date} → ${existing.end_date} (${existing.total_days} days)${reviewComment ? ` — "${reviewComment}"` : ''}`,
        linkUrl: '/leave',
        type: decision === 'approved' ? 'leave_approved' : 'leave_rejected',
        contextType: 'leave',
        contextId: leaveId,
        dedupeKey: `leave_decision:${leaveId}`
      });
    } catch (e: any) {
      console.warn('[HR] Notification dispatch failed:', e?.message || e);
    }

    await auditService.logAuditEvent({
      action: decision === 'approved' ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
      entityType: 'leave',
      entityId: leaveId,
      details: {
        userId: existing.user_id,
        leaveType: existing.leave_type,
        startDate: existing.start_date,
        endDate: existing.end_date,
        totalDays: existing.total_days,
        decision,
        comment: reviewComment
      }
    });
  },

  /**
   * 4. Calendar Tab: Workforce Leave Schedule
   */
  async getHRCalendarLeave(startDate?: string, endDate?: string): Promise<HRLeaveRequestItem[]> {
    ensureSupabase();
    let query = supabase
      .from('leave_requests')
      .select(`
        *,
        requester:profiles!user_id(id, name, email, avatar_url, department_id, departments:department_id(name))
      `)
      .eq('status', 'approved')
      .order('start_date', { ascending: true });

    if (startDate) query = query.gte('end_date', startDate);
    if (endDate) query = query.lte('start_date', endDate);

    const { data, error } = await query;
    if (error) throw error;

    return (data || []).map((r: any) => ({
      ...r,
      requesterName: r.requester?.name || 'Employee',
      requesterEmail: r.requester?.email || '',
      requesterAvatar: r.requester?.avatar_url || undefined,
      departmentName: r.requester?.departments?.name || 'Unassigned'
    }));
  },

  /**
   * 5. Onboarding Tab: Lifecycle Onboarding Records & Checklists
   */
  async getOnboardingList(): Promise<HROnboardingWithDetails[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('hr_onboarding')
      .select(`
        *,
        user:profiles!user_id(id, name, email, avatar_url, title, department_id, departments:department_id(name), manager_id, manager:profiles!manager_id(name)),
        items:hr_onboarding_items(*)
      `)
      .order('start_date', { ascending: false });

    if (error) throw error;

    return (data || []).map((o: any) => {
      const items: HROnboardingItemRow[] = o.items || [];
      const completed = items.filter(i => i.completed).length;
      const total = items.length;
      const progressPct = total > 0 ? Math.round((completed / total) * 100) : 0;

      return {
        ...o,
        employeeName: o.user?.name || 'Employee',
        employeeEmail: o.user?.email || '',
        employeeAvatar: o.user?.avatar_url || undefined,
        employeeTitle: o.user?.title || 'New Hire',
        departmentName: o.user?.departments?.name || 'Unassigned',
        managerName: o.user?.manager?.name || undefined,
        items,
        progressPct
      };
    });
  },

  async createOnboarding(userId: string, startDate: string, notes?: string): Promise<HROnboardingRow> {
    ensureSupabase();
    const creatorId = await requireUser();

    const { data: onb, error: onbErr } = await supabase
      .from('hr_onboarding')
      .insert({
        user_id: userId,
        start_date: startDate,
        status: 'in_progress',
        notes: notes?.trim() || null,
        created_by: creatorId
      })
      .select()
      .single();

    if (onbErr) throw onbErr;

    // Seed Standard Verifiable Onboarding Items
    const itemsToInsert = DEFAULT_ONBOARDING_ITEMS.map(title => ({
      onboarding_id: onb.id,
      title,
      completed: false
    }));

    const { error: itemsErr } = await supabase.from('hr_onboarding_items').insert(itemsToInsert);
    if (itemsErr) throw itemsErr;

    // Update profile lifecycle status
    await supabase.from('profiles').update({
      lifecycle_status: 'onboarding',
      joined_date: startDate,
      updated_at: new Date().toISOString()
    }).eq('id', userId);

    await auditService.logAuditEvent({
      action: 'ONBOARDING_STARTED',
      entityType: 'onboarding',
      entityId: onb.id,
      details: { userId, startDate, notes }
    });

    return onb as HROnboardingRow;
  },

  async toggleOnboardingItem(itemId: string, completed: boolean): Promise<void> {
    ensureSupabase();
    const userId = await requireUser();

    const { data: item, error: itemErr } = await supabase
      .from('hr_onboarding_items')
      .update({
        completed,
        completed_at: completed ? new Date().toISOString() : null,
        completed_by: completed ? userId : null
      })
      .eq('id', itemId)
      .select('onboarding_id')
      .single();

    if (itemErr) throw itemErr;

    // Check if all items in this onboarding are completed
    if (item?.onboarding_id) {
      const { data: allItems } = await supabase
        .from('hr_onboarding_items')
        .select('completed')
        .eq('onboarding_id', item.onboarding_id);

      const allDone = (allItems || []).length > 0 && (allItems || []).every(i => i.completed);

      if (allDone) {
        const { data: onbRow } = await supabase
          .from('hr_onboarding')
          .update({ status: 'completed', completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq('id', item.onboarding_id)
          .select('user_id')
          .single();

        if (onbRow?.user_id) {
          await supabase.from('profiles').update({
            lifecycle_status: 'active',
            updated_at: new Date().toISOString()
          }).eq('id', onbRow.user_id);

          await auditService.logAuditEvent({
            action: 'ONBOARDING_COMPLETED',
            entityType: 'onboarding',
            entityId: item.onboarding_id,
            details: { userId: onbRow.user_id }
          });
        }
      }
    }
  },

  /**
   * 6. Offboarding Tab: Lifecycle Exit Records & Checklists
   */
  async getOffboardingList(): Promise<HROffboardingWithDetails[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('hr_offboarding')
      .select(`
        *,
        user:profiles!user_id(id, name, email, avatar_url, title, department_id, departments:department_id(name), manager_id, manager:profiles!manager_id(name)),
        items:hr_offboarding_items(*)
      `)
      .order('last_working_date', { ascending: false });

    if (error) throw error;

    return (data || []).map((o: any) => {
      const items: HROffboardingItemRow[] = o.items || [];
      const completed = items.filter(i => i.completed).length;
      const total = items.length;
      const progressPct = total > 0 ? Math.round((completed / total) * 100) : 0;

      return {
        ...o,
        employeeName: o.user?.name || 'Employee',
        employeeEmail: o.user?.email || '',
        employeeAvatar: o.user?.avatar_url || undefined,
        employeeTitle: o.user?.title || 'Staff',
        departmentName: o.user?.departments?.name || 'Unassigned',
        managerName: o.user?.manager?.name || undefined,
        items,
        progressPct
      };
    });
  },

  async createOffboarding(userId: string, lastWorkingDate: string, reason?: string, notes?: string): Promise<HROffboardingRow> {
    ensureSupabase();
    const creatorId = await requireUser();

    const { data: off, error: offErr } = await supabase
      .from('hr_offboarding')
      .insert({
        user_id: userId,
        last_working_date: lastWorkingDate,
        status: 'in_progress',
        reason: reason?.trim() || null,
        notes: notes?.trim() || null,
        created_by: creatorId
      })
      .select()
      .single();

    if (offErr) throw offErr;

    // Seed Standard Verifiable Offboarding Items
    const itemsToInsert = DEFAULT_OFFBOARDING_ITEMS.map(title => ({
      offboarding_id: off.id,
      title,
      completed: false
    }));

    const { error: itemsErr } = await supabase.from('hr_offboarding_items').insert(itemsToInsert);
    if (itemsErr) throw itemsErr;

    // Update profile lifecycle status
    await supabase.from('profiles').update({
      lifecycle_status: 'offboarding',
      updated_at: new Date().toISOString()
    }).eq('id', userId);

    await auditService.logAuditEvent({
      action: 'OFFBOARDING_STARTED',
      entityType: 'offboarding',
      entityId: off.id,
      details: { userId, lastWorkingDate, reason, notes }
    });

    return off as HROffboardingRow;
  },

  async toggleOffboardingItem(itemId: string, completed: boolean): Promise<void> {
    ensureSupabase();
    const userId = await requireUser();

    const { error } = await supabase
      .from('hr_offboarding_items')
      .update({
        completed,
        completed_at: completed ? new Date().toISOString() : null,
        completed_by: completed ? userId : null
      })
      .eq('id', itemId);

    if (error) throw error;
  },

  async finalizeOffboarding(offboardingId: string, deactivateAccount: boolean = false): Promise<void> {
    ensureSupabase();
    await requireUser();

    const { data: offRow, error: offErr } = await supabase
      .from('hr_offboarding')
      .update({
        status: 'completed',
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .eq('id', offboardingId)
      .select('user_id')
      .single();

    if (offErr) throw offErr;

    if (offRow?.user_id) {
      const profileUpdates: any = {
        lifecycle_status: 'exited',
        updated_at: new Date().toISOString()
      };
      if (deactivateAccount) {
        profileUpdates.account_status = 'deactivated';
      }

      await supabase.from('profiles').update(profileUpdates).eq('id', offRow.user_id);

      await auditService.logAuditEvent({
        action: 'OFFBOARDING_COMPLETED',
        entityType: 'offboarding',
        entityId: offboardingId,
        details: { userId: offRow.user_id, deactivated: deactivateAccount }
      });
    }
  },

  /**
   * 7. HR Activity Tab: Audit Feed
   */
  async getHRActivity(limit: number = 50): Promise<any[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('audit_logs')
      .select('id, actor_id, action, entity_type, entity_id, details, created_at, actor:profiles!actor_id(name, avatar_url)')
      .or('entity_type.in.(profile,user,leave,onboarding,offboarding,hr),action.ilike.HR_%,action.ilike.EMPLOYEE_%,action.ilike.LEAVE_%,action.ilike.ONBOARDING_%,action.ilike.OFFBOARDING_%')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;

    return (data || []).map((row: any) => ({
      id: row.id,
      actorName: row.actor?.name || 'HR System',
      actorAvatar: row.actor?.avatar_url || undefined,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      details: row.details,
      createdAt: row.created_at
    }));
  }
};
