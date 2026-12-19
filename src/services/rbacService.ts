import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type DataScope = 'own' | 'direct_reports' | 'team' | 'department' | 'branch' | 'entity' | 'org' | 'confidential';

export interface PermissionDef {
  code: string;
  module: string;
  action: string;
  description: string;
}

export interface RoleRecord {
  id: string;
  organisation_id: string;
  code: string;
  name: string;
  description?: string | null;
  is_system: boolean;
}

export interface RolePermissionGrant {
  id: string;
  role_id: string;
  permission_code: string;
  data_scope: DataScope;
}

export interface UserRoleAssignment {
  id: string;
  user_id: string;
  role_id: string;
  scope_type: Exclude<DataScope, 'confidential'>;
  scope_entity_id?: string | null;
  created_at: string;
}

function ensureDb(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const rbacService = {
  async getPermissionCatalog(): Promise<PermissionDef[]> {
    ensureDb();
    const { data, error } = await supabase.from('permissions').select('*').order('module').order('code');
    if (error) throw error;
    return (data || []) as PermissionDef[];
  },

  async getRoles(): Promise<RoleRecord[]> {
    ensureDb();
    const { data, error } = await supabase.from('roles').select('*').order('is_system', { ascending: false }).order('name');
    if (error) throw error;
    return (data || []) as RoleRecord[];
  },

  async createCustomRole(payload: { code: string; name: string; description?: string }): Promise<RoleRecord> {
    ensureDb();
    const normalized = payload.code.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 48);
    const { data, error } = await supabase
      .from('roles')
      .insert({ code: normalized, name: payload.name.trim(), description: payload.description || null, is_system: false })
      .select('*')
      .single();
    if (error) throw error;
    return data as RoleRecord;
  },

  async deleteCustomRole(roleId: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('roles').delete().eq('id', roleId).eq('is_system', false);
    if (error) throw error;
  },

  async getRolePermissions(roleId?: string): Promise<RolePermissionGrant[]> {
    ensureDb();
    let q = supabase.from('role_permissions').select('*');
    if (roleId) q = q.eq('role_id', roleId);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []) as RolePermissionGrant[];
  },

  async setRolePermission(roleId: string, permissionCode: string, enabled: boolean, dataScope: DataScope = 'org'): Promise<void> {
    ensureDb();
    if (!enabled) {
      const { error } = await supabase
        .from('role_permissions')
        .delete()
        .eq('role_id', roleId)
        .eq('permission_code', permissionCode);
      if (error) throw error;
      return;
    }
    const { error } = await supabase
      .from('role_permissions')
      .upsert({ role_id: roleId, permission_code: permissionCode, data_scope: dataScope }, { onConflict: 'role_id,permission_code' });
    if (error) throw error;
  },

  async getUserRoleAssignments(userId?: string): Promise<UserRoleAssignment[]> {
    ensureDb();
    let q = supabase.from('user_role_assignments').select('*');
    if (userId) q = q.eq('user_id', userId);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []) as UserRoleAssignment[];
  },

  async assignRole(payload: { userId: string; roleId: string; scopeType: Exclude<DataScope, 'confidential'>; scopeEntityId?: string | null }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('user_role_assignments').insert({
      user_id: payload.userId,
      role_id: payload.roleId,
      scope_type: payload.scopeType,
      scope_entity_id: payload.scopeEntityId || null,
    });
    if (error) throw error;
  },

  async revokeRoleAssignment(assignmentId: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('user_role_assignments').delete().eq('id', assignmentId);
    if (error) throw error;
  },

  async getMyEffectivePermissions(): Promise<Array<{ permission_code: string; data_scope: DataScope; scope_type: DataScope; scope_entity_id: string | null }>> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_my_effective_permissions');
    if (error) throw error;
    return data || [];
  },

  async hasPermission(code: string, targetUserId?: string): Promise<boolean> {
    ensureDb();
    const { data, error } = await supabase.rpc('has_permission', {
      p_perm_code: code,
      p_target_user_id: targetUserId ?? null,
    });
    if (error) throw error;
    return Boolean(data);
  },
};
