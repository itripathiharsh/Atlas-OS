import React, { useEffect, useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { hrms2026Service, AttendanceLog } from '../../services/hrms2026Service';
import { leaveOpsService } from '../../services/leaveOpsService';
import type { HolidayRow } from '../../types/database';
import type { Person } from '../../data/atlasData';
import { UserAvatar } from '../UserAvatar';
import { hoursText, shiftHours, WORK_MODE_LABEL } from '../../lib/attendance';
import { formatDay, getLocalDateString } from '../../lib/dateUtils';
import { isDayOff, type WorkWeek } from '../../lib/workWeek';

/** One day for everyone I look after: who came in, when, and who is away. */
export const TeamDay: React.FC<{ people: Person[]; holidays: HolidayRow[]; week: WorkWeek[]; navigate: (path: string) => void }> = ({ people, holidays, week, navigate }) => {
  const today = getLocalDateString();
  const [day, setDay] = useState(today);
  const [logs, setLogs] = useState<AttendanceLog[] | null>(null);
  const [away, setAway] = useState<Map<string, string>>(new Map());
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    setLogs(null);
    setErr(null);
    Promise.all([hrms2026Service.getAttendanceLogs({ from: day, to: day }), leaveOpsService.getTeamLeaveCalendar(day, day)])
      .then(([l, a]) => {
        if (stale) return;
        setLogs(l);
        setAway(new Map(a.filter((x) => x.status === 'approved').map((x) => [x.user_id, x.end_date])));
      })
      .catch((e) => { if (!stale) { setErr(e?.message || 'Could not load that day.'); setLogs([]); } });
    return () => { stale = true; };
  }, [day]);

  const holiday = holidays.find((h) => h.holiday_date === day);
  const off = holiday?.name || (isDayOff(day, week) ? 'day off' : '');
  const rows = people
    .map((p) => {
      const log = logs?.find((l) => l.user_id === p.id);
      const state = log ? (log.status === 'clocked_in' && day !== today ? 'noout' : log.late_minutes ? 'late' : 'in') : away.has(p.id) ? 'away' : off ? 'off' : 'none';
      return { p, log, state };
    })
    .sort((a, b) => ['none', 'noout', 'late', 'in', 'away', 'off'].indexOf(a.state) - ['none', 'noout', 'late', 'in', 'away', 'off'].indexOf(b.state) || a.p.name.localeCompare(b.p.name));
  const count = (...s: string[]) => rows.filter((r) => s.includes(r.state)).length;

  return (
    <div className="atlas-card">
      <div className="card-header">
        <div>
          <h2>{day === today ? 'Today' : formatDay(day, { weekday: 'long' })}{off ? `, ${off}` : ''}</h2>
          <p className="card-sub">{logs ? `${count('in', 'late', 'noout')} of ${people.length} in · ${count('late')} late · ${count('away')} on leave · ${count('none')} ${day === today ? 'not in yet' : 'with no record'}` : 'Loading…'}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="date" className="atlas-input" style={{ width: 160 }} aria-label="Day to show" max={today} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/approvals')}>Approve corrections <ArrowRight size={12} /></button>
        </div>
      </div>
      {err && <div className="card-body" role="alert">{err}</div>}
      {!logs ? <div className="card-body"><Loader2 size={15} className="animate-spin" /></div> : (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Team attendance">
          <table className="atlas-table">
            <thead><tr><th scope="col">Name</th><th scope="col">Status</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Hours</th><th scope="col">Working from</th></tr></thead>
            <tbody>
              {rows.map(({ p, log, state }) => (
                <tr key={p.id}>
                  <td><span style={{ display: 'flex', alignItems: 'center', gap: 9 }}><UserAvatar name={p.name} src={p.avatar} size={28} /><span><strong>{p.name}</strong><span className="card-sub" style={{ display: 'block', margin: 0 }}>{p.title}</span></span></span></td>
                  <td>
                    {state === 'in' && <span className="badge badge-success">{log!.status === 'clocked_in' ? 'On shift' : log!.attendance_status === 'half_day' ? 'Half day' : 'Present'}</span>}
                    {state === 'late' && <span className="badge badge-yellow">Late by {hoursText(log!.late_minutes! / 60)}</span>}
                    {state === 'noout' && <span className="badge badge-danger">No clock-out</span>}
                    {state === 'away' && <span className="badge badge-indigo">On leave until {formatDay(away.get(p.id))}</span>}
                    {state === 'off' && <span className="badge badge-outline">{holiday ? 'Holiday' : 'Day off'}</span>}
                    {state === 'none' && <span className={`badge ${day === today ? 'badge-outline' : 'badge-danger'}`}>{day === today ? 'Not in yet' : 'No record'}</span>}
                  </td>
                  <td className="tabular-nums">{log?.clock_in || ''}</td>
                  <td className="tabular-nums">{log?.clock_out || ''}</td>
                  <td className="tabular-nums">{log && log.status !== 'clocked_in' ? hoursText(shiftHours(log.clock_in, log.clock_out)) : ''}</td>
                  <td>{log ? WORK_MODE_LABEL[log.work_mode] : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
