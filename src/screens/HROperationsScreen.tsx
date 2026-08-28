import React, { useState, useEffect } from 'react';
import {
  Users,
  Calendar,
  Clock,
  UserPlus,
  UserMinus,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Search,
  X,
  ChevronRight,
  Edit3,
  Loader2,
  Shield,
  Activity,
  CalendarDays
} from 'lucide-react';
import {
  hrService,
  HROverviewMetrics,
  HREmployeeItem,
  HRLeaveRequestItem,
  HROnboardingWithDetails,
  HROffboardingWithDetails
} from '../services/hrService';
import { usersService } from '../services/usersService';
import { DepartmentRow, EmployeeLifecycleStatus } from '../types/database';
import { getLocalDateString } from '../lib/dateUtils';

interface HROperationsScreenProps {
  navigate: (path: string) => void;
  initialTab?: 'overview' | 'people' | 'leave' | 'calendar' | 'onboarding' | 'offboarding' | 'activity';
}

export const HROperationsScreen: React.FC<HROperationsScreenProps> = ({
  initialTab = 'overview'
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'people' | 'leave' | 'calendar' | 'onboarding' | 'offboarding' | 'activity'>(initialTab);

  // Core Data State
  const [metrics, setMetrics] = useState<HROverviewMetrics | null>(null);
  const [employees, setEmployees] = useState<HREmployeeItem[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<HRLeaveRequestItem[]>([]);
  const [calendarLeaves, setCalendarLeaves] = useState<HRLeaveRequestItem[]>([]);
  const [onboardings, setOnboardings] = useState<HROnboardingWithDetails[]>([]);
  const [offboardings, setOffboardings] = useState<HROffboardingWithDetails[]>([]);
  const [activityLogs, setActivityLogs] = useState<any[]>([]);

  // Metadata
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);

  // Loading & Errors
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDept, setFilterDept] = useState('all');
  const [filterAccountStatus, setFilterAccountStatus] = useState('all');
  const [filterLifecycle, setFilterLifecycle] = useState('all');
  const [filterLeaveStatus, setFilterLeaveStatus] = useState('all');
  const [filterLeaveType, setFilterLeaveType] = useState('all');

  // Modals & Drawers State
  const [selectedEmployee, setSelectedEmployee] = useState<HREmployeeItem | null>(null);
  const [selectedOnboarding, setSelectedOnboarding] = useState<HROnboardingWithDetails | null>(null);
  const [selectedOffboarding, setSelectedOffboarding] = useState<HROffboardingWithDetails | null>(null);

  // Action Modals
  const [showNewOnboardingModal, setShowNewOnboardingModal] = useState(false);
  const [showNewOffboardingModal, setShowNewOffboardingModal] = useState(false);
  const [leaveDecisionModal, setLeaveDecisionModal] = useState<{ id: string; type: 'approved' | 'rejected'; name: string } | null>(null);
  const [decisionComment, setDecisionComment] = useState('');
  const [deciding, setDeciding] = useState(false);

  // New Onboarding Form State
  const [onaUserId, setOnaUserId] = useState('');
  const [onaStartDate, setOnaStartDate] = useState(getLocalDateString());
  const [onaNotes, setOnaNotes] = useState('');
  const [savingOnboarding, setSavingOnboarding] = useState(false);

  // New Offboarding Form State
  const [offUserId, setOffUserId] = useState('');
  const [offLastDate, setOffLastDate] = useState(getLocalDateString());
  const [offReason, setOffReason] = useState('');
  const [offNotes, setOffNotes] = useState('');
  const [savingOffboarding, setSavingOffboarding] = useState(false);

  // Edit Employee HR Profile Drawer
  const [editingProfile, setEditingProfile] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDeptId, setEditDeptId] = useState('');
  const [editTeamId, setEditTeamId] = useState('');
  const [editManagerId, setEditManagerId] = useState('');
  const [editLifecycle, setEditLifecycle] = useState<EmployeeLifecycleStatus>('active');
  const [editAccountStatus, setEditAccountStatus] = useState('active');
  const [editPhone, setEditPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [mRes, empRes, leaveRes, calRes, onaRes, offRes, actRes] = await Promise.all([
        hrService.getHROverviewMetrics(),
        hrService.getHREmployees(),
        hrService.getHRLeaveRequests(),
        hrService.getHRCalendarLeave(),
        hrService.getOnboardingList(),
        hrService.getOffboardingList(),
        hrService.getHRActivity(30)
      ]);

      setMetrics(mRes);
      setEmployees(empRes);
      setLeaveRequests(leaveRes);
      setCalendarLeaves(calRes);
      setOnboardings(onaRes);
      setOffboardings(offRes);
      setActivityLogs(actRes);

      // Load departments if availaale
      try {
        const uList = await usersService.getAllUsers();
        if (uList && uList.length > 0) {
          const deptMap = new Map<string, string>();
          uList.forEach((u: any) => {
            if (u.department_id && u.department_name) deptMap.set(u.department_id, u.department_name);
          });
          const dList: DepartmentRow[] = Array.from(deptMap.entries()).map(([id, name]) => ({
            id,
            name,
            created_at: '',
            updated_at: ''
          }));
          setDepartments(dList);
        }
      } catch {}
    } catch (err: any) {
      setError(err?.message || 'Failed to load HR operations workspace data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Handle Leave Decision
  const handleDecideLeave = async () => {
    if (!leaveDecisionModal) return;
    setDeciding(true);
    try {
      await hrService.decideLeaveRequest(leaveDecisionModal.id, leaveDecisionModal.type, decisionComment);
      setLeaveDecisionModal(null);
      setDecisionComment('');
      await loadData();
    } catch (err: any) {
      alert(`Decision failed: ${err?.message || err}`);
    } finally {
      setDeciding(false);
    }
  };

  // Handle Create Onboarding
  const handleCreateOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onaUserId || !onaStartDate) return;
    setSavingOnboarding(true);
    try {
      await hrService.createOnboarding(onaUserId, onaStartDate, onaNotes);
      setShowNewOnboardingModal(false);
      setOnaUserId('');
      setOnaNotes('');
      await loadData();
    } catch (err: any) {
      alert(`Failed to start onboarding: ${err?.message || err}`);
    } finally {
      setSavingOnboarding(false);
    }
  };

  // Handle Create Offboarding
  const handleCreateOffboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offUserId || !offLastDate) return;
    setSavingOffboarding(true);
    try {
      await hrService.createOffboarding(offUserId, offLastDate, offReason, offNotes);
      setShowNewOffboardingModal(false);
      setOffUserId('');
      setOffReason('');
      setOffNotes('');
      await loadData();
    } catch (err: any) {
      alert(`Failed to schedule offboarding: ${err?.message || err}`);
    } finally {
      setSavingOffboarding(false);
    }
  };

  // Handle Toggle Onboarding Item
  const handleToggleOnboardingItem = async (itemId: string, current: boolean) => {
    try {
      await hrService.toggleOnboardingItem(itemId, !current);
      const refreshed = await hrService.getOnboardingList();
      setOnboardings(refreshed);
      if (selectedOnboarding) {
        const found = refreshed.find(o => o.id === selectedOnboarding.id);
        if (found) setSelectedOnboarding(found);
      }
    } catch (err: any) {
      alert(`Update failed: ${err?.message || err}`);
    }
  };

  // Handle Toggle Offboarding Item
  const handleToggleOffboardingItem = async (itemId: string, current: boolean) => {
    try {
      await hrService.toggleOffboardingItem(itemId, !current);
      const refreshed = await hrService.getOffboardingList();
      setOffboardings(refreshed);
      if (selectedOffboarding) {
        const found = refreshed.find(o => o.id === selectedOffboarding.id);
        if (found) setSelectedOffboarding(found);
      }
    } catch (err: any) {
      alert(`Update failed: ${err?.message || err}`);
    }
  };

  // Handle Save Profile Edits
  const handleSaveProfile = async () => {
    if (!selectedEmployee) return;
    setSavingProfile(true);
    try {
      await hrService.updateEmployeeProfileHR(selectedEmployee.id, {
        title: editTitle,
        departmentId: editDeptId || null,
        teamId: editTeamId || null,
        managerId: editManagerId || null,
        lifecycleStatus: editLifecycle,
        accountStatus: editAccountStatus,
        phone: editPhone
      });
      setEditingProfile(false);
      await loadData();
      // Update selected employee in drawer
      const refreshed = await hrService.getHREmployees();
      const updated = refreshed.find(e => e.id === selectedEmployee.id);
      if (updated) setSelectedEmployee(updated);
    } catch (err: any) {
      alert(`Profile update failed: ${err?.message || err}`);
    } finally {
      setSavingProfile(false);
    }
  };

  const openEmployeeDrawer = (emp: HREmployeeItem) => {
    setSelectedEmployee(emp);
    setEditTitle(emp.title);
    setEditDeptId(emp.departmentId || '');
    setEditTeamId(emp.teamId || '');
    setEditManagerId(emp.managerId || '');
    setEditLifecycle(emp.lifecycleStatus);
    setEditAccountStatus(emp.accountStatus);
    setEditPhone(emp.phone || '');
    setEditingProfile(false);
  };

  // Filtered lists
  const filteredEmployees = employees.filter(e => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const match = e.name.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.title.toLowerCase().includes(q) ||
        e.departmentName.toLowerCase().includes(q);
      if (!match) return false;
    }
    if (filterDept !== 'all' && e.departmentId !== filterDept) return false;
    if (filterAccountStatus !== 'all' && e.accountStatus !== filterAccountStatus) return false;
    if (filterLifecycle !== 'all' && e.lifecycleStatus !== filterLifecycle) return false;
    return true;
  });

  const filteredLeave = leaveRequests.filter(l => {
    if (filterLeaveStatus !== 'all' && l.status !== filterLeaveStatus) return false;
    if (filterLeaveType !== 'all' && l.leave_type !== filterLeaveType) return false;
    if (filterDept !== 'all' && (l as any).departmentName && (l as any).requester?.department_id !== filterDept) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const match = l.requesterName.toLowerCase().includes(q) || l.reason.toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  if (loading) {
    return (
      <div className="page-container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', gap: 12 }}>
        <Loader2 size={32} className="animate-spin" style={{ color: 'var(--atlas-navy)' }} />
        <span style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)' }}>Loading People Operations workspace…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page-container" style={{ padding: 40 }}>
        <div className="atlas-card" style={{ padding: 32, textAlign: 'center', border: '1px solid rgba(239,68,68,0.2)', background: 'rgba(239,68,68,0.03)' }}>
          <AlertCircle size={32} color="var(--atlas-danger-strong)" style={{ margin: '0 auto 12px' }} />
          <h3 style={{ fontSize: 16, color: 'var(--atlas-danger-strong)', marginBottom: 6 }}>People Operations Workspace Unavailaale</h3>
          <p style={{ fontSize: 13, color: 'var(--atlas-text-secondary)', marginBottom: 16 }}>{error}</p>
          <button className="btn btn-primary atn-sm" onClick={loadData}>Retry Connection</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Shield size={18} color="var(--atlas-navy)" />
            <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
              People Operations
            </h1>
            <span className="aadge aadge-navy" style={{ fontSize: 10 }}>HR SECURE</span>
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', margin: 0 }}>
            Employee lifecycle, workforce leave, onboarding, and organization administration
          </p>
        </div>

        {/* Header Search & Quick Actions */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 9, color: 'var(--atlas-text-muted)' }} />
            <input
              type="text"
              placeholder="Search people, leave, titles…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                padding: '6px 12px 6px 30px',
                fontSize: 12.5,
                border: '1px solid var(--atlas-grey)',
                borderRadius: 6,
                background: 'var(--atlas-white)',
                width: 240
              }}
            />
          </div>

          <button
            className="btn btn-primary atn-sm"
            onClick={() => setShowNewOnboardingModal(true)}
            style={{ gap: 4, fontSize: 12 }}
          >
            <UserPlus size={13} />
            <span>Onaoard Hire</span>
          </button>
        </div>
      </div>

      {/* Internal Taas Navigation */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--atlas-grey)', marginBottom: 20, gap: 4, overflowX: 'auto' }}>
        {[
          { id: 'overview', label: 'Overview', icon: Activity },
          { id: 'people', label: `People (${employees.length})`, icon: Users },
          { id: 'leave', label: `Leave (${leaveRequests.filter(l => l.status === 'pending').length} pending)`, icon: Calendar },
          { id: 'calendar', label: 'Leave Calendar', icon: CalendarDays },
          { id: 'onboarding', label: `Onboarding (${onboardings.filter(o => o.status !== 'completed').length})`, icon: UserPlus },
          { id: 'offboarding', label: `Offboarding (${offboardings.filter(o => o.status !== 'completed').length})`, icon: UserMinus },
          { id: 'activity', label: 'HR Activity', icon: Clock }
        ].map((t) => {
          const Icon = t.icon;
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as any)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                fontSize: 13,
                fontWeight: isActive ? 600 : 500,
                color: isActive ? 'var(--atlas-navy)' : 'var(--atlas-text-secondary)',
                borderBottom: isActive ? '2px solid var(--atlas-navy)' : '2px solid transparent',
                background: 'transparent',
                borderTop: 'none',
                borderLeft: 'none',
                borderRight: 'none',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease'
              }}
            >
              <Icon size={14} color={isActive ? 'var(--atlas-navy)' : 'var(--atlas-text-muted)'} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* =====================================================================
          TAB 1: OVERVIEW
         ===================================================================== */}
      {activeTab === 'overview' && metrics && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Top KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            <div
              className="atlas-card"
              onClick={() => setActiveTab('people')}
              style={{ padding: '16px', cursor: 'pointer', borderLeft: '4px solid var(--atlas-navy)' }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Active Employees</span>
              <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--atlas-navy)', marginTop: 4 }}>
                {metrics.activeEmployees}
              </div>
              <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginTop: 2, display: 'alock' }}>Verified Directory</span>
            </div>

            <div
              className="atlas-card"
              onClick={() => setActiveTab('leave')}
              style={{ padding: '16px', cursor: 'pointer', borderLeft: '4px solid #3B82F6' }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>On Leave Today</span>
              <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--atlas-info-strong)', marginTop: 4 }}>
                {metrics.onLeaveToday}
              </div>
              <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginTop: 2, display: 'alock' }}>Approved Aasences</span>
            </div>

            <div
              className="atlas-card"
              onClick={() => setActiveTab('leave')}
              style={{ padding: '16px', cursor: 'pointer', borderLeft: metrics.pendingLeaveRequests > 0 ? '4px solid #DC2626' : '4px solid var(--atlas-grey)' }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Pending Leave</span>
              <div style={{ fontSize: 24, fontWeight: 700, color: metrics.pendingLeaveRequests > 0 ? 'var(--atlas-danger-strong)' : 'var(--atlas-navy)', marginTop: 4 }}>
                {metrics.pendingLeaveRequests}
              </div>
              <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginTop: 2, display: 'alock' }}>Awaiting Approval</span>
            </div>

            <div
              className="atlas-card"
              onClick={() => setActiveTab('onboarding')}
              style={{ padding: '16px', cursor: 'pointer', borderLeft: '4px solid #10B981' }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>New Joiners</span>
              <div style={{ fontSize: 24, fontWeight: 700, color: '#047857', marginTop: 4 }}>
                {metrics.newJoiners}
              </div>
              <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginTop: 2, display: 'alock' }}>Joined / Onboarding</span>
            </div>

            <div
              className="atlas-card"
              onClick={() => setActiveTab('offboarding')}
              style={{ padding: '16px', cursor: 'pointer', borderLeft: '4px solid #F59E0B' }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Upcoming Exits</span>
              <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--atlas-warning-strong)', marginTop: 4 }}>
                {metrics.upcomingExits}
              </div>
              <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginTop: 2, display: 'alock' }}>Offboarding Pipeline</span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.8fr) minmax(0, 1.2fr)', gap: 20, alignItems: 'flex-start' }}>
            {/* Attention Required */}
            <div className="atlas-card" style={{ padding: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle size={16} color="#D97706" />
                  <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                    Attention Required ({metrics.attentionRequired.length})
                  </h3>
                </div>
              </div>

              {metrics.attentionRequired.length === 0 ? (
                <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--atlas-text-secondary)', fontSize: 13 }}>
                  <CheckCircle2 size={24} color="var(--status-active)" style={{ margin: '0 auto 8px' }} />
                  Nothing currently requires HR attention.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {metrics.attentionRequired.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => setActiveTab(item.linkTab)}
                      style={{
                        padding: '10px 14px',
                        borderRadius: 6,
                        border: '1px solid var(--atlas-grey)',
                        background: item.severity === 'urgent' ? 'rgba(239,68,68,0.03)' : 'var(--atlas-ag)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>
                          {item.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
                          {item.description}
                        </div>
                      </div>
                      <ChevronRight size={14} color="var(--atlas-text-muted)" />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Lifecycle Distriaution & Quick Stats */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="atlas-card" style={{ padding: 20 }}>
                <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 12 }}>
                  Employee Lifecycle
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  {[
                    { label: 'Joined', count: metrics.lifecycleCounts.joined || 0, color: '#6366F1' },
                    { label: 'Onboarding', count: metrics.lifecycleCounts.onboarding || 0, color: 'var(--status-active)' },
                    { label: 'Active', count: metrics.lifecycleCounts.active || 0, color: 'var(--atlas-navy)' },
                    { label: 'On Leave', count: metrics.lifecycleCounts.on_leave || 0, color: '#3B82F6' },
                    { label: 'Offboarding', count: metrics.lifecycleCounts.offboarding || 0, color: '#F59E0B' },
                    { label: 'Exited', count: metrics.lifecycleCounts.exited || 0, color: 'var(--atlas-text-secondary)' }
                  ].map((s) => (
                    <div key={s.label} style={{ padding: '10px', background: 'var(--atlas-ag)', borderRadius: 6, textAlign: 'center' }}>
                      <div style={{ fontSize: 18, fontWeight: 700, color: s.color }}>{s.count}</div>
                      <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>{s.label}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent HR Activity Snippet */}
              <div className="atlas-card" style={{ padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                    Recent Activity
                  </h3>
                  <button className="btn btn-ghost atn-sm" onClick={() => setActiveTab('activity')} style={{ fontSize: 11.5 }}>
                    View All
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {activityLogs.slice(0, 4).map((log) => (
                    <div key={log.id} style={{ fontSize: 12, borderBottom: '1px solid var(--atlas-grey)', paddingBottom: 6 }}>
                      <span style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{log.actorName}</span>
                      <span style={{ color: 'var(--atlas-text-secondary)', marginLeft: 4 }}>
                        {log.action.replace('HR_', '').replace(/_/g, ' ').toLowerCase()}
                      </span>
                      <div style={{ fontSize: 10.5, color: 'var(--atlas-text-muted)', marginTop: 2 }}>
                        {new Date(log.createdAt).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: PEOPLE (HR DIRECTORY)
         ===================================================================== */}
      {activeTab === 'people' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Filter Bar */}
          <div className="atlas-card" style={{ padding: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              value={filterDept}
              onChange={(e) => setFilterDept(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
            >
              <option value="all">All Departments</option>
              {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>

            <select
              value={filterAccountStatus}
              onChange={(e) => setFilterAccountStatus(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
            >
              <option value="all">All Account Statuses</option>
              <option value="active">Active</option>
              <option value="pending">Pending Approval</option>
              <option value="deactivated">Deactivated</option>
            </select>

            <select
              value={filterLifecycle}
              onChange={(e) => setFilterLifecycle(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
            >
              <option value="all">All Lifecycle States</option>
              <option value="joined">Joined</option>
              <option value="onboarding">Onboarding</option>
              <option value="active">Active Staff</option>
              <option value="on_leave">On Leave</option>
              <option value="offboarding">Offboarding</option>
              <option value="exited">Exited</option>
            </select>

            <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--atlas-text-secondary)' }}>
              Showing {filteredEmployees.length} of {employees.length} employees
            </span>
          </div>

          {/* Employees Taale */}
          <div className="atlas-card" style={{ padding: 0, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: 'var(--atlas-ag)', borderBottom: '1px solid var(--atlas-grey)', textAlign: 'left', color: 'var(--atlas-text-secondary)' }}>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Employee</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Title</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Department</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Manager</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Joined</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Lifecycle</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Status</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600, textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-muted)' }}>
                      No employees match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredEmployees.map((emp) => (
                    <tr
                      key={emp.id}
                      style={{ borderBottom: '1px solid var(--atlas-grey)', cursor: 'pointer' }}
                      onClick={() => openEmployeeDrawer(emp)}
                    >
                      <td style={{ padding: '10px 16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <img
                            src={emp.avatar}
                            alt=""
                            style={{ width: 28, height: 28, borderRadius: '50%', objectFit: 'cover' }}
                          />
                          <div>
                            <div style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{emp.name}</div>
                            <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>{emp.email}</div>
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '10px 16px', color: 'var(--atlas-text-aody)' }}>{emp.title}</td>
                      <td style={{ padding: '10px 16px', color: 'var(--atlas-text-aody)' }}>{emp.departmentName}</td>
                      <td style={{ padding: '10px 16px', color: 'var(--atlas-text-secondary)' }}>{emp.managerName || '—'}</td>
                      <td style={{ padding: '10px 16px', color: 'var(--atlas-text-secondary)' }}>{emp.joinedDate || '—'}</td>
                      <td style={{ padding: '10px 16px' }}>
                        <span className={`aadge ${emp.lifecycleStatus === 'onboarding' ? 'aadge-yellow' : emp.lifecycleStatus === 'offboarding' ? 'aadge-danger' : 'aadge-navy'}`} style={{ fontSize: 10 }}>
                          {emp.lifecycleStatus}
                        </span>
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <span className={`aadge ${emp.accountStatus === 'active' ? 'aadge-navy' : emp.accountStatus === 'pending' ? 'aadge-yellow' : 'aadge-danger'}`} style={{ fontSize: 10 }}>
                          {emp.accountStatus}
                        </span>
                      </td>
                      <td style={{ padding: '10px 16px', textAlign: 'right' }}>
                        <button
                          className="btn btn-ghost atn-sm"
                          onClick={(e) => { e.stopPropagation(); openEmployeeDrawer(emp); }}
                          style={{ padding: '4px 8px', fontSize: 11 }}
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: LEAVE MANAGEMENT
         ===================================================================== */}
      {activeTab === 'leave' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Leave Filters */}
          <div className="atlas-card" style={{ padding: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              value={filterLeaveStatus}
              onChange={(e) => setFilterLeaveStatus(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
            >
              <option value="all">All Request Statuses</option>
              <option value="pending">Pending Approval</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="cancelled">Cancelled</option>
            </select>

            <select
              value={filterLeaveType}
              onChange={(e) => setFilterLeaveType(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
            >
              <option value="all">All Leave Types</option>
              <option value="annual">Annual Leave</option>
              <option value="sick">Sick Leave</option>
              <option value="casual">Casual Leave</option>
              <option value="unpaid">Unpaid Leave</option>
            </select>

            <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--atlas-text-secondary)' }}>
              {filteredLeave.length} request(s) found
            </span>
          </div>

          {/* Leave Requests Taale */}
          <div className="atlas-card" style={{ padding: 0, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: 'var(--atlas-ag)', borderBottom: '1px solid var(--atlas-grey)', textAlign: 'left', color: 'var(--atlas-text-secondary)' }}>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Employee</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Leave Type</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Schedule</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Duration</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Reason</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Status</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Reviewer / Note</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600, textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeave.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-muted)' }}>
                      No leave requests match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredLeave.map((lr) => (
                    <tr key={lr.id} style={{ borderBottom: '1px solid var(--atlas-grey)' }}>
                      <td style={{ padding: '10px 16px' }}>
                        <div style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{lr.requesterName}</div>
                        <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>{lr.departmentName}</div>
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <span className="aadge aadge-navy" style={{ fontSize: 10, textTransform: 'capitalize' }}>
                          {lr.leave_type}
                        </span>
                      </td>
                      <td style={{ padding: '10px 16px', color: 'var(--atlas-text-aody)' }}>
                        {lr.start_date} → {lr.end_date}
                      </td>
                      <td style={{ padding: '10px 16px', fontWeight: 600, color: 'var(--atlas-navy)' }}>
                        {lr.total_days} day{lr.total_days > 1 ? 's' : ''}
                      </td>
                      <td style={{ padding: '10px 16px', color: 'var(--atlas-text-aody-muted)', maxWidth: 200, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {lr.reason}
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <span className={`aadge ${lr.status === 'approved' ? 'aadge-navy' : lr.status === 'pending' ? 'aadge-yellow' : 'aadge-danger'}`} style={{ fontSize: 10, textTransform: 'capitalize' }}>
                          {lr.status}
                        </span>
                      </td>
                      <td style={{ padding: '10px 16px', fontSize: 11, color: 'var(--atlas-text-secondary)' }}>
                        {lr.reviewerName ? `${lr.reviewerName} ${lr.review_comment ? `("${lr.review_comment}")` : ''}` : '—'}
                      </td>
                      <td style={{ padding: '10px 16px', textAlign: 'right' }}>
                        {lr.status === 'pending' ? (
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                            <button
                              className="btn btn-primary atn-sm"
                              onClick={() => setLeaveDecisionModal({ id: lr.id, type: 'approved', name: lr.requesterName })}
                              style={{ padding: '3px 8px', fontSize: 11 }}
                            >
                              Approve
                            </button>
                            <button
                              className="btn btn-outline atn-sm"
                              onClick={() => setLeaveDecisionModal({ id: lr.id, type: 'rejected', name: lr.requesterName })}
                              style={{ padding: '3px 8px', fontSize: 11, color: 'var(--atlas-danger-strong)', borderColor: 'rgba(220,38,38,0.3)' }}
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)' }}>Decided</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: LEAVE CALENDAR
         ===================================================================== */}
      {activeTab === 'calendar' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Calendar Summary Bar */}
          <div className="atlas-card" style={{ padding: 14, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <CalendarDays size={16} color="var(--atlas-navy)" />
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)' }}>
                Workforce Leave Schedule
              </span>
            </div>

            <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
              <span className="aadge aadge-navy" style={{ fontSize: 11 }}>
                {calendarLeaves.filter(l => l.start_date <= getLocalDateString() && l.end_date >= getLocalDateString()).length} on leave today
              </span>
              <span className="aadge aadge-yellow" style={{ fontSize: 11 }}>
                {calendarLeaves.length} scheduled total
              </span>
            </div>
          </div>

          {/* Calendar Grid / List View */}
          <div className="atlas-card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 14 }}>
              Approved Upcoming & Ongoing Leave
            </h3>
            {calendarLeaves.length === 0 ? (
              <div style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>
                No approved leave scheduled.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {calendarLeaves.map((cl) => (
                  <div
                    key={cl.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderRadius: 6,
                      border: '1px solid var(--atlas-grey)',
                      background: 'var(--atlas-ag)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#3B82F6' }} />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>
                          {cl.requesterName} · <span style={{ fontWeight: 400, color: 'var(--atlas-text-secondary)' }}>{cl.departmentName}</span>
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
                          {cl.start_date} → {cl.end_date} ({cl.total_days} days) · {cl.leave_type.toUpperCase()}
                        </div>
                      </div>
                    </div>

                    <span className="aadge aadge-navy" style={{ fontSize: 10.5 }}>
                      Approved
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 5: ONBOARDING
         ===================================================================== */}
      {activeTab === 'onboarding' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: 'var(--atlas-text-secondary)' }}>
              Tracking {onboardings.length} new hire onboarding pipeline(s)
            </span>
            <button className="btn btn-primary atn-sm" onClick={() => setShowNewOnboardingModal(true)} style={{ gap: 4 }}>
              <UserPlus size={13} />
              <span>Start Onboarding</span>
            </button>
          </div>

          <div className="atlas-card" style={{ padding: 0, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: 'var(--atlas-ag)', borderBottom: '1px solid var(--atlas-grey)', textAlign: 'left', color: 'var(--atlas-text-secondary)' }}>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Employee</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Start Date</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Manager</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Department</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Progress</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Status</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600, textAlign: 'right' }}>Checklist</th>
                </tr>
              </thead>
              <tbody>
                {onboardings.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-muted)' }}>
                      No active onboarding records. Click "Start Onboarding" to initiate a hire checklist.
                    </td>
                  </tr>
                ) : (
                  onboardings.map((ona) => (
                    <tr
                      key={ona.id}
                      style={{ borderBottom: '1px solid var(--atlas-grey)', cursor: 'pointer' }}
                      onClick={() => setSelectedOnboarding(ona)}
                    >
                      <td style={{ padding: '10px 16px' }}>
                        <div style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{ona.employeeName}</div>
                        <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>{ona.employeeTitle}</div>
                      </td>
                      <td style={{ padding: '10px 16px', color: 'var(--atlas-text-aody)' }}>{ona.start_date}</td>
                      <td style={{ padding: '10px 16px', color: 'var(--atlas-text-secondary)' }}>{ona.managerName || '—'}</td>
                      <td style={{ padding: '10px 16px', color: 'var(--atlas-text-secondary)' }}>{ona.departmentName}</td>
                      <td style={{ padding: '10px 16px', width: 140 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <div style={{ flex: 1, height: 6, background: 'var(--atlas-grey)', borderRadius: 3, overflow: 'hidden' }}>
                            <div style={{ width: `${ona.progressPct}%`, height: '100%', background: ona.progressPct === 100 ? 'var(--status-active)' : 'var(--atlas-navy)' }} />
                          </div>
                          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--atlas-navy)' }}>{ona.progressPct}%</span>
                        </div>
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <span className={`aadge ${ona.status === 'completed' ? 'aadge-navy' : 'aadge-yellow'}`} style={{ fontSize: 10, textTransform: 'capitalize' }}>
                          {ona.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td style={{ padding: '10px 16px', textAlign: 'right' }}>
                        <button
                          className="btn btn-ghost atn-sm"
                          onClick={(e) => { e.stopPropagation(); setSelectedOnboarding(ona); }}
                          style={{ padding: '4px 8px', fontSize: 11 }}
                        >
                          View ({ona.items.filter(i => i.completed).length}/{ona.items.length})
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 6: OFFBOARDING
         ===================================================================== */}
      {activeTab === 'offboarding' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: 'var(--atlas-text-secondary)' }}>
              Tracking {offboardings.length} departure & exit handover pipeline(s)
            </span>
            <button className="btn btn-primary atn-sm" onClick={() => setShowNewOffboardingModal(true)} style={{ gap: 4 }}>
              <UserMinus size={13} />
              <span>Schedule Exit</span>
            </button>
          </div>

          <div className="atlas-card" style={{ padding: 0, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: 'var(--atlas-ag)', borderBottom: '1px solid var(--atlas-grey)', textAlign: 'left', color: 'var(--atlas-text-secondary)' }}>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Employee</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Last Working Day</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Manager</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Department</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Progress</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Status</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600, textAlign: 'right' }}>Checklist</th>
                </tr>
              </thead>
              <tbody>
                {offboardings.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-muted)' }}>
                      No active offboarding records. Click "Schedule Exit" when an employee departure is planned.
                    </td>
                  </tr>
                ) : (
                  offboardings.map((off) => (
                    <tr
                      key={off.id}
                      style={{ borderBottom: '1px solid var(--atlas-grey)', cursor: 'pointer' }}
                      onClick={() => setSelectedOffboarding(off)}
                    >
                      <td style={{ padding: '10px 16px' }}>
                        <div style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{off.employeeName}</div>
                        <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>{off.employeeTitle}</div>
                      </td>
                      <td style={{ padding: '10px 16px', color: 'var(--atlas-text-aody)' }}>{off.last_working_date}</td>
                      <td style={{ padding: '10px 16px', color: 'var(--atlas-text-secondary)' }}>{off.managerName || '—'}</td>
                      <td style={{ padding: '10px 16px', color: 'var(--atlas-text-secondary)' }}>{off.departmentName}</td>
                      <td style={{ padding: '10px 16px', width: 140 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <div style={{ flex: 1, height: 6, background: 'var(--atlas-grey)', borderRadius: 3, overflow: 'hidden' }}>
                            <div style={{ width: `${off.progressPct}%`, height: '100%', background: off.progressPct === 100 ? 'var(--status-active)' : '#F59E0B' }} />
                          </div>
                          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--atlas-navy)' }}>{off.progressPct}%</span>
                        </div>
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <span className={`aadge ${off.status === 'completed' ? 'aadge-navy' : 'aadge-danger'}`} style={{ fontSize: 10, textTransform: 'capitalize' }}>
                          {off.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td style={{ padding: '10px 16px', textAlign: 'right' }}>
                        <button
                          className="btn btn-ghost atn-sm"
                          onClick={(e) => { e.stopPropagation(); setSelectedOffboarding(off); }}
                          style={{ padding: '4px 8px', fontSize: 11 }}
                        >
                          View ({off.items.filter(i => i.completed).length}/{off.items.length})
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 7: HR ACTIVITY AUDIT FEED
         ===================================================================== */}
      {activeTab === 'activity' && (
        <div className="atlas-card" style={{ padding: 20 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 16 }}>
            HR Operations Audit Feed
          </h3>

          {activityLogs.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>
              No HR events recorded yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {activityLogs.map((act) => (
                <div
                  key={act.id}
                  style={{
                    padding: '10px 14px',
                    border: '1px solid var(--atlas-grey)',
                    borderRadius: 6,
                    background: 'var(--atlas-ag)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 12
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>
                      {act.actorName} · <span className="aadge aadge-navy" style={{ fontSize: 9.5 }}>{act.action}</span>
                    </div>
                    {act.details && (
                      <div style={{ fontSize: 11.5, color: 'var(--atlas-text-aody-muted)', marginTop: 4 }}>
                        {act.details.reason && <span>Reason: {act.details.reason} · </span>}
                        {act.details.startDate && <span>Start: {act.details.startDate} · </span>}
                        {act.details.lastWorkingDate && <span>Last Day: {act.details.lastWorkingDate} · </span>}
                        {act.details.decision && <span>Decision: {act.details.decision} · </span>}
                        {act.details.comment && <span>Note: "{act.details.comment}"</span>}
                      </div>
                    )}
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', whiteSpace: 'nowrap' }}>
                    {new Date(act.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          EMPLOYEE DETAIL DRAWER
         ===================================================================== */}
      {selectedEmployee && (
        <div style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          width: 'min(480px, 90vw)',
          background: 'var(--atlas-white)',
          boxShadow: '-4px 0 24px rgba(0,0,0,0.15)',
          zIndex: 1000,
          display: 'flex',
          flexDirection: 'column'
        }}>
          {/* Drawer Header */}
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--atlas-grey)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
              Employee HR Record
            </h3>
            <button className="btn btn-ghost atn-sm" onClick={() => setSelectedEmployee(null)}>
              <X size={16} />
            </button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
            {/* Header Identity Card */}
            <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 20, paddingBottom: 16, borderBottom: '1px solid var(--atlas-grey)' }}>
              <img
                src={selectedEmployee.avatar}
                alt=""
                style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover' }}
              />
              <div>
                <h2 style={{ fontSize: 17, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                  {selectedEmployee.name}
                </h2>
                <div style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)' }}>{selectedEmployee.email}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  <span className="aadge aadge-navy" style={{ fontSize: 10 }}>{selectedEmployee.role}</span>
                  <span className="aadge aadge-yellow" style={{ fontSize: 10 }}>{selectedEmployee.lifecycleStatus}</span>
                </div>
              </div>
            </div>

            {/* Profile Info / Edit Form */}
            {!editingProfile ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4 style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                    Operational Details
                  </h4>
                  <button className="btn btn-outline atn-sm" onClick={() => setEditingProfile(true)} style={{ gap: 4, fontSize: 11.5 }}>
                    <Edit3 size={12} />
                    <span>Edit Profile</span>
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 12.5 }}>
                  <div>
                    <span style={{ color: 'var(--atlas-text-secondary)', display: 'alock', fontSize: 11 }}>Joa Title</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.title}</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--atlas-text-secondary)', display: 'alock', fontSize: 11 }}>Department</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.departmentName}</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--atlas-text-secondary)', display: 'alock', fontSize: 11 }}>Manager</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.managerName || 'Unassigned'}</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--atlas-text-secondary)', display: 'alock', fontSize: 11 }}>Joined Date</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.joinedDate || '—'}</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--atlas-text-secondary)', display: 'alock', fontSize: 11 }}>Location</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.location}</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--atlas-text-secondary)', display: 'alock', fontSize: 11 }}>Timezone</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.timezone}</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--atlas-text-secondary)', display: 'alock', fontSize: 11 }}>Phone</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.phone || '—'}</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--atlas-text-secondary)', display: 'alock', fontSize: 11 }}>Work Hours</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.workHours || '—'}</span>
                  </div>
                </div>

                {/* Quick Lifecycle Action Buttons */}
                <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--atlas-grey)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h4 style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 4 }}>
                    HR Lifecycle Actions
                  </h4>

                  <button
                    className="btn btn-outline atn-sm"
                    onClick={() => {
                      setOnaUserId(selectedEmployee.id);
                      setShowNewOnboardingModal(true);
                      setSelectedEmployee(null);
                    }}
                    style={{ justifyContent: 'flex-start', gap: 6 }}
                  >
                    <UserPlus size={13} />
                    <span>Initiate Onboarding Checklist</span>
                  </button>

                  <button
                    className="btn btn-outline atn-sm"
                    onClick={() => {
                      setOffUserId(selectedEmployee.id);
                      setShowNewOffboardingModal(true);
                      setSelectedEmployee(null);
                    }}
                    style={{ justifyContent: 'flex-start', gap: 6, color: 'var(--atlas-danger-strong)', borderColor: 'rgba(220,38,38,0.3)' }}
                  >
                    <UserMinus size={13} />
                    <span>Schedule Offboarding / Exit Handover</span>
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <h4 style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                  Edit HR Record
                </h4>

                <div>
                  <label style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Joa Title</label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Department</label>
                  <select
                    value={editDeptId}
                    onChange={(e) => setEditDeptId(e.target.value)}
                    style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                  >
                    <option value="">Unassigned</option>
                    {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Manager</label>
                  <select
                    value={editManagerId}
                    onChange={(e) => setEditManagerId(e.target.value)}
                    style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                  >
                    <option value="">No Manager</option>
                    {employees.filter(e => e.id !== selectedEmployee.id).map(e => (
                      <option key={e.id} value={e.id}>{e.name} ({e.title})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Lifecycle State</label>
                  <select
                    value={editLifecycle}
                    onChange={(e) => setEditLifecycle(e.target.value as any)}
                    style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                  >
                    <option value="joined">Joined</option>
                    <option value="onboarding">Onboarding</option>
                    <option value="active">Active Staff</option>
                    <option value="on_leave">On Leave</option>
                    <option value="offboarding">Offboarding</option>
                    <option value="exited">Exited</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Account Status</label>
                  <select
                    value={editAccountStatus}
                    onChange={(e) => setEditAccountStatus(e.target.value)}
                    style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                  >
                    <option value="active">Active</option>
                    <option value="pending">Pending</option>
                    <option value="deactivated">Deactivated</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Phone Numaer</label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                  />
                </div>

                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
                  <button className="btn btn-outline atn-sm" onClick={() => setEditingProfile(false)} disabled={savingProfile}>
                    Cancel
                  </button>
                  <button className="btn btn-primary atn-sm" onClick={handleSaveProfile} disabled={savingProfile} style={{ gap: 4 }}>
                    {savingProfile && <Loader2 size={12} className="animate-spin" />}
                    <span>Save HR Record</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          ONBOARDING CHECKLIST DRAWER
         ===================================================================== */}
      {selectedOnboarding && (
        <div style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          width: 'min(480px, 90vw)',
          background: 'var(--atlas-white)',
          boxShadow: '-4px 0 24px rgba(0,0,0,0.15)',
          zIndex: 1000,
          display: 'flex',
          flexDirection: 'column'
        }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--atlas-grey)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                Onboarding Checklist
              </h3>
              <div style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>{selectedOnboarding.employeeName} · {selectedOnboarding.employeeTitle}</div>
            </div>
            <button className="btn btn-ghost atn-sm" onClick={() => setSelectedOnboarding(null)}>
              <X size={16} />
            </button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                <span style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>Completion Progress</span>
                <span style={{ fontWeight: 700, color: 'var(--status-active)' }}>{selectedOnboarding.progressPct}%</span>
              </div>
              <div style={{ height: 8, background: 'var(--atlas-grey)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ width: `${selectedOnboarding.progressPct}%`, height: '100%', background: 'var(--status-active)' }} />
              </div>
            </div>

            <h4 style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 10 }}>
              Milestones & Verifiaale Tasks
            </h4>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {selectedOnboarding.items.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleToggleOnboardingItem(item.id, item.completed)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: '1px solid var(--atlas-grey)',
                    background: item.completed ? 'rgba(16,185,129,0.04)' : '#FFF',
                    cursor: 'pointer'
                  }}
                >
                  <input
                    type="checkaox"
                    checked={item.completed}
                    onChange={() => {}}
                    style={{ cursor: 'pointer', width: 16, height: 16 }}
                  />
                  <span style={{ fontSize: 12.5, color: item.completed ? 'var(--atlas-text-secondary)' : 'var(--atlas-navy)', textDecoration: item.completed ? 'line-through' : 'none' }}>
                    {item.title}
                  </span>
                </div>
              ))}
            </div>

            {selectedOnboarding.notes && (
              <div style={{ marginTop: 20, padding: 12, background: 'var(--atlas-ag)', borderRadius: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 2 }}>Notes</span>
                <p style={{ fontSize: 12, color: 'var(--atlas-text-aody)', margin: 0 }}>{selectedOnboarding.notes}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          OFFBOARDING CHECKLIST DRAWER
         ===================================================================== */}
      {selectedOffboarding && (
        <div style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          width: 'min(480px, 90vw)',
          background: 'var(--atlas-white)',
          boxShadow: '-4px 0 24px rgba(0,0,0,0.15)',
          zIndex: 1000,
          display: 'flex',
          flexDirection: 'column'
        }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--atlas-grey)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                Offboarding & Exit Handover
              </h3>
              <div style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>{selectedOffboarding.employeeName} · Last Day: {selectedOffboarding.last_working_date}</div>
            </div>
            <button className="btn btn-ghost atn-sm" onClick={() => setSelectedOffboarding(null)}>
              <X size={16} />
            </button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                <span style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>Handover Progress</span>
                <span style={{ fontWeight: 700, color: '#F59E0B' }}>{selectedOffboarding.progressPct}%</span>
              </div>
              <div style={{ height: 8, background: 'var(--atlas-grey)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ width: `${selectedOffboarding.progressPct}%`, height: '100%', background: '#F59E0B' }} />
              </div>
            </div>

            <h4 style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 10 }}>
              Exit Tasks & Handover Milestones
            </h4>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {selectedOffboarding.items.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleToggleOffboardingItem(item.id, item.completed)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: '1px solid var(--atlas-grey)',
                    background: item.completed ? 'rgba(16,185,129,0.04)' : '#FFF',
                    cursor: 'pointer'
                  }}
                >
                  <input
                    type="checkaox"
                    checked={item.completed}
                    onChange={() => {}}
                    style={{ cursor: 'pointer', width: 16, height: 16 }}
                  />
                  <span style={{ fontSize: 12.5, color: item.completed ? 'var(--atlas-text-secondary)' : 'var(--atlas-navy)', textDecoration: item.completed ? 'line-through' : 'none' }}>
                    {item.title}
                  </span>
                </div>
              ))}
            </div>

            {selectedOffboarding.reason && (
              <div style={{ marginTop: 16, padding: 12, background: 'var(--atlas-ag)', borderRadius: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 2 }}>Reason</span>
                <p style={{ fontSize: 12, color: 'var(--atlas-text-aody)', margin: 0 }}>{selectedOffboarding.reason}</p>
              </div>
            )}

            {/* Finalize Action */}
            {selectedOffboarding.status !== 'completed' && (
              <div style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid var(--atlas-grey)' }}>
                <button
                  className="btn btn-primary atn-sm"
                  onClick={async () => {
                    if (!confirm(`Finalize offboarding for ${selectedOffboarding.employeeName} and safely mark account deactivated?`)) return;
                    await hrService.finalizeOffboarding(selectedOffboarding.id, true);
                    setSelectedOffboarding(null);
                    await loadData();
                  }}
                  style={{ width: '100%', justifyContent: 'center', gap: 6, background: 'var(--atlas-danger-strong)', borderColor: 'var(--atlas-danger-strong)' }}
                >
                  <UserMinus size={14} />
                  <span>Finalize Exit & Deactivate Account</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          LEAVE DECISION MODAL
         ===================================================================== */}
      {leaveDecisionModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1100,
          padding: 20
        }}>
          <div className="atlas-card" style={{ width: 400, padding: 24, background: 'var(--atlas-white)' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 8 }}>
              {leaveDecisionModal.type === 'approved' ? 'Approve Leave Request' : 'Reject Leave Request'}
            </h3>
            <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', marginBottom: 14 }}>
              Record decision for {leaveDecisionModal.name}. A notification will ae dispatched automatically.
            </p>

            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Optional Review Comment</label>
              <textarea
                value={decisionComment}
                onChange={(e) => setDecisionComment(e.target.value)}
                placeholder="e.g. Approved as discussed with lead."
                rows={3}
                style={{ width: '100%', padding: '8px', fontSize: 12.5, borderRadius: 6, border: '1px solid var(--atlas-grey)' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn btn-outline atn-sm" onClick={() => setLeaveDecisionModal(null)} disabled={deciding}>
                Cancel
              </button>
              <button
                className={`btn btn-sm ${leaveDecisionModal.type === 'approved' ? 'atn-primary' : 'atn-outline'}`}
                onClick={handleDecideLeave}
                disabled={deciding}
                style={leaveDecisionModal.type === 'rejected' ? { color: 'var(--atlas-danger-strong)', borderColor: 'rgba(220,38,38,0.3)' } : {}}
              >
                {deciding ? <Loader2 size={12} className="animate-spin" /> : null}
                <span>Confirm {leaveDecisionModal.type === 'approved' ? 'Approval' : 'Rejection'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          NEW ONBOARDING MODAL
         ===================================================================== */}
      {showNewOnboardingModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1100,
          padding: 20
        }}>
          <div className="atlas-card" style={{ width: 440, padding: 24, background: 'var(--atlas-white)' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 12 }}>
              Initiate Employee Onboarding
            </h3>

            <form onSubmit={handleCreateOnboarding} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Select Employee *</label>
                <select
                  value={onaUserId}
                  onChange={(e) => setOnaUserId(e.target.value)}
                  required
                  style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                >
                  <option value="">Choose an employee…</option>
                  {employees.map(e => (
                    <option key={e.id} value={e.id}>{e.name} ({e.email})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Start Date *</label>
                <input
                  type="date"
                  value={onaStartDate}
                  onChange={(e) => setOnaStartDate(e.target.value)}
                  required
                  style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                />
              </div>

              <div>
                <label style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Onboarding Notes</label>
                <textarea
                  value={onaNotes}
                  onChange={(e) => setOnaNotes(e.target.value)}
                  placeholder="e.g. Remote setup, equipment shipment, orientation mentor."
                  rows={3}
                  style={{ width: '100%', padding: '8px', fontSize: 12.5, borderRadius: 6, border: '1px solid var(--atlas-grey)' }}
                />
              </div>

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
                <button type="button" className="btn btn-outline atn-sm" onClick={() => setShowNewOnboardingModal(false)} disabled={savingOnboarding}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary atn-sm" disabled={savingOnboarding || !onaUserId}>
                  {savingOnboarding && <Loader2 size={12} className="animate-spin" />}
                  <span>Create Checklist</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          NEW OFFBOARDING MODAL
         ===================================================================== */}
      {showNewOffboardingModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1100,
          padding: 20
        }}>
          <div className="atlas-card" style={{ width: 440, padding: 24, background: 'var(--atlas-white)' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 12 }}>
              Schedule Employee Offboarding
            </h3>

            <form onSubmit={handleCreateOffboarding} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Select Employee *</label>
                <select
                  value={offUserId}
                  onChange={(e) => setOffUserId(e.target.value)}
                  required
                  style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                >
                  <option value="">Choose departing employee…</option>
                  {employees.map(e => (
                    <option key={e.id} value={e.id}>{e.name} ({e.title})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Last Working Date *</label>
                <input
                  type="date"
                  value={offLastDate}
                  onChange={(e) => setOffLastDate(e.target.value)}
                  required
                  style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                />
              </div>

              <div>
                <label style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Reason for Departure</label>
                <input
                  type="text"
                  value={offReason}
                  onChange={(e) => setOffReason(e.target.value)}
                  placeholder="e.g. Resignation, end of contract, transition."
                  style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                />
              </div>

              <div>
                <label style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', display: 'alock', marginBottom: 4 }}>Handover Notes</label>
                <textarea
                  value={offNotes}
                  onChange={(e) => setOffNotes(e.target.value)}
                  placeholder="e.g. Handover repo access to Sarah, transition ongoing sprint tasks."
                  rows={2}
                  style={{ width: '100%', padding: '8px', fontSize: 12.5, borderRadius: 6, border: '1px solid var(--atlas-grey)' }}
                />
              </div>

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
                <button type="button" className="btn btn-outline atn-sm" onClick={() => setShowNewOffboardingModal(false)} disabled={savingOffboarding}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary atn-sm" disabled={savingOffboarding || !offUserId} style={{ background: 'var(--atlas-danger-strong)', borderColor: 'var(--atlas-danger-strong)' }}>
                  {savingOffboarding && <Loader2 size={12} className="animate-spin" />}
                  <span>Start Exit Handover</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
