import React, { useState, useEffect, useId } from 'react';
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
  CalendarDays,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  hrService,
  HROverviewMetrics,
  HREmployeeItem,
  HRLeaveRequestItem,
  HROnboardingWithDetails,
  HROffboardingWithDetails,
} from '../services/hrService';
import { usersService } from '../services/usersService';
import { holidaysService } from '../services/calendarLeaveService';
import { useAuth } from '../context/AuthContext';
import { DepartmentRow, TeamRow, EmployeeLifecycleStatus, HolidayRow } from '../types/database';
import { getLocalDateString } from '../lib/dateUtils';
import { UserAvatar } from '../components/UserAvatar';
import { AtlasDialog } from '../components/AtlasDialog';
import { CountUp } from '../components/motion';

interface HROperationsScreenProps {
  navigate: (path: string) => void;
  initialTab?: 'overview' | 'people' | 'leave' | 'calendar' | 'onboarding' | 'offboarding' | 'activity';
}

export const HROperationsScreen: React.FC<HROperationsScreenProps> = ({
  initialTab = 'overview',
}) => {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'super_admin';
  const baseId = useId();
  const [activeTab, setActiveTab] = useState<'overview' | 'people' | 'leave' | 'calendar' | 'onboarding' | 'offboarding' | 'activity'>(initialTab);

  // Core Data State
  const [metrics, setMetrics] = useState<HROverviewMetrics | null>(null);
  const [employees, setEmployees] = useState<HREmployeeItem[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<HRLeaveRequestItem[]>([]);
  const [calendarLeaves, setCalendarLeaves] = useState<HRLeaveRequestItem[]>([]);
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [onboardings, setOnboardings] = useState<HROnboardingWithDetails[]>([]);
  const [offboardings, setOffboardings] = useState<HROffboardingWithDetails[]>([]);
  const [activityLogs, setActivityLogs] = useState<any[]>([]);

  // Metadata
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [teams, setTeams] = useState<TeamRow[]>([]);

  // Loading & Errors
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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
  const [finalizingOffboarding, setFinalizingOffboarding] = useState(false);

  // Holiday Creation Form
  const [newHolidayName, setNewHolidayName] = useState('');
  const [newHolidayDate, setNewHolidayDate] = useState('');
  // Gazetted holidays apply company-wide; matches the region on seeded holidays.
  const newHolidayRegion = 'India';
  const [savingHoliday, setSavingHoliday] = useState(false);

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

  const flashNotice = (msg: string) => {
    setActionNotice(msg);
    setActionError(null);
    window.setTimeout(() => setActionNotice(null), 4000);
  };

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [mRes, empRes, leaveRes, calRes, onaRes, offRes, actRes, deptRes, teamRes, holRes] = await Promise.all([
        hrService.getHROverviewMetrics(),
        hrService.getHREmployees(),
        hrService.getHRLeaveRequests(),
        hrService.getHRCalendarLeave(),
        hrService.getOnboardingList(),
        hrService.getOffboardingList(),
        hrService.getHRActivity(30),
        usersService.getDepartments().catch(() => []),
        usersService.getTeams().catch(() => []),
        holidaysService.getHolidays().catch(() => []),
      ]);

      setMetrics(mRes);
      setEmployees(empRes);
      setLeaveRequests(leaveRes);
      setCalendarLeaves(calRes);
      setOnboardings(onaRes);
      setOffboardings(offRes);
      setActivityLogs(actRes);
      setDepartments(deptRes);
      setTeams(teamRes);
      setHolidays(holRes);
    } catch (err: any) {
      setError(err?.message || 'Failed to load HR operations workspace data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleDecideLeave = async () => {
    if (!leaveDecisionModal) return;
    setDeciding(true);
    setActionError(null);
    try {
      await hrService.decideLeaveRequest(leaveDecisionModal.id, leaveDecisionModal.type, decisionComment);
      const name = leaveDecisionModal.name;
      const decision = leaveDecisionModal.type;
      setLeaveDecisionModal(null);
      setDecisionComment('');
      await loadData();
      flashNotice(`Leave request for ${name} ${decision}.`);
    } catch (err: any) {
      setActionError(err?.message || 'Decision failed');
    } finally {
      setDeciding(false);
    }
  };

  const handleCreateOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onaUserId || !onaStartDate) return;
    setSavingOnboarding(true);
    setActionError(null);
    try {
      await hrService.createOnboarding(onaUserId, onaStartDate, onaNotes);
      setShowNewOnboardingModal(false);
      setOnaUserId('');
      setOnaNotes('');
      await loadData();
      flashNotice('Onboarding checklist created.');
    } catch (err: any) {
      setActionError(err?.message || 'Failed to start onboarding');
    } finally {
      setSavingOnboarding(false);
    }
  };

  const handleCreateOffboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offUserId || !offLastDate) return;
    setSavingOffboarding(true);
    setActionError(null);
    try {
      await hrService.createOffboarding(offUserId, offLastDate, offReason, offNotes);
      setShowNewOffboardingModal(false);
      setOffUserId('');
      setOffReason('');
      setOffNotes('');
      await loadData();
      flashNotice('Exit handover checklist scheduled.');
    } catch (err: any) {
      setActionError(err?.message || 'Failed to schedule offboarding');
    } finally {
      setSavingOffboarding(false);
    }
  };

  const handleToggleOnboardingItem = async (itemId: string, current: boolean) => {
    try {
      await hrService.toggleOnboardingItem(itemId, !current);
      const refreshed = await hrService.getOnboardingList();
      setOnboardings(refreshed);
      if (selectedOnboarding) {
        const found = refreshed.find((o) => o.id === selectedOnboarding.id);
        if (found) setSelectedOnboarding(found);
      }
    } catch (err: any) {
      setActionError(err?.message || 'Checklist update failed');
    }
  };

  const handleToggleOffboardingItem = async (itemId: string, current: boolean) => {
    try {
      await hrService.toggleOffboardingItem(itemId, !current);
      const refreshed = await hrService.getOffboardingList();
      setOffboardings(refreshed);
      if (selectedOffboarding) {
        const found = refreshed.find((o) => o.id === selectedOffboarding.id);
        if (found) setSelectedOffboarding(found);
      }
    } catch (err: any) {
      setActionError(err?.message || 'Checklist update failed');
    }
  };

  const handleFinalizeOffboarding = async () => {
    if (!selectedOffboarding) return;
    setFinalizingOffboarding(true);
    setActionError(null);
    try {
      await hrService.finalizeOffboarding(selectedOffboarding.id, true);
      const name = selectedOffboarding.employeeName;
      setSelectedOffboarding(null);
      await loadData();
      flashNotice(`Exit finalized for ${name}.`);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to finalize offboarding');
    } finally {
      setFinalizingOffboarding(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!selectedEmployee) return;
    setSavingProfile(true);
    setActionError(null);
    try {
      await hrService.updateEmployeeProfileHR(selectedEmployee.id, {
        title: editTitle,
        departmentId: editDeptId || null,
        teamId: editTeamId || null,
        managerId: editManagerId || null,
        lifecycleStatus: editLifecycle,
        ...(isAdmin ? { accountStatus: editAccountStatus } : {}),
        phone: editPhone,
      });
      setEditingProfile(false);
      await loadData();
      const refreshed = await hrService.getHREmployees();
      const updated = refreshed.find((e) => e.id === selectedEmployee.id);
      if (updated) setSelectedEmployee(updated);
      flashNotice(`HR profile updated for ${selectedEmployee.name}.`);
    } catch (err: any) {
      setActionError(err?.message || 'Profile update failed');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHolidayName.trim() || !newHolidayDate) return;
    setSavingHoliday(true);
    setActionError(null);
    try {
      await holidaysService.createHoliday({
        name: newHolidayName.trim(),
        holiday_date: newHolidayDate,
        region: newHolidayRegion,
      });
      setNewHolidayName('');
      setNewHolidayDate('');
      await loadData();
      flashNotice('Company holiday added.');
    } catch (err: any) {
      setActionError(err?.message || 'Failed to add holiday');
    } finally {
      setSavingHoliday(false);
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

  const filteredEmployees = employees.filter((e) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const match =
        e.name.toLowerCase().includes(q) ||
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

  const filteredLeave = leaveRequests.filter((l) => {
    if (filterLeaveStatus !== 'all' && l.status !== filterLeaveStatus) return false;
    if (filterLeaveType !== 'all' && l.leave_type !== filterLeaveType) return false;
    if (filterDept !== 'all' && l.departmentName !== departments.find((d) => d.id === filterDept)?.name) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const match = l.requesterName.toLowerCase().includes(q) || (l.reason || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  if (loading) {
    return (
      <div>
        <section className="hero-band" aria-busy="true">
          <div style={{ maxWidth: 1400, margin: '0 auto' }}>
            <div className="skeleton" style={{ width: 160, height: 20, borderRadius: 99, opacity: 0.4 }} />
            <div className="skeleton" style={{ width: 340, height: 44, marginTop: 14, opacity: 0.4 }} />
          </div>
        </section>
        <div className="page-container">
          <div className="skeleton" style={{ height: 40, width: 520, maxWidth: '100%', marginBottom: 16 }} />
          <div className="panel-grid">{[0, 1].map((i) => <div key={i} className="skeleton" style={{ height: 280, borderRadius: 'var(--radius-xl)' }} />)}</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page-container" style={{ padding: 40 }}>
        <div className="atlas-card" style={{ padding: 32, textAlign: 'center', borderColor: 'color-mix(in oklab, var(--status-danger) 35%, transparent)' }}>
          <AlertCircle size={32} color="var(--atlas-danger-strong)" style={{ margin: '0 auto 12px' }} />
          <h2 style={{ fontSize: '1.1rem', color: 'var(--atlas-danger-strong)', marginBottom: 6 }}>
            People Operations Workspace Unavailable
          </h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: 16 }}>{error}</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={loadData}>
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  const LEAVE_LABEL: Record<string, string> = { annual: 'Earned', sick: 'Sick', casual: 'Casual', unpaid: 'LOP' };
  const LIFECYCLE_LABEL: Record<string, string> = { joined: 'Joined', onboarding: 'Onboarding', active: 'Active', on_leave: 'On leave', offboarding: 'Offboarding', exited: 'Exited' };
  const fmtD = (iso?: string | null) =>
    iso ? new Date(String(iso).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const fmtShort = (iso?: string | null) =>
    iso ? new Date(String(iso).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—';
  const pendingLeave = leaveRequests.filter((l) => l.status === 'pending');
  const activeOnboardings = onboardings.filter((o) => o.status !== 'completed');
  const activeOffboardings = offboardings.filter((o) => o.status !== 'completed');
  const todayIso = getLocalDateString();
  const upcomingHolidays = [...holidays].filter((h) => h.holiday_date >= todayIso).sort((x, y) => x.holiday_date.localeCompare(y.holiday_date));
  const pastHolidays = holidays.filter((h) => h.holiday_date < todayIso).length;

  const lifecycle = [
    { key: 'active', label: 'Active', color: 'var(--status-active)' },
    { key: 'onboarding', label: 'Onboarding', color: 'var(--kesar-500)' },
    { key: 'joined', label: 'Joined', color: 'var(--accent-indigo)' },
    { key: 'on_leave', label: 'On leave', color: 'var(--status-info)' },
    { key: 'offboarding', label: 'Offboarding', color: 'var(--status-warning)' },
    { key: 'exited', label: 'Exited', color: 'var(--text-muted)' },
  ].map((x) => ({ ...x, count: (metrics?.lifecycleCounts as Record<string, number> | undefined)?.[x.key] || 0 }));
  const lifecycleTotal = Math.max(1, lifecycle.reduce((sum, x) => sum + x.count, 0));

  const humanAction = (a: string) => String(a || '').replace(/^HR_/, '').replace(/_/g, ' ').toLowerCase();

  const TABS: { id: typeof activeTab; label: string; icon: React.ComponentType<{ size?: number }>; count?: number; alert?: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'people', label: 'People', icon: Users, count: employees.length },
    { id: 'leave', label: 'Leave', icon: Calendar, count: pendingLeave.length, alert: pendingLeave.length > 0 },
    { id: 'calendar', label: 'Holidays', icon: CalendarDays },
    { id: 'onboarding', label: 'Onboarding', icon: UserPlus, count: activeOnboardings.length },
    { id: 'offboarding', label: 'Exits', icon: UserMinus, count: activeOffboardings.length },
    { id: 'activity', label: 'Activity', icon: Clock },
  ];

  const filterBar = (children: React.ReactNode, countText: string) => (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
      {children}
      <span style={{ marginLeft: 'auto', fontSize: '0.78rem', color: 'var(--text-muted)' }}>{countText}</span>
    </div>
  );

  const renderChecklistCards = (rows: (HROnboardingWithDetails | HROffboardingWithDetails)[], kind: 'on' | 'off') => (
    <div className="panel-grid-3">
      {rows.length === 0 ? (
        <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
          {kind === 'on' ? 'No one is onboarding right now.' : 'No exits scheduled.'}
        </div>
      ) : (
        rows.map((r) => {
          const done = r.items.filter((i) => i.completed).length;
          const date = kind === 'on' ? (r as HROnboardingWithDetails).start_date : (r as HROffboardingWithDetails).last_working_date;
          return (
            <button
              key={r.id}
              type="button"
              className={`feature-card ${r.status === 'completed' ? 'tone-ok' : kind === 'off' ? 'tone-warn' : ''}`}
              onClick={() => (kind === 'on' ? setSelectedOnboarding(r as HROnboardingWithDetails) : setSelectedOffboarding(r as HROffboardingWithDetails))}
              style={{ textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <UserAvatar name={r.employeeName} src={r.employeeAvatar} size={38} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{r.employeeName}</div>
                  <div className="card-sub" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {r.employeeTitle || '—'} · {r.departmentName || 'Unassigned'}
                  </div>
                </div>
                <span className={`badge ${r.status === 'completed' ? 'badge-success' : kind === 'on' ? 'badge-yellow' : 'badge-danger'}`} style={{ textTransform: 'capitalize' }}>
                  {r.status.replace('_', ' ')}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                <span>{kind === 'on' ? 'Starts' : 'Last day'} {fmtD(date)}</span>
                <span className="tabular-nums"><strong style={{ color: 'var(--text-primary)' }}>{done}</strong>/{r.items.length} tasks</span>
              </div>
              <div className={`meter ${r.progressPct === 100 ? 'ok' : ''}`}><span style={{ width: `${r.progressPct}%` }} /></div>
              {r.managerName && <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>Manager · {r.managerName}</div>}
            </button>
          );
        })
      )}
    </div>
  );

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
          <div style={{ flex: '1 1 360px' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow">People operations</span>
              <span className="badge"><Shield size={11} /> HR only</span>
            </div>
            <h1 className="hero-title">People <em>operations</em></h1>
            <p className="hero-subtitle">
              {pendingLeave.length > 0
                ? `${pendingLeave.length} leave request${pendingLeave.length === 1 ? '' : 's'} waiting, ${activeOnboardings.length} joiner${activeOnboardings.length === 1 ? '' : 's'} onboarding and ${activeOffboardings.length} exit${activeOffboardings.length === 1 ? '' : 's'} in progress.`
                : 'Joiners, exits, leave approvals and the holiday calendar — all in one place.'}
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 18, flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" className="btn btn-primary" onClick={() => setShowNewOnboardingModal(true)}>
                <UserPlus size={15} /> Onboard a hire
              </button>
              <button type="button" className="btn btn-outline" onClick={() => setShowNewOffboardingModal(true)}>
                <UserMinus size={15} /> Schedule exit
              </button>
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'rgba(255,255,255,0.5)' }} />
                <input
                  type="search"
                  aria-label="Search employees or leave requests"
                  placeholder="Search people or leave…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="atlas-input"
                  style={{ paddingLeft: 32, width: 'min(230px, 70vw)', height: 38, background: 'rgba(255,255,255,0.06)', borderColor: 'rgba(255,255,255,0.14)', color: '#fff' }}
                />
              </div>
            </div>
          </div>
          {metrics && (
            <div className="hero-stats">
              <button type="button" className="hero-stat" onClick={() => setActiveTab('people')} style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }}>
                <div className="hero-stat-label"><Users size={12} /> Active</div>
                <div className="hero-stat-value"><CountUp value={metrics.activeEmployees} /></div>
                <div className="hero-stat-meta">{metrics.onLeaveToday} on leave today</div>
              </button>
              <button type="button" className={`hero-stat ${metrics.pendingLeaveRequests ? 'alert' : ''}`} onClick={() => setActiveTab('leave')} style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }}>
                <div className="hero-stat-label"><Calendar size={12} /> Leave pending</div>
                <div className="hero-stat-value"><CountUp value={metrics.pendingLeaveRequests} /></div>
                <div className="hero-stat-meta">awaiting approval</div>
              </button>
              <button type="button" className="hero-stat" onClick={() => setActiveTab('onboarding')} style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }}>
                <div className="hero-stat-label"><UserPlus size={12} /> Joiners</div>
                <div className="hero-stat-value"><CountUp value={metrics.newJoiners} /></div>
                <div className="hero-stat-meta">joined or onboarding</div>
              </button>
              <button type="button" className="hero-stat" onClick={() => setActiveTab('offboarding')} style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }}>
                <div className="hero-stat-label"><UserMinus size={12} /> Exits</div>
                <div className="hero-stat-value"><CountUp value={metrics.upcomingExits} /></div>
                <div className="hero-stat-meta">in notice period</div>
              </button>
            </div>
          )}
        </div>
      </section>

      <div className="page-container">
        {actionNotice && (
          <div role="status" className="list-row" style={{ marginBottom: 14, borderColor: 'color-mix(in oklab, var(--status-active) 35%, transparent)' }}>
            <span className="tone-icon teal"><CheckCircle2 size={15} /></span>
            <span className="list-row-main"><span className="list-row-title">{actionNotice}</span></span>
          </div>
        )}
        {actionError && (
          <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
            <span className="tone-icon danger"><AlertCircle size={15} /></span>
            <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{actionError}</span></span>
            <button type="button" className="icon-btn" onClick={() => setActionError(null)} aria-label="Dismiss error"><X size={14} /></button>
          </div>
        )}

        <div className="seg" role="tablist" aria-label="HR Operations sections" style={{ marginBottom: '1.1rem', flexWrap: 'wrap' }}>
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} onClick={() => setActiveTab(t.id)}>
                <Icon size={14} />
                {t.label}
                {t.count !== undefined && t.count > 0 && (
                  <span className="tabular-nums" style={{ fontSize: '0.68rem', padding: '0 6px', borderRadius: 99, background: t.alert ? 'var(--kesar-500)' : 'var(--surface-sunken)', color: t.alert ? '#fff' : 'var(--text-muted)' }}>
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* OVERVIEW */}
        {activeTab === 'overview' && metrics && (
          <>
            <div className="panel-grid">
              <div className="atlas-card">
                <div className="card-header">
                  <div>
                    <h2>Needs attention</h2>
                    <p className="card-sub">{metrics.attentionRequired.length} item{metrics.attentionRequired.length === 1 ? '' : 's'}</p>
                  </div>
                  <AlertTriangle size={16} color="var(--accent-gold-bright)" />
                </div>
                <div className="card-body stack">
                  {metrics.attentionRequired.length === 0 ? (
                    <div className="empty-state"><CheckCircle2 size={22} color="var(--status-active)" /> You’re all caught up.</div>
                  ) : (
                    metrics.attentionRequired.map((item) => (
                      <button key={item.id} type="button" className={`list-row ${item.severity === 'urgent' ? 'tone-danger' : ''}`} onClick={() => setActiveTab(item.linkTab)}>
                        <span className={`tone-icon ${item.severity === 'urgent' ? 'danger' : 'kesar'}`}><AlertTriangle size={15} /></span>
                        <span className="list-row-main">
                          <span className="list-row-title" style={{ display: 'block' }}>{item.title}</span>
                          <span className="list-row-meta" style={{ display: 'block' }}>{item.description}</span>
                        </span>
                        <ChevronRight size={15} color="var(--text-muted)" />
                      </button>
                    ))
                  )}
                </div>
              </div>

              <div className="atlas-card">
                <div className="card-header">
                  <div>
                    <h2>Workforce lifecycle</h2>
                    <p className="card-sub">Where everyone is in their journey</p>
                  </div>
                </div>
                <div className="card-body">
                  <div style={{ display: 'flex', height: 14, borderRadius: 99, overflow: 'hidden', gap: 2, marginBottom: 16 }}>
                    {lifecycle.filter((x) => x.count > 0).map((x, i) => (
                      <span key={x.key} title={`${x.label}: ${x.count}`} style={{ flex: x.count, background: x.color, transformOrigin: 'left', animation: `growX 700ms var(--ease-out) ${i * 80}ms both` }} />
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
                    {lifecycle.map((x) => (
                      <div key={x.key} style={{ padding: '0.65rem 0.75rem', borderRadius: 12, background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                          <span style={{ width: 8, height: 8, borderRadius: 3, background: x.color }} /> {x.label}
                        </div>
                        <div className="tabular-nums" style={{ fontSize: '1.3rem', fontWeight: 600, letterSpacing: '-0.03em', marginTop: 2 }}>{x.count}</div>
                        <div className="tabular-nums" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{Math.round((x.count / lifecycleTotal) * 100)}%</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="panel-grid">
              <div className="atlas-card">
                <div className="card-header">
                  <div>
                    <h2>Leave requests</h2>
                    <p className="card-sub">Waiting on a decision</p>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveTab('leave')}>All leave</button>
                </div>
                <div className="card-body stack">
                  {pendingLeave.length === 0 ? (
                    <div className="empty-state">No pending requests.</div>
                  ) : (
                    pendingLeave.slice(0, 4).map((lr) => (
                      <div key={lr.id} className="list-row">
                        <UserAvatar name={lr.requesterName} src={lr.requesterAvatar} size={34} />
                        <span className="list-row-main">
                          <span className="list-row-title" style={{ display: 'block' }}>{lr.requesterName}</span>
                          <span className="list-row-meta" style={{ display: 'block' }}>
                            {LEAVE_LABEL[lr.leave_type] || lr.leave_type} · {fmtShort(lr.start_date)} – {fmtShort(lr.end_date)} · {lr.total_days}d
                          </span>
                        </span>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => setLeaveDecisionModal({ id: lr.id, type: 'approved', name: lr.requesterName })}>Approve</button>
                        <button type="button" className="icon-btn" aria-label={`Reject ${lr.requesterName}'s leave`} onClick={() => setLeaveDecisionModal({ id: lr.id, type: 'rejected', name: lr.requesterName })}><X size={14} /></button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="atlas-card">
                <div className="card-header">
                  <div>
                    <h2>Recent activity</h2>
                    <p className="card-sub">Every HR action is logged</p>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveTab('activity')}>View all</button>
                </div>
                <div className="card-body">
                  {activityLogs.length === 0 ? (
                    <div className="empty-state">No HR activity yet.</div>
                  ) : (
                    <div className="timeline">
                      {activityLogs.slice(0, 5).map((log) => (
                        <div key={log.id} className="timeline-item">
                          <span className="timeline-dot"><Activity size={13} /></span>
                          <div className="timeline-body">
                            <strong>{log.actorName}</strong> {humanAction(log.action)}
                            <div className="timeline-time">{new Date(log.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* PEOPLE */}
        {activeTab === 'people' && (
          <>
            {filterBar(
              <>
                <select aria-label="Filter by department" className="atlas-select" style={{ width: 'auto', minWidth: 170 }} value={filterDept} onChange={(e) => setFilterDept(e.target.value)}>
                  <option value="all">All departments</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <select aria-label="Filter by account status" className="atlas-select" style={{ width: 'auto', minWidth: 150 }} value={filterAccountStatus} onChange={(e) => setFilterAccountStatus(e.target.value)}>
                  <option value="all">Any account status</option>
                  <option value="active">Active</option>
                  <option value="pending">Pending approval</option>
                  <option value="deactivated">Deactivated</option>
                </select>
                <select aria-label="Filter by lifecycle status" className="atlas-select" style={{ width: 'auto', minWidth: 150 }} value={filterLifecycle} onChange={(e) => setFilterLifecycle(e.target.value)}>
                  <option value="all">Any lifecycle</option>
                  {Object.entries(LIFECYCLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </>,
              `${filteredEmployees.length} of ${employees.length} people`
            )}
            <div className="atlas-card" style={{ overflow: 'hidden' }}>
              <div className="table-scroll" tabIndex={0} role="region" aria-label="HR employee directory">
                <table className="atlas-table">
                  <thead>
                    <tr>
                      <th scope="col">Employee</th>
                      <th scope="col">Department</th>
                      <th scope="col">Manager</th>
                      <th scope="col">Joined</th>
                      <th scope="col">Lifecycle</th>
                      <th scope="col">Account</th>
                      <th scope="col" style={{ textAlign: 'right' }}><span className="visually-hidden">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEmployees.length === 0 ? (
                      <tr><td colSpan={7}><div className="empty-state">No one matches these filters.</div></td></tr>
                    ) : (
                      filteredEmployees.map((emp) => (
                        <tr key={emp.id} style={{ cursor: 'pointer' }} onClick={() => openEmployeeDrawer(emp)}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <UserAvatar name={emp.name} src={emp.avatar} size={32} />
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 600 }}>{emp.name}</div>
                                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{emp.title}</div>
                              </div>
                            </div>
                          </td>
                          <td>{emp.departmentName}</td>
                          <td style={{ color: 'var(--text-secondary)' }}>{emp.managerName || '—'}</td>
                          <td className="tabular-nums" style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{fmtD(emp.joinedDate)}</td>
                          <td>
                            <span className={`badge badge-dot ${emp.lifecycleStatus === 'onboarding' ? 'badge-yellow' : emp.lifecycleStatus === 'offboarding' ? 'badge-danger' : emp.lifecycleStatus === 'on_leave' ? 'badge-indigo' : 'badge-success'}`}>
                              {LIFECYCLE_LABEL[emp.lifecycleStatus] || emp.lifecycleStatus}
                            </span>
                          </td>
                          <td>
                            <span className={`badge ${emp.accountStatus === 'active' ? 'badge-outline' : emp.accountStatus === 'pending' ? 'badge-yellow' : 'badge-danger'}`} style={{ textTransform: 'capitalize' }}>
                              {emp.accountStatus}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button type="button" className="icon-btn" aria-label={`Edit ${emp.name}`} onClick={(e) => { e.stopPropagation(); openEmployeeDrawer(emp); }}>
                              <Edit3 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* LEAVE */}
        {activeTab === 'leave' && (
          <>
            {filterBar(
              <>
                <div className="seg" role="group" aria-label="Filter by leave status">
                  {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
                    <button key={st} type="button" aria-pressed={filterLeaveStatus === st} onClick={() => setFilterLeaveStatus(st)} style={{ textTransform: 'capitalize' }}>
                      {st === 'all' ? 'All' : st}
                    </button>
                  ))}
                </div>
                <select aria-label="Filter by leave type" className="atlas-select" style={{ width: 'auto', minWidth: 150 }} value={filterLeaveType} onChange={(e) => setFilterLeaveType(e.target.value)}>
                  <option value="all">All leave types</option>
                  <option value="annual">Earned Leave (EL)</option>
                  <option value="sick">Sick Leave (SL)</option>
                  <option value="casual">Casual Leave (CL)</option>
                  <option value="unpaid">Loss of Pay (LOP)</option>
                </select>
                <select aria-label="Filter by department" className="atlas-select" style={{ width: 'auto', minWidth: 170 }} value={filterDept} onChange={(e) => setFilterDept(e.target.value)}>
                  <option value="all">All departments</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </>,
              `${filteredLeave.length} request${filteredLeave.length === 1 ? '' : 's'}`
            )}
            <div className="stack">
              {filteredLeave.length === 0 ? (
                <div className="empty-state">No leave requests match these filters.</div>
              ) : (
                filteredLeave.map((lr) => (
                  <div key={lr.id} className={`list-row ${lr.status === 'pending' ? 'tone-warn' : ''}`} style={{ flexWrap: 'wrap' }}>
                    <UserAvatar name={lr.requesterName} src={lr.requesterAvatar} size={36} />
                    <span className="list-row-main" style={{ minWidth: 180 }}>
                      <span className="list-row-title" style={{ display: 'block' }}>{lr.requesterName} <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>· {lr.departmentName}</span></span>
                      <span className="list-row-meta" style={{ display: 'block', whiteSpace: 'normal' }}>{lr.reason || 'No reason given'}</span>
                    </span>
                    <span className="badge badge-navy">{LEAVE_LABEL[lr.leave_type] || lr.leave_type}</span>
                    <span className="tabular-nums" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', minWidth: 150 }}>
                      {fmtShort(lr.start_date)} – {fmtShort(lr.end_date)} · <strong style={{ color: 'var(--text-primary)' }}>{lr.total_days}d</strong>
                    </span>
                    {lr.status === 'pending' ? (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => setLeaveDecisionModal({ id: lr.id, type: 'approved', name: lr.requesterName })}>Approve</button>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => setLeaveDecisionModal({ id: lr.id, type: 'rejected', name: lr.requesterName })}>Reject</button>
                      </div>
                    ) : (
                      <span title={lr.review_comment || undefined} className={`badge badge-dot ${lr.status === 'approved' ? 'badge-success' : 'badge-danger'}`} style={{ textTransform: 'capitalize' }}>
                        {lr.status}{lr.reviewerName ? ` · ${lr.reviewerName.split(' ')[0]}` : ''}
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {/* HOLIDAYS & LEAVE CALENDAR */}
        {activeTab === 'calendar' && (
          <div className="panel-grid">
            <div className="atlas-card">
              <div className="card-header">
                <div>
                  <h2>Company holidays</h2>
                  <p className="card-sub">{upcomingHolidays.length} upcoming · {pastHolidays} past</p>
                </div>
              </div>
              <div className="card-body">
                <form onSubmit={handleAddHoliday} style={{ display: 'grid', gridTemplateColumns: '1fr auto auto', gap: 8, marginBottom: 14 }}>
                  <input type="text" required aria-label="Holiday name" className="atlas-input" placeholder="e.g. Ugadi" value={newHolidayName} onChange={(e) => setNewHolidayName(e.target.value)} />
                  <input type="date" required aria-label="Holiday date" className="atlas-input" value={newHolidayDate} onChange={(e) => setNewHolidayDate(e.target.value)} />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={savingHoliday}><Plus size={14} /> Add</button>
                </form>
                <div className="stack">
                  {upcomingHolidays.length === 0 ? (
                    <div className="empty-state">No upcoming holidays. Add one above.</div>
                  ) : (
                    upcomingHolidays.map((h) => {
                      const d = new Date(h.holiday_date + 'T00:00:00');
                      return (
                        <div key={h.id} className="list-row">
                          <span className="date-chip">
                            <span className="date-chip-month" style={{ display: 'block' }}>{d.toLocaleDateString('en-IN', { month: 'short' })}</span>
                            <span className="date-chip-day tabular-nums" style={{ display: 'block' }}>{d.getDate()}</span>
                          </span>
                          <span className="list-row-main">
                            <span className="list-row-title" style={{ display: 'block' }}>{h.name}</span>
                            <span className="list-row-meta" style={{ display: 'block' }}>{d.toLocaleDateString('en-IN', { weekday: 'long' })} · {(h as HolidayRow & { region?: string }).region || 'All offices'}</span>
                          </span>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Delete ${h.name}`}
                            onClick={async () => {
                              try {
                                await holidaysService.deleteHoliday(h.id);
                                await loadData();
                                flashNotice(`${h.name} removed from the calendar.`);
                              } catch (err: any) {
                                setActionError(err?.message || 'Could not delete holiday');
                              }
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <div className="atlas-card">
              <div className="card-header">
                <div>
                  <h2>Approved time off</h2>
                  <p className="card-sub">{calendarLeaves.length} scheduled</p>
                </div>
              </div>
              <div className="card-body stack">
                {calendarLeaves.length === 0 ? (
                  <div className="empty-state">No approved leave scheduled.</div>
                ) : (
                  calendarLeaves.map((cl) => (
                    <div key={cl.id} className="list-row">
                      <UserAvatar name={cl.requesterName} src={cl.requesterAvatar} size={34} />
                      <span className="list-row-main">
                        <span className="list-row-title" style={{ display: 'block' }}>{cl.requesterName}</span>
                        <span className="list-row-meta" style={{ display: 'block' }}>{cl.departmentName}</span>
                      </span>
                      <span className="badge badge-navy">{LEAVE_LABEL[cl.leave_type || ''] || 'Leave'}</span>
                      <span className="tabular-nums" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                        {fmtShort(cl.start_date)} – {fmtShort(cl.end_date)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ONBOARDING */}
        {activeTab === 'onboarding' && (
          <>
            <div className="section-heading">
              <div>
                <h2>Onboarding</h2>
                <p>{activeOnboardings.length} in progress · {onboardings.length - activeOnboardings.length} complete</p>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowNewOnboardingModal(true)}><UserPlus size={14} /> Start onboarding</button>
            </div>
            {renderChecklistCards(onboardings, 'on')}
          </>
        )}

        {/* OFFBOARDING */}
        {activeTab === 'offboarding' && (
          <>
            <div className="section-heading">
              <div>
                <h2>Exits</h2>
                <p>{activeOffboardings.length} in progress · {offboardings.length - activeOffboardings.length} complete</p>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowNewOffboardingModal(true)}><UserMinus size={14} /> Schedule exit</button>
            </div>
            {renderChecklistCards(offboardings, 'off')}
          </>
        )}

        {/* ACTIVITY */}
        {activeTab === 'activity' && (
          <div className="atlas-card">
            <div className="card-header">
              <div>
                <h2>HR activity</h2>
                <p className="card-sub">Last 30 actions</p>
              </div>
            </div>
            <div className="card-body">
              {activityLogs.length === 0 ? (
                <div className="empty-state">No HR events recorded yet.</div>
              ) : (
                <div className="timeline">
                  {activityLogs.map((act) => (
                    <div key={act.id} className="timeline-item">
                      <span className="timeline-dot"><Activity size={13} /></span>
                      <div className="timeline-body">
                        <strong>{act.actorName}</strong> {humanAction(act.action)}
                        {act.details && (
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: 3 }}>
                            {[
                              act.details.reason && `Reason: ${act.details.reason}`,
                              act.details.startDate && `Starts ${fmtShort(act.details.startDate)}`,
                              act.details.lastWorkingDate && `Last day ${fmtShort(act.details.lastWorkingDate)}`,
                              act.details.decision && `Decision: ${act.details.decision}`,
                              act.details.comment && `“${act.details.comment}”`,
                            ].filter(Boolean).join(' · ')}
                          </div>
                        )}
                        <div className="timeline-time">{new Date(act.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* EMPLOYEE HR RECORD DRAWER */}
      <AtlasDialog
        isOpen={Boolean(selectedEmployee)}
        onClose={() => setSelectedEmployee(null)}
        title="Employee HR Record"
        subtitle={selectedEmployee ? `${selectedEmployee.name} · ${selectedEmployee.email}` : undefined}
        maxWidth={540}
      >
        {selectedEmployee && (
          <div>
            <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 18, paddingBottom: 14, borderBottom: '1px solid var(--border-subtle)' }}>
              <UserAvatar name={selectedEmployee.name} src={selectedEmployee.avatar} size={52} />
              <div>
                <h2 style={{ fontSize: '1.05rem', margin: 0 }}>{selectedEmployee.name}</h2>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{selectedEmployee.email}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  <span className="badge badge-navy">{selectedEmployee.role}</span>
                  <span className="badge badge-yellow">{selectedEmployee.lifecycleStatus}</span>
                </div>
              </div>
            </div>

            {!editingProfile ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ fontSize: '0.9rem', margin: 0 }}>Operational Details</h3>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingProfile(true)}>
                    <Edit3 size={12} />
                    <span>Edit Profile</span>
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: '0.84rem' }}>
                  <div>
                    <span className="atlas-label">Job Title</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.title}</span>
                  </div>
                  <div>
                    <span className="atlas-label">Department</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.departmentName}</span>
                  </div>
                  <div>
                    <span className="atlas-label">Team</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.teamName}</span>
                  </div>
                  <div>
                    <span className="atlas-label">Manager</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.managerName || 'Unassigned'}</span>
                  </div>
                  <div>
                    <span className="atlas-label">Joined Date</span>
                    <span className="font-mono" style={{ fontWeight: 600 }}>{selectedEmployee.joinedDate || '—'}</span>
                  </div>
                  <div>
                    <span className="atlas-label">Location</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.location}</span>
                  </div>
                  <div>
                    <span className="atlas-label">Phone</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.phone || '—'}</span>
                  </div>
                  <div>
                    <span className="atlas-label">Work Hours</span>
                    <span style={{ fontWeight: 600 }}>{selectedEmployee.workHours || '—'}</span>
                  </div>
                </div>

                <div style={{ marginTop: 10, paddingTop: 14, borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h3 style={{ fontSize: '0.88rem', marginBottom: 4 }}>HR Lifecycle Actions</h3>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setOnaUserId(selectedEmployee.id);
                      setShowNewOnboardingModal(true);
                      setSelectedEmployee(null);
                    }}
                  >
                    <UserPlus size={13} />
                    <span>Initiate Onboarding Checklist</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ justifyContent: 'flex-start', color: 'var(--atlas-danger-strong)', borderColor: 'color-mix(in oklab, var(--status-danger) 35%, transparent)' }}
                    onClick={() => {
                      setOffUserId(selectedEmployee.id);
                      setShowNewOffboardingModal(true);
                      setSelectedEmployee(null);
                    }}
                  >
                    <UserMinus size={13} />
                    <span>Schedule Offboarding / Exit Handover</span>
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label htmlFor={`${baseId}-edit-title`} className="atlas-label">Job Title</label>
                  <input id={`${baseId}-edit-title`} type="text" className="atlas-input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label htmlFor={`${baseId}-edit-dept`} className="atlas-label">Department</label>
                    <select id={`${baseId}-edit-dept`} className="atlas-select" value={editDeptId} onChange={(e) => setEditDeptId(e.target.value)}>
                      <option value="">Unassigned</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`${baseId}-edit-team`} className="atlas-label">Team</label>
                    <select id={`${baseId}-edit-team`} className="atlas-select" value={editTeamId} onChange={(e) => setEditTeamId(e.target.value)}>
                      <option value="">Unassigned</option>
                      {teams.filter((t) => !editDeptId || t.department_id === editDeptId).map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor={`${baseId}-edit-mgr`} className="atlas-label">Manager</label>
                  <select id={`${baseId}-edit-mgr`} className="atlas-select" value={editManagerId} onChange={(e) => setEditManagerId(e.target.value)}>
                    <option value="">No Manager</option>
                    {employees.filter((e) => e.id !== selectedEmployee.id).map((e) => (
                      <option key={e.id} value={e.id}>{e.name} ({e.title})</option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label htmlFor={`${baseId}-edit-life`} className="atlas-label">Lifecycle State</label>
                    <select id={`${baseId}-edit-life`} className="atlas-select" value={editLifecycle} onChange={(e) => setEditLifecycle(e.target.value as any)}>
                      <option value="joined">Joined</option>
                      <option value="onboarding">Onboarding</option>
                      <option value="active">Active Staff</option>
                      <option value="on_leave">On Leave</option>
                      <option value="offboarding">Offboarding</option>
                      <option value="exited">Exited</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`${baseId}-edit-acc`} className="atlas-label">Account Status</label>
                    <select id={`${baseId}-edit-acc`} className="atlas-select" value={editAccountStatus} disabled={!isAdmin} onChange={(e) => setEditAccountStatus(e.target.value)}>
                      <option value="active">Active</option>
                      <option value="pending">Pending</option>
                      <option value="deactivated">Deactivated</option>
                    </select>
                    {!isAdmin && <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Only Admins may change account status.</span>}
                  </div>
                </div>
                <div>
                  <label htmlFor={`${baseId}-edit-phone`} className="atlas-label">Phone Number</label>
                  <input id={`${baseId}-edit-phone`} type="text" className="atlas-input" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 8 }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingProfile(false)} disabled={savingProfile}>
                    Cancel
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveProfile} disabled={savingProfile}>
                    {savingProfile && <Loader2 size={13} className="animate-spin" />}
                    <span>Save HR Record</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </AtlasDialog>

      {/* ONBOARDING CHECKLIST DIALOG */}
      <AtlasDialog
        isOpen={Boolean(selectedOnboarding)}
        onClose={() => setSelectedOnboarding(null)}
        title="Onboarding Checklist"
        subtitle={selectedOnboarding ? `${selectedOnboarding.employeeName} · ${selectedOnboarding.employeeTitle}` : undefined}
        maxWidth={520}
      >
        {selectedOnboarding && (
          <div>
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 6 }}>
                <span style={{ fontWeight: 700 }}>Completion Progress</span>
                <span className="font-mono" style={{ fontWeight: 700, color: 'var(--atlas-success-strong)' }}>
                  {selectedOnboarding.progressPct}%
                </span>
              </div>
              <div className="progress-bar-container">
                <div className="progress-fill" style={{ width: `${selectedOnboarding.progressPct}%` }} />
              </div>
            </div>

            <h3 style={{ fontSize: '0.88rem', marginBottom: 10 }}>Milestones &amp; Verifiable Tasks</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {selectedOnboarding.items.map((item) => (
                <label
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '0.65rem 0.85rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle)',
                    background: item.completed ? 'var(--status-active-bg)' : 'var(--surface-subtle)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={item.completed}
                    onChange={() => handleToggleOnboardingItem(item.id, item.completed)}
                    style={{ width: 16, height: 16 }}
                  />
                  <span style={{ fontSize: '0.84rem', color: item.completed ? 'var(--text-secondary)' : 'var(--text-primary)', textDecoration: item.completed ? 'line-through' : 'none' }}>
                    {item.title}
                  </span>
                </label>
              ))}
            </div>

            {selectedOnboarding.notes && (
              <div style={{ marginTop: 16, padding: 12, background: 'var(--surface-subtle)', borderRadius: 8 }}>
                <span className="atlas-label">Notes</span>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0 }}>{selectedOnboarding.notes}</p>
              </div>
            )}
          </div>
        )}
      </AtlasDialog>

      {/* OFFBOARDING CHECKLIST DIALOG */}
      <AtlasDialog
        isOpen={Boolean(selectedOffboarding)}
        onClose={() => setSelectedOffboarding(null)}
        title="Offboarding & Exit Handover"
        subtitle={selectedOffboarding ? `${selectedOffboarding.employeeName} · Last Day: ${selectedOffboarding.last_working_date}` : undefined}
        maxWidth={520}
      >
        {selectedOffboarding && (
          <div>
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 6 }}>
                <span style={{ fontWeight: 700 }}>Handover Progress</span>
                <span className="font-mono" style={{ fontWeight: 700, color: 'var(--accent-gold-bright)' }}>
                  {selectedOffboarding.progressPct}%
                </span>
              </div>
              <div className="progress-bar-container">
                <div className="progress-fill" style={{ width: `${selectedOffboarding.progressPct}%` }} />
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {selectedOffboarding.items.map((item) => (
                <label
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '0.65rem 0.85rem',
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle)',
                    background: item.completed ? 'var(--status-active-bg)' : 'var(--surface-subtle)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={item.completed}
                    onChange={() => handleToggleOffboardingItem(item.id, item.completed)}
                    style={{ width: 16, height: 16 }}
                  />
                  <span style={{ fontSize: '0.84rem', color: item.completed ? 'var(--text-secondary)' : 'var(--text-primary)', textDecoration: item.completed ? 'line-through' : 'none' }}>
                    {item.title}
                  </span>
                </label>
              ))}
            </div>

            {selectedOffboarding.reason && (
              <div style={{ marginTop: 14, padding: 12, background: 'var(--surface-subtle)', borderRadius: 8 }}>
                <span className="atlas-label">Reason</span>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: 0 }}>{selectedOffboarding.reason}</p>
              </div>
            )}

            {selectedOffboarding.status !== 'completed' && (
              <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={finalizingOffboarding}
                  onClick={handleFinalizeOffboarding}
                  style={{ width: '100%', background: 'var(--atlas-danger-strong)', borderColor: 'var(--atlas-danger-strong)', color: '#FFFFFF' }}
                >
                  {finalizingOffboarding ? <Loader2 size={14} className="animate-spin" /> : <UserMinus size={14} />}
                  <span>Finalize Exit &amp; Deactivate Account</span>
                </button>
              </div>
            )}
          </div>
        )}
      </AtlasDialog>

      {/* LEAVE DECISION DIALOG */}
      <AtlasDialog
        isOpen={Boolean(leaveDecisionModal)}
        onClose={() => !deciding && setLeaveDecisionModal(null)}
        title={leaveDecisionModal?.type === 'approved' ? 'Approve Leave Request' : 'Reject Leave Request'}
        subtitle={leaveDecisionModal ? `Record decision for ${leaveDecisionModal.name}. A notification will be dispatched automatically.` : undefined}
        maxWidth={420}
      >
        {leaveDecisionModal && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label htmlFor={`${baseId}-leave-note`} className="atlas-label">Optional Review Comment</label>
              <textarea
                id={`${baseId}-leave-note`}
                className="atlas-textarea"
                value={decisionComment}
                onChange={(e) => setDecisionComment(e.target.value)}
                placeholder="e.g. Approved as discussed with lead."
                rows={3}
              />
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setLeaveDecisionModal(null)} disabled={deciding}>
                Cancel
              </button>
              <button
                type="button"
                className={`btn btn-sm ${leaveDecisionModal.type === 'approved' ? 'btn-primary' : 'btn-outline'}`}
                onClick={handleDecideLeave}
                disabled={deciding}
                style={leaveDecisionModal.type === 'rejected' ? { color: 'var(--atlas-danger-strong)', borderColor: 'color-mix(in oklab, var(--status-danger) 35%, transparent)' } : {}}
              >
                {deciding && <Loader2 size={13} className="animate-spin" />}
                <span>Confirm {leaveDecisionModal.type === 'approved' ? 'Approval' : 'Rejection'}</span>
              </button>
            </div>
          </div>
        )}
      </AtlasDialog>

      {/* NEW ONBOARDING DIALOG */}
      <AtlasDialog
        isOpen={showNewOnboardingModal}
        onClose={() => !savingOnboarding && setShowNewOnboardingModal(false)}
        title="Initiate Employee Onboarding"
        maxWidth={440}
      >
        <form onSubmit={handleCreateOnboarding} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label htmlFor={`${baseId}-onb-emp`} className="atlas-label">Select Employee *</label>
            <select id={`${baseId}-onb-emp`} className="atlas-select" value={onaUserId} onChange={(e) => setOnaUserId(e.target.value)} required>
              <option value="">Choose an employee…</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name} ({e.email})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${baseId}-onb-date`} className="atlas-label">Start Date *</label>
            <input id={`${baseId}-onb-date`} type="date" className="atlas-input" value={onaStartDate} onChange={(e) => setOnaStartDate(e.target.value)} required />
          </div>
          <div>
            <label htmlFor={`${baseId}-onb-notes`} className="atlas-label">Onboarding Notes</label>
            <textarea
              id={`${baseId}-onb-notes`}
              className="atlas-textarea"
              value={onaNotes}
              onChange={(e) => setOnaNotes(e.target.value)}
              placeholder="e.g. Remote setup, equipment shipment, orientation mentor."
              rows={3}
            />
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 6 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowNewOnboardingModal(false)} disabled={savingOnboarding}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={savingOnboarding || !onaUserId}>
              {savingOnboarding && <Loader2 size={13} className="animate-spin" />}
              <span>Create Checklist</span>
            </button>
          </div>
        </form>
      </AtlasDialog>

      {/* NEW OFFBOARDING DIALOG */}
      <AtlasDialog
        isOpen={showNewOffboardingModal}
        onClose={() => !savingOffboarding && setShowNewOffboardingModal(false)}
        title="Schedule Employee Offboarding"
        maxWidth={440}
      >
        <form onSubmit={handleCreateOffboarding} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label htmlFor={`${baseId}-off-emp`} className="atlas-label">Select Employee *</label>
            <select id={`${baseId}-off-emp`} className="atlas-select" value={offUserId} onChange={(e) => setOffUserId(e.target.value)} required>
              <option value="">Choose departing employee…</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name} ({e.title})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${baseId}-off-date`} className="atlas-label">Last Working Date *</label>
            <input id={`${baseId}-off-date`} type="date" className="atlas-input" value={offLastDate} onChange={(e) => setOffLastDate(e.target.value)} required />
          </div>
          <div>
            <label htmlFor={`${baseId}-off-reason`} className="atlas-label">Reason for Departure</label>
            <input id={`${baseId}-off-reason`} type="text" className="atlas-input" value={offReason} onChange={(e) => setOffReason(e.target.value)} placeholder="e.g. Resignation, end of contract, transition." />
          </div>
          <div>
            <label htmlFor={`${baseId}-off-notes`} className="atlas-label">Handover Notes</label>
            <textarea id={`${baseId}-off-notes`} className="atlas-textarea" value={offNotes} onChange={(e) => setOffNotes(e.target.value)} placeholder="e.g. Handover repo access, transition ongoing sprint tasks." rows={2} />
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 6 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowNewOffboardingModal(false)} disabled={savingOffboarding}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={savingOffboarding || !offUserId}
              style={{ background: 'var(--atlas-danger-strong)', borderColor: 'var(--atlas-danger-strong)', color: '#FFFFFF' }}
            >
              {savingOffboarding && <Loader2 size={13} className="animate-spin" />}
              <span>Start Exit Handover</span>
            </button>
          </div>
        </form>
      </AtlasDialog>
    </div>
  );
};
