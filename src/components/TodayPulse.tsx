import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { hrms2026Service, AttendanceLog, LeaveBalanceItem } from '../services/hrms2026Service';
import { holidaysService } from '../services/calendarLeaveService';
import { getLocalDateString } from '../lib/dateUtils';
import { hoursSoFar, shiftHours, hoursText } from '../lib/attendance';
import { yearlyLeaveLeft } from '../lib/leaveTypes';
import { attendanceOpsService } from '../services/attendanceOpsService';
import { formatISTTime, useISTClock } from './motion';

/**
 * Today, at the top of My Work: the time, how much of the shift is done,
 * one button to clock in or out, leave left and the next holiday.
 */
export const TodayPulse: React.FC<{ navigate: (path: string) => void }> = ({ navigate }) => {
  const { user } = useAuth();
  const now = useISTClock(1000);
  const [log, setLog] = useState<AttendanceLog | null>(null);
  const [balances, setBalances] = useState<LeaveBalanceItem[]>([]);
  const [nextHoliday, setNextHoliday] = useState<{ name: string; daysAway: number } | null>(null);
  const [shiftLength, setShiftLength] = useState(9);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    if (!user?.id) return;
    const today = getLocalDateString();
    const [logs, bal, hols] = await Promise.all([
      hrms2026Service.getAttendanceLogs({ userId: user.id, from: today }).catch(() => [] as AttendanceLog[]),
      hrms2026Service.getLeaveBalances(user.id).catch(() => [] as LeaveBalanceItem[]),
      holidaysService.getHolidays().catch(() => []),
    ]);
    setLog(logs.find((l) => l.user_id === user.id && l.work_date === today) || null);
    setBalances(bal);
    attendanceOpsService.getMyShift().then((s) => { if (Number(s?.working_hours)) setShiftLength(Number(s!.working_hours)); }).catch(() => {});
    const startMs = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()).getTime();
    const next = hols
      .map((h) => {
        const [y, m, d] = h.holiday_date.split('-').map(Number);
        return { name: h.name, daysAway: Math.round((new Date(y, m - 1, d).getTime() - startMs) / 86_400_000) };
      })
      .filter((h) => h.daysAway >= 0)
      .sort((a, b) => a.daysAway - b.daysAway)[0] || null;
    setNextHoliday(next);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const clockedIn = log?.status === 'clocked_in';
  const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const hours = !log ? 0 : log.clock_out ? shiftHours(log.clock_in, log.clock_out) : hoursSoFar(log.clock_in, nowHHMM);
  const shiftPct = Math.min(100, (hours / shiftLength) * 100);
  const leaveLeft = yearlyLeaveLeft(balances);
  const holiday = nextHoliday;

  const toggle = async () => {
    if (!user?.id || busy) return;
    setBusy(true);
    setErr(null);
    try {
      if (clockedIn && log) await hrms2026Service.clockOut(log.id);
      else await hrms2026Service.clockIn(user.id, 'office', user.location || 'India');
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Could not update attendance');
    } finally {
      setBusy(false);
    }
  };

  const line = clockedIn ? `On shift since ${log?.clock_in}` : log ? `Shift done at ${log.clock_out}` : holiday?.daysAway === 0 ? 'Holiday today' : 'Not clocked in yet';
  return (
    <div className="today-card">
      <div className="today-clock">
        <span className="today-time">{formatISTTime(now)}</span>
        <span className="today-line">{line}</span>
        <span className="today-bar" role="img" aria-label={`${hoursText(hours)} of ${hoursText(shiftLength)} worked`}><i style={{ width: `${shiftPct}%` }} /></span>
        <span className="today-line">{hoursText(hours)} of {hoursText(shiftLength)}, {log?.location || user?.location || 'India'}</span>
      </div>
      {/* A finished day is locked. Fixing it goes through a correction on the Attendance page. */}
      {log && !clockedIn ? (
        <button type="button" className="btn btn-outline" onClick={() => navigate('/attendance')}>View or fix today</button>
      ) : (
        <button type="button" className={`btn ${clockedIn ? 'btn-outline' : 'btn-primary'}`} onClick={toggle} disabled={busy}>
          {busy ? 'Saving…' : clockedIn ? 'Clock out' : 'Clock in'}
        </button>
      )}
      {err && <div role="alert" className="today-error">{err}</div>}
      <div className="today-facts">
        <button type="button" onClick={() => navigate('/leave')}><span>Leave left</span><b>{leaveLeft} days</b></button>
        <button type="button" onClick={() => navigate('/calendar')}>
          <span>{!holiday ? 'Next holiday' : holiday.daysAway === 0 ? 'Holiday today' : holiday.daysAway === 1 ? 'Holiday tomorrow' : `Holiday in ${holiday.daysAway} days`}</span>
          <b>{holiday?.name || 'None planned'}</b>
        </button>
      </div>
    </div>
  );
};
