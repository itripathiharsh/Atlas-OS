import React, { useEffect, useMemo, useState } from 'react';
import { Users, Calendar, Clock, Inbox, Loader2, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { organisationService } from '../services/organisationService';
import { usersService } from '../services/usersService';
import { leaveOpsService } from '../services/leaveOpsService';
import { hrms2026Service, AttendanceLog } from '../services/hrms2026Service';
import { Person } from '../data/atlasData';
import { UserAvatar } from '../components/UserAvatar';
import { PeopleGroupsCard } from '../components/PeopleGroupsCard';
import { PAWN } from '../lib/pawnColours';
import { formatDay, getLocalDateString } from '../lib/dateUtils';
import { WORK_MODE_LABEL } from '../lib/attendance';
import { leaveName } from '../lib/leaveTypes';
import { isDayOff, useWorkWeek } from '../lib/workWeek';
import { holidaysService } from '../services/calendarLeaveService';

interface MyTeamScreenProps {
  navigate: (path: string) => void;
}

export const MyTeamScreen: React.FC<MyTeamScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const [reports, setReports] = useState<Person[]>([]);
  const [teamLeaves, setTeamLeaves] = useState<Array<{ user_id: string; user_name: string; start_date: string; end_date: string; leave_type_code: string; status: string }>>([]);
  const [todayAtt, setTodayAtt] = useState<AttendanceLog[]>([]);
  const [holiday, setHoliday] = useState<string | null>(null);
  const { week } = useWorkWeek();
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const [subtree, dir, att] = await Promise.all([
          organisationService.getReportingSubtree(user.id),
          usersService.getStaffDirectory(),
          hrms2026Service.getAttendanceLogs(),
        ]);
        const ids = new Set(subtree.filter((s) => s.depth > 0).map((s) => s.user_id));
        setReports(dir.filter((p) => ids.has(p.id)));
        const today = getLocalDateString();
        setHoliday((await holidaysService.getHolidays().catch(() => [])).find((h) => h.holiday_date === today)?.name || null);
        setTodayAtt(att.filter((l) => l.work_date === today && ids.has(l.user_id)));
        const d = new Date();
        const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
        const end = getLocalDateString(new Date(d.getFullYear(), d.getMonth() + 1, 0));
        const leaves = await leaveOpsService.getTeamLeaveCalendar(start, end);
        setTeamLeaves(leaves.filter((l) => ids.has(l.user_id)));
      } catch (e: any) {
        setErr(e?.message || 'Failed to load team workspace');
      } finally {
        setLoading(false);
      }
    })();
  }, [user?.id]);

  const dayOff = holiday ? 'Holiday' : isDayOff(getLocalDateString(), week) ? 'Day off' : null;

  const standing = useMemo(() => {
    const today = getLocalDateString();
    const inToday = reports.filter((p) => todayAtt.some((a) => a.user_id === p.id)).length;
    const away = reports.filter((p) => !todayAtt.some((a) => a.user_id === p.id) && teamLeaves.some((l) => l.user_id === p.id && l.status === 'approved' && l.start_date <= today && l.end_date >= today)).length;
    return [
      { label: 'In today', count: inToday, colour: PAWN.porcelain },
      { label: 'On leave', count: away, colour: PAWN.yellow },
      { label: dayOff ?? 'Not in yet', count: reports.length - inToday - away, colour: PAWN.stone },
    ];
  }, [reports, todayAtt, teamLeaves, dayOff]);

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <h1 className="hero-title">My team</h1>
            <p className="hero-subtitle">Everyone who reports to you, who is in today, and who is away this month.{holiday ? ` Today is a holiday: ${holiday}.` : ''}</p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/approvals')}><Inbox size={14} /> Open approvals</button>
        </div>
      </section>

      <div className="page-container">
        {err && <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}
        {loading ? (
          <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading team…</div>
        ) : (
          <div className="stack" style={{ gap: 14 }}>
          <PeopleGroupsCard title="Your team today" sub={`${reports.length} ${reports.length === 1 ? 'person' : 'people'}`} groups={standing} />
          <div className="panel-grid-2">
            <div className="atlas-card card-body stack">
              <h3><Users size={15} /> People ({reports.length})</h3>
              {reports.length === 0 ? <div className="empty-state">No direct or indirect reports assigned yet.</div> : reports.map((p) => {
                const log = todayAtt.find((a) => a.user_id === p.id);
                const today = getLocalDateString();
                const away = teamLeaves.find((l) => l.user_id === p.id && l.status === 'approved' && l.start_date <= today && l.end_date >= today);
                return (
                  <div key={p.id} className="list-row" style={{ cursor: 'pointer' }} onClick={() => navigate(`/person/${p.id}`)}>
                    <UserAvatar name={p.name} size={34} />
                    <div className="list-row-main">
                      <div className="list-row-title">{p.name}</div>
                      <div className="card-sub">{p.title} · {p.department}</div>
                    </div>
                    <span className={`badge ${log ? 'badge-success' : away ? 'badge-indigo' : 'badge-outline'}`}><Clock size={11} /> {log ? `${WORK_MODE_LABEL[log.work_mode]} since ${log.clock_in}` : away ? `On leave until ${formatDay(away.end_date)}` : dayOff || 'Not in yet'}</span>
                  </div>
                );
              })}
            </div>

            <div className="atlas-card card-body stack">
              <h3><Calendar size={15} /> Away this month ({teamLeaves.length})</h3>
              {teamLeaves.length === 0 ? <div className="empty-state">Nobody on your team is away this month.</div> : teamLeaves.map((l, idx) => (
                <div key={`${l.user_id}-${idx}`} className="list-row">
                  <div className="list-row-main">
                    <div className="list-row-title">{l.user_name}</div>
                    <div className="card-sub">{formatDay(l.start_date)}{l.end_date !== l.start_date ? ` to ${formatDay(l.end_date)}` : ''} · {leaveName(l.leave_type_code)}</div>
                  </div>
                  <span className={`badge ${l.status === 'approved' ? 'badge-success' : 'badge-yellow'}`}>{l.status === 'approved' ? 'Approved' : 'Waiting'}</span>
                </div>
              ))}
            </div>
          </div>
          </div>
        )}
      </div>
    </div>
  );
};
