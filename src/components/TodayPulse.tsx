import React, { useEffect, useState } from 'react';
import { Clock, LogIn, LogOut, MapPin, Palmtree } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { hrms2026Service, AttendanceLog, LeaveBalanceItem } from '../services/hrms2026Service';
import { holidaysService } from '../services/calendarLeaveService';
import { getLocalDateString } from '../lib/dateUtils';
import { hoursSoFar, shiftHours, hoursText } from '../lib/attendance';
import { yearlyLeaveLeft } from '../lib/leaveTypes';
import { attendanceOpsService } from '../services/attendanceOpsService';
import { formatISTTime, ProgressRing, useISTClock } from './motion';

/**
 * Glass "today" panel for the home hero: live IST clock, one-tap clock in/out,
 * shift progress ring, leave balance and the next gazetted holiday.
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

  return (
    <div
      className="spotlight"
      style={{
        position: 'relative',
        width: 'min(100%, 380px)',
        padding: '1rem',
        borderRadius: 'var(--radius-lg)',
        background: 'rgba(255,255,255,0.06)',
        border: '1px solid rgba(255,255,255,0.12)',
        backdropFilter: 'blur(16px) saturate(140%)',
        WebkitBackdropFilter: 'blur(16px) saturate(140%)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
        color: '#fff',
        display: 'grid',
        gap: '0.85rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
        <ProgressRing value={shiftPct} size={68} stroke={6} track="rgba(255,255,255,0.1)">
          <span style={{ display: 'block', fontSize: '0.95rem', fontWeight: 600, letterSpacing: '-0.03em' }} className="tabular-nums">
            {hoursText(hours)}
          </span>
          <span style={{ display: 'block', fontSize: '0.6rem', color: 'rgba(255,255,255,0.55)' }}>of {hoursText(shiftLength)}</span>
        </ProgressRing>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.55)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="live-dot" style={{ background: clockedIn ? 'var(--status-active)' : 'rgba(255,255,255,0.4)' }} />
            {clockedIn ? `On shift since ${log?.clock_in}` : log ? `Shift complete · ${log.clock_out}` : holiday?.daysAway === 0 ? 'Holiday today' : 'Not clocked in'}
          </div>
          <div className="tabular-nums" style={{ fontSize: '1.7rem', fontWeight: 600, letterSpacing: '-0.04em', lineHeight: 1.15 }}>
            {formatISTTime(now, true)}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.55)', display: 'flex', alignItems: 'center', gap: 4 }}>
            <MapPin size={11} /> {log?.location || user?.location || 'India'} · IST
          </div>
        </div>
      </div>

      {/* A finished day is locked. Fixing it goes through a correction on the Attendance page. */}
      {log && !clockedIn ? (
        <button type="button" className="btn btn-outline" onClick={() => navigate('/attendance')} style={{ width: '100%' }}>
          <Clock size={15} /> View or fix today
        </button>
      ) : (
        <button type="button" className={`btn ${clockedIn ? 'btn-outline' : 'btn-primary'}`} onClick={toggle} disabled={busy} style={{ width: '100%' }}>
          {clockedIn ? <LogOut size={15} /> : <LogIn size={15} />}
          {busy ? 'Saving…' : clockedIn ? 'Clock out' : 'Clock in'}
        </button>
      )}
      {err && <div role="alert" style={{ fontSize: '0.72rem', color: '#FCA5A5' }}>{err}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
        <button
          type="button"
          onClick={() => navigate('/leave')}
          style={{
            textAlign: 'left',
            padding: '0.6rem 0.7rem',
            borderRadius: 'var(--radius-md)',
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.09)',
            color: '#fff',
            cursor: 'pointer',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.68rem', color: 'rgba(255,255,255,0.55)' }}>
            <Palmtree size={11} /> Leave left
          </span>
          <span className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 600, letterSpacing: '-0.03em' }}>
            {leaveLeft} <span style={{ fontSize: '0.72rem', fontWeight: 400, color: 'rgba(255,255,255,0.55)' }}>days</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => navigate('/calendar')}
          style={{
            textAlign: 'left',
            padding: '0.6rem 0.7rem',
            borderRadius: 'var(--radius-md)',
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.09)',
            color: '#fff',
            cursor: 'pointer',
            minWidth: 0,
          }}
        >
          <span style={{ display: 'block', fontSize: '0.68rem', color: 'rgba(255,255,255,0.55)' }}>
            {!holiday ? 'Next holiday' : holiday.daysAway === 0 ? 'Holiday today' : holiday.daysAway === 1 ? 'Holiday tomorrow' : `Holiday in ${holiday.daysAway} days`}
          </span>
          <span style={{ display: 'block', fontSize: '0.86rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {holiday?.name || 'None planned'}
          </span>
        </button>
      </div>
    </div>
  );
};
