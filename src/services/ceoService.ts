import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { calculateProjectHealth, ProjectHealthResult, taskBasedProgress } from '../lib/projectHealth';
import { isTaskBlocked } from '../lib/taskLabels';
import { dayFromNow, daysUntil, formatDay, getLocalDateString, isMeetingOver } from '../lib/dateUtils';
import { accessControlService } from './accessControlService';
import { NO_SERIES, type WorkSeries } from '../lib/workInsights';
import { tasksService } from './tasksService';
import { ProjectRow, TaskRow, DecisionRow, ProfileRow, CalendarEventRow } from '../types/database';

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access CEO Command Center');
}

export interface ExecutiveAlert {
  id: string;
  type: 'project_at_risk' | 'task_overdue' | 'decision_pending';
  severity: 'urgent' | 'warning';
  title: string;
  subtitle: string;
  linkPath: string;
}

export interface CEOProjectSummary {
  id: string;
  name: string;
  description?: string;
  status: string;
  targetDate?: string | null;
  leadName: string;
  health: ProjectHealthResult;
  assignedTasksCount: number;
  overdueTasksCount: number;
  blockersCount: number;
  progressPct: number;
  createdAt?: string;
}

export interface CEODecisionItem {
  id: string;
  code: string;
  title: string;
  context?: string;
  impact: string;
  status: string;
  meetingId?: string;
  projectName?: string;
  projectId?: string;
  authorName: string;
  createdAt: string;
  ageDays: number;
}

export interface CEOMeetingItem {
  id: string;
  title: string;
  /** The instant it starts. */
  startDate: string;
  /** The day it is on, in local time. */
  day?: string;
  /** False while it is still to come. */
  isOver?: boolean;
  projectName?: string;
  leadName?: string;
  hasMom: boolean;
  decisionsMadeCount: number;
  actionItemsCount: number;
  actionItemsSummary: string[];
}

export interface CEOBlockerItem {
  id: string;
  projectName: string;
  projectId: string;
  blockedTaskTitle: string;
  blockedTaskId: string;
  blockingTaskTitle: string;
  blockingTaskId: string;
  assigneeName: string;
  createdAt: string;
}

export interface CEOMilestoneItem {
  id: string;
  title: string;
  projectName: string;
  projectId: string;
  dueDate: string;
  isOverdue: boolean;
  daysRemaining: number;
}

export interface CEOAuditItem {
  id: string;
  action: string;
  actorName: string;
  entityType: string;
  details?: any;
  /** The project it happened in, for changes inside one. */
  projectName?: string;
  createdAt: string;
}

export interface CEOPartnershipItem {
  id: string;
  partnerName: string;
  tier: string;
  stage: string;
  leadName: string;
  nextAction?: string;
  nextActionDate?: string;
}

export interface CEOCommandCenterData {
  lastRefreshed: string;
  alerts: ExecutiveAlert[];
  snapshot: {
    activeProjectsTotal: number;
    projectsAtRisk: number;
    projectsNeedsAttention: number;
    projectsHealthy: number;
    tasksOverdue: number;
    tasksDueThisWeek: number;
    peopleActive: number;
    peopleOnLeaveToday: number;
    decisionsAwaiting: number;
    meetingsToday: number;
    meetingsThisWeek: number;
  };
  projects: CEOProjectSummary[];
  decisions: CEODecisionItem[];
  meetings: CEOMeetingItem[];
  blockers: CEOBlockerItem[];
  milestones: CEOMilestoneItem[];
  auditLogs: CEOAuditItem[];
  partnerships: CEOPartnershipItem[];
  /** Every task that is not finished, with its due day. */
  openTasks?: Array<{ dueDate: string; status: TaskRow['status'] }>;
  /** Tasks added and finished, week by week. */
  workSeries?: WorkSeries;
  peopleSignal: {
    activeCount: number;
    onLeaveTodayCount: number;
    newJoinersCount: number;
    upcomingExitsCount: number;
  };
}

export const ceoService = {
  /**
   * Aggregates authoritative executive operational data in a single coordinated query set
   */
  async getCEOCommandCenterData(): Promise<CEOCommandCenterData> {
    ensureSupabase();
    const today = getLocalDateString();
    const now = new Date();

    const weekFromNowStr = dayFromNow(7);
    const monthFromNowStr = dayFromNow(30);
    const thirtyDaysAgoStr = dayFromNow(-30);

    // Parallel retrieval of authoritative executive collections
    const [
      projectsRes,
      tasksRes,
      dependenciesRes,
      decisionsRes,
      meetingsRes,
      profilesRes,
      leavesRes,
      offboardingsRes,
      auditRes,
      partnershipsRes,
      eventsRes,
      milestonesRes,
      workSeries
    ] = await Promise.all([
      // 1. Projects
      supabase
        .from('projects')
        .select('*, owner:profiles!owner_id(name)')
        .order('created_at', { ascending: false }),

      // 2. Tasks
      supabase
        .from('tasks')
        .select('id, project_id, title, status, priority, due_date, assignee_id, assignee:profiles!assignee_id(name)'),

      // 3. Task dependencies (blockers)
      supabase
        .from('task_dependencies')
        .select(`
          id,
          task_id,
          depends_on_task_id,
          created_at,
          task:tasks!task_id(id, title, project_id, status, assignee:profiles!assignee_id(name), project:projects!project_id(id, name)),
          blocking_task:tasks!depends_on_task_id(id, title, status)
        `),

      // 4. Decisions
      supabase
        .from('decisions')
        .select('*, author:profiles!author_id(name), project:projects!project_id(name)')
        .order('created_at', { ascending: false }),

      // 5. Meetings from the last week (for their notes) and the month ahead
      supabase
        .from('meetings')
        .select('*, project:projects(name), lead:profiles!lead_id(name), decisions(*)')
        .gte('date', dayFromNow(-7))
        .lte('date', monthFromNowStr)
        .order('date', { ascending: true }),

      // 6. Profiles (People Signal)
      supabase
        .from('profiles')
        .select('id, name, account_status, lifecycle_status, joined_date, created_at')
        .neq('role', 'guest'),

      // 7. Leaves
      supabase
        .from('leave_requests')
        .select('id, status, start_date, end_date')
        .eq('status', 'approved')
        .lte('start_date', today)
        .gte('end_date', today),

      // 8. Offboardings
      supabase
        .from('hr_offboarding')
        .select('id, status')
        .neq('status', 'completed'),

      // 9. Strategic Audit Log stream
      supabase
        .from('audit_logs')
        .select('id, action, entity_type, entity_id, details, created_at, actor:profiles!actor_id(name)')
        .order('created_at', { ascending: false })
        .limit(50),

      // 10. Strategic Partnerships
      supabase
        .from('partners')
        .select('*, owner:profiles!owner_id(name)')
        .order('next_action_date', { ascending: true }),

      // 11. Calendar events / milestones
      supabase
        .from('calendar_events')
        .select('*, project:projects!project_id(id, name)')
        .gte('start_date', today)
        .order('start_date', { ascending: true })
        .limit(15),

      // 12. Project milestones that are not reached yet
      supabase
        .from('project_milestones')
        .select('id, title, date, status, project_id')
        .neq('status', 'done')
        .lte('date', monthFromNowStr)
        .order('date', { ascending: true }),

      // 13. Tasks added and finished each week. The page still works without it.
      tasksService.getWorkInsights(8).catch(() => NO_SERIES)
    ]);

    if (projectsRes.error) throw projectsRes.error;
    const allProjects = (projectsRes.data || []).filter((p: any) => p.status !== 'completed');
    // Due dates are saved as timestamps. Compare them as days.
    const allTasks = (tasksRes.data || []).map((t: any) => ({ ...t, due_date: t.due_date ? getLocalDateString(new Date(t.due_date)) : null }));
    const allDeps = dependenciesRes.data || [];
    const allDecisions = decisionsRes.data || [];
    const allProfiles = profilesRes.data || [];
    const activeLeaves = leavesRes.data || [];
    const pendingExits = offboardingsRes.data || [];
    const auditRows = auditRes.data || [];
    const partnerships = (partnershipsRes.data || []).filter((p: any) => p.stage !== 'Ended');
    const events = eventsRes.data || [];

    // Process Task Metrics
    const overdueTasks = allTasks.filter((t: any) => t.status !== 'completed' && t.due_date && t.due_date < today);
    const dueThisWeekTasks = allTasks.filter((t: any) => t.status !== 'completed' && t.due_date && t.due_date >= today && t.due_date <= weekFromNowStr);

    // Process Strategic Projects with Deterministic Health
    const projectSummaries: CEOProjectSummary[] = allProjects.map((p: any) => {
      const projTasks = allTasks.filter((t: any) => t.project_id === p.id);
      const totalTasksCount = projTasks.length;
      const completedTasksCount = projTasks.filter((t: any) => t.status === 'completed').length;
      const overdueProjTasks = projTasks.filter((t: any) => t.status !== 'completed' && t.due_date && t.due_date < today);

      // Count open blockers affecting tasks in this project
      const projBlockers = allDeps.filter((d: any) => {
        return (d.task?.project_id === p.id && d.blocking_task?.status !== 'completed');
      });

      const waiting = new Set<string>(projBlockers.map((d: any) => d.task_id));
      const blockersCount = projTasks.filter((t: any) => isTaskBlocked(t, waiting)).length;

      const calculatedProgress = taskBasedProgress(projTasks, p.progress);

      const health = calculateProjectHealth({
        progress: calculatedProgress,
        totalTasks: totalTasksCount,
        completedTasks: completedTasksCount,
        overdueTasksCount: overdueProjTasks.length,
        blockersCount,
        deadline: p.deadline,
        todayStr: today
      });

      return {
        id: p.id,
        name: p.name,
        description: p.description,
        status: p.status,
        targetDate: p.deadline,
        leadName: p.owner?.name || 'Unassigned',
        health,
        assignedTasksCount: totalTasksCount,
        overdueTasksCount: overdueProjTasks.length,
        blockersCount,
        progressPct: calculatedProgress,
        createdAt: p.created_at
      };
    });

    // Sort projects: At Risk -> Needs Attention -> Healthy (then by target date)
    projectSummaries.sort((a, b) => {
      const rank = { at_risk: 0, needs_attention: 1, healthy: 2 };
      const rDiff = rank[a.health.status] - rank[b.health.status];
      if (rDiff !== 0) return rDiff;
      if (!a.targetDate) return 1;
      if (!b.targetDate) return -1;
      return a.targetDate.localeCompare(b.targetDate);
    });

    const atRiskCount = projectSummaries.filter(p => p.health.status === 'at_risk').length;
    const needsAttentionCount = projectSummaries.filter(p => p.health.status === 'needs_attention').length;
    const healthyCount = projectSummaries.filter(p => p.health.status === 'healthy').length;

    // Process Decisions Queue
    const decisionsNeedingInput: CEODecisionItem[] = allDecisions
      .filter((d: any) => d.status === 'proposed' || d.status === 'review')
      .map((d: any) => {
        const cDate = new Date(d.created_at);
        const ageDays = Math.max(0, Math.round((now.getTime() - cDate.getTime()) / (1000 * 60 * 60 * 24)));
        return {
          id: d.id,
          code: d.code || 'DEC',
          title: d.title,
          context: d.context || '',
          impact: d.impact || '',
          status: d.status,
          projectName: d.project?.name,
          projectId: d.project_id,
          meetingId: d.meeting_id || undefined,
          authorName: d.author?.name || 'Someone who has left',
          createdAt: d.created_at,
          ageDays
        };
      });

    // Process Executive Alerts
    const alerts: ExecutiveAlert[] = [];
    if (atRiskCount > 0) {
      alerts.push({
        id: 'alert_at_risk_projects',
        type: 'project_at_risk',
        severity: 'urgent',
        title: `${atRiskCount} project${atRiskCount > 1 ? 's' : ''} at risk`,
        subtitle: 'Late or blocked work is holding them up.',
        linkPath: '/projects'
      });
    }

    if (overdueTasks.length > 0) {
      alerts.push({
        id: 'alert_overdue_tasks',
        type: 'task_overdue',
        severity: overdueTasks.length >= 5 ? 'urgent' : 'warning',
        title: `${overdueTasks.length} task${overdueTasks.length > 1 ? 's' : ''} overdue`,
        subtitle: 'Past their due date, across all projects.',
        linkPath: '/projects'
      });
    }

    if (decisionsNeedingInput.length > 0) {
      alerts.push({
        id: 'alert_decisions_pending',
        type: 'decision_pending',
        severity: 'warning',
        title: `${decisionsNeedingInput.length} decision${decisionsNeedingInput.length > 1 ? 's' : ''} waiting for you`,
        subtitle: 'Read the proposal and agree it below.',
        linkPath: '#decisions'
      });
    }

    // Process Meetings with Outcomes
    const meetingsList: CEOMeetingItem[] = (meetingsRes.data || []).map((m: any) => {
      const decs = m.decisions || [];
      return {
        id: m.id,
        title: m.title,
        startDate: m.starts_at || (m.date ? `${m.date}T00:00:00` : ''),
        day: m.date,
        isOver: m.status === 'completed' || isMeetingOver({ startsAt: m.starts_at, date: m.date, durationMinutes: m.duration_minutes }),
        projectName: m.project?.name,
        leadName: m.lead?.name,
        hasMom: Boolean(m.summary) || decs.length > 0,
        decisionsMadeCount: decs.length,
        actionItemsCount: 0,
        actionItemsSummary: []
      };
    });

    const comingMeetings = meetingsList.filter((m) => !m.isOver);

    // Process Executive Blockers
    const blockers: CEOBlockerItem[] = allDeps
      .filter((d: any) => d.task && d.blocking_task && d.blocking_task.status !== 'completed')
      .map((d: any) => ({
        id: d.id,
        projectName: d.task.project?.name || 'No project',
        projectId: d.task.project?.id,
        blockedTaskTitle: d.task.title,
        blockedTaskId: d.task.id,
        blockingTaskTitle: d.blocking_task.title,
        blockingTaskId: d.blocking_task.id,
        assigneeName: d.task.assignee?.name || 'Unassigned',
        createdAt: d.created_at
      }));

    // Process Milestones to Watch: the ones on running projects, and company dates from the calendar
    const projectNames = new Map<string, string>(allProjects.map((p: any) => [p.id, p.name]));
    const projectMilestones: CEOMilestoneItem[] = (milestonesRes.data || [])
      .filter((m: any) => projectNames.has(m.project_id))
      .map((m: any) => ({ id: m.id, title: m.title, projectName: projectNames.get(m.project_id)!, projectId: m.project_id, dueDate: m.date, isOverdue: m.date < today, daysRemaining: daysUntil(m.date, today) }));
    const calendarDates: CEOMilestoneItem[] = events
      .filter((e: any) => e.event_type === 'deadline' || e.project_id)
      .map((e: any) => {
        return {
          id: e.id,
          title: e.title,
          projectName: e.project?.name || 'Whole company',
          projectId: e.project_id,
          dueDate: e.start_date,
          isOverdue: e.start_date < today,
          daysRemaining: daysUntil(e.start_date, today)
        };
      });
    const milestones = [...projectMilestones, ...calendarDates].sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    // Process People Signal
    const activeEmployees = allProfiles.filter((p: any) => p.account_status === 'active');
    const newJoiners = allProfiles.filter((p: any) => {
      const jDate = p.joined_date || (p.created_at ? p.created_at.split('T')[0] : '');
      return jDate >= thirtyDaysAgoStr || p.lifecycle_status === 'joined' || p.lifecycle_status === 'onboarding';
    });

    // Process Strategic Audit Logs
    const auditLogs: CEOAuditItem[] = auditRows.map((a: any) => ({
      id: a.id,
      action: a.action,
      actorName: a.actor?.name || 'System',
      entityType: a.entity_type,
      details: a.details,
      projectName: a.entity_type === 'project' ? (projectsRes.data || []).find((p: any) => p.id === a.entity_id)?.name : undefined,
      createdAt: a.created_at
    }));

    // Process Strategic Partnerships
    const partnershipItems: CEOPartnershipItem[] = partnerships.map((pt: any) => ({
      id: pt.id,
      partnerName: pt.name,
      tier: pt.tier || '',
      stage: pt.stage || 'Prospect',
      leadName: pt.owner?.name || 'No owner',
      nextAction: pt.next_action || '',
      nextActionDate: pt.next_action_date || ''
    }));

    return {
      lastRefreshed: new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }),
      alerts,
      snapshot: {
        activeProjectsTotal: projectSummaries.length,
        projectsAtRisk: atRiskCount,
        projectsNeedsAttention: needsAttentionCount,
        projectsHealthy: healthyCount,
        tasksOverdue: overdueTasks.length,
        tasksDueThisWeek: dueThisWeekTasks.length,
        peopleActive: activeEmployees.length,
        peopleOnLeaveToday: activeLeaves.length,
        decisionsAwaiting: decisionsNeedingInput.length,
        meetingsToday: meetingsList.filter((m) => m.day === today).length,
        meetingsThisWeek: comingMeetings.filter((m) => !m.day || m.day <= weekFromNowStr).length
      },
      projects: projectSummaries,
      decisions: decisionsNeedingInput,
      meetings: meetingsList,
      blockers,
      milestones,
      auditLogs,
      partnerships: partnershipItems,
      openTasks: allTasks.filter((t: any) => t.status !== 'completed').map((t: any) => ({ dueDate: t.due_date || '', status: t.status })),
      workSeries,
      peopleSignal: {
        activeCount: activeEmployees.length,
        onLeaveTodayCount: activeLeaves.length,
        newJoinersCount: newJoiners.length,
        upcomingExitsCount: pendingExits.length
      }
    };
  },

  /**
   * Deterministic & factual executive brief answering CEO questions strictly from live data
   */
  async askAtlasExecutiveBrief(
    question: string,
    contextData: CEOCommandCenterData,
    currentUser?: ProfileRow | null
  ): Promise<{ answer: string; sources: string[] }> {
    const q = question.toLowerCase().trim();
    const sources: string[] = [];

    // 1. Permission Check (§Pillar 7)
    if (currentUser && !accessControlService.isCEO(currentUser)) {
      return {
        answer: "I don't have access to that information.",
        sources: []
      };
    }

    // 2. Unrecorded / Speculative Financial Check (§Pillar 4)
    if (/\b(revenue|profit|financials|valuation|arr|mrr|bank account|funding round)\b/i.test(q)) {
      return {
        answer: "I don't have sufficient data in Atlas to answer that.",
        sources: []
      };
    }

    if (q.includes('risk') || q.includes('at risk') || q.includes('failing')) {
      sources.push('Strategic Projects Register', 'Task Dependencies');
      const atRisk = contextData.projects.filter(p => p.health.status === 'at_risk');
      const watch = contextData.projects.filter(p => p.health.status === 'needs_attention');
      if (atRisk.length === 0) {
        return {
          answer: watch.length
            ? `No project is at risk. **${watch.length} of ${contextData.projects.length}** need${watch.length === 1 ? 's' : ''} attention:\n\n${watch.map((p) => `• **${p.name}** (${p.leadName}): ${p.health.reasons.join(' ')}`).join('\n')}`
            : `No project is at risk. ${contextData.projects.length ? `All **${contextData.projects.length}** active projects are healthy.` : 'There are no active projects.'}`,
          sources
        };
      }

      const bulletPoints = atRisk.map(p =>
        `• **${p.name}** (led by ${p.leadName}, ${p.targetDate ? `due ${formatDay(p.targetDate)}` : 'no due date'}):\n  - ${p.progressPct}% done\n  - ${p.overdueTasksCount} overdue, ${p.blockersCount} blocked\n  - Why: ${p.health.reasons.join(' ')}`
      ).join('\n\n');

      return {
        answer: `**${atRisk.length} project${atRisk.length > 1 ? 's are' : ' is'} at risk:**\n\n${bulletPoints}`,
        sources
      };
    }

    if (q.includes('decision') || q.includes('decide') || q.includes('waiting for me')) {
      sources.push('Executive Decisions Register');
      if (contextData.decisions.length === 0) {
        return {
          answer: 'No decision is waiting for you.',
          sources
        };
      }

      const dList = contextData.decisions.map(d =>
        `• **${d.code}: ${d.title}** \n  - From ${d.authorName}, ${d.ageDays === 0 ? 'today' : d.ageDays === 1 ? 'yesterday' : `${d.ageDays} days ago`}${d.projectName ? `, for ${d.projectName}` : ''}${d.impact ? `\n  - What changes: ${d.impact}` : ''}`
      ).join('\n\n');

      return {
        answer: `**${contextData.decisions.length} decision${contextData.decisions.length > 1 ? 's are' : ' is'} waiting for you:**\n\n${dList}`,
        sources
      };
    }

    if (q.includes('meeting') || q.includes('today') || q.includes('schedule')) {
      sources.push('Calendar & Leadership Meetings');
      const onlyToday = q.includes('today');
      const list = contextData.meetings.filter((m) => (onlyToday ? m.day === getLocalDateString() : !m.isOver && (!m.day || m.day <= dayFromNow(7))));
      if (list.length === 0) {
        return {
          answer: onlyToday ? 'There are no meetings today.' : 'There are no meetings in the next 7 days.',
          sources
        };
      }

      const mList = list.map(m =>
        `• **${m.title}**, ${new Date(m.startDate).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${m.projectName ? `, for ${m.projectName}` : ''}${m.isOver ? (m.hasMom ? '. Notes are in.' : '. Notes are not in yet.') : ''}`
      ).join('\n');

      return {
        answer: `**${onlyToday ? 'Meetings today' : 'Meetings in the next 7 days'}:**\n\n${mList}`,
        sources
      };
    }

    if (q.includes('blocker') || q.includes('blocking')) {
      sources.push('Task Dependencies');
      if (contextData.blockers.length === 0) {
        return {
          answer: 'No task is blocked.',
          sources
        };
      }

      const bList = contextData.blockers.map(b =>
        `• **${b.projectName}**: "${b.blockedTaskTitle}" is waiting on "${b.blockingTaskTitle}" (${b.assigneeName})`
      ).join('\n');

      return {
        answer: `**${contextData.blockers.length} task${contextData.blockers.length > 1 ? 's are' : ' is'} blocked:**\n\n${bList}`,
        sources
      };
    }

    // Unrecognized / Missing data check
    if (q.length > 5 && !/summary|overview|status|brief|hello|hi/i.test(q)) {
      return {
        answer: "I don't have sufficient data in Atlas to answer that.",
        sources: []
      };
    }

    // General Executive Summary
    sources.push('Executive Data Model');
    const s = contextData.snapshot;
    return {
      answer: `**Right now:**\n\n• **Projects:** ${s.activeProjectsTotal} active. ${s.projectsAtRisk} at risk, ${s.projectsNeedsAttention} need attention, ${s.projectsHealthy} healthy.\n• **Tasks:** ${s.tasksOverdue} overdue, ${s.tasksDueThisWeek} due in the next 7 days.\n• **Decisions:** ${s.decisionsAwaiting} waiting for you.\n• **People:** ${s.peopleActive} active, ${s.peopleOnLeaveToday} on leave today.`,
      sources
    };
  }
};
