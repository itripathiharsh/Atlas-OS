import React, { useState, useEffect } from 'react';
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
  RotateCcw
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usersService, UserManagementItem } from '../services/usersService';
import { auditService } from '../services/auditService';
import { DepartmentRow, TeamRow, UserRole, AccountStatus, AuditLogRow } from '../types/database';

interface AdminScreenProps {
  navigate: (path: string) => void;
}

export const AdminScreen: React.FC<AdminScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'users' | 'roles' | 'audit' | 'org'>('users');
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

  return (
    <div className="page-container">
      {/* Top Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 24, marginBottom: 4 }}>Administration & Governance</h1>
          <p style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)' }}>
            Live enterprise user management, role-based access control (RBAC), and SOC2 audit telemetry.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <span className="badge badge-navy">SOC2 Type II Protected</span>
        </div>
      </div>

      {/* Global Action Notifications */}
      {actionSuccess && (
        <div style={{
          padding: '10px 14px', borderRadius: 6, background: 'rgba(16, 185, 129, 0.1)',
          border: '1px solid rgba(16, 185, 129, 0.3)', color: 'var(--atlas-success-strong)', fontSize: 13,
          marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8
        }}>
          <CheckCircle2 size={16} />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Main Tabs */}
      <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid var(--atlas-grey)', paddingBottom: 12, marginBottom: 20 }}>
        <button
          onClick={() => setActiveTab('users')}
          className={`btn btn-sm ${activeTab === 'users' ? 'btn-primary' : 'btn-outline'}`}
          style={{ gap: 6 }}
        >
          <Users size={14} />
          <span>Users & Onboarding</span>
          {pendingCount > 0 && (
            <span style={{
              background: 'var(--status-danger)', color: 'var(--on-status-text)', fontSize: 10, fontWeight: 700,
              padding: '2px 6px', borderRadius: 10, marginLeft: 4
            }}>
              {pendingCount} Pending
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('roles')}
          className={`btn btn-sm ${activeTab === 'roles' ? 'btn-primary' : 'btn-outline'}`}
          style={{ gap: 6 }}
        >
          <ShieldCheck size={14} />
          <span>Roles & Permissions Matrix</span>
        </button>

        <button
          onClick={() => setActiveTab('audit')}
          className={`btn btn-sm ${activeTab === 'audit' ? 'btn-primary' : 'btn-outline'}`}
          style={{ gap: 6 }}
        >
          <FileText size={14} />
          <span>Audit Logs</span>
        </button>
      </div>

      {/* TAB 1: USERS & ONBOARDING */}
      {activeTab === 'users' && (
        <div>
          {/* Filters Bar */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 16, alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 240 }}>
              <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--atlas-text-muted)' }} />
              <input
                type="text"
                placeholder="Search by name or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: '100%', padding: '8px 12px 8px 32px', borderRadius: 6,
                  border: '1px solid var(--atlas-grey)', fontSize: 13, outline: 'none'
                }}
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e: any) => setStatusFilter(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending Approval ({pendingCount})</option>
              <option value="active">Active Only</option>
              <option value="rejected">Rejected</option>
              <option value="deactivated">Deactivated</option>
            </select>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
            >
              <option value="all">All Roles</option>
              <option value="super_admin">Super Admin</option>
              <option value="admin">Admin</option>
              <option value="manager">Manager</option>
              <option value="team_lead">Team Lead</option>
              <option value="employee">Employee</option>
              <option value="guest">Guest</option>
            </select>
          </div>

          {/* Users Table */}
          <div className="atlas-card" style={{ padding: 0, overflow: 'hidden' }}>
            {loading ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
                <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 10px' }} />
                <span>Loading users from database…</span>
              </div>
            ) : filteredUsers.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
                No user records match the selected filters.
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: 'var(--atlas-bg)', borderBottom: '1px solid var(--atlas-grey)', textAlign: 'left', color: 'var(--atlas-text-secondary)', fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    <th style={{ padding: '12px 16px' }}>User Details</th>
                    <th style={{ padding: '12px 16px' }}>Current Role</th>
                    <th style={{ padding: '12px 16px' }}>Department & Team</th>
                    <th style={{ padding: '12px 16px' }}>Account Status</th>
                    <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const isPending = u.account_status === 'pending';
                    const isDeactivated = u.account_status === 'deactivated';
                    const isRejected = u.account_status === 'rejected';
                    const isActive = u.account_status === 'active';

                    return (
                      <tr key={u.id} style={{ borderBottom: '1px solid var(--atlas-grey-light)' }}>
                        <td style={{ padding: '12px 16px' }}>
                          <div style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{u.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>{u.email}</div>
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          <span className={`badge ${u.role === 'super_admin' ? 'badge-yellow' : u.role === 'admin' ? 'badge-navy' : 'badge-outline'}`}>
                            {u.role.replace('_', ' ')}
                          </span>
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          <div style={{ color: 'var(--atlas-navy)', fontWeight: 500 }}>{u.department_name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--atlas-text-muted)' }}>{u.team_name}</div>
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          {isPending ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'rgba(252, 163, 17, 0.15)', color: 'var(--atlas-warning-strong)', padding: '3px 8px', borderRadius: 4, fontSize: 11.5, fontWeight: 700 }}>
                              <Clock size={12} /> Pending Approval
                            </span>
                          ) : isDeactivated ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'rgba(239, 68, 68, 0.1)', color: 'var(--atlas-danger-strong)', padding: '3px 8px', borderRadius: 4, fontSize: 11.5, fontWeight: 600 }}>
                              <XCircle size={12} /> Deactivated
                            </span>
                          ) : isRejected ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'rgba(147, 51, 234, 0.1)', color: '#7C3AED', padding: '3px 8px', borderRadius: 4, fontSize: 11.5, fontWeight: 600 }}>
                              <Ban size={12} /> Rejected
                            </span>
                          ) : isActive ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'rgba(16, 185, 129, 0.1)', color: 'var(--atlas-success-strong)', padding: '3px 8px', borderRadius: 4, fontSize: 11.5, fontWeight: 600 }}>
                              <CheckCircle2 size={12} /> Active
                            </span>
                          ) : (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'var(--atlas-grey-light)', color: 'var(--atlas-text-secondary)', padding: '3px 8px', borderRadius: 4, fontSize: 11.5, fontWeight: 500 }}>
                              <AlertCircle size={12} /> Unknown
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                            {/* PENDING → Approve & Assign + Reject */}
                            {isPending && (
                              <>
                                <button
                                  className="btn btn-primary btn-sm"
                                  onClick={() => openApproveModal(u)}
                                  disabled={mutatingId === u.id}
                                  style={{ gap: 4, padding: '5px 10px', fontSize: 12 }}
                                >
                                  <Check size={13} />
                                  <span>Approve & Assign</span>
                                </button>
                                <button
                                  className="btn btn-outline btn-sm"
                                  onClick={() => handleReject(u)}
                                  disabled={mutatingId === u.id}
                                  style={{ gap: 4, padding: '5px 8px', fontSize: 12, color: 'var(--atlas-danger-strong)', borderColor: 'rgba(239,68,68,0.3)' }}
                                >
                                  {mutatingId === u.id ? <Loader2 size={12} className="animate-spin" /> : <Ban size={12} />}
                                  <span>Reject</span>
                                </button>
                              </>
                            )}

                            {/* REJECTED → Reconsider only */}
                            {isRejected && (
                              <button
                                className="btn btn-outline btn-sm"
                                onClick={() => handleReconsider(u)}
                                disabled={mutatingId === u.id}
                                style={{ gap: 4, padding: '5px 10px', fontSize: 12, color: '#7C3AED', borderColor: 'rgba(147,51,234,0.3)' }}
                              >
                                {mutatingId === u.id ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />}
                                <span>Reconsider</span>
                              </button>
                            )}

                            {/* ACTIVE or DEACTIVATED → Configure Role + Deactivate/Reactivate */}
                            {!isPending && !isRejected && (
                              <>
                                <button
                                  className="btn btn-outline btn-sm"
                                  onClick={() => openEditModal(u)}
                                  style={{ padding: '5px 8px', fontSize: 12 }}
                                >
                                  Configure Role
                                </button>
                                {isDeactivated ? (
                                  <button
                                    className="btn btn-sm"
                                    onClick={() => handleReactivate(u)}
                                    disabled={mutatingId === u.id}
                                    style={{ padding: '5px 8px', fontSize: 12, background: 'var(--status-active)', color: 'var(--on-status-text)' }}
                                  >
                                    {mutatingId === u.id ? <Loader2 size={12} className="animate-spin" /> : null}
                                    Reactivate
                                  </button>
                                ) : (
                                  isActive && (
                                    <button
                                      className="btn btn-outline btn-sm"
                                      onClick={() => handleDeactivate(u)}
                                      disabled={mutatingId === u.id}
                                      style={{ padding: '5px 8px', fontSize: 12, color: 'var(--atlas-danger-strong)' }}
                                    >
                                      Deactivate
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
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ROLES & PERMISSIONS MATRIX */}
      {activeTab === 'roles' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
          <div className="atlas-card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 15, marginBottom: 14 }}>Projects & Tasks Governance</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>Create & Archive Projects</span>
                <span className="badge badge-navy">Team Lead, Manager, Admin</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>Assign Work & Checklists</span>
                <span className="badge badge-navy">All Active Members</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>Delete Tasks / Milestones</span>
                <span className="badge badge-yellow">Team Lead & Admin</span>
              </div>
            </div>
          </div>

          <div className="atlas-card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 15, marginBottom: 14 }}>Knowledge & Decisions (DEC-XX)</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>Formalize Architecture Decisions</span>
                <span className="badge badge-navy">Team Lead & Above</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>Publish Knowledge SOPs</span>
                <span className="badge badge-navy">All Active Members</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>Manage Knowledge Categories</span>
                <span className="badge badge-yellow">Admin Only</span>
              </div>
            </div>
          </div>

          <div className="atlas-card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 15, marginBottom: 14 }}>Partnerships CRM & Executive Telemetry</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>View & Edit Strategic CRM</span>
                <span className="badge badge-navy">Manager & Admin</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>Access Organisation Insights</span>
                <span className="badge badge-navy">Manager & Admin</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>View SOC2 Security Audit Logs</span>
                <span className="badge badge-yellow">Admin & Super Admin</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AUDIT LOGS */}
      {activeTab === 'audit' && (
        <div className="atlas-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--atlas-grey)', background: 'var(--atlas-bg)' }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)' }}>
              Live Security & Administrative Events
            </h3>
          </div>
          {auditLogs.length === 0 ? (
            <div style={{ padding: 30, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
              No audit events logged yet.
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--atlas-grey)', textAlign: 'left', color: 'var(--atlas-text-secondary)', fontSize: 11, textTransform: 'uppercase' }}>
                  <th style={{ padding: '10px 16px' }}>Action</th>
                  <th style={{ padding: '10px 16px' }}>Target Entity</th>
                  <th style={{ padding: '10px 16px' }}>Details</th>
                  <th style={{ padding: '10px 16px', textAlign: 'right' }}>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log.id} style={{ borderBottom: '1px solid var(--atlas-grey-light)' }}>
                    <td style={{ padding: '10px 16px', fontWeight: 600, color: 'var(--atlas-navy)' }}>
                      {log.action}
                    </td>
                    <td style={{ padding: '10px 16px', color: 'var(--atlas-text-secondary)' }}>
                      {log.entity_type} ({log.entity_id})
                    </td>
                    <td style={{ padding: '10px 16px', color: 'var(--atlas-text-body-muted)', fontFamily: 'monospace', fontSize: 11 }}>
                      {log.details ? JSON.stringify(log.details) : '—'}
                    </td>
                    <td style={{ padding: '10px 16px', textAlign: 'right', color: 'var(--atlas-text-muted)' }}>
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* APPROVAL & ROLE ASSIGNMENT MODAL */}
      {modalMode && selectedUser && (
        <div className="glass-overlay" onClick={() => setModalMode(null)}>
          <div className="glass-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div style={{ padding: '18px 24px', borderBottom: '1px solid var(--atlas-grey)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ fontSize: 17, color: 'var(--atlas-navy)', fontWeight: 700 }}>
                  {modalMode === 'approve' ? 'Approve & Assign New User' : 'Configure User Role & Department'}
                </h3>
                <span style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)' }}>{selectedUser.name} ({selectedUser.email})</span>
              </div>
              <button onClick={() => setModalMode(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--atlas-text-muted)' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              {actionError && (
                <div style={{ padding: '10px 12px', background: 'rgba(239, 68, 68, 0.1)', color: 'var(--atlas-danger-strong)', borderRadius: 6, fontSize: 12.5 }}>
                  {actionError}
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Assign Role
                </label>
                <select
                  value={assignRole}
                  onChange={(e: any) => setAssignRole(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
                >
                  <option value="employee">Employee (Standard Workspace Access)</option>
                  <option value="team_lead">Team Lead (Team tasks & DEC decisions)</option>
                  <option value="manager">Manager (Department insights & CRM)</option>
                  <option value="admin">Admin (HR & User Management)</option>
                  <option value="super_admin">Super Admin (Full System Control)</option>
                  <option value="guest">Guest (Restricted Partner)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Department
                </label>
                <select
                  value={assignDept}
                  onChange={(e) => {
                    setAssignDept(e.target.value);
                    setAssignTeam('');
                  }}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
                >
                  <option value="">Unassigned</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Team
                </label>
                <select
                  value={assignTeam}
                  onChange={(e) => setAssignTeam(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
                >
                  <option value="">Unassigned</option>
                  {availableTeams.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Reporting Manager
                </label>
                <select
                  value={assignManager}
                  onChange={(e) => setAssignManager(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
                >
                  <option value="">None (Self-reporting)</option>
                  {usersList.filter(u => u.id !== selectedUser.id && u.account_status === 'active').map((u) => (
                    <option key={u.id} value={u.id}>{u.name} ({u.role.replace('_', ' ')})</option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ padding: '14px 24px', background: 'var(--atlas-bg)', borderTop: '1px solid var(--atlas-grey)', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button className="btn btn-outline btn-sm" onClick={() => setModalMode(null)} disabled={submitting}>
                Cancel
              </button>
              <button className="btn btn-primary btn-sm" onClick={handleConfirmApproval} disabled={submitting} style={{ gap: 6 }}>
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                <span>{modalMode === 'approve' ? 'Activate Account' : 'Save Changes'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
