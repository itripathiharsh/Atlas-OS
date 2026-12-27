import React, { useState, useEffect, useCallback } from 'react';
import {
  Plane,
  CalendarDays,
  Clock,
  CheckCircle2,
  AlertCircle,
  X,
  Loader2,
  Inbox,
  Plus,
  RefreshCw,
  Sun,
  ChevronLeft,
  ChevronRight,
  Wallet
} from 'lucide-react';
import { leaveService, holidaysService, computeWorkingDays, leaveRangesOverlap } from '../services/calendarLeaveService';
import { hrms2026Service, LeaveBalanceItem } from '../services/hrms2026Service';
import { useAuth } from '../context/AuthContext';
import { AtlasDialog } from '../components/AtlasDialog';
import { LeaveOpsPanel } from '../components/leave/LeaveOpsPanel';
import { useLeaveDays } from '../lib/useLeaveDays';
import { formatDay, getLocalDateString } from '../lib/dateUtils';
import { daysText, leaveLeft, leaveName, LEAVE_NAMES, LEAVE_TYPES, YEARLY_LEAVE } from '../lib/leaveTypes';
import { isDayOff, useWorkWeek, type WorkWeek } from '../lib/workWeek';
import { LeaveRequestRow, LeaveStatus, LeaveType, HolidayRow } from '../types/database';

interface LeaveScreenProps {
  navigate?: (path: string) => void;
}

type MyLeaveRow = LeaveRequestRow & { reviewerName?: string | null };

const STATUS_WORD: Record<LeaveStatus, string> = { pending: 'Waiting', approved: 'Approved', rejected: 'Declined', cancelled: 'Cancelled' };
const datesText = (r: { start_date: string; end_date: string }) => (r.start_date === r.end_date ? formatDay(r.start_date) : `${formatDay(r.start_date)} to ${formatDay(r.end_date)}`);

const STATUS_BADGE: Record<LeaveStatus, string> = {
  pending: 'badge-yellow',
  approved: 'badge-success',
  rejected: 'badge-danger',
  cancelled: 'badge-outline'
};

function isOnLeaveToday(r: LeaveRequestRow, todayStr: string): boolean {
  return r.status === 'approved' && r.start_date <= todayStr && r.end_date >= todayStr;
}

/**
 * Visual classification for the monthly leave calendar.
 * Precedence: day off → org holiday → approved leave → pending leave → working.
 * Days off match computeWorkingDays (the company's working week) so the colors
 * and the "working days" counter can never disagree.
 */
type CalendarDayKind = 'weekend' | 'holiday' | 'approved' | 'pending' | 'work';

function classifyCalendarDay(
  iso: string,
  holidays: HolidayRow[],
  requests: MyLeaveRow[],
  week: WorkWeek[]
): CalendarDayKind {
  if (isDayOff(iso, week)) {
    if (holidays.some(h => h.holiday_date === iso)) return 'holiday';
    return 'weekend';
  }
  if (holidays.some(h => h.holiday_date === iso)) return 'holiday';
  if (requests.some(r => r.status === 'approved' && iso >= r.start_date && iso <= r.end_date)) return 'approved';
  if (requests.some(r => r.status === 'pending' && iso >= r.start_date && iso <= r.end_date)) return 'pending';
  return 'work';
}

export const LeaveScreen: React.FC<LeaveScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const { week } = useWorkWeek();
  const [requests, setRequests] = useState<MyLeaveRow[]>([]);
  const [balances, setBalances] = useState<LeaveBalanceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Monthly calendar state
  const [calMonth, setCalMonth] = useState<Date>(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  /** Day the user tapped on the calendar — shows its leave details when one exists. */
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);

  // Apply-for-leave modal state
  const [applyOpen, setApplyOpen] = useState(false);
  const [fType, setFType] = useState<LeaveType>('annual');
  const [fStart, setFStart] = useState('');
  const [fEnd, setFEnd] = useState('');
  const [fReason, setFReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);

  // Per-row action state
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const todayStr = getLocalDateString();

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [mine, quotaList] = await Promise.all([
        leaveService.getMyLeaveRequestsWithReviewer(),
        user?.id ? hrms2026Service.getLeaveBalances(user.id).catch(() => []) : Promise.resolve([])
      ]);
      setRequests(mine || []);
      setBalances(quotaList || []);
    } catch (e: any) {
      setLoadError(e?.message || 'Failed to load your leave requests.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadRequests();
    // Live updates: pending → approved/rejected appear without refresh.
    const unsubscribe = leaveService.subscribeToMyLeaveRequests(() => {
      loadRequests();
    });
    return unsubscribe;
  }, [loadRequests]);

  useEffect(() => {
    holidaysService.getHolidays()
      .then(setHolidays)
      .catch(() => setHolidays([])); // calendar still fully functional without holidays
  }, []);

  // ---- Derived summary metrics (only real stored data — no invented balances)
  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const approvedUpcoming = requests
    .filter((r) => r.status === 'approved' && r.start_date > todayStr)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  const holidayToday = holidays.find((h) => h.holiday_date === todayStr)?.name;
  const dayOffToday = isDayOff(todayStr, week);
  // Leave agreed one by one (maternity and so on) only shows once it is used or given.
  const shownBalances = LEAVE_TYPES.map((t) => balances.find((b) => b.leave_type === t))
    .filter((b): b is LeaveBalanceItem => Boolean(b) && (YEARLY_LEAVE.includes(b!.leave_type) || Number(b!.total_days) > 0 || Number(b!.used_days) > 0));
  const onLeaveToday = requests.find((r) => isOnLeaveToday(r, todayStr)) || null;

  // Working days preview inside the form
  const workingDays = useLeaveDays(user?.id, fStart, fEnd, week);
  const calendarDays =
    fStart && fEnd && new Date(fEnd) >= new Date(fStart)
      ? Math.round((new Date(fEnd).getTime() - new Date(fStart).getTime()) / 86400000) + 1
      : 0;

  // Conflict preview against own active requests
  const conflicting = fStart && fEnd
    ? requests.find(
        (r) =>
          (r.status === 'pending' || r.status === 'approved') &&
          leaveRangesOverlap(fStart, fEnd, r.start_date, r.end_date)
      )
    : null;

  // ---- Monthly leave calendar ------------------------------------------------
  const todayIso = todayStr;
  const calYear = calMonth.getFullYear();
  const calMonthIdx = calMonth.getMonth();
  const monthLabel = calMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

  /** Monday-first month grid with leading nulls for alignment. */
  const calendarCells: (Date | null)[] = (() => {
    const first = new Date(calYear, calMonthIdx, 1);
    const lead = (first.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(calYear, calMonthIdx + 1, 0).getDate();
    const cells: (Date | null)[] = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(calYear, calMonthIdx, d));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  })();

  const isoOf = (d: Date) => getLocalDateString(d);

  const DAY_STYLES: Record<CalendarDayKind, React.CSSProperties> = {
    work: { background: 'var(--atlas-white)', color: 'var(--atlas-navy)', borderColor: 'var(--atlas-grey)' },
    weekend: { background: 'var(--atlas-surface-muted)', color: 'var(--atlas-text-muted)', borderColor: 'transparent' },
    holiday: { background: 'color-mix(in oklab, var(--status-info) 12%, transparent)', color: 'var(--status-info)', borderColor: 'color-mix(in oklab, var(--status-info) 35%, transparent)' },
    approved: { background: 'color-mix(in oklab, var(--status-active) 16%, transparent)', color: 'var(--atlas-success-strong)', borderColor: 'color-mix(in oklab, var(--status-active) 45%, transparent)' },
    pending: { background: 'color-mix(in oklab, var(--accent-gold-bright) 18%, transparent)', color: 'var(--atlas-warning-strong)', borderColor: 'color-mix(in oklab, var(--accent-gold-bright) 50%, transparent)' }
  };

  /** Requests (any status) whose range covers the clicked day. */
  const requestsOnDay = selectedDayIso
    ? requests.filter((r) => selectedDayIso >= r.start_date && selectedDayIso <= r.end_date)
    : [];

  const handleCalDayClick = (d: Date) => {
    const iso = isoOf(d);
    const hasLeave = requests.some((r) => iso >= r.start_date && iso <= r.end_date);
    // Only days that carry a leave record reveal details; everything else is inert.
    setSelectedDayIso(hasLeave ? iso : null);
  };

  const legend: { kind: CalendarDayKind; label: string }[] = [
    { kind: 'work', label: 'Working day' },
    { kind: 'weekend', label: 'Day off' },
    { kind: 'holiday', label: 'Holiday' },
    { kind: 'pending', label: 'Leave waiting' },
    { kind: 'approved', label: 'Leave approved' }
  ];

  /** Days still free for one kind of leave, or null when it has no fixed number of days. */
  const limitOf = (type: LeaveType): number | null => {
    const b = balances.find((x) => x.leave_type === type);
    return type !== 'unpaid' && b && Number(b.total_days) > 0 ? leaveLeft(b) : null;
  };

  const resetForm = () => {
    setFType('annual');
    setFStart('');
    setFEnd('');
    setFReason('');
    setSubmitError(null);
  };

  const validateForm = (): string | null => {
    if (!fStart) return 'Start date is required.';
    if (!fEnd) return 'End date is required.';
    if (isNaN(new Date(fStart).getTime()) || isNaN(new Date(fEnd).getTime())) return 'Invalid date provided.';
    if (new Date(fEnd) < new Date(fStart)) return 'The last day is before the first day.';
    if (!fReason.trim()) return 'A reason is required.';
    if (calendarDays === 0) return 'Selected date range is not valid.';
    if (conflicting) {
      return `You already have ${conflicting.status === 'approved' ? 'approved leave' : 'a request waiting'} for ${datesText(conflicting)}.`;
    }
    if (workingDays === 0) return 'These days are already days off or holidays, so no leave is needed.';
    const left = limitOf(fType);
    if (left !== null && workingDays > left) return `You have ${daysText(left)} of ${leaveName(fType).toLowerCase()} left and this needs ${daysText(workingDays)}. Ask for fewer days, or use unpaid leave for the rest.`;
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      setSubmitError(validationError);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await leaveService.submitLeave({
        leaveType: fType,
        reason: fReason.trim(),
        startDate: fStart,
        endDate: fEnd
      });
      setApplyOpen(false);
      resetForm();
      setSubmitNotice(
        'Your request is sent. You will get a notification when it is answered.'
      );
      setTimeout(() => setSubmitNotice(null), 6000);
      await loadRequests();
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to submit leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: string) => {
    if (!window.confirm('Withdraw this leave request?')) return;
    setCancellingId(id);
    setActionError(null);
    try {
      await leaveService.cancelLeave(id);
      await loadRequests();
    } catch (e: any) {
      setActionError(e?.message || 'Failed to cancel this request.');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <span className="badge badge-yellow">Leave</span>
            </div>
            <h1 className="hero-title">Time <em>off</em></h1>
            <p className="hero-subtitle">
              The leave you have left, your requests and the holidays.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {navigate && (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/attendance')} style={{ background: 'rgba(255,255,255,0.08)', color: '#FFFFFF', borderColor: 'rgba(255,255,255,0.22)' }}>
                <Clock size={14} />
                <span>Attendance</span>
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => { setApplyOpen(true); setSubmitError(null); }}>
              <Plus size={14} />
              <span>Apply for Leave</span>
            </button>
          </div>
        </div>
      </section>

      <div className="page-container">

      {/* Submission notice */}
      {submitNotice && (
        <div style={{ padding: '10px 14px', borderRadius: 8, background: 'var(--status-active-bg)', border: '1px solid color-mix(in oklab, var(--status-active) 30%, transparent)', color: 'var(--atlas-success-strong)', fontSize: 13, marginBottom: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
          <CheckCircle2 size={15} />
          <span>{submitNotice}</span>
        </div>
      )}

      {/* Action error */}
      {actionError && (
        <div style={{ padding: '10px 14px', borderRadius: 8, background: 'var(--status-danger-bg)', border: '1px solid color-mix(in oklab, var(--status-danger) 25%, transparent)', color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
          <AlertCircle size={15} />
          <span>{actionError}</span>
        </div>
      )}

      {shownBalances.length > 0 && (
        <div className="kpi-grid">
          {shownBalances.map((b) => {
            const pct = Number(b.total_days) > 0 ? Math.min(100, Math.round(((Number(b.used_days) + Number(b.pending_days)) / Number(b.total_days)) * 100)) : 0;
            return (
              <div key={b.id} className="kpi-card">
                <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>{leaveName(b.leave_type)}</span>
                  <Wallet size={13} color="var(--accent-indigo)" />
                </div>
                <div className="kpi-value tabular-nums" style={{ color: 'var(--atlas-navy)' }}>
                  {b.total_days > 0 ? `${daysText(leaveLeft(b))} left` : `${daysText(b.used_days)} taken`}
                </div>
                {b.total_days > 0 && (
                  <div className="progress-bar-container" style={{ marginTop: 2 }}>
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                )}
                <div className="kpi-meta tabular-nums">
                  {b.total_days > 0
                    ? `${Number(b.used_days)} taken · ${Number(b.pending_days)} waiting · ${Number(b.total_days)} this year`
                    : b.leave_type === 'unpaid' ? 'Taken from your salary' : 'Agreed with HR'}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Summary cards */}
      <div className="kpi-grid" style={{ marginBottom: 24 }}>
        <div className="kpi-card">
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <span>Waiting for an answer</span>
            <Clock size={12} color="var(--atlas-warning-strong)" />
          </div>
          <div className="kpi-value tabular-nums" style={{ color: pendingCount > 0 ? 'var(--atlas-warning-strong)' : 'var(--atlas-text-secondary)' }}>
            {loading ? '…' : pendingCount}
          </div>
          <div className="kpi-meta">with your approver</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <span>Approved, coming up</span>
            <CalendarDays size={12} color="var(--atlas-success-strong)" />
          </div>
          <div className="kpi-value tabular-nums" style={{ color: approvedUpcoming.length > 0 ? 'var(--atlas-success-strong)' : 'var(--atlas-text-secondary)' }}>
            {loading ? '…' : approvedUpcoming.length}
          </div>
          <div className="kpi-meta">
            {approvedUpcoming.length > 0
              ? `Next: ${formatDay(approvedUpcoming[0].start_date)}`
              : 'No time away planned'}
          </div>
        </div>

        <div className="kpi-card" style={{ borderColor: onLeaveToday ? 'color-mix(in oklab, var(--status-info) 40%, transparent)' : undefined }}>
          <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <span>Today</span>
            <Sun size={12} color="var(--atlas-info-strong)" />
          </div>
          <div className="kpi-value" style={{ fontSize: 19, color: onLeaveToday ? 'var(--atlas-info-strong)' : 'var(--atlas-text-secondary)' }}>
            {loading ? '…' : onLeaveToday ? 'You are on leave' : holidayToday ? 'Holiday' : dayOffToday ? 'Day off' : 'Working day'}
          </div>
          <div className="kpi-meta">
            {onLeaveToday ? onLeaveToday.end_date === todayStr ? 'Back on your next working day' : `Until ${formatDay(onLeaveToday.end_date)}` : holidayToday || (dayOffToday ? 'No leave needed' : 'You are not on leave')}
          </div>
        </div>
      </div>

      {/* Monthly leave calendar */}
      <div className="atlas-card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CalendarDays size={17} color="var(--atlas-navy)" />
            <h3 style={{ fontSize: 15 }}>Month</h3>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => { setCalMonth(new Date(calYear, calMonthIdx - 1, 1)); setSelectedDayIso(null); }}
              title="Previous month"
            >
              <ChevronLeft size={15} />
            </button>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)', minWidth: 130, textAlign: 'center' }}>
              {monthLabel}
            </span>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => { setCalMonth(new Date(calYear, calMonthIdx + 1, 1)); setSelectedDayIso(null); }}
              title="Next month"
            >
              <ChevronRight size={15} />
            </button>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                const d = new Date();
                setCalMonth(new Date(d.getFullYear(), d.getMonth(), 1));
                setSelectedDayIso(null);
              }}
              style={{ marginLeft: 6, fontSize: 12 }}
            >
              Today
            </button>
          </div>
        </div>
        <div className="card-body">
          {/* Weekday header — Monday first */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, marginBottom: 6 }}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} style={{ textAlign: 'center', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--atlas-text-secondary)' }}>
                {d}
              </div>
            ))}
          </div>

          {/* Day grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
            {calendarCells.map((d, i) => {
              if (!d) return <div key={`pad-${i}`} />;
              const iso = isoOf(d);
              const kind = classifyCalendarDay(iso, holidays, requests, week);
              const isToday = iso === todayIso;
              const isSelected = iso === selectedDayIso;
              const hasLeave = requests.some((r) => iso >= r.start_date && iso <= r.end_date);
              const style = DAY_STYLES[kind];
              return (
                <div
                  key={iso}
                  onClick={() => handleCalDayClick(d)}
                  title={
                    kind === 'approved'
                      ? 'Approved leave — click for details'
                      : kind === 'pending'
                        ? 'Leave pending approval — click for details'
                        : kind === 'holiday'
                          ? holidays.find(h => h.holiday_date === iso)?.name || 'Holiday'
                          : kind === 'weekend'
                            ? 'Weekly off'
                            : hasLeave
                              ? 'Click for details'
                              : undefined
                  }
                  style={{
                    position: 'relative',
                    minHeight: 52,
                    borderRadius: 8,
                    border: style.borderColor ? `1px solid ${style.borderColor}` : '1px solid transparent',
                    background: style.background,
                    color: style.color,
                    padding: '6px 8px',
                    fontSize: 12.5,
                    fontWeight: kind === 'work' || kind === 'weekend' ? 600 : 700,
                    cursor: hasLeave ? 'pointer' : 'default',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    boxShadow: isToday
                      ? '0 0 0 2px var(--atlas-navy)'
                      : isSelected
                        ? '0 0 0 2px color-mix(in oklab, var(--accent-gold-bright) 90%, transparent)'
                        : undefined,
                    transition: 'border-color 0.15s, box-shadow 0.15s'
                  }}
                >
                  <span>{d.getDate()}</span>
                  {isToday && (
                    <span style={{ fontSize: 9, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--atlas-navy)' }}>
                      Today
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Selected-day leave details */}
          {selectedDayIso && requestsOnDay.length > 0 && (
            <div style={{ marginTop: 12, padding: '12px 14px', borderRadius: 8, border: '1px solid color-mix(in oklab, var(--accent-gold-bright) 40%, transparent)', background: 'color-mix(in oklab, var(--accent-gold-bright) 5%, transparent)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--atlas-navy)' }}>
                  Leave on {new Date(selectedDayIso + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => setSelectedDayIso(null)} title="Close">
                  <X size={14} />
                </button>
              </div>
              {requestsOnDay.map((r) => {
                const wd = Number(r.working_days_count ?? computeWorkingDays(r.start_date, r.end_date, week));
                return (
                  <div key={r.id} style={{ padding: '10px 12px', borderRadius: 6, background: 'var(--atlas-white)', border: '1px solid var(--atlas-grey)', marginBottom: requestsOnDay.length > 1 ? 8 : 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)' }}>{leaveName(r.leave_type)}</span>
                      <span className={`badge ${STATUS_BADGE[r.status]}`} >{STATUS_WORD[r.status]}</span>
                      <span style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)' }}>
                        {datesText(r)} · {wd} working day{wd === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--atlas-text-body)' }}>{r.reason}</div>
                    {r.review_comment && (
                      <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', fontStyle: 'italic', marginTop: 4 }}>
                        Note: “{r.review_comment}”
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Legend */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--atlas-grey)' }}>
            {legend.map((l) => {
              const s = DAY_STYLES[l.kind];
              return (
                <div key={l.label} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--atlas-text-secondary)' }}>
                  <span style={{
                    width: 12,
                    height: 12,
                    borderRadius: 3,
                    background: s.background,
                    border: `1px solid ${s.borderColor || s.color}`
                  }} />
                  <span>{l.label}</span>
                </div>
              );
            })}
            <span style={{ fontSize: 11.5, color: 'var(--atlas-text-muted)', marginLeft: 'auto' }}>
              Click a day with leave to see the request.
            </span>
          </div>
        </div>
      </div>

      {/* My Leave Requests */}
      <div className="atlas-card">
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Plane size={17} color="var(--atlas-navy)" />
            <h3 style={{ fontSize: 15 }}>My Leave Requests</h3>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={loadRequests} disabled={loading} style={{ gap: 6 }}>
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
        <div className="card-body">
          {loadError ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <AlertCircle size={28} style={{ margin: '0 auto 10px', color: 'var(--atlas-danger-strong)' }} />
              <p style={{ fontSize: 13, color: 'var(--atlas-danger-strong)', marginBottom: 14 }}>{loadError}</p>
              <button className="btn btn-outline btn-sm" onClick={loadRequests} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'color-mix(in oklab, var(--status-danger) 30%, transparent)' }}>Retry</button>
            </div>
          ) : loading && requests.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <Loader2 size={20} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
              <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 12.5 }}>Loading your requests…</p>
            </div>
          ) : requests.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center' }}>
              <Inbox size={32} style={{ margin: '0 auto 12px', opacity: 0.55 }} />
              <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: '0 0 4px' }}>
                No leave requests yet.
              </p>
              <p style={{ fontSize: 12.5, color: 'var(--atlas-text-muted)', margin: '0 0 16px' }}>
                Plan time away by submitting your first leave request.
              </p>
              <button className="btn btn-primary btn-sm" onClick={() => { setApplyOpen(true); }} style={{ gap: 6, margin: '0 auto' }}>
                <Plus size={14} />
                <span>Apply for Leave</span>
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {requests.map((r) => {
                const wd = Number(r.working_days_count ?? computeWorkingDays(r.start_date, r.end_date, week));
                return (
                  <div key={r.id} style={{ padding: '12px 14px', borderRadius: 8, border: '1px solid var(--atlas-grey)', background: 'var(--atlas-bg)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--atlas-navy)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span>{leaveName(r.leave_type)}</span>
                        <span className={`badge ${STATUS_BADGE[r.status]}`} >{STATUS_WORD[r.status]}</span>
                      </div>
                      {r.status === 'pending' && (
                        <button
                          className="btn btn-ghost btn-sm"
                          disabled={cancellingId === r.id}
                          onClick={() => handleCancel(r.id)}
                          style={{ gap: 4, color: 'var(--atlas-danger-strong)', fontSize: 12 }}
                        >
                          {cancellingId === r.id ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />}
                          <span>Cancel</span>
                        </button>
                      )}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', marginBottom: 4 }}>
                      {datesText(r)} · {wd} working day{wd === 1 ? '' : 's'}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--atlas-text-body)', marginBottom: 4 }}>{r.reason}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--atlas-text-muted)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <span>Submitted {new Date(r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                      {r.reviewed_at && (
                        <span>
                          · Decision {new Date(r.reviewed_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                          {r.reviewerName ? ` by ${r.reviewerName}` : ''}
                        </span>
                      )}
                    </div>
                    {r.review_comment && (
                      <div style={{ marginTop: 6, fontSize: 12, color: 'var(--atlas-text-secondary)', fontStyle: 'italic', background: 'var(--atlas-white)', border: '1px solid var(--atlas-grey)', borderRadius: 6, padding: '6px 10px' }}>
                        Note: “{r.review_comment}”
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Apply for Leave modal (native top-layer dialog) */}
      <AtlasDialog
        isOpen={applyOpen}
        onClose={() => { if (!submitting) { setApplyOpen(false); resetForm(); } }}
        title="Apply for Leave"
        subtitle="Your days off are not taken from your leave balance."
        maxWidth={520}
      >
        {submitError && (
          <div style={{ padding: '10px 12px', background: 'var(--status-danger-bg)', border: '1px solid color-mix(in oklab, var(--status-danger) 25%, transparent)', borderRadius: 8, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 14, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <AlertCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} />
            <span>{submitError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label htmlFor="leave-type-select" className="atlas-label">Leave Type</label>
            <select
              id="leave-type-select"
              className="atlas-select"
              value={fType}
              onChange={(e) => setFType(e.target.value as LeaveType)}
            >
              {LEAVE_TYPES.map((v) => (
                <option key={v} value={v}>{LEAVE_NAMES[v]}{limitOf(v) !== null ? ` (${daysText(limitOf(v)!)} left)` : ''}</option>
              ))}
            </select>
            {limitOf(fType) === null && (
              <span className="card-sub" style={{ display: 'block', marginTop: 5 }}>
                {fType === 'unpaid' ? 'These days are taken from your salary.' : 'There is no fixed number of days. HR agrees them with you.'}
              </span>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 12 }}>
            <div>
              <label htmlFor="leave-start-date" className="atlas-label">Start Date *</label>
              <input
                id="leave-start-date"
                className="atlas-input"
                type="date"
                required
                value={fStart}
                onChange={(e) => { setFStart(e.target.value); setSubmitError(null); }}
              />
            </div>
            <div>
              <label htmlFor="leave-end-date" className="atlas-label">End Date *</label>
              <input
                id="leave-end-date"
                className="atlas-input"
                type="date"
                required
                value={fEnd}
                min={fStart || undefined}
                onChange={(e) => { setFEnd(e.target.value); setSubmitError(null); }}
              />
            </div>
          </div>

          {fStart && fEnd && (
            calendarDays > 0 ? (
              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--atlas-navy)', background: 'var(--accent-gold-soft)', border: '1px solid color-mix(in oklab, var(--accent-gold-bright) 35%, transparent)', borderRadius: 8, padding: '8px 12px' }}>
                {workingDays} working day{workingDays === 1 ? '' : 's'} requested
                <span style={{ fontWeight: 500, color: 'var(--atlas-text-secondary)' }}> · {calendarDays} calendar day{calendarDays === 1 ? '' : 's'} (days off and holidays are not counted)</span>
              </div>
            ) : (
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--atlas-danger-strong)', display: 'flex', gap: 6, alignItems: 'center' }}>
                <AlertCircle size={13} /> The last day is before the first day.
              </div>
            )
          )}

          {conflicting && (
            <div style={{ fontSize: 12.5, color: 'var(--atlas-danger-strong)', display: 'flex', gap: 6, alignItems: 'center' }}>
              <AlertCircle size={13} />
              <span>You already have {conflicting.status === 'approved' ? 'approved leave' : 'a request waiting'} for {datesText(conflicting)}.</span>
            </div>
          )}

          <div>
            <label htmlFor="leave-reason-input" className="atlas-label">Reason *</label>
            <textarea
              id="leave-reason-input"
              className="atlas-textarea"
              rows={3}
              required
              value={fReason}
              onChange={(e) => setFReason(e.target.value)}
              placeholder="Brief reason for this request…"
              maxLength={2000}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => { setApplyOpen(false); resetForm(); }} disabled={submitting}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <Plane size={14} />}
              <span>{submitting ? 'Submitting…' : 'Submit Request'}</span>
            </button>
          </div>
        </form>
      </AtlasDialog>
      <LeaveOpsPanel onChanged={loadRequests} />
      </div>
    </div>
  );
};
