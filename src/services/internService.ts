import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { TaskRow, ProjectRow, CalendarEventRow, KnowledgeDocRow } from '../types/database';
import { getLocalDateString } from '../lib/dateUtils';

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access intern service');
}

async function requireUser(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data?.user?.id) throw new Error('Not authenticated');
  return data.user.id;
}

export interface InternTaskMetrics {
  totalAssigned: number;
  dueToday: number;
  overdue: number;
  inProgress: number;
  completed: number;
  completionRatePct: number;
}

export interface InternProjectSummary {
  id: string;
  name: string;
  description?: string;
  status: string;
  health?: 'healthy' | 'needs_attention' | 'at_risk';
  myTaskCount: number;
  myOverdueCount: number;
  totalTaskCount: number;
  completedTaskCount: number;
  progressPct: number;
}

export interface InternMeetingItem {
  id: string;
  title: string;
  description?: string;
  startDate: string;
  endDate?: string;
  eventType: string;
  projectId?: string;
  projectName?: string;
}

export interface InternHomeData {
  metrics: InternTaskMetrics;
  assignedTasks: TaskRow[];
  dueTodayTasks: TaskRow[];
  overdueTasks: TaskRow[];
  myProjects: InternProjectSummary[];
  upcomingMeetings: InternMeetingItem[];
  recentNotifications: any[];
  relevantKnowledge: KnowledgeDocRow[];
  recentTaskActivity: any[];
}

export const internService = {
  /**
   * Aggregates live data strictly for the authenticated intern
   */
  async getInternHomeData(userId?: string): Promise<InternHomeData> {
    ensureSupabase();
    const uid = userId || (await requireUser());
    const today = getLocalDateString();

    const [tasksRes, projMembersRes, notifsRes, docsRes, meetingsRes] = await Promise.all([
      // 1. Tasks assigned to this intern
      supabase
        .from('tasks')
        .select('*')
        .eq('assignee_id', uid)
        .order('due_date', { ascending: true }),

      // 2. Projects where the intern is a member
      supabase
        .from('project_members')
        .select(`
          project_id,
          projects:project_id(id, name, description, status, deadline, created_at)
        `)
        .eq('user_id', uid),

      // 3. Notifications for this intern
      supabase
        .from('notifications')
        .select('*')
        .eq('user_id', uid)
        .order('created_at', { ascending: false })
        .limit(6),

      // 4. Knowledge documents (enforced by RLS)
      supabase
        .from('knowledge_documents')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(6),

      // 5. Calendar events & meetings (owner or accessible)
      supabase
        .from('calendar_events')
        .select('*, projects:project_id(name)')
        .gte('start_date', today)
        .order('start_date', { ascending: true })
        .limit(6)
    ]);

    if (tasksRes.error) throw tasksRes.error;
    const tasks: TaskRow[] = (tasksRes.data || []) as TaskRow[];

    // Compute Metrics
    const totalAssigned = tasks.length;
    const completedTasks = tasks.filter(t => t.status === 'completed');
    const completed = completedTasks.length;
    const inProgress = tasks.filter(t => t.status === 'in_progress').length;

    const dueTodayTasks = tasks.filter(t => t.status !== 'completed' && t.due_date === today);
    const dueToday = dueTodayTasks.length;

    const overdueTasks = tasks.filter(t => t.status !== 'completed' && t.due_date && t.due_date < today);
    const overdue = overdueTasks.length;

    const completionRatePct = totalAssigned > 0 ? Math.round((completed / totalAssigned) * 100) : 0;

    // Process Projects
    const projectMembers = projMembersRes.data || [];
    const projectIds = projectMembers.map((pm: any) => pm.project_id).filter(Boolean);

    let myProjects: InternProjectSummary[] = [];

    if (projectIds.length > 0) {
      // Fetch tasks in those projects to compute project progress and intern task breakdown
      const { data: projTasks } = await supabase
        .from('tasks')
        .select('id, project_id, assignee_id, status, due_date')
        .in('project_id', projectIds);

      const allProjTasks = projTasks || [];

      myProjects = projectMembers.map((pm: any) => {
        const p = pm.projects;
        if (!p) return null;

        const tasksInProj = allProjTasks.filter((t: any) => t.project_id === p.id);
        const myTasksInProj = tasksInProj.filter((t: any) => t.assignee_id === uid);
        const myOverdueInProj = myTasksInProj.filter((t: any) => t.status !== 'completed' && t.due_date && t.due_date < today);
        const compInProj = tasksInProj.filter((t: any) => t.status === 'completed').length;
        const totInProj = tasksInProj.length;
        const prog = totInProj > 0 ? Math.round((compInProj / totInProj) * 100) : 0;

        return {
          id: p.id,
          name: p.name,
          description: p.description,
          status: p.status,
          health: myOverdueInProj.length > 0 ? 'needs_attention' : 'healthy',
          myTaskCount: myTasksInProj.length,
          myOverdueCount: myOverdueInProj.length,
          totalTaskCount: totInProj,
          completedTaskCount: compInProj,
          progressPct: prog
        };
      }).filter(Boolean) as InternProjectSummary[];
    }

    // Process Meetings
    const upcomingMeetings: InternMeetingItem[] = (meetingsRes.data || []).map((m: any) => ({
      id: m.id,
      title: m.title,
      description: m.description,
      startDate: m.start_date,
      endDate: m.end_date,
      eventType: m.event_type,
      projectId: m.project_id,
      projectName: m.projects?.name
    }));

    // Process Recent Activity (limited to intern's tasks)
    let recentTaskActivity: any[] = [];
    const taskIds = tasks.map(t => t.id).slice(0, 10);
    if (taskIds.length > 0) {
      const { data: comments } = await supabase
        .from('task_comments')
        .select('id, task_id, content, created_at, author:profiles!author_id(name)')
        .in('task_id', taskIds)
        .order('created_at', { ascending: false })
        .limit(6);

      recentTaskActivity = (comments || []).map((c: any) => ({
        id: c.id,
        taskId: c.task_id,
        authorName: c.author?.name || 'Teammate',
        content: c.content,
        createdAt: c.created_at
      }));
    }

    return {
      metrics: {
        totalAssigned,
        dueToday,
        overdue,
        inProgress,
        completed,
        completionRatePct
      },
      assignedTasks: tasks,
      dueTodayTasks,
      overdueTasks,
      myProjects,
      upcomingMeetings,
      recentNotifications: notifsRes.data || [],
      relevantKnowledge: (docsRes.data || []) as KnowledgeDocRow[],
      recentTaskActivity
    };
  }
};
