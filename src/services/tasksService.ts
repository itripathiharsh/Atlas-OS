import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { NO_SERIES, type WorkSeries } from '../lib/workInsights';
import { Task, TaskSubtask, TaskDependency } from '../data/atlasData';
import { auditService } from './auditService';
import { notificationsService } from './notificationsService';
import { createChannelName, safeUnsubscribe, RealtimeEventType } from '../lib/realtime';
import { formatDay, getLocalDateString } from '../lib/dateUtils';

export interface TaskCommentItem {
  id: string;
  taskId: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  content: string;
  createdAt: string;
}

export interface TaskActivityItem {
  id: string;
  actorId?: string;
  actorName: string;
  actorAvatar?: string;
  action: string;
  details?: any;
  createdAt: string;
}

/** Someone a task can be given to. `onProject` is false for people who were only in the meeting it came from. */
export interface TaskPerson {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  isGuest: boolean;
  onProject: boolean;
  /** Not on the project yet. Giving them a task adds them to it (082). */
  canAdd: boolean;
}

export interface TaskRealtimeEvent {
  eventType: RealtimeEventType;
  new: Task | null;
  old: { id: string } | null;
}

export interface TaskCommentRealtimeEvent {
  eventType: RealtimeEventType;
  new: TaskCommentItem | null;
  old: { id: string } | null;
}

function ensureSupabase(): void {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase not configured: cannot load tasks');
  }
}

function mapChecklistRow(c: any, todayStr: string): TaskSubtask {
  const isOverdue = !!(c.due_date && c.due_date < todayStr && !c.completed);
  return {
    id: c.id,
    text: c.text ?? c.title ?? '',
    completed: !!c.completed,
    assigneeId: c.assignee_id || undefined,
    assigneeName: c.assignee?.name || undefined,
    assigneeAvatar: c.assignee?.avatar_url || undefined,
    dueDate: c.due_date || undefined,
    isOverdue
  };
}

/** The database hides tasks from projects you are not on, so only this much can be said about them. */
export const CANNOT_CHANGE_TASK = 'Not saved. Only people on this project, the task owner and admins can change this task.';
export const TASK_ELSEWHERE = 'A task in another project';

export const tasksService = {
  async getTasks(userId?: string, projectId?: string): Promise<Task[]> {
    ensureSupabase();
    let query = supabase
      .from('tasks')
      .select('*, project:projects!inner(name), assignee:profiles!assignee_id(name, avatar_url), task_checklists(*, assignee:profiles!assignee_id(name, avatar_url))')
      .not('project_id', 'is', null)
      .order('created_at', { ascending: false });

    if (userId) {
      query = query.eq('assignee_id', userId);
    }
    if (projectId) {
      query = query.eq('project_id', projectId);
    }

    const { data, error } = await query;
    if (error) throw error;
    const todayStr = getLocalDateString();

    return (data || []).map((t: any) => ({
      id: t.id,
      title: t.title,
      projectId: t.project_id,
      projectName: t.project?.name || 'General',
      assigneeId: t.assignee_id || '',
      assigneeName: t.assignee?.name || 'Unassigned',
      assigneeAvatar: t.assignee?.avatar_url || '',
      priority: t.priority,
      status: t.status,
      dueDate: t.due_date ? (/^\d{4}-\d{2}-\d{2}$/.test(String(t.due_date)) ? String(t.due_date) : getLocalDateString(new Date(t.due_date))) : 'No deadline',
      tags: t.tags || [],
      description: t.description || '',
      checklist: (t.task_checklists || []).map((c: any) => mapChecklistRow(c, todayStr)),
      meetingId: t.meeting_id || undefined,
      commentsCount: 0
    }));
  },

  async getTasksByProject(projectId: string): Promise<Task[]> {
    return this.getTasks(undefined, projectId);
  },

  async getTasksByMeeting(meetingId: string): Promise<Task[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('tasks')
      .select('*, project:projects(name), assignee:profiles!assignee_id(name, avatar_url), task_checklists(*, assignee:profiles!assignee_id(name, avatar_url))')
      .eq('meeting_id', meetingId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    const todayStr = getLocalDateString();

    return (data || []).map((t: any) => ({
      id: t.id,
      title: t.title,
      projectId: t.project_id || '',
      projectName: t.project?.name || 'General',
      assigneeId: t.assignee_id || '',
      assigneeName: t.assignee?.name || 'Unassigned',
      assigneeAvatar: t.assignee?.avatar_url || '',
      priority: t.priority,
      status: t.status,
      dueDate: t.due_date ? (/^\d{4}-\d{2}-\d{2}$/.test(String(t.due_date)) ? String(t.due_date) : getLocalDateString(new Date(t.due_date))) : 'No deadline',
      tags: t.tags || [],
      description: t.description || '',
      checklist: (t.task_checklists || []).map((c: any) => mapChecklistRow(c, todayStr)),
      meetingId: t.meeting_id || undefined,
      commentsCount: 0
    }));
  },

  async getTaskById(taskId: string): Promise<Task | null> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('tasks')
      .select('*, project:projects(name), assignee:profiles!assignee_id(name, avatar_url), task_checklists(*, assignee:profiles!assignee_id(name, avatar_url))')
      .eq('id', taskId)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;
    const todayStr = getLocalDateString();

    return {
      id: data.id,
      title: data.title,
      projectId: data.project_id,
      projectName: data.project?.name || 'General',
      assigneeId: data.assignee_id || '',
      assigneeName: data.assignee?.name || 'Unassigned',
      assigneeAvatar: data.assignee?.avatar_url || '',
      priority: data.priority,
      status: data.status,
      dueDate: data.due_date ? getLocalDateString(new Date(data.due_date)) : 'No deadline',
      tags: data.tags || [],
      description: data.description || '',
      checklist: (data.task_checklists || []).map((c: any) => mapChecklistRow(c, todayStr)),
      meetingId: data.meeting_id || undefined,
      commentsCount: 0
    };
  },

  async createTask(task: Partial<Task> & { title: string }): Promise<Task> {
    ensureSupabase();
    let effectiveProjectId = task.projectId;
    if (!effectiveProjectId) {
      // A task belongs to a project. Use the only one this person is on, never a random one.
      const { data: { user } } = await supabase.auth.getUser();
      const { data: mine } = await supabase.from('project_members').select('project_id').eq('user_id', user?.id || '');
      if (mine?.length === 1) effectiveProjectId = mine[0].project_id;
    }
    if (!effectiveProjectId) throw new Error('Choose the project this task belongs to.');

    let effectiveAssigneeId = task.assigneeId || null;
    if (effectiveAssigneeId) {
      const { data: prof, error: profErr } = await supabase.from('profiles').select('id, account_status').eq('id', effectiveAssigneeId).maybeSingle();
      if (profErr) throw profErr;
      if (!prof) throw new Error('Assignee user not found');
      if (prof.account_status !== 'active') throw new Error('Assignee user account is not active');
    }

    const { data, error } = await supabase
      .from('tasks')
      .insert({
        project_id: effectiveProjectId,
        assignee_id: effectiveAssigneeId,
        title: task.title || 'Untitled Task',
        description: task.description || '',
        priority: task.priority || 'medium',
        status: task.status || 'todo',
        due_date: task.dueDate && task.dueDate !== 'No deadline' ? new Date(task.dueDate).toISOString() : null,
        meeting_id: task.meetingId || null,
        tags: task.tags || []
      })
      .select('*, project:projects(name), assignee:profiles!assignee_id(name, avatar_url)')
      .single();

    if (error) throw error;
    if (!data) throw new Error('Task creation failed: no data returned');

    await auditService.logAuditEvent({
      action: 'TASK_CREATED',
      entityType: 'task',
      entityId: data.id,
      details: { title: data.title, assigneeId: data.assignee_id, projectId: data.project_id }
    });

    if (data.assignee_id) {
      const { data: { user: creator } } = await supabase.auth.getUser();
      if (creator && data.assignee_id !== creator.id) {
        try {
          await notificationsService.createNotification({
            userId: data.assignee_id,
            title: `New task assigned: ${data.title}`,
            subtitle: `You have been assigned a new task in ${data.project?.name || 'a project'}`,
            linkUrl: `/task/${data.id}`,
            type: 'task_assigned',
            contextType: 'task',
            contextId: data.id,
            dedupeKey: `task_assigned:${data.id}:${data.assignee_id}`
          });
        } catch (notifErr: any) {
          console.warn('[TasksService] assignment notification warning:', notifErr?.message);
        }
      }
    }

    return {
      id: data.id,
      title: data.title,
      projectId: data.project_id || '',
      projectName: data.project?.name || 'General',
      assigneeId: data.assignee_id || '',
      assigneeName: data.assignee?.name || 'Unassigned',
      assigneeAvatar: data.assignee?.avatar_url || '',
      priority: data.priority,
      status: data.status,
      dueDate: data.due_date ? getLocalDateString(new Date(data.due_date)) : 'No deadline',
      tags: data.tags || [],
      description: data.description || '',
      checklist: [],
      meetingId: data.meeting_id || undefined,
      commentsCount: 0
    };
  },

  async updateTask(id: string, updates: Partial<{ title: string; description: string; priority: Task['priority']; dueDate: string; status: Task['status']; tags: string[] }>): Promise<Task> {
    ensureSupabase();
    const payload: any = {};
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.description !== undefined) payload.description = updates.description;
    if (updates.priority !== undefined) payload.priority = updates.priority;
    if (updates.dueDate !== undefined) payload.due_date = !updates.dueDate ? null : updates.dueDate.includes('T') ? updates.dueDate : new Date(updates.dueDate).toISOString();
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.tags !== undefined) payload.tags = updates.tags;
    payload.updated_at = new Date().toISOString();

    const { data, error } = await supabase.from('tasks').update(payload).eq('id', id).select('*, project:projects(name), assignee:profiles!assignee_id(name, avatar_url), task_checklists(*, assignee:profiles!assignee_id(name, avatar_url))').maybeSingle();
    if (error) throw error;
    if (!data) throw new Error(CANNOT_CHANGE_TASK);

    await auditService.logAuditEvent({
      action: 'TASK_UPDATED',
      entityType: 'task',
      entityId: id,
      details: updates
    });

    const todayStr = getLocalDateString();
    return {
      id: data.id,
      title: data.title,
      projectId: data.project_id,
      projectName: data.project?.name || 'General',
      assigneeId: data.assignee_id || '',
      assigneeName: data.assignee?.name || 'Unassigned',
      assigneeAvatar: data.assignee?.avatar_url || '',
      priority: data.priority,
      status: data.status,
      dueDate: data.due_date ? getLocalDateString(new Date(data.due_date)) : 'No deadline',
      tags: data.tags || [],
      description: data.description || '',
      checklist: (data.task_checklists || []).map((c: any) => mapChecklistRow(c, todayStr)),
      meetingId: data.meeting_id || undefined,
      commentsCount: 0
    };
  },

  async assignTask(taskId: string, assigneeId: string | null): Promise<void> {
    ensureSupabase();
    if (assigneeId) {
      const { data: prof, error: profErr } = await supabase.from('profiles').select('id, account_status').eq('id', assigneeId).maybeSingle();
      if (profErr) throw profErr;
      if (!prof) throw new Error('Assignee not found');
      if (prof.account_status !== 'active') throw new Error('Assignee not active');
    }
    const { data: saved, error } = await supabase.from('tasks').update({ assignee_id: assigneeId, updated_at: new Date().toISOString() }).eq('id', taskId).select('id');
    if (error) throw error;
    if (!saved?.length) throw new Error(CANNOT_CHANGE_TASK);

    await auditService.logAuditEvent({
      action: 'TASK_ASSIGNEE_CHANGED',
      entityType: 'task',
      entityId: taskId,
      details: { newAssigneeId: assigneeId }
    });

    if (assigneeId) {
      const { data: task } = await supabase.from('tasks').select('title').eq('id', taskId).maybeSingle();
      try {
        await notificationsService.createNotification({
          userId: assigneeId,
          title: `Task assigned: ${task?.title || 'A task'}`,
          subtitle: 'You have been assigned to a task',
          linkUrl: `/task/${taskId}`,
          type: 'task_assigned',
          contextType: 'task',
          contextId: taskId,
          dedupeKey: `task_assigned:${taskId}:${assigneeId}`
        });
      } catch (notifErr: any) {
        console.warn('[TasksService] reassignment notification failed:', notifErr?.message);
      }
    }
  },

  async updateTaskStatus(id: string, status: Task['status']): Promise<void> {
    ensureSupabase();

    // Check dependency blockers before marking as completed (§Feature 3)
    if (status === 'completed') {
      const check = await this.canCompleteTask(id);
      if (!check.allowed) {
        throw new Error(`Cannot complete task: Blocked by unfinished prerequisite task(s): ${check.blockingTasks.join(', ')}`);
      }
    }

    const { data: saved, error } = await supabase.from('tasks').update({ status, updated_at: new Date().toISOString() }).eq('id', id).select('id');
    if (error) throw error;
    if (!saved?.length) throw new Error(CANNOT_CHANGE_TASK);

    await auditService.logAuditEvent({
      action: 'TASK_STATUS_CHANGED',
      entityType: 'task',
      entityId: id,
      details: { newStatus: status }
    });

    // Recalculate project progress
    try {
      const { data: task } = await supabase.from('tasks').select('project_id').eq('id', id).maybeSingle();
      if (task?.project_id) {
        const { data: allTasks } = await supabase.from('tasks').select('id, status').eq('project_id', task.project_id);
        if (allTasks) {
          const done = allTasks.filter((t: any) => t.status === 'completed' || t.status === 'done').length;
          const progress = allTasks.length ? Math.round((done / allTasks.length) * 100) : 0;
          await supabase.from('projects').update({ progress, updated_at: new Date().toISOString() }).eq('id', task.project_id);
        }
      }
    } catch (progErr) {
      console.warn('[tasksService] Failed to recalculate project progress after status update:', progErr);
    }
  },

  async deleteTask(id: string): Promise<void> {
    ensureSupabase();
    const { error } = await supabase.from('tasks').delete().eq('id', id);
    if (error) throw error;

    await auditService.logAuditEvent({
      action: 'TASK_DELETED',
      entityType: 'task',
      entityId: id,
      details: {}
    });
  },

  // ---------------------------------------------------------------------------
  // Subtasks CRUD (§Feature 2)
  // ---------------------------------------------------------------------------
  async addSubtask(taskId: string, input: { text: string; assigneeId?: string; dueDate?: string }): Promise<TaskSubtask> {
    ensureSupabase();
    const trimmed = input.text.trim();
    if (!trimmed) throw new Error('Subtask title is required');

    const { data: existing } = await supabase.from('task_checklists').select('position').eq('task_id', taskId).order('position', { ascending: false }).limit(1);
    const nextPos = existing && existing.length > 0 ? (existing[0].position + 1) : 0;

    const { data, error } = await supabase.from('task_checklists').insert({
      task_id: taskId,
      text: trimmed,
      completed: false,
      position: nextPos,
      assignee_id: input.assigneeId || null,
      due_date: input.dueDate || null
    }).select('*, assignee:profiles!assignee_id(name, avatar_url)').single();

    if (error) throw error;
    if (!data) throw new Error('Failed to create subtask');

    await auditService.logAuditEvent({
      action: 'TASK_SUBTASK_ADDED',
      entityType: 'task',
      entityId: taskId,
      details: { subtaskId: data.id, text: trimmed, assigneeId: input.assigneeId }
    });

    const todayStr = getLocalDateString();
    return mapChecklistRow(data, todayStr);
  },

  async updateSubtask(subtaskId: string, updates: Partial<{ text: string; completed: boolean; assigneeId: string | null; dueDate: string | null }>): Promise<void> {
    ensureSupabase();
    const payload: any = {};
    if (updates.text !== undefined) payload.text = updates.text.trim();
    if (updates.completed !== undefined) payload.completed = updates.completed;
    if (updates.assigneeId !== undefined) payload.assignee_id = updates.assigneeId;
    if (updates.dueDate !== undefined) payload.due_date = updates.dueDate;

    const { data, error } = await supabase.from('task_checklists').update(payload).eq('id', subtaskId).select('task_id').single();
    if (error) throw error;

    if (data?.task_id) {
      await auditService.logAuditEvent({
        action: updates.completed !== undefined ? (updates.completed ? 'TASK_SUBTASK_COMPLETED' : 'TASK_SUBTASK_REOPENED') : 'TASK_SUBTASK_UPDATED',
        entityType: 'task',
        entityId: data.task_id,
        details: { subtaskId, ...updates }
      });
    }
  },

  async deleteSubtask(subtaskId: string): Promise<void> {
    ensureSupabase();
    const { data: existing } = await supabase.from('task_checklists').select('task_id').eq('id', subtaskId).maybeSingle();
    const { error } = await supabase.from('task_checklists').delete().eq('id', subtaskId);
    if (error) throw error;

    if (existing?.task_id) {
      await auditService.logAuditEvent({
        action: 'TASK_SUBTASK_DELETED',
        entityType: 'task',
        entityId: existing.task_id,
        details: { subtaskId }
      });
    }
  },

  // ---------------------------------------------------------------------------
  // Task Dependencies (§Feature 3)
  // ---------------------------------------------------------------------------
  /** Tasks and attendance added up week by week, for the rows this person may read (083). */
  async getWorkInsights(weeks: number): Promise<WorkSeries> {
    ensureSupabase();
    const { data, error } = await supabase.rpc('get_work_insights', { p_weeks: weeks });
    if (error) throw error;
    return data ? { ...NO_SERIES, ...(data as WorkSeries) } : NO_SERIES;
  },

  /** Tasks that wait for another task which is not finished yet. */
  async getWaitingTaskIds(): Promise<Set<string>> {
    ensureSupabase();
    const { data, error } = await supabase.from('task_dependencies').select('task_id, prerequisite:tasks!depends_on_task_id(status)');
    if (error) throw error;
    return new Set((data || []).filter((d: any) => d.prerequisite && d.prerequisite.status !== 'completed').map((d: any) => d.task_id));
  },

  async getTaskDependencies(taskId: string): Promise<{ blockers: TaskDependency[]; blockedTasks: TaskDependency[] }> {
    ensureSupabase();
    const [blockersRes, blockedRes] = await Promise.all([
      supabase
        .from('task_dependencies')
        .select('id, task_id, depends_on_task_id, prerequisite:tasks!depends_on_task_id(id, title, status, assignee:profiles!assignee_id(name))')
        .eq('task_id', taskId),
      supabase
        .from('task_dependencies')
        .select('id, task_id, depends_on_task_id, dependent:tasks!task_id(id, title, status, assignee:profiles!assignee_id(name))')
        .eq('depends_on_task_id', taskId)
    ]);

    if (blockersRes.error) throw blockersRes.error;
    if (blockedRes.error) throw blockedRes.error;

    const blockers: TaskDependency[] = (blockersRes.data || []).map((d: any) => ({
      id: d.id,
      taskId: d.task_id,
      dependsOnTaskId: d.depends_on_task_id,
      dependsOnTaskTitle: d.prerequisite?.title || TASK_ELSEWHERE,
      dependsOnTaskStatus: d.prerequisite?.status || 'todo',
      dependsOnTaskAssigneeName: d.prerequisite?.assignee?.name || undefined,
      isResolved: d.prerequisite?.status === 'completed' || d.prerequisite?.status === 'done'
    }));

    const blockedTasks: TaskDependency[] = (blockedRes.data || []).map((d: any) => ({
      id: d.id,
      taskId: d.task_id,
      dependsOnTaskId: d.depends_on_task_id,
      dependsOnTaskTitle: d.dependent?.title || TASK_ELSEWHERE,
      dependsOnTaskStatus: d.dependent?.status || 'todo',
      dependsOnTaskAssigneeName: d.dependent?.assignee?.name || undefined,
      isResolved: false
    }));

    return { blockers, blockedTasks };
  },

  /**
   * Check if task can be marked completed (all prerequisites must be completed).
   */
  async canCompleteTask(taskId: string): Promise<{ allowed: boolean; blockingTasks: string[] }> {
    ensureSupabase();
    const { blockers } = await this.getTaskDependencies(taskId);
    const unfinishedBlockers = blockers.filter(b => !b.isResolved);

    return {
      allowed: unfinishedBlockers.length === 0,
      blockingTasks: unfinishedBlockers.map(b => b.dependsOnTaskTitle)
    };
  },

  /**
   * Add a dependency relationship: `taskId` is BLOCKED BY `dependsOnTaskId`.
   * Rejects self-dependency and circular dependency.
   */
  async addDependency(taskId: string, dependsOnTaskId: string): Promise<TaskDependency> {
    ensureSupabase();
    if (taskId === dependsOnTaskId) {
      throw new Error('A task cannot depend on itself.');
    }

    // Circular Dependency Check via BFS/DFS
    const isReachable = async (fromTaskId: string, targetTaskId: string, visited = new Set<string>()): Promise<boolean> => {
      if (fromTaskId === targetTaskId) return true;
      if (visited.has(fromTaskId)) return false;
      visited.add(fromTaskId);

      const { data } = await supabase
        .from('task_dependencies')
        .select('depends_on_task_id')
        .eq('task_id', fromTaskId);

      for (const dep of data || []) {
        if (await isReachable(dep.depends_on_task_id, targetTaskId, visited)) {
          return true;
        }
      }
      return false;
    };

    // If dependsOnTaskId already depends on taskId, adding taskId -> dependsOnTaskId would create a loop
    const wouldLoop = await isReachable(dependsOnTaskId, taskId);
    if (wouldLoop) {
      throw new Error('That task is already waiting for this one, so both would wait for ever.');
    }

    const { data: { user } } = await supabase.auth.getUser();

    const { data, error } = await supabase
      .from('task_dependencies')
      .insert({
        task_id: taskId,
        depends_on_task_id: dependsOnTaskId,
        created_by: user?.id || null
      })
      .select('id, task_id, depends_on_task_id, prerequisite:tasks!depends_on_task_id(id, title, status, assignee:profiles!assignee_id(name))')
      .single();

    if (error) {
      if (error.code === '23505') throw new Error('This task is already waiting for that one.');
      throw error;
    }

    await auditService.logAuditEvent({
      action: 'TASK_DEPENDENCY_ADDED',
      entityType: 'task',
      entityId: taskId,
      details: { dependsOnTaskId, prerequisiteTitle: (data as any)?.prerequisite?.title }
    });

    return {
      id: data.id,
      taskId: data.task_id,
      dependsOnTaskId: data.depends_on_task_id,
      dependsOnTaskTitle: (data as any)?.prerequisite?.title || 'Prerequisite Task',
      dependsOnTaskStatus: (data as any)?.prerequisite?.status || 'todo',
      dependsOnTaskAssigneeName: (data as any)?.prerequisite?.assignee?.name || undefined,
      isResolved: (data as any)?.prerequisite?.status === 'completed'
    };
  },

  async removeDependency(dependencyId: string): Promise<void> {
    ensureSupabase();
    const { data: existing } = await supabase.from('task_dependencies').select('task_id, depends_on_task_id').eq('id', dependencyId).maybeSingle();
    const { error } = await supabase.from('task_dependencies').delete().eq('id', dependencyId);
    if (error) throw error;

    if (existing) {
      await auditService.logAuditEvent({
        action: 'TASK_DEPENDENCY_REMOVED',
        entityType: 'task',
        entityId: existing.task_id,
        details: { dependencyId, dependsOnTaskId: existing.depends_on_task_id }
      });
    }
  },

  // ---------------------------------------------------------------------------
  // Activity History (§Feature 4)
  // ---------------------------------------------------------------------------
  /** The people a task can be given to: the project's team, not the whole company. The database checks the same list (078). */
  async getPeopleForTask(projectId: string | undefined, taskId?: string): Promise<TaskPerson[]> {
    ensureSupabase();
    const { data, error } = await supabase.rpc('people_for_task', { p_project: projectId || null, p_task: taskId || null });
    if (error) throw error;
    return (data || []).map((p: any) => ({ id: p.id, name: p.name, email: p.email || '', avatar: p.avatar_url || undefined, isGuest: !!p.is_guest, onProject: p.on_project !== false, canAdd: !!p.can_add }));
  },

  /** What this person may do with a task. The database decides; this only keeps dead buttons off the page. */
  async getTaskRights(task: Pick<Task, 'assigneeId' | 'projectId'>, user: { id: string; role: string }): Promise<{ edit: boolean; comment: boolean }> {
    if (['super_admin', 'admin', 'ceo'].includes(user.role) || task.assigneeId === user.id) return { edit: true, comment: true };
    if (!task.projectId) { const lead = ['hr', 'manager'].includes(user.role); return { edit: lead, comment: false }; }
    const [member, owner] = await Promise.all([
      supabase.from('project_members').select('user_id').eq('project_id', task.projectId).eq('user_id', user.id),
      supabase.from('projects').select('id').eq('id', task.projectId).eq('owner_id', user.id),
    ]);
    const onProject = Boolean(member.data?.length || owner.data?.length);
    return { edit: onProject && user.role !== 'guest', comment: onProject };
  },

  async getTaskActivity(taskId: string): Promise<TaskActivityItem[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('audit_logs')
      .select('id, action, details, created_at, actor:profiles!actor_id(name, avatar_url)')
      .eq('details->>task_id', taskId)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      console.warn('[TasksService] getTaskActivity warning:', error.message);
      return [];
    }

    return (data || []).map((row: any) => ({
      id: row.id,
      actorId: row.actor?.id,
      actorName: row.actor?.name || 'Workspace User',
      actorAvatar: row.actor?.avatar_url || undefined,
      action: row.action,
      details: row.details,
      createdAt: row.created_at
    }));
  },

  // Legacy checklist compatibility
  async createChecklistItem(taskId: string, text: string): Promise<{ id: string; text: string; completed: boolean }> {
    const subtask = await this.addSubtask(taskId, { text });
    return { id: subtask.id, text: subtask.text, completed: subtask.completed };
  },

  async updateChecklistItem(checklistId: string, updates: { text?: string; completed?: boolean }): Promise<void> {
    return this.updateSubtask(checklistId, updates);
  },

  async deleteChecklistItem(checklistId: string): Promise<void> {
    return this.deleteSubtask(checklistId);
  },

  // Comments
  async getTaskComments(taskId: string): Promise<TaskCommentItem[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('task_comments')
      .select('id, task_id, author_id, content, created_at, profiles:author_id(name, avatar_url)')
      .eq('task_id', taskId)
      .order('created_at', { ascending: true });

    if (error) throw error;
    return (data || []).map((c: any) => ({
      id: c.id,
      taskId: c.task_id,
      authorId: c.author_id,
      authorName: c.profiles?.name || 'Team Member',
      authorAvatar: c.profiles?.avatar_url || undefined,
      content: c.content,
      createdAt: c.created_at
    }));
  },

  async addTaskComment(taskId: string, content: string): Promise<TaskCommentItem> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data, error } = await supabase
      .from('task_comments')
      .insert({ task_id: taskId, author_id: user.id, content })
      .select('id, task_id, author_id, content, created_at, profiles:author_id(name, avatar_url)')
      .single();

    if (error) throw error;
    if (!data) throw new Error('Comment creation failed');

    return {
      id: data.id,
      taskId: data.task_id,
      authorId: data.author_id,
      authorName: (data as any).profiles?.name || 'You',
      authorAvatar: (data as any).profiles?.avatar_url || undefined,
      content: data.content,
      createdAt: data.created_at
    };
  },

  // Subscriptions
  subscribeToTasks(
    onEvent: (event: TaskRealtimeEvent) => void,
    filter?: { projectId?: string; taskId?: string }
  ): () => void {
    if (!isSupabaseConfigured) return () => {};

    const channelIdentifier = filter?.taskId ? `task-${filter.taskId}` : filter?.projectId ? `project-${filter.projectId}` : 'all';
    const channelName = createChannelName('tasks', channelIdentifier);

    let channelConfig: any = {
      event: '*',
      schema: 'public',
      table: 'tasks'
    };

    if (filter?.taskId) {
      channelConfig.filter = `id=eq.${filter.taskId}`;
    } else if (filter?.projectId) {
      channelConfig.filter = `project_id=eq.${filter.projectId}`;
    }

    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', channelConfig, async (payload: any) => {
        const eventType = payload.eventType as RealtimeEventType;
        if (eventType === 'DELETE') {
          onEvent({
            eventType: 'DELETE',
            new: null,
            old: payload.old?.id ? { id: payload.old.id } : null
          });
          return;
        }

        if (payload.new?.id) {
          try {
            const hydrated = await tasksService.getTaskById(payload.new.id);
            if (hydrated) {
              onEvent({
                eventType,
                new: hydrated,
                old: payload.old?.id ? { id: payload.old.id } : null
              });
            }
          } catch {
            onEvent({
              eventType,
              new: {
                id: payload.new.id,
                title: payload.new.title,
                projectId: payload.new.project_id || '',
                projectName: 'General',
                assigneeId: payload.new.assignee_id || '',
                assigneeName: 'Unassigned',
                assigneeAvatar: '',
                priority: payload.new.priority,
                status: payload.new.status,
                dueDate: payload.new.due_date ? getLocalDateString(new Date(payload.new.due_date)) : 'No deadline',
                tags: payload.new.tags || [],
                description: payload.new.description || '',
                checklist: [],
                commentsCount: 0
              },
              old: payload.old?.id ? { id: payload.old.id } : null
            });
          }
        }
      })
      .subscribe();

    return () => {
      safeUnsubscribe(channel);
    };
  },

  subscribeToTaskComments(
    taskId: string,
    onEvent: (event: TaskCommentRealtimeEvent) => void
  ): () => void {
    if (!isSupabaseConfigured || !taskId) return () => {};

    const channelName = createChannelName('task-comments', taskId);
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'task_comments',
          filter: `task_id=eq.${taskId}`
        },
        async (payload: any) => {
          const eventType = payload.eventType as RealtimeEventType;
          if (eventType === 'DELETE') {
            onEvent({
              eventType: 'DELETE',
              new: null,
              old: payload.old?.id ? { id: payload.old.id } : null
            });
            return;
          }

          if (payload.new?.id) {
            const { data: author } = await supabase
              .from('profiles')
              .select('name, avatar_url')
              .eq('id', payload.new.author_id)
              .maybeSingle();

            const commentItem: TaskCommentItem = {
              id: payload.new.id,
              taskId: payload.new.task_id,
              authorId: payload.new.author_id,
              authorName: author?.name || 'Teammate',
              authorAvatar: author?.avatar_url || undefined,
              content: payload.new.content,
              createdAt: payload.new.created_at
            };

            onEvent({
              eventType,
              new: commentItem,
              old: payload.old?.id ? { id: payload.old.id } : null
            });
          }
        }
      )
      .subscribe();

    return () => {
      safeUnsubscribe(channel);
    };
  },

  async checkAndNotifyOverdueTasks(userId?: string): Promise<number> {
    if (!isSupabaseConfigured) return 0;
    try {
      const today = getLocalDateString();
      let query = supabase
        .from('tasks')
        .select('id, title, due_date, assignee_id, status')
        .not('due_date', 'is', null)
        .lt('due_date', today)
        .neq('status', 'completed');

      if (userId) {
        query = query.eq('assignee_id', userId);
      }

      const { data: overdueTasks, error } = await query;
      if (error) {
        console.warn('[TasksService] overdue check warning:', error.message);
        return 0;
      }

      if (!overdueTasks || overdueTasks.length === 0) return 0;

      let notifiedCount = 0;
      for (const task of overdueTasks) {
        if (!task.assignee_id) continue;
        const dueFormatted = formatDay(task.due_date);
        try {
          await notificationsService.createNotification({
            userId: task.assignee_id,
            title: `⚠️ Overdue Task: ${task.title}`,
            subtitle: `Due date was ${dueFormatted}. Please update progress or complete.`,
            linkUrl: `/task/${task.id}`,
            type: 'task_overdue',
            contextType: 'task',
            contextId: task.id,
            dedupeKey: `overdue:${task.id}:${dueFormatted}`
          });
          notifiedCount++;
        } catch {
          // Dedupe handled gracefully
        }
      }
      return notifiedCount;
    } catch (e) {
      console.warn('[TasksService] checkAndNotifyOverdueTasks exception:', e);
      return 0;
    }
  }
};
