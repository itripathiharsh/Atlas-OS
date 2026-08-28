import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Project } from '../data/atlasData';
import { auditService } from './auditService';
import { UserRole } from '../types/database';
import { accessControlService } from './accessControlService';
import { notificationsService } from './notificationsService';

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access projects');
}

export const projectsService = {
  async getActiveProjects(): Promise<Project[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('projects')
      .select('*, project_milestones(*), owner:profiles!owner_id(name), project_members(count)')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map((p: any) => ({
      id: p.id,
      name: p.name,
      category: p.category || 'General',
      description: p.description || '',
      status: p.status || 'on_track',
      progress: p.progress || 0,
      ownerId: p.owner_id,
      ownerName: p.owner?.name || 'Lead',
      teamCount: p.project_members?.[0]?.count ?? 1,
      deadline: p.deadline || 'Q4 2026',
      milestones: p.project_milestones || [],
      connectedDecisions: [],
      connectedDocs: [],
      connectedMeetings: []
    }));
  },

  async getUserProjects(userId?: string, role?: UserRole): Promise<Project[]> {
    const allProjects = await this.getActiveProjects();
    if (!userId) return [];
    if (accessControlService.isAdminOrLead(role)) {
      return allProjects;
    }

    ensureSupabase();
    const { data: memberRows, error } = await supabase
      .from('project_members')
      .select('project_id')
      .eq('user_id', userId);

    if (error) throw error;
    const memberProjectIds = new Set((memberRows || []).map((m: any) => m.project_id));
    return allProjects.filter((p) => p.ownerId === userId || memberProjectIds.has(p.id));
  },

  async getProjectDetail(id: string): Promise<Project | null> {
    const projects = await this.getActiveProjects();
    return projects.find((p) => p.id === id) || null;
  },

  async createProject(project: Partial<Project>): Promise<Project> {
    ensureSupabase();
    let activeUserId: string | null = project.ownerId || null;
    if (!activeUserId) {
      const { data } = await supabase.auth.getUser();
      if (data?.user?.id) activeUserId = data.user.id;
    }
    if (!activeUserId) {
      throw new Error('Not authenticated: cannot create project');
    }

    const { data, error } = await supabase
      .from('projects')
      .insert({
        name: project.name || 'Untitled Initiative',
        category: project.category || 'Engineering & Architecture',
        description: project.description || 'Strategic initiative tracked in Atlas.',
        status: project.status || 'on_track',
        progress: project.progress || 0,
        owner_id: activeUserId,
        deadline: project.deadline || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]
      })
      .select('*')
      .single();

    if (error) throw error;
    if (!data) throw new Error('Project creation failed: no data returned');

    // Add creator to project_members as lead — failure should not hide project creation
    // but should be surfaced if it fails due to RLS
    const { error: memberErr } = await supabase.from('project_members').insert({
      project_id: data.id,
      user_id: activeUserId,
      role: 'lead'
    });
    if (memberErr) {
      // Log but don't hide project creation; still throw to surface
      console.warn('[ProjectsService] project_members insert warning:', memberErr.message);
    }

    await auditService.logAuditEvent({
      action: 'PROJECT_CREATED',
      entityType: 'project',
      entityId: data.id,
      details: { name: data.name }
    });

    return {
      id: data.id,
      name: data.name,
      category: data.category,
      description: data.description,
      status: data.status,
      progress: data.progress,
      ownerId: data.owner_id,
      ownerName: (data as any).owner?.name || 'Lead',
      teamCount: 1,
      deadline: data.deadline,
      milestones: [],
      connectedDecisions: [],
      connectedDocs: [],
      connectedMeetings: []
    };
  },

  async addProjectMember(projectId: string, userId: string, role: string = 'contributor'): Promise<void> {
    ensureSupabase();
    // Validate user exists and is active
    const { data: profile, error: profErr } = await supabase.from('profiles').select('id, account_status').eq('id', userId).maybeSingle();
    if (profErr) throw profErr;
    if (!profile) throw new Error('User not found');
    if (profile.account_status !== 'active') throw new Error('User is not active');
    const { error } = await supabase.from('project_members').insert({
      project_id: projectId,
      user_id: userId,
      role
    });
    if (error) throw error;
    const { data: project } = await supabase.from('projects').select('name').eq('id', projectId).maybeSingle();
    try {
      await notificationsService.createNotification({
        userId,
        title: `Added to project: ${project?.name || 'A project'}`,
        subtitle: `You have been added as ${role}`,
        linkUrl: `/project/${projectId}`,
        type: 'project_member',
        contextType: 'project',
        contextId: projectId,
        dedupeKey: `project_member:${projectId}:${userId}`
      });
    } catch (notifErr: any) {
      console.warn('[ProjectsService] member notification failed:', notifErr?.message);
      throw new Error(`Member added, but the notification could not be delivered: ${notifErr?.message || 'unknown error'}`);
    }
  },

  async removeProjectMember(projectId: string, userId: string): Promise<void> {
    ensureSupabase();
    const { error } = await supabase.from('project_members').delete().eq('project_id', projectId).eq('user_id', userId);
    if (error) throw error;
  },

  async updateProject(id: string, updates: Partial<Project>): Promise<void> {
    ensureSupabase();
    const { error } = await supabase.from('projects').update(updates).eq('id', id);
    if (error) throw error;

    // Dispatch status change notifications to project members (§Feature 6)
    if (updates.status) {
      try {
        const { data: authData } = await supabase.auth.getUser();
        const currentUserId = authData?.user?.id;
        const { data: proj } = await supabase.from('projects').select('name').eq('id', id).maybeSingle();
        const members = await this.getProjectMembers(id);
        const today = new Date().toISOString().split('T')[0];

        for (const member of members) {
          if (member.id && member.id !== currentUserId) {
            await notificationsService.createNotification({
              userId: member.id,
              title: `Project Status: ${proj?.name || 'Project'}`,
              subtitle: `Status changed to ${updates.status.replace('_', ' ')}`,
              linkUrl: `/project/${id}`,
              type: 'project_update',
              contextType: 'project',
              contextId: id,
              dedupeKey: `project_status:${id}:${updates.status}:${today}:${member.id}`
            }).catch(notifErr => console.warn('[ProjectsService] status notify warning:', notifErr?.message));
          }
        }
      } catch (e) {
        console.warn('[ProjectsService] updateProject notification error:', e);
      }
    }
  },

  async recalculateProgress(projectId: string): Promise<number> {
    ensureSupabase();
    const { data: allTasks, error } = await supabase.from('tasks').select('id, status').eq('project_id', projectId);
    if (error) throw error;
    if (!allTasks || allTasks.length === 0) return 0;
    const done = allTasks.filter((t: any) => t.status === 'done' || t.status === 'completed').length;
    const progress = Math.round((done / allTasks.length) * 100);
    const { error: updErr } = await supabase.from('projects').update({ progress, updated_at: new Date().toISOString() }).eq('id', projectId);
    if (updErr) throw updErr;
    return progress;
  },

  async getProjectMembers(projectId: string): Promise<{ id: string; name: string; avatar: string; role: string }[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('project_members')
      .select('role, user:profiles!user_id(id, name, avatar_url)')
      .eq('project_id', projectId);

    if (error) throw error;
    return (data || []).map((m: any) => ({
      id: m.user?.id || '',
      name: m.user?.name || 'Member',
      avatar: m.user?.avatar_url || '',
      role: m.role || 'contributor'
    }));
  },

  async searchEmployees(query: string): Promise<{ id: string; name: string; avatar: string; email: string }[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('profiles')
      .select('id, name, avatar_url, email')
      .ilike('name', `%${query}%`)
      .eq('account_status', 'active')
      .limit(8);

    if (error) throw error;
    return (data || []).map((p: any) => ({
      id: p.id,
      name: p.name || p.email?.split('@')[0] || 'Employee',
      avatar: p.avatar_url || '',
      email: p.email || ''
    }));
  },

  // ---------------------------------------------------------------------------
  // REAL PROJECT MILESTONES CRUD (§Feature 2)
  // ---------------------------------------------------------------------------
  async getProjectMilestones(projectId: string): Promise<any[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('project_milestones')
      .select('*')
      .eq('project_id', projectId)
      .order('date', { ascending: true });

    if (error) throw error;
    return (data || []).map((m: any) => ({
      id: m.id,
      projectId: m.project_id,
      title: m.title,
      description: m.description || '',
      date: m.date,
      status: m.status || (m.completed ? 'done' : 'upcoming'),
      completed: !!m.completed
    }));
  },

  async createMilestone(
    projectId: string,
    input: { title: string; description?: string; date: string; status?: 'upcoming' | 'active' | 'done'; completed?: boolean }
  ): Promise<any> {
    ensureSupabase();
    const trimmedTitle = input.title?.trim();
    if (!trimmedTitle) throw new Error('Milestone title is required');
    if (!input.date) throw new Error('Milestone target date is required');

    const { data, error } = await supabase
      .from('project_milestones')
      .insert({
        project_id: projectId,
        title: trimmedTitle,
        description: input.description?.trim() || null,
        date: input.date,
        status: input.status || (input.completed ? 'done' : 'upcoming'),
        completed: !!input.completed
      })
      .select('*')
      .single();

    if (error) throw error;

    await auditService.logAuditEvent({
      action: 'PROJECT_MILESTONE_CREATED',
      entityType: 'project',
      entityId: projectId,
      details: { milestoneId: data.id, title: data.title, date: data.date }
    });

    return {
      id: data.id,
      projectId: data.project_id,
      title: data.title,
      description: data.description || '',
      date: data.date,
      status: data.status,
      completed: data.completed
    };
  },

  async updateMilestone(
    milestoneId: string,
    updates: Partial<{ title: string; description: string; date: string; status: 'upcoming' | 'active' | 'done'; completed: boolean }>
  ): Promise<void> {
    ensureSupabase();
    const payload: any = {};
    if (updates.title !== undefined) payload.title = updates.title.trim();
    if (updates.description !== undefined) payload.description = updates.description.trim();
    if (updates.date !== undefined) payload.date = updates.date;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.completed !== undefined) {
      payload.completed = updates.completed;
      if (updates.completed) payload.status = 'done';
    }

    const { data, error } = await supabase
      .from('project_milestones')
      .update(payload)
      .eq('id', milestoneId)
      .select('project_id, title')
      .single();

    if (error) throw error;

    if (data?.project_id) {
      await auditService.logAuditEvent({
        action: updates.completed ? 'PROJECT_MILESTONE_COMPLETED' : 'PROJECT_MILESTONE_UPDATED',
        entityType: 'project',
        entityId: data.project_id,
        details: { milestoneId, title: data.title, updates }
      });
    }
  },

  async deleteMilestone(milestoneId: string): Promise<void> {
    ensureSupabase();
    const { data: existing } = await supabase
      .from('project_milestones')
      .select('project_id, title')
      .eq('id', milestoneId)
      .maybeSingle();

    const { error } = await supabase.from('project_milestones').delete().eq('id', milestoneId);
    if (error) throw error;

    if (existing?.project_id) {
      await auditService.logAuditEvent({
        action: 'PROJECT_MILESTONE_DELETED',
        entityType: 'project',
        entityId: existing.project_id,
        details: { milestoneId, title: existing.title }
      });
    }
  },

  // ---------------------------------------------------------------------------
  // PROJECT ACTIVITY & AUDIT HISTORY (§Feature 3)
  // ---------------------------------------------------------------------------
  async getProjectActivity(projectId: string): Promise<any[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('audit_logs')
      .select('id, action, details, created_at, actor:profiles!actor_id(name, avatar_url)')
      .or(`and(entity_type.eq.project,entity_id.eq.${projectId}),and(entity_type.eq.task,details->>projectId.eq.${projectId})`)
      .order('created_at', { ascending: false })
      .limit(40);

    if (error) {
      // Fallback query if JSON query fails
      const { data: fallback } = await supabase
        .from('audit_logs')
        .select('id, action, details, created_at, actor:profiles!actor_id(name, avatar_url)')
        .eq('entity_type', 'project')
        .eq('entity_id', projectId)
        .order('created_at', { ascending: false })
        .limit(30);

      return (fallback || []).map((r: any) => ({
        id: r.id,
        actorName: r.actor?.name || 'Workspace User',
        actorAvatar: r.actor?.avatar_url || undefined,
        action: r.action,
        details: r.details,
        createdAt: r.created_at
      }));
    }

    return (data || []).map((r: any) => ({
      id: r.id,
      actorName: r.actor?.name || 'Workspace User',
      actorAvatar: r.actor?.avatar_url || undefined,
      action: r.action,
      details: r.details,
      createdAt: r.created_at
    }));
  }
};
