import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, BarChart3, BookOpen, Calendar, CheckCircle2, Clock, FileSpreadsheet, FileText, Gavel, Handshake, Plane, Printer, RefreshCw, Table2, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { organisationService } from '../services/organisationService';
import { projectsService } from '../services/projectsService';
import { tasksService } from '../services/tasksService';
import { meetingsService } from '../services/meetingsService';
import { usersService } from '../services/usersService';
import { partnershipsService } from '../services/partnershipsService';
import { knowledgeService } from '../services/knowledgeService';
import { leaveService } from '../services/calendarLeaveService';
import { filesService } from '../services/filesService';
import { buildCsvBlob, triggerDownload } from '../services/payrollEngineService';
import { StatTile } from '../components/charts/Charts';
import { colorsFor, OTHER, OTHER_COLOR, type Slice } from '../components/charts/chartMath';
import { AttendanceCard, AttentionCard, AwayCard, OpenWork, ProjectsCard, TeamCard, WorkloadCard, WorkOverTime } from '../components/insights/InsightsPanels';
import { formatDay, getLocalDateString, isTaskOverdue } from '../lib/dateUtils';
import { healthForProjectTasks, taskBasedProgress } from '../lib/projectHealth';
import { headline, needsAttention, NO_SERIES, timeUsed, trends, workload, type AwayRequest, type WorkSeries } from '../lib/workInsights';
import type { Decision, Meeting, Person, Project, Task } from '../data/atlasData';

interface InsightsScreenProps {
  navigate: (path: string) => void;
}

interface Data {
  projects: Project[]; tasks: Task[]; waiting: ReadonlySet<string>; people: Person[]; away: AwayRequest[]; series: WorkSeries;
  meetings: Meeting[]; decisions: Decision[]; partners: { total: number; active: number }; docs: number; files: number;
}
const EMPTY: Data = { projects: [], tasks: [], waiting: new Set(), people: [], away: [], series: NO_SERIES, meetings: [], decisions: [], partners: { total: 0, active: 0 }, docs: 0, files: 0 };

const PERIODS = [[4, '4 weeks'], [12, '12 weeks'], [26, '6 months'], [52, 'year']] as const;
const minutes = (m: Meeting) => m.durationMinutes ?? (Number(/\d+/.exec(m.duration || '')?.[0]) || 45);

/** People counted by one thing about them, biggest first. More than seven groups share "Other". */
function countBy(people: Person[], of: (p: Person) => string): Slice[] {
  const colors = colorsFor(people.map((p) => ({ name: of(p), value: 1 })));
  const out = new Map<string, Slice>();
  for (const [name, color] of colors) {
    const key = color === OTHER_COLOR ? OTHER : name;
    const n = people.filter((p) => of(p) === name).length;
    const row = out.get(key);
    if (row) row.value += n; else out.set(key, { key, name: key, color, value: n });
  }
  return [...out.values()];
}

export const InsightsScreen: React.FC<InsightsScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const teamOnly = user?.role === 'manager';
  const [data, setData] = useState<Data>(EMPTY);
  const [weeks, setWeeks] = useState(12);
  const [asTable, setAsTable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Parts that did not load. They are named, so a missing number is never read as a zero. */
  const [missing, setMissing] = useState<string[]>([]);
  const today = getLocalDateString();

  const load = async () => {
    setLoading(true);
    setError(null);
    const lost: string[] = [];
    const get = async <T,>(name: string, ask: Promise<T>, instead: T): Promise<T> => {
      try { return (await ask) ?? instead; } catch { lost.push(name); return instead; }
    };
    const [projects, tasks, waiting, series, everyone, below, leave, meetings, decisions, partners, docs, files] = await Promise.all([
      get('projects', projectsService.getActiveProjects(), []),
      get('tasks', tasksService.getTasks(), []),
      get('blocked tasks', tasksService.getWaitingTaskIds(), new Set<string>()),
      // Always a year and the one before, so changing the period does not ask again.
      get('the weekly numbers', tasksService.getWorkInsights(52), NO_SERIES),
      get('people', usersService.getStaffDirectory(), []),
      get('your team', teamOnly && user ? organisationService.getReportingSubtree(user.id) : Promise.resolve(null), null),
      get('leave', leaveService.getAllVisibleLeaveRequests(), []),
      get('meetings', meetingsService.getMeetings(), []),
      get('decisions', meetingsService.getDecisions(), []),
      get('partners', partnershipsService.getPartners(), []),
      get('documents', knowledgeService.getDocs(), []),
      get('files', filesService.getFiles(), []),
    ]);
    const team = below ? new Set(below.map((r) => r.user_id)) : null;
    const staff = new Map(everyone.map((p) => [p.id, p.name]));
    if (['projects', 'tasks', 'people'].every((x) => lost.includes(x))) setError('Insights could not be loaded. Check your connection and try again.');
    setMissing(lost);
    setData({
      projects, tasks, waiting, series, meetings, decisions,
      people: everyone.filter((p) => !team || team.has(p.id)),
      away: leave.filter((r) => (r.status === 'approved' || r.status === 'pending') && (!team || team.has(r.user_id)))
        .map((r) => ({ id: r.id, user_id: r.user_id, name: r.requesterName || staff.get(r.user_id) || 'Former colleague', start: r.start_date.slice(0, 10), end: r.end_date.slice(0, 10), status: r.status as AwayRequest['status'], days: Number(r.total_days) })),
      partners: { total: partners.length, active: partners.filter((p) => p.stage === 'Active').length }, docs: docs.length, files: files.length,
    });
    setLoading(false);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [user?.id]);

  const view = useMemo(() => {
    const { projects, tasks, waiting, people, away, series } = data;
    const open = tasks.filter((t) => t.status !== 'completed');
    // The same rules for health and progress as the Projects page.
    const rows = projects.map((project) => ({ project, health: healthForProjectTasks(project, tasks, { waiting, todayStr: today }), progress: taskBasedProgress(tasks.filter((t) => t.projectId === project.id), project.progress) }));
    return {
      open, rows, t: trends(series, today, weeks),
      late: open.filter((t) => isTaskOverdue(t.dueDate, t.status, today)).length,
      onTrack: rows.filter((r) => r.health.status === 'healthy').length,
      items: needsAttention({ projects: rows, open, away, today, waiting, me: user?.id }),
      awayToday: away.filter((a) => a.status === 'approved' && a.start <= today && a.end >= today),
      departments: countBy(people, (p) => p.department || 'No department'),
      cities: countBy(people, (p) => (p.location || 'Remote').split(',')[0].trim() || 'Remote'),
    };
  }, [data, weeks, today, user?.id]);
  const { open, rows, t, late, onTrack, items, awayToday } = view;

  const period = PERIODS.find(([n]) => n === weeks)![1];
  const change = t.finishedBefore === null ? null : t.finishedTotal - t.finishedBefore;
  const days = [...t.onTimeDays, ...t.lateDays].reduce((a, b) => a + b, 0);
  const lateShare = days ? Math.round((t.lateDays.reduce((a, b) => a + b, 0) / days) * 100) : null;
  const worked = t.hours.filter(Boolean);
  const held = data.meetings.filter((m) => m.status === 'completed');
  const heldHours = Math.round((held.reduce((a, m) => a + minutes(m), 0) / 60) * 10) / 10;

  const exportCsv = () => {
    const line = (...c: Array<string | number>) => c;
    triggerDownload(buildCsvBlob([`${teamOnly ? 'Team' : 'Company'} insights`, today, `Last ${period}`], [
      line('Tasks finished', t.finishedTotal), line('Finished on time', t.onTimeShare === null ? '' : `${t.onTimeShare}%`), line('Late now', late, `of ${open.length} open`), line('Projects on track', onTrack, `of ${rows.length}`), line('People', data.people.length), line('Away today', awayToday.length), [],
      line('Week from', 'Tasks added', 'Tasks finished', 'Finished on time'), ...t.workWeeks.map((w, i) => line(w, t.added[i], t.finished[i], t.onTime[i])), [],
      line('Week from', 'Days on time', 'Days late', 'Average hours'), ...t.dayWeeks.map((w, i) => line(w, t.onTimeDays[i], t.lateDays[i], t.hours[i])), [],
      line('Person', 'Late', 'Due in 7 days', 'Later', 'Open'), ...workload(open, today).map((r) => line(r.name, r.late, r.soon, r.later, r.open)), [],
      line('Project', 'Lead', 'Status', 'Done %', 'Time used %', 'Late tasks', 'Deadline'), ...rows.map(({ project: p, health, progress }) => line(p.name, p.ownerName, health.label, progress, timeUsed(p, today) ?? '', health.metrics.overdueTasksCount, p.deadline.slice(0, 11))), [],
      line('Department', 'People'), ...view.departments.map((d) => line(d.name, d.value)), [], line('City', 'People'), ...view.cities.map((d) => line(d.name, d.value)),
    ]), `atlas-insights-${today}.csv`);
  };

  const more = [
    { icon: Calendar, n: `${heldHours}h`, label: `in ${held.length} meeting${held.length === 1 ? '' : 's'} held`, path: '/meetings' },
    { icon: Gavel, n: data.decisions.length, label: data.decisions.length === 1 ? 'decision written down' : 'decisions written down', path: '/meetings' },
    { icon: Handshake, n: data.partners.total, label: `partner${data.partners.total === 1 ? '' : 's'}, ${data.partners.active} active`, path: '/partnerships' },
    { icon: BookOpen, n: data.docs, label: `document${data.docs === 1 ? '' : 's'} in Knowledge`, path: '/knowledge' },
    { icon: FileText, n: data.files, label: `file${data.files === 1 ? '' : 's'}`, path: '/files' },
  ];

  return (
    <div>
      <section className="hero-band">
        <div className="ins-hero">
          <div>
            <span className="badge badge-yellow">Insights</span>
            <h1 className="hero-title">{teamOnly ? 'How your team is' : 'How the company is'} <em>doing</em></h1>
            <p className="hero-subtitle">{loading ? 'Adding up the numbers…' : error ? 'The numbers did not load.' : headline(t, late, open.length, period)}</p>
            <div className="ins-actions no-print">
              <button type="button" className="btn btn-primary" onClick={exportCsv} disabled={loading || Boolean(error)}><FileSpreadsheet size={15} /> Export CSV</button>
              <button type="button" className="btn btn-outline" onClick={() => window.print()} disabled={loading}><Printer size={15} /> Print</button>
              <button type="button" className="btn btn-outline" onClick={() => void load()} disabled={loading} aria-label="Refresh"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>
            </div>
          </div>
          {!loading && !error && (
            <div className="hero-stats">
              <div className="hero-stat"><div className="hero-stat-label"><Users size={12} /> {teamOnly ? 'Your team' : 'People'}</div><div className="hero-stat-value">{data.people.length}</div><div className="hero-stat-meta">{teamOnly ? 'counting you' : `in ${view.cities.length} ${view.cities.length === 1 ? 'city' : 'cities'}`}</div></div>
              <div className="hero-stat"><div className="hero-stat-label"><Plane size={12} /> On leave today</div><div className="hero-stat-value">{awayToday.length}</div><div className="hero-stat-meta">{awayToday.length ? awayToday.slice(0, 2).map((a) => a.name.split(' ')[0]).join(', ') + (awayToday.length > 2 ? ` and ${awayToday.length - 2} more` : '') : 'nobody'}</div></div>
              <div className="hero-stat"><div className="hero-stat-label"><Clock size={12} /> Average day</div><div className="hero-stat-value">{worked.length ? `${(worked.reduce((a, b) => a + b, 0) / worked.length).toFixed(1)}h` : '–'}</div><div className="hero-stat-meta">worked per person</div></div>
              <div className="hero-stat"><div className="hero-stat-label"><CheckCircle2 size={12} /> Came on time</div><div className="hero-stat-value">{lateShare === null ? '–' : `${100 - lateShare}%`}</div><div className="hero-stat-meta">of working days</div></div>
            </div>
          )}
        </div>
      </section>

      <div className="page-container chart-stack insights-page">
        <div className="chart-filters no-print">
          <select className="atlas-input" aria-label="How far back" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
            {PERIODS.map(([n, name]) => <option key={n} value={n}>Last {name}</option>)}
          </select>
          <span className="card-sub">{teamOnly ? 'Your people, and the projects you can open' : 'Everyone, and every project'}</span>
          <div className="seg" role="group" aria-label="Show everything as">
            <button type="button" aria-pressed={!asTable} onClick={() => setAsTable(false)}><BarChart3 size={13} /> Charts</button>
            <button type="button" aria-pressed={asTable} onClick={() => setAsTable(true)}><Table2 size={13} /> Tables</button>
          </div>
        </div>

        {error ? (
          <div className="list-row tone-danger" role="alert"><span className="tone-icon danger"><AlertCircle size={15} /></span><span className="list-row-main">{error}</span><button type="button" className="btn btn-outline btn-sm" onClick={() => void load()}>Try again</button></div>
        ) : loading ? (
          <>
            <div className="kpi-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 112, borderRadius: 'var(--radius-lg)' }} />)}</div>
            <div className="chart-grid-main">{[0, 1].map((i) => <div key={i} className="skeleton" style={{ height: 360, borderRadius: 'var(--radius-xl)' }} />)}</div>
          </>
        ) : (
          <>
            {missing.length > 0 && <div className="list-row tone-warn" role="status"><span className="tone-icon danger"><AlertCircle size={15} /></span><span className="list-row-main" style={{ whiteSpace: 'normal' }}>These did not load, so they are missing below: {missing.join(', ')}.</span><button type="button" className="btn btn-outline btn-sm" onClick={() => void load()}>Try again</button></div>}
            <div className="kpi-grid ins-tiles">
              <StatTile label="Tasks finished" value={String(t.finishedTotal)} spark={t.finished} color="var(--chart-3)" note={change === null ? `in the last ${period}` : change === 0 ? `the same as the ${period} before` : `${Math.abs(change)} ${change > 0 ? 'more' : 'fewer'} than the ${period} before`} />
              <StatTile label="Finished on time" value={t.onTimeShare === null ? '–' : `${t.onTimeShare}%`} note={t.onTimeShare === null ? 'nothing finished with a due date' : 'by their due date'} />
              <StatTile label="Late now" value={String(late)} note={open.length ? `of ${open.length} open tasks` : 'nothing is open'} />
              <StatTile label="Projects on track" value={rows.length ? `${onTrack} of ${rows.length}` : '–'} note={rows.length ? (onTrack === rows.length ? 'all of them' : `${rows.length - onTrack} to look at`) : 'no projects yet'} />
            </div>
            <div className="chart-grid-main"><WorkOverTime t={t} asTable={asTable} /><AttentionCard items={items} navigate={navigate} /></div>
            <div className="chart-grid-2"><WorkloadCard open={open} today={today} asTable={asTable} navigate={navigate} /><OpenWork open={open} today={today} asTable={asTable} /></div>
            <div className="chart-grid-2"><ProjectsCard projects={rows} today={today} asTable={asTable} navigate={navigate} /><AwayCard away={data.away} today={today} asTable={asTable} navigate={navigate} /></div>
            <div className="chart-grid-main"><AttendanceCard t={t} asTable={asTable} /><TeamCard departments={view.departments} cities={view.cities} total={data.people.length} asTable={asTable} /></div>
            <nav className="ins-more" aria-label="Also in Atlas">
              {more.map(({ icon: Icon, n, label, path }) => <button key={label} type="button" onClick={() => navigate(path)}><Icon size={15} /><strong>{n}</strong><span>{label}</span></button>)}
            </nav>
            <p className="card-sub ins-asof no-print">Counted on {formatDay(today, { weekday: 'long' })}.</p>
          </>
        )}
      </div>
    </div>
  );
};
