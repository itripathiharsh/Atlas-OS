import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight, PencilLine } from 'lucide-react';
import type { AttendanceLog } from '../../services/hrms2026Service';
import type { ShiftItem } from '../../services/attendanceOpsService';
import type { HolidayRow, LeaveRequestRow } from '../../types/database';
import { hoursSoFar, hoursText, shiftHours, toMinutes, WORK_MODE_LABEL } from '../../lib/attendance';
import { formatDay, getLocalDateString } from '../../lib/dateUtils';
import { leaveName } from '../../lib/leaveTypes';
import { isDayOff, workDaysText, workWeekOn, type WorkWeek } from '../../lib/workWeek';

// The part of the day the bars cover.
const FROM = 7 * 60;
const TO = 22 * 60;
const at = (mins: number) => `${(Math.min(Math.max(mins, FROM), TO) - FROM) / (TO - FROM) * 100}%`;

interface TimesheetProps {
  month: Date;
  onMonth: (d: Date) => void;
  logs: AttendanceLog[];
  leave: LeaveRequestRow[];
  holidays: HolidayRow[];
  shift: ShiftItem | null;
  week: WorkWeek[];
  joined?: string | null;
  nowHHMM: string;
  /** Days that already have a correction waiting. */
  waiting: Set<string>;
  onFix: (day: string, log?: AttendanceLog) => void;
}

export const Timesheet: React.FC<TimesheetProps> = ({ month, onMonth, logs, leave, holidays, shift, week, joined, nowHHMM, waiting, onFix }) => {
  const today = getLocalDateString();
  const isThisMonth = getLocalDateString(month).slice(0, 7) === today.slice(0, 7);

  const weeks = useMemo(() => {
    const byDay = new Map(logs.map((l) => [l.work_date, l]));
    const last = isThisMonth ? new Date() : new Date(month.getFullYear(), month.getMonth() + 1, 0);
    const out: { monday: string; days: { key: string; date: Date; log?: AttendanceLog; off?: string; missing?: boolean }[] }[] = [];
    for (let d = last.getDate(); d >= 1; d--) {
      const date = new Date(month.getFullYear(), month.getMonth(), d);
      const key = getLocalDateString(date);
      const log = byDay.get(key);
      const holiday = holidays.find((h) => h.holiday_date === key);
      const away = leave.find((l) => l.status === 'approved' && l.start_date <= key && l.end_date >= key);
      if (!log && isDayOff(key, week)) continue;
      if (!log && joined && key < joined.slice(0, 10)) continue;
      const monday = getLocalDateString(new Date(date.getFullYear(), date.getMonth(), d - ((date.getDay() + 6) % 7)));
      if (out[out.length - 1]?.monday !== monday) out.push({ monday, days: [] });
      const off = log ? undefined : holiday ? holiday.name : away ? leaveName(away.leave_type) : key === today ? 'Not clocked in yet' : undefined;
      out[out.length - 1].days.push({ key, date, log, off, missing: !log && !off });
    }
    return out;
  }, [logs, leave, holidays, month, isThisMonth, joined, today, week]);

  const hoursOf = (l: AttendanceLog) => l.clock_out ? shiftHours(l.clock_in, l.clock_out) : l.work_date === today ? hoursSoFar(l.clock_in, nowHHMM) : 0;
  const start = shift ? toMinutes(shift.start_time) : null;
  const end = shift ? toMinutes(shift.end_time) : null;

  return (
    <div className="atlas-card">
      <div className="card-header">
        <div>
          <h2>My days</h2>
          <p className="card-sub">You work {workDaysText(workWeekOn(today, week))}. A day off shows here only if you clock in. Each bar is the time you were in. {start !== null && 'The light band behind it is your shift.'}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => onMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={15} /></button>
          <span style={{ fontSize: '0.84rem', fontWeight: 600, minWidth: 116, textAlign: 'center' }}>{month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</span>
          <button type="button" className="icon-btn" aria-label="Next month" disabled={isThisMonth} onClick={() => onMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={15} /></button>
        </div>
      </div>
      <div className="card-body">
        <div className="day-row day-scale" aria-hidden>
          <span />
          <span className="day-track">{[9, 12, 15, 18, 21].map((h) => <i key={h} style={{ left: at(h * 60) }}>{h > 12 ? h - 12 : h}{h >= 12 ? 'pm' : 'am'}</i>)}</span>
          <span />
          <span />
        </div>
        {weeks.length === 0 && <div className="empty-state">Nothing recorded this month.</div>}
        {weeks.map((w) => {
          const total = w.days.reduce((s, d) => s + (d.log ? hoursOf(d.log) : 0), 0);
          return (
            <section key={w.monday} className="day-week">
              <div className="day-week-title"><span>Week of {formatDay(w.monday)}</span><span className="tabular-nums">{hoursText(total)}</span></div>
              {w.days.map((d) => {
                const l = d.log;
                const live = l?.status === 'clocked_in' && d.key === today;
                const noOut = l?.status === 'clocked_in' && d.key !== today;
                const inAt = l ? toMinutes(l.clock_in) : 0;
                let outAt = l ? toMinutes(l.clock_out || (live ? nowHHMM : l.clock_in)) : 0;
                if (l?.clock_out && outAt < inAt) outAt = TO; // worked past midnight
                const note = noOut ? 'No clock-out' : l?.attendance_status === 'half_day' ? 'Half day' : l?.late_minutes ? `Late ${hoursText(l.late_minutes / 60)}` : live ? 'On shift' : '';
                const tone = noOut || d.missing ? 'bad' : l?.attendance_status === 'half_day' || l?.late_minutes ? 'warn' : live ? 'live' : '';
                return (
                  <div key={d.key} className={`day-row ${d.key === today ? 'is-today' : ''}`}>
                    <span className="day-date"><strong>{d.date.toLocaleDateString('en-IN', { weekday: 'short' })}</strong> {formatDay(d.key)}</span>
                    <span className="day-track" title={l ? `${l.clock_in} to ${l.clock_out || (live ? 'now' : 'not recorded')}` : undefined}>
                      {start !== null && end !== null && end > start && <span className="day-shift" style={{ left: at(start), right: `calc(100% - ${at(end)})` }} />}
                      {l && !noOut && <span className={`day-bar ${tone}`} style={{ left: at(inAt), width: `max(4px, calc(${at(outAt)} - ${at(inAt)}))` }} />}
                      {noOut && <span className="day-bar bad" style={{ left: at(inAt), width: 4 }} />}
                      {!l && <span className={`day-off ${d.missing ? 'bad' : ''}`}>{d.off || 'No record'}</span>}
                    </span>
                    <span className="day-times tabular-nums">
                      {l ? <>{l.clock_in} – {l.clock_out || (live ? 'now' : '?')} <span className="card-sub" style={{ margin: 0 }}>{WORK_MODE_LABEL[l.work_mode]}</span></> : ''}
                    </span>
                    <span className="day-end">
                      {note && <span className={`day-note ${tone}`}>{note}</span>}
                      {l && !noOut && <strong className="tabular-nums">{hoursText(hoursOf(l))}</strong>}
                      {waiting.has(d.key) ? <span className="day-note">Fix requested</span> : (d.missing || l) && !live ? (
                        <button type="button" className={d.missing || noOut ? 'btn btn-outline btn-sm' : 'icon-btn day-edit'} aria-label={`Fix ${formatDay(d.key)}`} title="Ask to fix this day" onClick={() => onFix(d.key, l)}>
                          {d.missing || noOut ? 'Fix' : <PencilLine size={13} />}
                        </button>
                      ) : null}
                    </span>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
};
