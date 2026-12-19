import React, { useEffect, useState } from 'react';
import { Users, Calendar, Clock, Inbox, Loader2, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { organisationService } from '../services/organisationService';
import { usersService } from '../services/usersService';
import { leaveOpsService } from '../services/leaveOpsService';
import { hrms2026Service, AttendanceLog } from '../services/hrms2026Service';
import { Person } from '../data/atlasData';
import { UserAvatar } from '../components/UserAvatar';
import { getLocalDateString } from '../lib/dateUtils';

interface MyTeamScreenProps {
  navigate: (path: string) => void;
}

export const MyTeamScreen: React.FC<MyTeamScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const [reports, setReports] = useState<Person[]>([]);
  const [teamLeaves, setTeamLeaves] = useState<Array<{ user_id: string; user_name: string; start_date: string; end_date: string; leave_type_code: string; status: string }>>([]);
  const [todayAtt, setTodayAtt] = useState<AttendanceLog[]>([]);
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
          usersService.getPeopleDirectory(),
          hrms2026Service.getAttendanceLogs(),
        ]);
        const ids = new Set(subtree.filter((s) => s.depth > 0).map((s) => s.user_id));
        setReports(dir.filter((p) => ids.has(p.id)));
        const today = getLocalDateString();
        setTodayAtt(att.filter((l) => l.work_date === today && ids.has(l.user_id)));
        const d = new Date();
        const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
        const end = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-28`;
        const leaves = await leaveOpsService.getTeamLeaveCalendar(start, end);
        setTeamLeaves(leaves.filter((l) => ids.has(l.user_id)));
      } catch (e: any) {
        setErr(e?.message || 'Failed to load team workspace');
      } finally {
        setLoading(false);
      }
    })();
  }, [user?.id]);

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <span className="badge badge-yellow"><Users size={11} /> Manager Workspace</span>
            <h1 className="hero-title">My <em>team</em></h1>
            <p className="hero-subtitle">Direct and indirect reports scoped to your reporting line, with live attendance and privacy-safe leave calendar.</p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/approvals')}><Inbox size={14} /> Open Approvals Inbox</button>
        </div>
      </section>

      <div className="page-container">
        {err && <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}
        {loading ? (
          <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading team…</div>
        ) : (
          <div className="panel-grid-2">
            <div className="atlas-card card-body stack">
              <h3><Users size={15} /> Reporting Line ({reports.length})</h3>
              {reports.length === 0 ? <div className="empty-state">No direct or indirect reports assigned yet.</div> : reports.map((p) => {
                const log = todayAtt.find((a) => a.user_id === p.id);
                return (
                  <div key={p.id} className="list-row" style={{ cursor: 'pointer' }} onClick={() => navigate(`/person/${p.id}`)}>
                    <UserAvatar name={p.name} size={34} />
                    <div className="list-row-main">
                      <div className="list-row-title">{p.name}</div>
                      <div className="card-sub">{p.title} · {p.department}</div>
                    </div>
                    <span className={`badge ${log ? 'badge-success' : 'badge-outline'}`}><Clock size={11} /> {log ? `${log.work_mode} · ${log.clock_in}` : 'Not clocked in'}</span>
                  </div>
                );
              })}
            </div>

            <div className="atlas-card card-body stack">
              <h3><Calendar size={15} /> Team Leave This Month ({teamLeaves.length})</h3>
              {teamLeaves.length === 0 ? <div className="empty-state">No upcoming team leave.</div> : teamLeaves.map((l, idx) => (
                <div key={`${l.user_id}-${idx}`} className="list-row">
                  <div className="list-row-main">
                    <div className="list-row-title">{l.user_name}</div>
                    <div className="card-sub">{l.start_date} → {l.end_date} · {l.leave_type_code}</div>
                  </div>
                  <span className={`badge ${l.status === 'approved' ? 'badge-success' : 'badge-yellow'}`}>{l.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
