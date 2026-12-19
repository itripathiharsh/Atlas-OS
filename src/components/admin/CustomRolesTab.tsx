import React, { useEffect, useState } from 'react';
import { Shield, Plus, Trash2, Check, AlertCircle, Loader2 } from 'lucide-react';
import {
  rbacService,
  RoleRecord,
  PermissionDef,
  RolePermissionGrant,
  UserRoleAssignment,
  DataScope,
} from '../../services/rbacService';
import { UserManagementItem } from '../../services/usersService';

interface CustomRolesTabProps {
  usersList: UserManagementItem[];
}

const SCOPES: DataScope[] = ['own', 'direct_reports', 'team', 'department', 'branch', 'entity', 'org', 'confidential'];

export const CustomRolesTab: React.FC<CustomRolesTabProps> = ({ usersList }) => {
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [perms, setPerms] = useState<PermissionDef[]>([]);
  const [grants, setGrants] = useState<RolePermissionGrant[]>([]);
  const [assignments, setAssignments] = useState<UserRoleAssignment[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [newRole, setNewRole] = useState({ code: '', name: '', description: '' });
  const [assignForm, setAssignForm] = useState({ userId: '', roleId: '', scopeType: 'org' as Exclude<DataScope, 'confidential'> });

  const load = async () => {
    setLoading(true);
    setErr(null);
    try {
      const [r, p, g, a] = await Promise.all([
        rbacService.getRoles(),
        rbacService.getPermissionCatalog(),
        rbacService.getRolePermissions(),
        rbacService.getUserRoleAssignments(),
      ]);
      setRoles(r);
      setPerms(p);
      setGrants(g);
      setAssignments(a);
      if (!selectedRoleId && r.length > 0) setSelectedRoleId(r[0].id);
      if (!assignForm.roleId && r.length > 0) setAssignForm((f) => ({ ...f, roleId: r[0].id }));
    } catch (e: any) {
      setErr(e?.message || 'Failed to load RBAC catalog');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const act = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      await load();
    } catch (e: any) {
      setErr(e?.message || 'RBAC operation failed');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading dynamic roles…</div>;

  const selectedRole = roles.find((r) => r.id === selectedRoleId);
  const roleGrants = new Map(grants.filter((g) => g.role_id === selectedRoleId).map((g) => [g.permission_code, g]));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span className="list-row-main">{msg}</span></div>}
      {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span className="list-row-main">{err}</span></div>}

      <div className="atlas-card card-body">
        <h3 style={{ marginBottom: 8 }}>Create Custom Role</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
          <input className="atlas-input" placeholder="Code (e.g. payroll_auditor)" value={newRole.code} onChange={(e) => setNewRole({ ...newRole, code: e.target.value })} />
          <input className="atlas-input" placeholder="Display Name" value={newRole.name} onChange={(e) => setNewRole({ ...newRole, name: e.target.value })} />
          <input className="atlas-input" placeholder="Description" value={newRole.description} onChange={(e) => setNewRole({ ...newRole, description: e.target.value })} />
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || !newRole.code || !newRole.name} onClick={() => act(async () => {
            const created = await rbacService.createCustomRole(newRole);
            setSelectedRoleId(created.id);
            setNewRole({ code: '', name: '', description: '' });
          }, 'Custom role created.')}><Plus size={14} /> Create Role</button>
        </div>
      </div>

      <div className="panel-grid-2">
        <div className="atlas-card card-body stack">
          <h3>Roles ({roles.length})</h3>
          {roles.map((r) => (
            <div key={r.id} className="list-row" style={{ cursor: 'pointer', borderColor: r.id === selectedRoleId ? 'var(--kesar-500)' : undefined }} onClick={() => setSelectedRoleId(r.id)}>
              <span className="tone-icon"><Shield size={13} /></span>
              <div className="list-row-main">
                <div className="list-row-title">{r.name} <span className="card-sub">({r.code})</span></div>
                <div className="card-sub">{r.description || (r.is_system ? 'System role' : 'Custom role')}</div>
              </div>
              {r.is_system ? (
                <span className="badge badge-outline">System</span>
              ) : (
                <button type="button" className="icon-btn" aria-label={`Delete role ${r.name}`} onClick={(e) => {
                  e.stopPropagation();
                  void act(() => rbacService.deleteCustomRole(r.id), 'Custom role deleted.');
                }}><Trash2 size={13} /></button>
              )}
            </div>
          ))}
        </div>

        <div className="atlas-card card-body stack">
          <h3>Permissions for {selectedRole?.name || '—'}</h3>
          <div style={{ maxHeight: 380, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {perms.map((p) => {
              const g = roleGrants.get(p.code);
              return (
                <div key={p.code} className="list-row" style={{ padding: '6px 10px' }}>
                  <input
                    type="checkbox"
                    aria-label={`${p.code} enabled`}
                    checked={Boolean(g)}
                    disabled={busy || !selectedRoleId}
                    onChange={(e) => act(() => rbacService.setRolePermission(selectedRoleId, p.code, e.target.checked, g?.data_scope || 'org'), `Updated ${p.code}`)}
                  />
                  <div className="list-row-main">
                    <div className="list-row-title" style={{ fontSize: '0.8rem' }}>{p.code}</div>
                    <div className="card-sub" style={{ fontSize: '0.72rem' }}>{p.description}</div>
                  </div>
                  {g && (
                    <select
                      className="atlas-select"
                      aria-label={`Scope for ${p.code}`}
                      style={{ width: 'auto', fontSize: '0.74rem' }}
                      value={g.data_scope}
                      onChange={(e) => act(() => rbacService.setRolePermission(selectedRoleId, p.code, true, e.target.value as DataScope), `Updated scope for ${p.code}`)}
                    >
                      {SCOPES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="atlas-card card-body stack">
        <h3>Scoped Role Assignments ({assignments.length})</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
          <select className="atlas-select" value={assignForm.userId} onChange={(e) => setAssignForm({ ...assignForm, userId: e.target.value })}>
            <option value="">Select user</option>
            {usersList.filter((u) => u.account_status === 'active').map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
          </select>
          <select className="atlas-select" value={assignForm.roleId} onChange={(e) => setAssignForm({ ...assignForm, roleId: e.target.value })}>
            <option value="">Select role</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <select className="atlas-select" value={assignForm.scopeType} onChange={(e) => setAssignForm({ ...assignForm, scopeType: e.target.value as any })}>
            {SCOPES.filter((s) => s !== 'confidential').map((s) => <option key={s} value={s}>Scope: {s}</option>)}
          </select>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || !assignForm.userId || !assignForm.roleId} onClick={() => act(() => rbacService.assignRole(assignForm), 'Role assignment added.')}><Plus size={14} /> Assign</button>
        </div>
        <div className="table-scroll">
          <table className="atlas-table">
            <thead><tr><th>User</th><th>Role</th><th>Scope</th><th>Action</th></tr></thead>
            <tbody>
              {assignments.slice(0, 50).map((a) => (
                <tr key={a.id}>
                  <td>{usersList.find((u) => u.id === a.user_id)?.name || a.user_id}</td>
                  <td><span className="badge badge-outline">{roles.find((r) => r.id === a.role_id)?.name || a.role_id}</span></td>
                  <td>{a.scope_type}</td>
                  <td><button type="button" className="btn btn-ghost btn-sm" onClick={() => act(() => rbacService.revokeRoleAssignment(a.id), 'Assignment revoked.')}>Revoke</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
