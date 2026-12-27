import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Building2, CalendarClock, CalendarDays, Check, Clock, Laptop, LogIn, LogOut, MapPin, PencilLine, Settings2, Sparkles, Timer, UserCheck, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { hrms2026Service, AttendanceLog, WorkMode } from '../services/hrms2026Service';
import { attendanceOpsService, AttendanceRegularisation, OvertimeRequest, ShiftItem, WhoIsIn } from '../services/attendanceOpsService';
import { holidaysService, leaveService } from '../services/calendarLeaveService';
import { leaveOpsService } from '../services/leaveOpsService';
import { organisationService } from '../services/organisationService';
import { usersService } from '../services/usersService';
import { accessControlService } from '../services/accessControlService';
import { HolidayRow, LeaveRequestRow } from '../types/database';
import { Person } from '../data/atlasData';
import { AtlasDialog } from '../components/AtlasDialog';
import { UserAvatar } from '../components/UserAvatar';
import { ProgressRing, formatISTTime, useISTClock } from '../components/motion';
import { Timesheet } from '../components/attendance/Timesheet';
import { TeamDay } from '../components/attendance/TeamDay';
import { ShiftSettings } from '../components/attendance/ShiftSettings';
import { WorkDays } from '../components/attendance/WorkDays';
import { fromMinutes, hoursSoFar, hoursText, shiftHours as workedHours, toMinutes, WORK_MODE_LABEL } from '../lib/attendance';
import { formatDay, getLocalDateString } from '../lib/dateUtils';
import { isDayOff, useWorkWeek } from '../lib/workWeek';

interface AttendanceScreenProps {
  navigate: (path: string) => void;
}

const MODES: { id: WorkMode; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'office', icon: Building2 },
  { id: 'remote', icon: Laptop },
  { id: 'field', icon: MapPin },
  { id: 'focus', icon: Sparkles },
];
const STATUS_BADGE: Record<string, string> = { approved: 'badge-success', rejected: 'badge-danger', cancelled: 'badge-outline' };
const STATUS_WORD: Record<string, string> = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled' };

export const AttendanceScreen: React.FC<AttendanceScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const now = useISTClock(1000);
  const isHR = accessControlService.isHR(user);
  const { week, reload: reloadWeek } = useWorkWeek();
  const [tab, setTab] = useState<'mine' | 'team' | 'shifts'>('mine');
  const [logs, setLogs] = useState<AttendanceLog[]>([]);
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [shift, setShift] = useState<ShiftItem | null>(null);
  const [leave, setLeave] = useState<LeaveRequestRow[]>([]);
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [team, setTeam] = useState<Set<string>>(new Set());
  const [whoIn, setWhoIn] = useState<WhoIsIn[]>([]);
  const [away, setAway] = useState<{ user_id: string; user_name: string; end_date: string }[]>([]);
  const [fixes, setFixes] = useState<AttendanceRegularisation[]>([]);
  const [overtime, setOvertime] = useState<OvertimeRequest[]>([]);
  const [mode, setMode] = useState<WorkMode>('office');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [fix, setFix] = useState<{ day: string; clockIn: string; clockOut: string; mode: WorkMode; reason: string } | null>(null);
  const [extra, setExtra] = useState<{ day: string; minutes: number; reason: string } | null>(null);

  const today = getLocalDateString();
  const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const load = async () => {
    if (!user?.id) return;
    setErr(null);
    try {
      const [l, s, lv, h, p, t, w, a, f, o] = await Promise.all([
        hrms2026Service.getAttendanceLogs({ userId: user.id }),
        attendanceOpsService.getMyShift(),
        leaveService.getMyLeaveRequests().catch(() => [] as LeaveRequestRow[]),
        holidaysService.getHolidays().catch(() => [] as HolidayRow[]),
        usersService.getStaffDirectory(),
        organisationService.getReportingSubtree().catch(() => []),
        attendanceOpsService.getWhoIsIn(today),
        leaveOpsService.getTeamLeaveCalendar(today, today).catch(() => []),
        attendanceOpsService.getRegularisations(),
        attendanceOpsService.getOvertimeRequests(),
      ]);
      setLogs(l);
      setShift(s);
      setLeave(lv);
      setHolidays(h);
      setPeople(p);
      setTeam(new Set(t.map((x) => x.user_id)));
      setWhoIn(w);
      setAway(a.filter((x) => x.status === 'approved'));
      setFixes(f.filter((x) => x.user_id === user.id));
      setOvertime(o.filter((x) => x.user_id === user.id));
    } catch (e: any) {
      setErr(e?.message || 'Could not load your attendance.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const log = logs.find((l) => l.work_date === today) || null;
  const onShift = log?.status === 'clocked_in';
  const hoursOf = (l: AttendanceLog) => l.clock_out ? workedHours(l.clock_in, l.clock_out) : l.work_date === today ? hoursSoFar(l.clock_in, nowHHMM) : 0;
  const shiftHours = Number(shift?.working_hours) || 9;
  const start = shift?.start_time.slice(0, 5) || '09:30';
  const end = shift?.end_time.slice(0, 5) || '18:30';

  const monday = getLocalDateString(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)));
  const weekHours = logs.filter((l) => l.work_date >= monday).reduce((s, l) => s + hoursOf(l), 0);
  const weekDays = Array.from({ length: 7 }, (_, i) => getLocalDateString(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + i))).filter((d) => !isDayOff(d, week) && !holidays.some((h) => h.holiday_date === d)).length;
  const holidayToday = holidays.find((h) => h.holiday_date === today)?.name;
  const freeToday = holidayToday ? `Today is a holiday: ${holidayToday}.` : isDayOff(today, week) ? 'Today is your day off.' : leave.some((l) => l.status === 'approved' && l.start_date <= today && l.end_date >= today) ? 'You are on leave today.' : '';
  const recent = logs.filter((l) => l.work_date.slice(0, 7) === getLocalDateString(month).slice(0, 7));
  const onTime = recent.filter((l) => !l.late_minutes).length;
  const usualIn = recent.length ? fromMinutes(recent.reduce((s, l) => s + toMinutes(l.clock_in), 0) / recent.length) : null;
  const monthName = month.toLocaleDateString('en-IN', { month: 'long' });

  const teamPeople = useMemo(() => {
    const everyone = isHR || user?.role === 'ceo';
    return people.filter((p) => p.id !== user?.id && (everyone || team.has(p.id)));
  }, [people, team, isHR, user?.id, user?.role]);
  const waitingFixes = useMemo(() => new Set(fixes.filter((f) => f.status === 'pending').map((f) => f.work_date)), [fixes]);
  const requests = [
    ...fixes.map((f) => ({ id: f.id, at: f.created_at, icon: CalendarClock, title: `Fix ${formatDay(f.work_date)}`, note: `${f.requested_clock_in} to ${f.requested_clock_out || 'still in'} · ${f.reason}`, status: f.status, comment: f.review_comment })),
    ...overtime.map((o) => ({ id: o.id, at: o.created_at, icon: Timer, title: `Overtime on ${formatDay(o.work_date)}`, note: `${hoursText(o.requested_minutes / 60)} · ${o.reason}`, status: o.status, comment: null as string | null | undefined })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg(ok);
      await load();
      window.dispatchEvent(new Event('atlas:refresh-data'));
    } catch (e: any) {
      setErr(e?.message || 'That was not saved.');
    } finally {
      setBusy(false);
    }
  };

  const pickMode = (m: WorkMode) => {
    setMode(m);
    if (onShift && log) void act(() => hrms2026Service.switchWorkMode(log.id, m));
  };

  const openFix = (day: string, l?: AttendanceLog) => {
    setFormErr(null);
    setFix({ day, clockIn: l?.clock_in || start, clockOut: l?.clock_out || end, mode: l?.work_mode || 'office', reason: '' });
  };

  const send = async (e: React.FormEvent, fn: () => Promise<unknown>, close: () => void, ok: string) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormErr(null);
    try {
      await fn();
      close();
      setMsg(ok);
      await load();
      window.dispatchEvent(new Event('atlas:refresh-data'));
    } catch (ex: any) {
      setFormErr(ex?.message || 'The request was not sent.');
    } finally {
      setBusy(false);
    }
  };

  const activeMode = log?.work_mode || mode;
  const byMode = MODES.map((m) => ({ ...m, list: whoIn.filter((w) => w.work_mode === m.id).map((w) => ({ ...w, person: people.find((p) => p.id === w.user_id) })).filter((w) => w.person) })).filter((m) => m.list.length);

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
          <div style={{ flex: '1 1 340px' }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow">Attendance</span>
              <span className="badge">{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
            </div>
            <h1 className="hero-title">{onShift ? <>You’re <em>on shift</em></> : log ? <>Done for <em>today</em></> : freeToday ? <>Enjoy your <em>day off</em></> : <>Ready when <em>you are</em></>}</h1>
            <p className="hero-subtitle">
              {log ? `In at ${log.clock_in}${log.clock_out ? `, out at ${log.clock_out}` : ''}. ` : ''}{freeToday ? `${freeToday} ${log ? '' : 'Clock in only if you are working.'}` : `Your shift is ${start} to ${end}. You are late after ${fromMinutes(toMinutes(start) + (shift?.grace_minutes ?? 15))}.`}
            </p>
            <div role="radiogroup" aria-label="Where you are working" className="seg" style={{ marginTop: 18 }}>
              {MODES.map((m) => (
                <button key={m.id} type="button" role="radio" aria-checked={activeMode === m.id} aria-pressed={activeMode === m.id} disabled={busy || Boolean(log && !onShift)} onClick={() => pickMode(m.id)}><m.icon size={14} /> {WORK_MODE_LABEL[m.id]}</button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
            <ProgressRing value={((log ? hoursOf(log) : 0) / shiftHours) * 100} size={132} stroke={9} track="rgba(255,255,255,0.1)">
              <span className="tabular-nums" style={{ display: 'block', fontSize: '1.45rem', fontWeight: 600, letterSpacing: '-0.03em' }}>{hoursText(log ? hoursOf(log) : 0)}</span>
              <span style={{ display: 'block', fontSize: '0.7rem', color: 'rgba(255,255,255,0.6)' }}>of {hoursText(shiftHours)}</span>
            </ProgressRing>
            <div style={{ display: 'grid', gap: 10 }}>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)' }}>India time</div>
                <div className="tabular-nums" style={{ fontSize: '2.1rem', fontWeight: 600, letterSpacing: '-0.045em', lineHeight: 1.1 }}>{formatISTTime(now, true)}</div>
              </div>
              {log && !onShift ? (
                <button type="button" className="btn btn-lg btn-outline" disabled={waitingFixes.has(today)} onClick={() => openFix(today, log)}><PencilLine size={16} /> {waitingFixes.has(today) ? 'Fix requested' : 'Fix today’s times'}</button>
              ) : (
                <button type="button" className={`btn btn-lg ${onShift ? 'btn-outline' : 'btn-primary'}`} disabled={busy || loading}
                  onClick={() => act(() => (onShift ? hrms2026Service.clockOut(log!.id) : hrms2026Service.clockIn(user!.id, mode, user!.location || 'India')), onShift ? 'You are clocked out. See you tomorrow.' : 'You are clocked in.')}>
                  {onShift ? <LogOut size={16} /> : <LogIn size={16} />} {busy ? 'Saving…' : onShift ? 'Clock out' : 'Clock in'}
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="page-container">
        {msg && <div role="status" className="list-row" style={{ marginBottom: 12 }}><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
        {err && <div role="alert" className="list-row tone-danger" style={{ marginBottom: 12 }}><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

        {(teamPeople.length > 0 || isHR) && (
          <div className="seg" role="tablist" aria-label="Attendance views" style={{ marginBottom: 14 }}>
            <button type="button" role="tab" aria-selected={tab === 'mine'} onClick={() => setTab('mine')}><CalendarDays size={14} /> My attendance</button>
            {teamPeople.length > 0 && <button type="button" role="tab" aria-selected={tab === 'team'} onClick={() => setTab('team')}><Users size={14} /> {isHR || user?.role === 'ceo' ? 'Everyone' : 'My team'} ({teamPeople.length})</button>}
            {isHR && <button type="button" role="tab" aria-selected={tab === 'shifts'} onClick={() => setTab('shifts')}><Settings2 size={14} /> Shifts and days</button>}
          </div>
        )}

        {tab === 'team' ? <TeamDay people={teamPeople} holidays={holidays} week={week} navigate={navigate} /> : tab === 'shifts' && isHR ? <div className="stack" style={{ gap: '0.875rem' }}><WorkDays week={week} onSaved={reloadWeek} /><ShiftSettings /></div> : (
          <>
            <div className="kpi-grid">
              <div className="kpi-card">
                <div className="kpi-label"><span>This week</span><CalendarDays size={15} /></div>
                <div className="kpi-value">{hoursText(weekHours)}</div>
                <div className="meter" style={{ margin: '4px 0 2px' }}><span style={{ width: `${Math.min(100, (weekHours / (shiftHours * Math.max(1, weekDays))) * 100)}%` }} /></div>
                <div className="kpi-meta">of {hoursText(shiftHours * weekDays)} in {weekDays} day{weekDays === 1 ? '' : 's'}</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label"><span>Days in, {monthName}</span><UserCheck size={15} /></div>
                <div className="kpi-value">{recent.length}</div>
                <div className="kpi-meta">{hoursText(recent.reduce((s, l) => s + hoursOf(l), 0))} in total</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label"><span>On time, {monthName}</span><Timer size={15} /></div>
                <div className="kpi-value">{recent.length ? `${onTime} of ${recent.length}` : 'No days yet'}</div>
                <div className="kpi-meta">{!recent.length ? 'Nothing recorded this month' : recent.length - onTime === 0 ? 'Never late' : `Late ${recent.length - onTime} time${recent.length - onTime === 1 ? '' : 's'}`}</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label"><span>You usually come in at</span><Clock size={15} /></div>
                <div className="kpi-value">{usualIn || 'No days yet'}</div>
                <div className="kpi-meta">{monthName} average</div>
              </div>
            </div>

            <div className="attendance-grid">
              {loading ? <div className="skeleton" style={{ height: 420, borderRadius: 'var(--radius-lg)' }} /> : (
                <Timesheet month={month} onMonth={setMonth} logs={logs} leave={leave} holidays={holidays} shift={shift} week={week} joined={user?.joined_date} nowHHMM={nowHHMM} waiting={waitingFixes} onFix={openFix} />
              )}

              <div style={{ display: 'grid', gap: '0.875rem' }}>
                <div className="atlas-card">
                  <div className="card-header"><div><h2>My requests</h2><p className="card-sub">Your manager approves these.</p></div></div>
                  <div className="card-body stack">
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => openFix(today, log || undefined)}><CalendarClock size={13} /> Fix a missed punch</button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => { setFormErr(null); setExtra({ day: today, minutes: 60, reason: '' }); }}><Timer size={13} /> Ask for overtime</button>
                    </div>
                    {requests.length === 0 && <span className="card-sub">Nothing requested yet.</span>}
                    {requests.slice(0, 6).map((r) => (
                      <div key={r.id} className="list-row">
                        <span className="tone-icon"><r.icon size={14} /></span>
                        <span className="list-row-main">
                          <span className="list-row-title" style={{ display: 'block' }}>{r.title}</span>
                          <span className="list-row-meta" style={{ display: 'block', whiteSpace: 'normal' }}>{r.note}</span>
                          {r.comment && <span className="list-row-meta" style={{ display: 'block', whiteSpace: 'normal' }}>“{r.comment}”</span>}
                        </span>
                        <span className={`badge ${STATUS_BADGE[r.status] || 'badge-yellow'}`}>{STATUS_WORD[r.status] || r.status}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="atlas-card">
                  <div className="card-header"><div><h2>Who’s in today</h2><p className="card-sub">{byMode.reduce((s, m) => s + m.list.length, 0)} of {people.length || '…'} people</p></div></div>
                  <div className="card-body" style={{ display: 'grid', gap: 14 }}>
                    {byMode.length === 0 && !loading && <span className="card-sub">Nobody has clocked in yet.</span>}
                    {byMode.map((m) => (
                      <section key={m.id}>
                        <h3 className="group-title" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 7 }}><m.icon size={13} /> {WORK_MODE_LABEL[m.id]} ({m.list.length})</h3>
                        <div className="person-chips">
                          {m.list.map((w) => (
                            <button key={w.user_id} type="button" className="person-chip" onClick={() => navigate(`/person/${w.user_id}`)}>
                              <UserAvatar name={w.person!.name} src={w.person!.avatar} size={24} /> {w.user_id === user?.id ? 'You' : w.person!.name}{!w.on_shift && <small>left</small>}
                            </button>
                          ))}
                        </div>
                      </section>
                    ))}
                    {away.length > 0 && (
                      <section>
                        <h3 className="group-title" style={{ marginBottom: 7 }}>On leave ({away.length})</h3>
                        <div className="person-chips">
                          {away.map((a) => <button key={a.user_id} type="button" className="person-chip" onClick={() => navigate(`/person/${a.user_id}`)}><UserAvatar name={a.user_name} src={people.find((p) => p.id === a.user_id)?.avatar} size={24} /> {a.user_id === user?.id ? 'You' : a.user_name}<small>until {formatDay(a.end_date)}</small></button>)}
                        </div>
                      </section>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <AtlasDialog isOpen={Boolean(fix)} onClose={() => setFix(null)} title="Fix a day" subtitle="Your manager checks it, then the times change" maxWidth={480} titleId="fix-dialog">
        {fix && (
          <form className="stack" style={{ gap: 14 }} onSubmit={(e) => send(e, () => attendanceOpsService.submitRegularisation({ userId: user!.id, workDate: fix.day, clockIn: fix.clockIn, clockOut: fix.clockOut, workMode: fix.mode, reason: fix.reason.trim() }), () => setFix(null), 'Sent to your manager.')}>
            {formErr && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{formErr}</span></div>}
            <div className="form-grid">
              <label className="atlas-field"><span className="atlas-label">Day</span><input className="atlas-input" type="date" required max={today} value={fix.day} onChange={(e) => { const l = logs.find((x) => x.work_date === e.target.value); setFix({ ...fix, day: e.target.value, ...(l ? { clockIn: l.clock_in, clockOut: l.clock_out || end, mode: l.work_mode } : {}) }); }} /></label>
              <label className="atlas-field"><span className="atlas-label">You worked from</span><select className="atlas-select" value={fix.mode} onChange={(e) => setFix({ ...fix, mode: e.target.value as WorkMode })}>{MODES.map((m) => <option key={m.id} value={m.id}>{WORK_MODE_LABEL[m.id]}</option>)}</select></label>
              <label className="atlas-field"><span className="atlas-label">Came in at</span><input className="atlas-input" type="time" required value={fix.clockIn} onChange={(e) => setFix({ ...fix, clockIn: e.target.value })} /></label>
              <label className="atlas-field"><span className="atlas-label">Left at</span><input className="atlas-input" type="time" required value={fix.clockOut} onChange={(e) => setFix({ ...fix, clockOut: e.target.value })} /></label>
            </div>
            <label className="atlas-field"><span className="atlas-label">What happened?</span><textarea className="atlas-input" required rows={2} placeholder="Forgot to clock out before the train" value={fix.reason} onChange={(e) => setFix({ ...fix, reason: e.target.value })} /></label>
            <div className="form-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setFix(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Send request</button>
            </div>
          </form>
        )}
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(extra)} onClose={() => setExtra(null)} title="Ask for overtime" subtitle="Your manager approves it before it counts" maxWidth={440} titleId="overtime-dialog">
        {extra && (
          <form className="stack" style={{ gap: 14 }} onSubmit={(e) => send(e, () => attendanceOpsService.submitOvertime({ userId: user!.id, workDate: extra.day, minutes: extra.minutes, reason: extra.reason.trim() }), () => setExtra(null), 'Sent to your manager.')}>
            {formErr && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{formErr}</span></div>}
            <div className="form-grid">
              <label className="atlas-field"><span className="atlas-label">Day</span><input className="atlas-input" type="date" required value={extra.day} onChange={(e) => setExtra({ ...extra, day: e.target.value })} /></label>
              <label className="atlas-field"><span className="atlas-label">Extra time</span><select className="atlas-select" value={extra.minutes} onChange={(e) => setExtra({ ...extra, minutes: Number(e.target.value) })}>{[30, 60, 90, 120, 180, 240].map((m) => <option key={m} value={m}>{hoursText(m / 60)}</option>)}</select></label>
            </div>
            <label className="atlas-field"><span className="atlas-label">What is it for?</span><textarea className="atlas-input" required rows={2} value={extra.reason} onChange={(e) => setExtra({ ...extra, reason: e.target.value })} /></label>
            <div className="form-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setExtra(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Send request</button>
            </div>
          </form>
        )}
      </AtlasDialog>
    </div>
  );
};
