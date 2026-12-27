import React, { useState, useEffect } from 'react';
import { activityText } from '../lib/activityText';
import {
  Users,
  ShieldCheck,
  Clock,
  Search,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Shield,
  Loader2,
  Check,
  X,
  FileText,
  Ban,
  RotateCcw,
  Building2,
  GitMerge,
  Bell,
  Blocks
} from 'lucide-react';
import { OrgStructureTab } from '../components/admin/OrgStructureTab';
import { CustomRolesTab } from '../components/admin/CustomRolesTab';
import { WorkflowsTab } from '../components/admin/WorkflowsTab';
import { NotificationOpsTab } from '../components/admin/NotificationOpsTab';
import { IntegrationsTab } from '../components/admin/IntegrationsTab';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { canOpenPage } from '../lib/pageAccess';
import { CountUp } from '../components/motion';
import { usersService, UserManagementItem } from '../services/usersService';
import { auditService } from '../services/auditService';
import { AtlasDialog } from '../components/AtlasDialog';
import { UserAvatar } from '../components/UserAvatar';
import { DepartmentRow, TeamRow, UserRole, AccountStatus, AuditLogRow, ProfileRow } from '../types/database';

interface AdminScreenProps {
  navigate: (path: string) => void;
}

export const AdminScreen: React.FC<AdminScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'users' | 'org' | 'roles' | 'workflows' | 'notifications' | 'integrations' | 'audit'>('users');
  const [usersList, setUsersList] = useState<UserManagementItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [teams, setTeams] = useState<TeamRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');

  // Approval / Role Edit Modal State
  const [selectedUser, setSelectedUser] = useState<UserManagementItem | null>(null);
  const [modalMode, setModalMode] = useState<'approve' | 'editRole' | null>(null);
  const [assignRole, setAssignRole] = useState<UserRole>('employee');
  const [assignDept, setAssignDept] = useState<string>('');
  const [assignTeam, setAssignTeam] = useState<string>('');
  const [assignManager, setAssignManager] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Per-row mutation loading
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [fetchedUsers, fetchedDepts, fetchedTeams, fetchedLogs] = await Promise.all([
        usersService.getAllUsers(),
        usersService.getDepartments(),
        usersService.getTeams(),
        auditService.getAuditLogs(30)
      ]);
      setUsersList(fetchedUsers);
      setDepartments(fetchedDepts);
      setTeams(fetchedTeams);
      setAuditLogs(fetchedLogs);
    } catch (e: any) {
      setActionError(e?.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openApproveModal = (u: UserManagementItem) => {
    setSelectedUser(u);
    setAssignRole(u.role || 'employee');
    setAssignDept(u.department_id || (departments[0]?.id || ''));
    setAssignTeam(u.team_id || '');
    setAssignManager(u.manager_id || '');
    setModalMode('approve');
    setActionError(null);
  };

  const openEditModal = (u: UserManagementItem) => {
    setSelectedUser(u);
    setAssignRole(u.role);
    setAssignDept(u.department_id || '');
    setAssignTeam(u.team_id || '');
    setAssignManager(u.manager_id || '');
    setModalMode('editRole');
    setActionError(null);
  };

  const handleConfirmApproval = async () => {
    if (!selectedUser) return;
    setSubmitting(true);
    setActionError(null);

    const res = await usersService.approveAndAssignUser({
      userId: selectedUser.id,
      role: assignRole,
      departmentId: assignDept || null,
      teamId: assignTeam || null,
      managerId: assignManager || null
    });

    setSubmitting(false);
    if (res.error) {
      setActionError(res.error);
    } else {
      setActionSuccess(`User ${selectedUser.name} successfully activated as ${assignRole.replace('_', ' ')}.`);
      setModalMode(null);
      await loadData();
      setTimeout(() => setActionSuccess(null), 4000);
    }
  };

  const handleDeactivate = async (u: UserManagementItem) => {
    if (!window.confirm(`Are you sure you want to deactivate ${u.name}'s account?`)) return;
    setMutatingId(u.id);
    setActionError(null);
    try {
      const res = await usersService.updateUserAccount(u.id, { account_status: 'deactivated' });
      if (res.error) { setActionError(res.error); return; }
      setActionSuccess(`Account for ${u.name} deactivated.`);
      await loadData();
      setTimeout(() => setActionSuccess(null), 4000);
    } catch (e: any) {
      setActionError(e?.message || 'Failed to deactivate account.');
    } finally {
      setMutatingId(null);
    }
  };

  const handleReactivate = async (u: UserManagementItem) => {
    if (!window.confirm(`Reactivate ${u.name}'s account?`)) return;
    setMutatingId(u.id);
    setActionError(null);
    try {
      const res = await usersService.updateUserAccount(u.id, { account_status: 'active' });
      if (res.error) { setActionError(res.error); return; }
      setActionSuccess(`Account for ${u.name} reactivated.`);
      await loadData();
      setTimeout(() => setActionSuccess(null), 4000);
    } catch (e: any) {
      setActionError(e?.message || 'Failed to reactivate account.');
    } finally {
      setMutatingId(null);
    }
  };

  const handleReject = async (u: UserManagementItem) => {
    if (!window.confirm(`Reject ${u.name}'s pending application? They will need to be reconsidered before they can be approved.`)) return;
    setMutatingId(u.id);
    setActionError(null);
    try {
      const res = await usersService.updateUserAccount(u.id, { account_status: 'rejected' });
      if (res.error) { setActionError(res.error); return; }
      setActionSuccess(`${u.name}'s application has been rejected.`);
      await loadData();
      setTimeout(() => setActionSuccess(null), 4000);
    } catch (e: any) {
      setActionError(e?.message || 'Failed to reject application.');
    } finally {
      setMutatingId(null);
    }
  };

  const handleReconsider = async (u: UserManagementItem) => {
    if (!window.confirm(`Move ${u.name}'s application back to Pending Approval?`)) return;
    setMutatingId(u.id);
    setActionError(null);
    try {
      const res = await usersService.updateUserAccount(u.id, { account_status: 'pending' });
      if (res.error) { setActionError(res.error); return; }
      setActionSuccess(`${u.name}'s application moved back to Pending Approval.`);
      await loadData();
      setTimeout(() => setActionSuccess(null), 4000);
    } catch (e: any) {
      setActionError(e?.message || 'Failed to reconsider application.');
    } finally {
      setMutatingId(null);
    }
  };

  const pendingCount = usersList.filter(u => u.account_status === 'pending').length;

  const filteredUsers = usersList.filter((u) => {
    const matchesSearch =
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' || u.account_status === statusFilter;
    const matchesRole = roleFilter === 'all' || u.role === roleFilter;
    return matchesSearch && matchesStatus && matchesRole;
  });

  const availableTeams = assignDept
    ? teams.filter(t => t.department_id === assignDept)
    : teams;

  const ROLE_LABEL: Record<string, string> = {
    super_admin: 'Super Admin', ceo: 'CEO', admin: 'Admin', hr: 'HR', manager: 'Manager',
    team_lead: 'Team Lead', employee: 'Employee', intern: 'Intern', guest: 'Guest',
  };
  const MATRIX_ROLES: UserRole[] = ['super_admin', 'ceo', 'admin', 'hr', 'manager', 'team_lead', 'employee', 'intern', 'guest'];
  const asProfile = (role: UserRole) => ({ role } as unknown as ProfileRow);
  const CAPABILITIES: { label: string; group: string; check: (r: UserRole) => boolean }[] = [
    { group: 'Screens', label: 'Command Centre', check: (r) => accessControlService.canAccessCEOWorkspace(asProfile(r)) },
    { group: 'Screens', label: 'HR Operations', check: (r) => accessControlService.isHR(asProfile(r)) },
    { group: 'Screens', label: 'Organisation Insights', check: (r) => accessControlService.canAccessRoute({ role: r }, 'insights') },
    { group: 'Screens', label: 'Partnerships', check: (r) => accessControlService.canAccessRoute({ role: r }, 'partnerships') },
    { group: 'Screens', label: 'Admin & access', check: (r) => accessControlService.canAccessRoute({ role: r }, 'admin') },
    ...([['Payroll', '/payroll'], ['My Team', '/my-team'], ['Reports', '/reports'], ['Import / Export', '/import-export'], ['Add-ons', '/add-ons'],
      ['Hirewise', '/add-ons/hirewise'], ['Payroll Intelligence', '/payroll-intel'], ['People Intelligence', '/people-intel'], ['Integration Hub', '/integrations']] as const)
      .map(([label, path]) => ({ group: 'Screens', label, check: (r: UserRole) => canOpenPage({ role: r }, path) })),
    { group: 'Actions', label: 'Create projects', check: (r) => accessControlService.canCreateProject(asProfile(r)) },
    { group: 'Actions', label: 'Post announcements', check: (r) => accessControlService.canCreateAnnouncement(asProfile(r)) },
    { group: 'Actions', label: 'Manage decisions', check: (r) => accessControlService.canManageDecisions(asProfile(r)) },
  ];
  const statusCounts = {
    active: usersList.filter((u) => u.account_status === 'active').length,
    deactivated: usersList.filter((u) => u.account_status === 'deactivated').length,
    rejected: usersList.filter((u) => u.account_status === 'rejected').length,
  };
  const STATUS_BADGE: Record<string, { cls: string; label: string }> = {
    pending: { cls: 'badge-yellow', label: 'Pending' },
    active: { cls: 'badge-success', label: 'Active' },
    deactivated: { cls: 'badge-danger', label: 'Deactivated' },
    rejected: { cls: 'badge-indigo', label: 'Rejected' },
  };
  const summariseDetails = (d?: Record<string, any> | null) =>
    d
      ? Object.entries(d)
          .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object' && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(v)))
          .slice(0, 3)
          .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
          .join(' · ')
      : '';
  const pendingUsers = usersList.filter((u) => u.account_status === 'pending');

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
          <div style={{ flex: '1 1 360px' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow">Admin</span>
              <span className="badge"><Shield size={11} /> Role-based access</span>
            </div>
            <h1 className="hero-title">Admin &amp; <em>access</em></h1>
            <p className="hero-subtitle">
              {pendingCount > 0
                ? `${pendingCount} sign-up${pendingCount === 1 ? ' is' : 's are'} waiting for approval. Approve, assign a role and set reporting lines.`
                : 'Approve new joiners, set roles and reporting lines, and review every privileged action.'}
            </p>
            {pendingCount > 0 && (
              <div style={{ display: 'flex', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" onClick={() => { setActiveTab('users'); setStatusFilter('pending'); }}>
                  <Clock size={15} /> Review {pendingCount} pending
                </button>
              </div>
            )}
          </div>
          <div className="hero-stats">
            <div className="hero-stat">
              <div className="hero-stat-label"><Users size={12} /> Active accounts</div>
              <div className="hero-stat-value"><CountUp value={statusCounts.active} /></div>
              <div className="hero-stat-meta">{usersList.length} total</div>
            </div>
            <div className={`hero-stat ${pendingCount ? 'alert' : ''}`}>
              <div className="hero-stat-label"><Clock size={12} /> Pending</div>
              <div className="hero-stat-value"><CountUp value={pendingCount} /></div>
              <div className="hero-stat-meta">awaiting approval</div>
            </div>
            <div className="hero-stat">
              <div className="hero-stat-label"><Ban size={12} /> Deactivated</div>
              <div className="hero-stat-value"><CountUp value={statusCounts.deactivated} /></div>
              <div className="hero-stat-meta">{statusCounts.rejected} rejected</div>
            </div>
            <div className="hero-stat">
              <div className="hero-stat-label"><FileText size={12} /> Audit events</div>
              <div className="hero-stat-value"><CountUp value={auditLogs.length} /></div>
              <div className="hero-stat-meta">recent privileged actions</div>
            </div>
          </div>
        </div>
      </section>

      <div className="page-container">
        {actionSuccess && (
          <div role="status" className="list-row" style={{ marginBottom: 14, borderColor: 'color-mix(in oklab, var(--status-active) 35%, transparent)' }}>
            <span className="tone-icon teal"><CheckCircle2 size={15} /></span>
            <span className="list-row-main"><span className="list-row-title">{actionSuccess}</span></span>
          </div>
        )}
        {actionError && !modalMode && (
          <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
            <span className="tone-icon danger"><AlertCircle size={15} /></span>
            <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{actionError}</span></span>
          </div>
        )}

        <div className="seg" role="tablist" aria-label="Administration sections" style={{ marginBottom: '1.1rem' }}>
          <button type="button" role="tab" aria-selected={activeTab === 'users'} onClick={() => setActiveTab('users')}>
            <Users size={14} /> People &amp; sign-ups
            {pendingCount > 0 && <span className="tabular-nums" style={{ fontSize: '0.68rem', padding: '0 6px', borderRadius: 99, background: 'var(--kesar-500)', color: '#fff' }}>{pendingCount}</span>}
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'org'} onClick={() => setActiveTab('org')}>
            <Building2 size={14} /> Organisation
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'roles'} onClick={() => setActiveTab('roles')}>
            <ShieldCheck size={14} /> Roles &amp; permissions
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'workflows'} onClick={() => setActiveTab('workflows')}>
            <GitMerge size={14} /> Workflows
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'notifications'} onClick={() => setActiveTab('notifications')}>
            <Bell size={14} /> Notifications
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'integrations'} onClick={() => setActiveTab('integrations')}>
            <Blocks size={14} /> API &amp; Plugins
          </button>
          <button type="button" role="tab" aria-selected={activeTab === 'audit'} onClick={() => setActiveTab('audit')}>
            <FileText size={14} /> Audit log
          </button>
        </div>

        {/* PEOPLE & SIGN-UPS */}
        {activeTab === 'users' && (
          <>
            {pendingUsers.length > 0 && statusFilter !== 'pending' && (
              <div className="panel-grid-3" style={{ marginBottom: '1rem' }}>
                {pendingUsers.slice(0, 3).map((u) => (
                  <div key={u.id} className="feature-card tone-warn">
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <UserAvatar name={u.name} size={38} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 600 }}>{u.name}</div>
                        <div className="card-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.email}</div>
                      </div>
                      <span className="badge badge-yellow">New</span>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      Signed up {new Date(u.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}{u.location ? ` · ${u.location}` : ''}
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => openApproveModal(u)} disabled={mutatingId === u.id}><Check size={13} /> Approve</button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => handleReject(u)} disabled={mutatingId === u.id}>
                        {mutatingId === u.id ? <Loader2 size={12} className="animate-spin" /> : <Ban size={12} />} Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}>
                <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input type="search" aria-label="Search users by name or email" className="atlas-input" placeholder="Search name or email…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} style={{ paddingLeft: 32 }} />
              </div>
              <div className="seg" role="group" aria-label="Filter users by status">
                {(['all', 'pending', 'active', 'deactivated', 'rejected'] as const).map((st) => (
                  <button key={st} type="button" aria-pressed={statusFilter === st} onClick={() => setStatusFilter(st)} style={{ textTransform: 'capitalize' }}>
                    {st === 'all' ? 'All' : st}
                  </button>
                ))}
              </div>
              <select aria-label="Filter users by role" className="atlas-select" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} style={{ width: 'auto', minWidth: 140 }}>
                <option value="all">All roles</option>
                {MATRIX_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
              <span style={{ marginLeft: 'auto', fontSize: '0.78rem', color: 'var(--text-muted)' }}>{filteredUsers.length} of {usersList.length}</span>
            </div>

            <div className="atlas-card" style={{ overflow: 'hidden' }}>
              {loading ? (
                <div className="card-body stack">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 48 }} />)}</div>
              ) : filteredUsers.length === 0 ? (
                <div className="card-body"><div className="empty-state">No accounts match these filters.</div></div>
              ) : (
                <div className="table-scroll" tabIndex={0} role="region" aria-label="User accounts">
                  <table className="atlas-table">
                    <thead>
                      <tr>
                        <th scope="col">Person</th>
                        <th scope="col">Role</th>
                        <th scope="col">Department</th>
                        <th scope="col">Reports to</th>
                        <th scope="col">Status</th>
                        <th scope="col" style={{ textAlign: 'right' }}><span className="visually-hidden">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((u) => {
                        const isPending = u.account_status === 'pending';
                        const isDeactivated = u.account_status === 'deactivated';
                        const isRejected = u.account_status === 'rejected';
                        const isActive = u.account_status === 'active';
                        const badge = STATUS_BADGE[u.account_status] || { cls: 'badge-outline', label: u.account_status };
                        return (
                          <tr key={u.id}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <UserAvatar name={u.name} size={32} />
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 600 }}>{u.name}{u.id === user?.id && <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}> (you)</span>}</div>
                                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{u.email}</div>
                                </div>
                              </div>
                            </td>
                            <td><span className={`badge ${u.role === 'super_admin' ? 'badge-yellow' : u.role === 'admin' || u.role === 'ceo' ? 'badge-navy' : 'badge-outline'}`}>{ROLE_LABEL[u.role] || u.role}</span></td>
                            <td>
                              <div>{u.department_name || '—'}</div>
                              {u.team_name && <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{u.team_name}</div>}
                            </td>
                            <td style={{ color: 'var(--text-secondary)' }}>{u.manager_name || '—'}</td>
                            <td><span className={`badge badge-dot ${badge.cls}`}>{badge.label}</span></td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                                {isPending && (
                                  <>
                                    <button type="button" className="btn btn-primary btn-sm" onClick={() => openApproveModal(u)} disabled={mutatingId === u.id}><Check size={13} /> Approve</button>
                                    <button type="button" className="btn btn-outline btn-sm" onClick={() => handleReject(u)} disabled={mutatingId === u.id}>
                                      {mutatingId === u.id ? <Loader2 size={12} className="animate-spin" /> : <Ban size={12} />} Reject
                                    </button>
                                  </>
                                )}
                                {isRejected && (
                                  <button type="button" className="btn btn-outline btn-sm" onClick={() => handleReconsider(u)} disabled={mutatingId === u.id}>
                                    {mutatingId === u.id ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />} Reconsider
                                  </button>
                                )}
                                {!isPending && !isRejected && (
                                  <>
                                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEditModal(u)}>Edit role</button>
                                    {isDeactivated ? (
                                      <button type="button" className="btn btn-outline btn-sm" onClick={() => handleReactivate(u)} disabled={mutatingId === u.id}>
                                        {mutatingId === u.id ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />} Reactivate
                                      </button>
                                    ) : (
                                      isActive && u.id !== user?.id && (
                                        <button type="button" className="icon-btn" aria-label={`Deactivate ${u.name}`} title="Deactivate" onClick={() => handleDeactivate(u)} disabled={mutatingId === u.id}>
                                          {mutatingId === u.id ? <Loader2 size={13} className="animate-spin" /> : <XCircle size={14} />}
                                        </button>
                                      )
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {/* ORGANISATION STRUCTURE */}
        {activeTab === 'org' && (
          <OrgStructureTab departments={departments} teams={teams} usersList={usersList} onRefresh={loadData} />
        )}

        {/* WORKFLOWS */}
        {activeTab === 'workflows' && (
          <WorkflowsTab usersList={usersList} />
        )}

        {/* NOTIFICATION OPS */}
        {activeTab === 'notifications' && (
          <NotificationOpsTab />
        )}

        {/* API, WEBHOOKS & PLUGINS */}
        {activeTab === 'integrations' && (
          <IntegrationsTab />
        )}

        {/* ROLES & PERMISSIONS */}
        {activeTab === 'roles' && (
          <div className="stack">
          <CustomRolesTab usersList={usersList} />
          <div className="atlas-card" style={{ overflow: 'hidden' }}>
            <div className="card-header">
              <div>
                <h2>Roles &amp; permissions</h2>
                <p className="card-sub">Generated from the access rules the app enforces — what you see here is what each role can do.</p>
              </div>
            </div>
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Role permission matrix">
              <table className="atlas-table">
                <thead>
                  <tr>
                    <th scope="col">Capability</th>
                    {MATRIX_ROLES.map((r) => (
                      <th key={r} scope="col" style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {ROLE_LABEL[r]}
                        <div className="tabular-nums" style={{ fontWeight: 400, fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                          {usersList.filter((u) => u.role === r && u.account_status === 'active').length} people
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {CAPABILITIES.map((cap, i) => (
                    <React.Fragment key={cap.label}>
                      {(i === 0 || CAPABILITIES[i - 1].group !== cap.group) && (
                        <tr>
                          <td colSpan={MATRIX_ROLES.length + 1} style={{ fontSize: '0.7rem', fontWeight: 600, color: 'var(--text-muted)', background: 'var(--surface-subtle)', paddingTop: 8, paddingBottom: 8 }}>
                            {cap.group}
                          </td>
                        </tr>
                      )}
                      <tr>
                        <td style={{ fontWeight: 500 }}>{cap.label}</td>
                        {MATRIX_ROLES.map((r) => (
                          <td key={r} style={{ textAlign: 'center' }}>
                            {cap.check(r) ? (
                              <span aria-label="Allowed" style={{ display: 'inline-grid', placeItems: 'center', width: 22, height: 22, borderRadius: 7, background: 'color-mix(in oklab, var(--status-active) 14%, transparent)', color: 'var(--atlas-success-strong)' }}>
                                <Check size={13} />
                              </span>
                            ) : (
                              <span aria-label="Not allowed" style={{ color: 'var(--text-muted)', opacity: 0.5 }}>—</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card-body" style={{ fontSize: '0.76rem', color: 'var(--text-muted)', borderTop: '1px solid var(--border-subtle)' }}>
              Access is strictly role-based and enforced at both the API and PostgreSQL Row Level Security layers. Free-text job titles and department names never grant elevated privileges.
            </div>
          </div>
          </div>
        )}

        {/* AUDIT LOG */}
        {activeTab === 'audit' && (
          <div className="atlas-card">
            <div className="card-header">
              <div>
                <h2>Audit log</h2>
                <p className="card-sub">Privileged and administrative actions, newest first</p>
              </div>
            </div>
            <div className="card-body">
              {auditLogs.length === 0 ? (
                <div className="empty-state">No audit events yet.</div>
              ) : (
                <div className="timeline">
                  {auditLogs.map((log) => {
                    const actor = usersList.find((u) => u.id === log.actor_id);
                    const detail = summariseDetails(log.details);
                    return (
                      <div key={log.id} className="timeline-item">
                        <span className="timeline-dot"><ShieldCheck size={13} /></span>
                        <div className="timeline-body">
                          <strong>{actor?.name || 'System'}</strong> {activityText(log.action, log.entity_type)}
                          {detail && <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 3 }}>{detail}</div>}
                          <div className="timeline-time">
                            {new Date(log.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

      {/* APPROVAL & ROLE ASSIGNMENT MODAL (Native Top-Layer Dialog) */}
      <AtlasDialog
        isOpen={Boolean(modalMode && selectedUser)}
        onClose={() => { if (!submitting) setModalMode(null); }}
        title={modalMode === 'approve' ? 'Approve & Assign New User' : 'Configure User Role & Department'}
        subtitle={selectedUser ? `${selectedUser.name} (${selectedUser.email})` : undefined}
        maxWidth={480}
      >
        {selectedUser && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {actionError && (
              <div style={{ padding: '10px 12px', background: 'var(--status-danger-bg)', color: 'var(--atlas-danger-strong)', borderRadius: 8, fontSize: 12.5 }}>
                {actionError}
              </div>
            )}

            <div>
              <label htmlFor="admin-assign-role" className="atlas-label">
                Assign Role
              </label>
              <select
                id="admin-assign-role"
                className="atlas-select"
                value={assignRole}
                onChange={(e: any) => setAssignRole(e.target.value)}
              >
                <option value="employee">Employee (Standard Workspace Access)</option>
                <option value="intern">Intern (Own tasks and projects)</option>
                <option value="team_lead">Team Lead (Team tasks &amp; DEC decisions)</option>
                <option value="manager">Manager (Department insights &amp; CRM)</option>
                <option value="hr">HR Operations (People Ops &amp; Payroll)</option>
                <option value="admin">Admin (HR &amp; User Management)</option>
                <option value="ceo">CEO (Executive Command View)</option>
                <option value="super_admin">Super Admin (Full System Control)</option>
                <option value="guest">Guest (Restricted Partner)</option>
              </select>
            </div>

            <div>
              <label htmlFor="admin-assign-dept" className="atlas-label">
                Department
              </label>
              <select
                id="admin-assign-dept"
                className="atlas-select"
                value={assignDept}
                onChange={(e) => {
                  setAssignDept(e.target.value);
                  setAssignTeam('');
                }}
              >
                <option value="">Unassigned</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="admin-assign-team" className="atlas-label">
                Team
              </label>
              <select
                id="admin-assign-team"
                className="atlas-select"
                value={assignTeam}
                onChange={(e) => setAssignTeam(e.target.value)}
              >
                <option value="">Unassigned</option>
                {availableTeams.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="admin-assign-manager" className="atlas-label">
                Reporting Manager
              </label>
              <select
                id="admin-assign-manager"
                className="atlas-select"
                value={assignManager}
                onChange={(e) => setAssignManager(e.target.value)}
              >
                <option value="">None (Self-reporting)</option>
                {usersList.filter(u => u.id !== selectedUser.id && u.account_status === 'active').map((u) => (
                  <option key={u.id} value={u.id}>{u.name} ({u.role.replace('_', ' ')})</option>
                ))}
              </select>
            </div>

            <div style={{ paddingTop: 12, borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setModalMode(null)} disabled={submitting}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleConfirmApproval} disabled={submitting}>
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                <span>{modalMode === 'approve' ? 'Activate Account' : 'Save Changes'}</span>
              </button>
            </div>
          </div>
        )}
      </AtlasDialog>
      </div>
    </div>
  );
};
