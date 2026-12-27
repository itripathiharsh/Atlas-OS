import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Person } from '../data/atlasData';
import { ProfileRow, DepartmentRow, TeamRow, UserRole, AccountStatus } from '../types/database';
import { auditService } from './auditService';

export interface UserManagementItem {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  account_status: AccountStatus;
  department_id?: string | null;
  department_name?: string;
  team_id?: string | null;
  team_name?: string;
  manager_id?: string | null;
  manager_name?: string;
  location: string;
  timezone: string;
  created_at: string;
}

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access users');
}

export const usersService = {
  async getPeopleDirectory(): Promise<Person[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('profiles')
      .select(`
            *,
            departments:department_id(id, name),
            teams:team_id(id, name)
          `)
      .eq('account_status', 'active')
      .order('name');

    if (error) throw error;
    return (data || []).map((p: any) => ({
      id: p.id,
      name: p.name || p.email.split('@')[0],
      role: p.role,
      title: p.title || (p.role ? String(p.role).replace(/_/g, ' ') : 'Team Member'),
      phone: p.phone || '',
      workHours: p.work_hours || '09:00 AM – 06:00 PM',
      joinedDate: p.joined_date || (p.created_at ? p.created_at.split('T')[0] : ''),
      department: p.departments?.name || 'General',
      team: p.teams?.name || 'General',
      email: p.email,
      timezone: p.timezone || 'UTC',
      location: p.location || 'Remote',
      localTime: 'Active Now',
      status: p.status || 'available',
      statusText: p.status_text || 'Available',
      avatar: p.avatar_url || '',
      bio: p.bio || '',
      skills: p.skills || ['Workspace Collaboration'],
      activeProjects: [],
      authoredDocs: [],
      decisionsOwned: [],
      managerId: p.manager_id
    }));
  },

  /** The directory without outside guests. */
  async getStaffDirectory(): Promise<Person[]> {
    return (await this.getPeopleDirectory()).filter((p) => p.role !== 'guest');
  },

  async getAllUsers(): Promise<UserManagementItem[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('profiles')
      .select(`
            *,
            departments:department_id(id, name),
            teams:team_id(id, name)
          `)
      .order('created_at', { ascending: false });

    if (error) throw error;
    const names = new Map((data || []).map((p: any) => [p.id, p.name || p.email]));
    return (data || []).map((p: any) => ({
      id: p.id,
      email: p.email,
      name: p.name || p.email.split('@')[0],
      role: p.role as UserRole,
      account_status: (p.account_status as AccountStatus) || 'pending',
      department_id: p.department_id,
      department_name: p.departments?.name || 'Unassigned',
      team_id: p.team_id,
      team_name: p.teams?.name || 'Unassigned',
      manager_id: p.manager_id,
      manager_name: names.get(p.manager_id),
      location: p.location || 'Remote',
      timezone: p.timezone || 'UTC',
      created_at: p.created_at
    }));
  },

  async approveAndAssignUser(params: {
    userId: string;
    role: UserRole;
    departmentId?: string | null;
    teamId?: string | null;
    managerId?: string | null;
  }): Promise<{ error: string | null }> {
    ensureSupabase();
    const { error } = await supabase
      .from('profiles')
      .update({
        role: params.role,
        account_status: 'active',
        department_id: params.departmentId || null,
        team_id: params.teamId || null,
        manager_id: params.managerId || null,
        updated_at: new Date().toISOString()
      })
      .eq('id', params.userId);

    if (error) return { error: error.message };

    await auditService.logAuditEvent({
      action: 'USER_APPROVED_AND_ASSIGNED',
      entityType: 'profile',
      entityId: params.userId,
      details: { role: params.role, departmentId: params.departmentId, teamId: params.teamId }
    });

    return { error: null };
  },

  async updateUserAccount(
    userId: string,
    updates: Partial<ProfileRow>
  ): Promise<{ error: string | null }> {
    ensureSupabase();
    const { error } = await supabase
      .from('profiles')
      .update({
        ...updates,
        updated_at: new Date().toISOString()
      })
      .eq('id', userId);

    if (error) return { error: error.message };

    await auditService.logAuditEvent({
      action: 'USER_ACCOUNT_UPDATED',
      entityType: 'profile',
      entityId: userId,
      details: updates
    });

    return { error: null };
  },

  async getDepartments(): Promise<DepartmentRow[]> {
    ensureSupabase();
    const { data, error } = await supabase.from('departments').select('*').order('name');
    if (error) throw error;
    return data || [];
  },

  async getTeams(departmentId?: string): Promise<TeamRow[]> {
    ensureSupabase();
    let query = supabase.from('teams').select('*').order('name');
    if (departmentId) {
      query = query.eq('department_id', departmentId);
    }
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }
};
