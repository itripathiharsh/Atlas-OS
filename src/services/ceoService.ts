import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { calculateProjectHealth, ProjectHealthResult } from '../lib/projectHealth';
import { getLocalDateString } from '../lib/dateUtils';
import { accessControlService } from './accessControlService';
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
}

export interface CEODecisionItem {
  id: string;
  code: string;
  title: string;
  impact: string;
  status: string;
  projectName?: string;
  projectId?: string;
  authorName: string;
  createdAt: string;
  ageDays: number;
}

export interface CEOMeetingItem {
  id: string;
  title: string;
  startDate: string;
  endDate?: string;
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
  createdAt: string;
}

export interface CEOPartnershipItem {
  id: string;
  partnerName: string;
  tier: string;
  stage: string;
  leadName: string;
  healthScore: number;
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

    const weekFromNow = new Date();
    weekFromNow.setDate(weekFromNow.getDate() + 7);
    const weekFromNowStr = getLocalDateString(weekFromNow);

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const thirtyDaysAgoStr = getLocalDateString(thirtyDaysAgo);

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
      eventsRes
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

      // 5. Meetings with outcomes
      supabase
        .from('meetings')
        .select('*, project:projects(name), lead:profiles!lead_id(name), decisions(*)')
        .gte('scheduled_at', today)
        .order('scheduled_at', { ascending: true })
        .limit(10),

      // 6. Profiles (People Signal)
      supabase
        .from('profiles')
        .select('id, name, account_status, lifecycle_status, joined_date, created_at'),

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
        .select('id, action, entity_type, details, created_at, actor:profiles!actor_id(name)')
        .order('created_at', { ascending: false })
        .limit(50),

      // 10. Strategic Partnerships
      supabase
        .from('partners')
        .select('*, owner:profiles!owner_id(name)')
        .limit(6),

      // 11. Calendar events / milestones
      supabase
        .from('calendar_events')
        .select('*, project:projects!project_id(id, name)')
        .gte('start_date', today)
        .order('start_date', { ascending: true })
        .limit(15)
    ]);

    if (projectsRes.error) throw projectsRes.error;
    const allProjects = projectsRes.data || [];
    const allTasks = tasksRes.data || [];
    const allDeps = dependenciesRes.data || [];
    const allDecisions = decisionsRes.data || [];
    const allProfiles = profilesRes.data || [];
    const activeLeaves = leavesRes.data || [];
    const pendingExits = offboardingsRes.data || [];
    const auditRows = auditRes.data || [];
    const partnerships = partnershipsRes.data || [];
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

      const calculatedProgress = totalTasksCount > 0
        ? Math.round((completedTasksCount / totalTasksCount) * 100)
        : (p.progress || 0);

      const health = calculateProjectHealth({
        progress: calculatedProgress,
        totalTasks: totalTasksCount,
        completedTasks: completedTasksCount,
        overdueTasksCount: overdueProjTasks.length,
        blockersCount: projBlockers.length,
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
        blockersCount: projBlockers.length,
        progressPct: calculatedProgress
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
          impact: d.impact || 'Organizational Impact',
          status: d.status,
          projectName: d.project?.name,
          projectId: d.project_id,
          authorName: d.author?.name || 'Leadership',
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
        title: `${atRiskCount} Strategic Project${atRiskCount > 1 ? 's' : ''} At Risk`,
        subtitle: `Overdue deliverables and open blockers require executive intervention.`,
        linkPath: '/projects'
      });
    }

    if (overdueTasks.length > 0) {
      alerts.push({
        id: 'alert_overdue_tasks',
        type: 'task_overdue',
        severity: overdueTasks.length >= 5 ? 'urgent' : 'warning',
        title: `${overdueTasks.length} Overdue Task Deliverables`,
        subtitle: `Tasks with past deadlines across active projects.`,
        linkPath: '/my-work'
      });
    }

    if (decisionsNeedingInput.length > 0) {
      alerts.push({
        id: 'alert_decisions_pending',
        type: 'decision_pending',
        severity: 'warning',
        title: `${decisionsNeedingInput.length} Decision${decisionsNeedingInput.length > 1 ? 's' : ''} Awaiting Executive Input`,
        subtitle: `Formalized proposals in review queue.`,
        linkPath: '/meetings'
      });
    }

    // Process Meetings with Outcomes
    const meetingsList: CEOMeetingItem[] = (meetingsRes.data || []).map((m: any) => {
      const decs = m.decisions || [];
      const notes = m.notes || '';
      const hasMom = !!m.notes || decs.length > 0;
      return {
        id: m.id,
        title: m.title,
        startDate: m.scheduled_at,
        endDate: m.end_time,
        projectName: m.project?.name,
        leadName: m.lead?.name,
        hasMom,
        decisionsMadeCount: decs.length,
        actionItemsCount: (m.action_items || []).length,
        actionItemsSummary: (m.action_items || []).map((ai: any) => ai.title || ai.text).slice(0, 3)
      };
    });

    // Process Executive Blockers
    const blockers: CEOBlockerItem[] = allDeps
      .filter((d: any) => d.task && d.blocking_task && d.blocking_task.status !== 'completed')
      .map((d: any) => ({
        id: d.id,
        projectName: d.task.project?.name || 'Strategic Project',
        projectId: d.task.project?.id,
        blockedTaskTitle: d.task.title,
        blockedTaskId: d.task.id,
        blockingTaskTitle: d.blocking_task.title,
        blockingTaskId: d.blocking_task.id,
        assigneeName: d.task.assignee?.name || 'Unassigned',
        createdAt: d.created_at
      }))
      .slice(0, 8);

    // Process Milestones to Watch
    const milestones: CEOMilestoneItem[] = events
      .filter((e: any) => e.event_type === 'deadline' || e.project_id)
      .map((e: any) => {
        const dDate = new Date(e.start_date);
        const daysRemaining = Math.round((dDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        return {
          id: e.id,
          title: e.title,
          projectName: e.project?.name || 'Key Initiative',
          projectId: e.project_id,
          dueDate: e.start_date,
          isOverdue: e.start_date < today,
          daysRemaining
        };
      })
      .slice(0, 6);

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
      createdAt: a.created_at
    }));

    // Process Strategic Partnerships
    const partnershipItems: CEOPartnershipItem[] = partnerships.map((pt: any) => ({
      id: pt.id,
      partnerName: pt.name || 'Strategic Partner',
      tier: pt.tier || 'Strategic',
      stage: pt.stage || 'Active',
      leadName: pt.owner?.name || 'Leadership',
      healthScore: 85
    }));

    return {
      lastRefreshed: new Date().toLocaleTimeString(),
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
        meetingsToday: meetingsList.filter(m => m.startDate?.startsWith(today)).length,
        meetingsThisWeek: meetingsList.length
      },
      projects: projectSummaries,
      decisions: decisionsNeedingInput,
      meetings: meetingsList,
      blockers,
      milestones,
      auditLogs,
      partnerships: partnershipItems,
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
      if (atRisk.length === 0) {
        return {
          answer: `**FACT:** All **${contextData.projects.length}** active projects are currently performing within healthy operational tolerances with zero critical risks.`,
          sources
        };
      }

      const bulletPoints = atRisk.map(p =>
        `• **${p.name}** (Lead: ${p.leadName}, Target: ${p.targetDate || 'TBD'}):\n  - Progress: ${p.progressPct}%\n  - Overdue Tasks: ${p.overdueTasksCount}\n  - Open Blockers: ${p.blockersCount}\n  - Risk Factors: ${p.health.reasons.join(', ')}`
      ).join('\n\n');

      return {
        answer: `**FACT:** There ${atRisk.length === 1 ? 'is' : 'are'} **${atRisk.length} strategic project${atRisk.length > 1 ? 's' : ''} currently categorized as AT RISK**:\n\n${bulletPoints}\n\n**RECOMMENDATION:** Convene a targeted 15-minute sync with project leads to review task blocker resolutions and schedule adjustments.`,
        sources
      };
    }

    if (q.includes('decision') || q.includes('decide') || q.includes('waiting for me')) {
      sources.push('Executive Decisions Register');
      if (contextData.decisions.length === 0) {
        return {
          answer: `**FACT:** There are **0 open decisions** currently requiring executive review. All submitted proposals have been formalized.`,
          sources
        };
      }

      const dList = contextData.decisions.map(d =>
        `• **${d.code}: ${d.title}** (${d.status.toUpperCase()})\n  - Proposed by: ${d.authorName} (${d.ageDays} days ago)\n  - Project: ${d.projectName || 'Organizational Strategy'}\n  - Impact: ${d.impact}`
      ).join('\n\n');

      return {
        answer: `**FACT:** There ${contextData.decisions.length === 1 ? 'is' : 'are'} **${contextData.decisions.length} proposal${contextData.decisions.length > 1 ? 's' : ''} awaiting executive decision**:\n\n${dList}`,
        sources
      };
    }

    if (q.includes('meeting') || q.includes('today') || q.includes('schedule')) {
      sources.push('Calendar & Leadership Meetings');
      if (contextData.meetings.length === 0) {
        return {
          answer: `**FACT:** No executive or leadership meetings are scheduled for today.`,
          sources
        };
      }

      const mList = contextData.meetings.map(m =>
        `• **${m.title}** (${m.startDate})\n  - Project: ${m.projectName || 'Company-wide'}\n  - MOM Status: ${m.hasMom ? 'Recorded with outcomes' : 'MOM not recorded'}`
      ).join('\n\n');

      return {
        answer: `**FACT:** Scheduled upcoming leadership meetings:\n\n${mList}`,
        sources
      };
    }

    if (q.includes('blocker') || q.includes('blocking')) {
      sources.push('Task Dependencies');
      if (contextData.blockers.length === 0) {
        return {
          answer: `**FACT:** There are currently **0 active task blockers** reported across strategic projects.`,
          sources
        };
      }

      const bList = contextData.blockers.map(b =>
        `• **${b.projectName}**: "${b.blockedTaskTitle}" is blocked by "${b.blockingTaskTitle}" (Assignee: ${b.assigneeName})`
      ).join('\n');

      return {
        answer: `**FACT:** **${contextData.blockers.length} critical dependency bottleneck${contextData.blockers.length > 1 ? 's' : ''}** identified:\n\n${bList}`,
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
    return {
      answer: `**FACT:** Executive Telemetry Summary:\n\n• **Strategic Projects:** ${contextData.snapshot.activeProjectsTotal} active (${contextData.snapshot.projectsAtRisk} At Risk, ${contextData.snapshot.projectsNeedsAttention} Needs Attention, ${contextData.snapshot.projectsHealthy} Healthy).\n• **Deliverables:** ${contextData.snapshot.tasksOverdue} overdue tasks across organization; ${contextData.snapshot.tasksDueThisWeek} due this week.\n• **Decisions:** ${contextData.snapshot.decisionsAwaiting} proposals awaiting executive input.\n• **People Signal:** ${contextData.snapshot.peopleActive} active employees; ${contextData.snapshot.peopleOnLeaveToday} on approved leave today.\n\n**RECOMMENDATION:** Review at-risk initiatives in the Strategic Projects telemetry card.`,
      sources
    };
  }
};
