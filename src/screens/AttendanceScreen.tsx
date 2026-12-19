import React, { useEffect, useMemo, useState } from 'react';
import { Building2, CalendarDays, Clock, Laptop, LogIn, LogOut, MapPin, Sparkles, Timer, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { hrms2026Service, AttendanceLog, WorkMode, hoursBetween } from '../services/hrms2026Service';
import { holidaysService } from '../services/calendarLeaveService';
import { HolidayRow } from '../types/database';
import { usersService } from '../services/usersService';
import { Person } from '../data/atlasData';
import { UserAvatar } from '../components/UserAvatar';
import { CountUp, ProgressRing, formatISTTime, useISTClock } from '../components/motion';
import { getLocalDateString } from '../lib/dateUtils';
import { AttendanceOpsPanel } from '../components/attendance/AttendanceOpsPanel';

interface AttendanceScreenProps {
  navigate: (path: string) => void;
}

const SHIFT_HOURS = 9;
const SHIFT_START = '09:30';
const GRACE_MINUTES = 30;

const WORK_MODES: { id: WorkMode; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'office', label: 'Office', icon: Building2 },
  { id: 'remote', label: 'WFH', icon: Laptop },
  { id: 'field', label: 'Field', icon: MapPin },
  { id: 'focus', label: 'Focus', icon: Sparkles },
];

const MODE_BADGE: Record<WorkMode, string> = { office: 'badge-success', remote: 'badge-navy', field: 'badge-yellow', focus: 'badge-indigo' };
const MODE_LABEL: Record<WorkMode, string> = { office: 'Office', remote: 'WFH', field: 'Field', focus: 'Focus' };

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const fromMinutes = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(Math.round(mins % 60)).padStart(2, '0')}`;
const isLate = (clockIn: string) => toMinutes(clockIn) > toMinutes(SHIFT_START) + GRACE_MINUTES;
const localKey = (d: Date) => getLocalDateString(d);

export const AttendanceScreen: React.FC<AttendanceScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const now = useISTClock(1000);
  const [logs, setLogs] = useState<AttendanceLog[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [selectedMode, setSelectedMode] = useState<WorkMode>('office');

  const loadData = async () => {
    setError(null);
    try {
      const [attList, dir, holList] = await Promise.all([
        hrms2026Service.getAttendanceLogs(),
        usersService.getPeopleDirectory().catch(() => [] as Person[]),
        holidaysService.getHolidays().catch(() => [] as HolidayRow[]),
      ]);
      setLogs(attList);
      setPeople(dir);
      setHolidays(holList);
    } catch (e: any) {
      setError(e?.message || 'Failed to load attendance data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const todayStr = getLocalDateString();
  const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const myLogs = useMemo(
    () => logs.filter((l) => l.user_id === user?.id).sort((a, b) => b.work_date.localeCompare(a.work_date)),
    [logs, user?.id]
  );
  const myTodayLog = myLogs.find((l) => l.work_date === todayStr) || null;
  const isClockedIn = myTodayLog?.status === 'clocked_in';
  const liveHours = (log: AttendanceLog) => (log.status === 'clocked_in' ? hoursBetween(log.clock_in, nowHHMM) : Number(log.hours_worked || 0));
  const todayHours = myTodayLog ? liveHours(myTodayLog) : 0;

  /** Current Mon–Sun week from real logs. */
  const week = useMemo(() => {
    const d = new Date();
    const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => {
      const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const key = localKey(day);
      const log = myLogs.find((l) => l.work_date === key);
      return {
        key,
        label: day.toLocaleDateString('en-IN', { weekday: 'short' }),
        hours: log ? liveHours(log) : 0,
        isToday: key === todayStr,
        isFuture: key > todayStr,
        holiday: holidays.find((h) => h.holiday_date === key),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myLogs, todayStr, nowHHMM, holidays]);
  const weekHours = week.reduce((s, d) => s + d.hours, 0);

  /** Last 5 weeks heatmap (Mon-aligned). */
  const heatmap = useMemo(() => {
    const d = new Date();
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7) - 28);
    return Array.from({ length: 35 }, (_, i) => {
      const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const key = localKey(day);
      const log = myLogs.find((l) => l.work_date === key);
      return {
        key,
        day,
        hours: log ? liveHours(log) : 0,
        weekend: day.getDay() === 0 || day.getDay() === 6,
        holiday: holidays.find((h) => h.holiday_date === key),
        future: key > todayStr,
        late: log ? isLate(log.clock_in) : false,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myLogs, todayStr, holidays]);

  const completedLogs = myLogs.filter((l) => l.clock_in);
  const avgCheckIn = completedLogs.length
    ? fromMinutes(completedLogs.slice(0, 20).reduce((s, l) => s + toMinutes(l.clock_in), 0) / Math.min(20, completedLogs.length))
    : '—';
  const onTimeRate = completedLogs.length
    ? Math.round((completedLogs.filter((l) => !isLate(l.clock_in)).length / completedLogs.length) * 100)
    : 0;

  const teamToday = useMemo(() => logs.filter((l) => l.work_date === todayStr), [logs, todayStr]);
  const presentCount = teamToday.filter((l) => l.status === 'clocked_in').length;
  const modeCounts = teamToday.reduce<Record<string, number>>((acc, l) => ({ ...acc, [l.work_mode]: (acc[l.work_mode] || 0) + 1 }), {});

  const handleToggleClock = async () => {
    if (!user?.id || mutating) return;
    setMutating(true);
    setError(null);
    try {
      if (isClockedIn && myTodayLog) await hrms2026Service.clockOut(myTodayLog.id);
      else await hrms2026Service.clockIn(user.id, selectedMode, user.location || 'India');
      await loadData();
    } catch (e: any) {
      setError(e?.message || 'Could not update attendance');
    } finally {
      setMutating(false);
    }
  };

  const handleModeChange = async (mode: WorkMode) => {
    setSelectedMode(mode);
    if (isClockedIn && myTodayLog) {
      setError(null);
      try {
        await hrms2026Service.switchWorkMode(myTodayLog.id, mode);
        await loadData();
      } catch (e: any) {
        setError(e?.message || 'Could not update work mode');
      }
    }
  };

  const activeMode = myTodayLog?.work_mode || selectedMode;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
          <div style={{ flex: '1 1 340px' }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow">Attendance</span>
              <span className="badge">{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
            </div>
            <h1 className="hero-title">
              {isClockedIn ? (
                <>
                  You’re <em>on shift</em>
                </>
              ) : myTodayLog ? (
                <>
                  Shift <em>done</em> for today
                </>
              ) : (
                <>
                  Ready when <em>you are</em>
                </>
              )}
            </h1>
            <p className="hero-subtitle">
              General shift {SHIFT_START} – {fromMinutes(toMinutes(SHIFT_START) + SHIFT_HOURS * 60)} IST · {GRACE_MINUTES}-minute grace for check-in.
            </p>

            <div role="radiogroup" aria-label="Work mode" style={{ display: 'inline-flex', marginTop: 18, padding: 3, gap: 2, borderRadius: 'var(--radius-md)', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)' }}>
              {WORK_MODES.map((m) => {
                const Icon = m.icon;
                const active = activeMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleModeChange(m.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '0.45rem 0.85rem',
                      borderRadius: 8,
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '0.82rem',
                      fontWeight: 500,
                      color: active ? '#121214' : 'rgba(255,255,255,0.75)',
                      background: active ? '#fff' : 'transparent',
                      boxShadow: active ? '0 2px 8px rgba(0,0,0,0.25)' : 'none',
                      transition: 'all 240ms var(--ease-out)',
                    }}
                  >
                    <Icon size={14} />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
            <ProgressRing value={(todayHours / SHIFT_HOURS) * 100} size={132} stroke={9} track="rgba(255,255,255,0.1)">
              <span className="tabular-nums" style={{ display: 'block', fontSize: '1.7rem', fontWeight: 600, letterSpacing: '-0.04em' }}>
                {todayHours.toFixed(1)}h
              </span>
              <span style={{ display: 'block', fontSize: '0.7rem', color: 'rgba(255,255,255,0.55)' }}>of {SHIFT_HOURS}h today</span>
            </ProgressRing>
            <div style={{ display: 'grid', gap: 10 }}>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.55)' }}>India Standard Time</div>
                <div className="tabular-nums" style={{ fontSize: '2.1rem', fontWeight: 600, letterSpacing: '-0.045em', lineHeight: 1.1 }}>
                  {formatISTTime(now, true)}
                </div>
              </div>
              <button type="button" className={`btn btn-lg ${isClockedIn ? 'btn-outline' : 'btn-primary'}`} onClick={handleToggleClock} disabled={mutating}>
                {isClockedIn ? <LogOut size={16} /> : <LogIn size={16} />}
                {mutating ? 'Saving…' : isClockedIn ? 'Clock out' : myTodayLog ? 'Resume shift' : 'Clock in'}
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="page-container">
        {error && (
          <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
            <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{error}</span></span>
          </div>
        )}
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">
              <span>This week</span>
              <CalendarDays size={15} />
            </div>
            <div className="kpi-value">
              <CountUp value={weekHours} decimals={1} />h
            </div>
            <div className="kpi-meta">Target {SHIFT_HOURS * 5}h · {Math.max(0, SHIFT_HOURS * 5 - weekHours).toFixed(1)}h to go</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">
              <span>Average check-in</span>
              <Clock size={15} />
            </div>
            <div className="kpi-value">{avgCheckIn}</div>
            <div className="kpi-meta">Shift starts {SHIFT_START}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">
              <span>On-time rate</span>
              <Timer size={15} />
            </div>
            <div className="kpi-value">
              <CountUp value={onTimeRate} />%
            </div>
            <div className="kpi-meta">{completedLogs.length} recorded day{completedLogs.length === 1 ? '' : 's'}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">
              <span>Team present now</span>
              <Users size={15} />
            </div>
            <div className="kpi-value">
              <CountUp value={presentCount} />
              <span style={{ fontSize: '1rem', color: 'var(--text-muted)', fontWeight: 500 }}> / {people.length || '—'}</span>
            </div>
            <div className="kpi-meta">
              {modeCounts.office || 0} office · {modeCounts.remote || 0} WFH · {modeCounts.focus || 0} focus
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: '0.875rem', marginBottom: '1.25rem' }}>
          {/* Week chart */}
          <div className="atlas-card">
            <div className="card-header">
              <div>
                <h2>This week</h2>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>Hours per day against the {SHIFT_HOURS}h shift</p>
              </div>
            </div>
            <div className="card-body">
              <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', gap: 12, height: 180 }}>
                <div style={{ position: 'absolute', left: 0, right: 0, bottom: `${(SHIFT_HOURS / 11) * 100}%`, borderTop: '1px dashed var(--border-strong)' }}>
                  <span style={{ position: 'absolute', right: 0, top: -18, fontSize: '0.68rem', color: 'var(--text-muted)' }}>{SHIFT_HOURS}h</span>
                </div>
                {week.map((d, i) => (
                  <div key={d.key} style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 6 }} title={d.holiday ? d.holiday.name : `${d.hours.toFixed(1)}h`}>
                    {d.hours > 0 && <span className="tabular-nums" style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{d.hours.toFixed(1)}</span>}
                    <span
                      style={{
                        width: '100%',
                        maxWidth: 40,
                        height: d.hours > 0 ? `${Math.min(100, (d.hours / 11) * 100)}%` : 6,
                        borderRadius: 8,
                        background: d.holiday
                          ? 'repeating-linear-gradient(-45deg, var(--accent-gold-soft) 0 4px, transparent 4px 8px)'
                          : d.hours >= SHIFT_HOURS
                          ? 'var(--brand-gradient)'
                          : d.hours > 0
                          ? 'color-mix(in oklab, var(--kesar-500) 45%, var(--surface-sunken))'
                          : 'var(--surface-sunken)',
                        outline: d.isToday ? '2px solid var(--accent-gold-bright)' : 'none',
                        outlineOffset: 2,
                        transformOrigin: 'bottom',
                        animation: `growY 800ms var(--ease-out) ${i * 60}ms both`,
                      }}
                    />
                    <span style={{ fontSize: '0.72rem', fontWeight: d.isToday ? 600 : 400, color: d.isToday ? 'var(--text-primary)' : 'var(--text-muted)' }}>{d.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Heatmap */}
          <div className="atlas-card">
            <div className="card-header">
              <div>
                <h2>Last five weeks</h2>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>Darker = longer day · ring = late check-in</p>
              </div>
            </div>
            <div className="card-body">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
                  <span key={i} style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textAlign: 'center' }}>{d}</span>
                ))}
                {heatmap.map((c, i) => {
                  const intensity = Math.min(1, c.hours / 10);
                  return (
                    <span
                      key={c.key}
                      title={`${c.day.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}${c.holiday ? ` · ${c.holiday.name}` : c.hours ? ` · ${c.hours.toFixed(1)}h` : ''}`}
                      style={{
                        aspectRatio: '1.6',
                        borderRadius: 7,
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: '0.68rem',
                        color: intensity > 0.6 ? '#fff' : 'var(--text-muted)',
                        background: c.holiday
                          ? 'var(--accent-gold-soft)'
                          : c.hours > 0
                          ? `color-mix(in oklab, var(--kesar-500) ${Math.round(25 + intensity * 75)}%, var(--surface-sunken))`
                          : c.weekend
                          ? 'transparent'
                          : 'var(--surface-sunken)',
                        border: c.weekend && !c.hours ? '1px dashed var(--border-subtle)' : '1px solid transparent',
                        boxShadow: c.late ? 'inset 0 0 0 2px var(--status-warning)' : 'none',
                        opacity: c.future ? 0.35 : 1,
                        animation: `popIn 420ms var(--ease-spring) ${i * 12}ms both`,
                      }}
                    >
                      {c.holiday ? '🎉' : c.day.getDate()}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Team pulse */}
        <div className="atlas-card" style={{ marginBottom: '1.25rem' }}>
          <div className="card-header">
            <div>
              <h2>Who’s in today</h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>{presentCount} on shift across {new Set(teamToday.map((t) => t.location?.split(/[·,]/)[0].trim())).size} cities</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/people')}>
              Directory
            </button>
          </div>
          <div className="card-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
            {loading ? (
              [0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 62, borderRadius: 12 }} />)
            ) : teamToday.length === 0 ? (
              <div className="empty-state" style={{ gridColumn: '1 / -1' }}>Nobody has clocked in yet today.</div>
            ) : (
              teamToday.map((entry) => {
                const person = people.find((p) => p.id === entry.user_id);
                const displayName = person?.name || (entry.user_id === user?.id ? user?.name : 'Teammate') || 'Teammate';
                return (
                  <div
                    key={entry.id}
                    className="interactive-card-btn"
                    style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0.65rem 0.75rem', borderRadius: 12, border: '1px solid var(--border-subtle)', background: 'var(--surface-card)' }}
                    onClick={() => person && navigate(`/person/${person.id}`)}
                  >
                    <UserAvatar name={displayName} src={person?.avatar} size={36} status={entry.status === 'clocked_in' ? 'available' : 'offline'} showStatus />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '0.86rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{displayName}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap', overflow: 'hidden' }}>
                        <MapPin size={11} style={{ flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{entry.location}</span>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span className={`badge ${MODE_BADGE[entry.work_mode]}`}>{MODE_LABEL[entry.work_mode]}</span>
                      <div className="tabular-nums" style={{ fontSize: '0.7rem', color: isLate(entry.clock_in) ? 'var(--atlas-warning-strong)' : 'var(--text-muted)', marginTop: 3 }}>
                        in {entry.clock_in}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Timesheet */}
        <div className="atlas-card">
          <div className="card-header">
            <h2>My timesheet</h2>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{myLogs.length} entries</span>
          </div>
          {myLogs.length === 0 ? (
            <div className="card-body">
              <div className="empty-state">Clock in to start your timesheet.</div>
            </div>
          ) : (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="My attendance log">
              <table className="atlas-table">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Mode</th>
                    <th scope="col">In</th>
                    <th scope="col">Out</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Hours</th>
                    <th scope="col">Location</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {myLogs.map((row) => {
                    const hours = liveHours(row);
                    return (
                      <tr key={row.id}>
                        <td style={{ whiteSpace: 'nowrap', fontWeight: 500 }}>
                          {new Date(`${row.work_date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                        </td>
                        <td>
                          <span className={`badge ${MODE_BADGE[row.work_mode]}`}>{MODE_LABEL[row.work_mode]}</span>
                        </td>
                        <td className="tabular-nums">
                          {row.clock_in}
                          {isLate(row.clock_in) && (
                            <span className="badge badge-yellow" style={{ marginLeft: 6 }}>
                              Late
                            </span>
                          )}
                        </td>
                        <td className="tabular-nums">{row.clock_out || '—'}</td>
                        <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 600, color: hours < SHIFT_HOURS - 1 && row.status === 'completed' ? 'var(--atlas-warning-strong)' : undefined }}>
                          {hours.toFixed(1)}h
                        </td>
                        <td style={{ color: 'var(--text-secondary)' }}>{row.location}</td>
                        <td>
                          <span className={`badge badge-dot ${row.status === 'clocked_in' ? 'badge-yellow' : 'badge-success'}`}>
                            {row.status === 'clocked_in' ? 'On shift' : 'Complete'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <AttendanceOpsPanel />
      </div>
    </div>
  );
};
