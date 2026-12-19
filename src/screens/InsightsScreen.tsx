import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  FolderKanban,
  CheckCircle2,
  Clock,
  Users,
  Calendar,
  Handshake,
  BookOpen,
  Plane,
  FileText,
  AlertCircle,
  RefreshCw,
  Download,
  FileSpreadsheet,
  MapPin,
  Printer
} from 'lucide-react';
import { CountUp } from '../components/motion';
import { projectsService } from '../services/projectsService';
import { tasksService } from '../services/tasksService';
import { healthForProjectTasks, taskBasedProgress } from '../lib/projectHealth';
import { meetingsService } from '../services/meetingsService';
import { usersService } from '../services/usersService';
import { partnershipsService } from '../services/partnershipsService';
import { knowledgeService } from '../services/knowledgeService';
import { leaveService } from '../services/calendarLeaveService';
import { filesService } from '../services/filesService';
import { Project, Task, Meeting, Decision, Person } from '../data/atlasData';
import { DepartmentRow } from '../types/database';

interface InsightsScreenProps {
  subView?: 'org' | 'projects' | 'partnerships';
  navigate: (path: string) => void;
}

function parseDurationMinutes(duration: string): number {
  const match = duration.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 45;
}

export const InsightsScreen: React.FC<InsightsScreenProps> = ({
  subView = 'org',
  navigate
}) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [partnerCount, setPartnerCount] = useState(0);
  const [activePartnerCount, setActivePartnerCount] = useState(0);
  const [docCount, setDocCount] = useState(0);
  const [fileCount, setFileCount] = useState(0);
  const [fileSizeMB, setFileSizeMB] = useState('0');
  const [pendingLeave, setPendingLeave] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const results = await Promise.allSettled([
        projectsService.getActiveProjects(),
        tasksService.getTasks(),
        meetingsService.getMeetings(),
        meetingsService.getDecisions(),
        usersService.getDepartments(),
        usersService.getPeopleDirectory(),
        partnershipsService.getPartners().catch(() => []),
        knowledgeService.getDocs().catch(() => []),
        filesService.getFiles().catch(() => []),
        leaveService.getAllVisibleLeaveRequests().catch(() => [])
      ]);

      if (results[0].status === 'fulfilled') setProjects(results[0].value || []);
      if (results[1].status === 'fulfilled') setTasks(results[1].value || []);
      if (results[2].status === 'fulfilled') setMeetings(results[2].value || []);
      if (results[3].status === 'fulfilled') setDecisions(results[3].value || []);
      if (results[4].status === 'fulfilled') setDepartments(results[4].value || []);
      if (results[5].status === 'fulfilled') setPeople(results[5].value || []);

      if (results[6].status === 'fulfilled') {
        const partners = results[6].value || [];
        setPartnerCount(partners.length);
        setActivePartnerCount(partners.filter(p => p.stage === 'Active').length);
      }
      if (results[7].status === 'fulfilled') setDocCount((results[7].value || []).length);
      if (results[8].status === 'fulfilled') {
        const files = results[8].value || [];
        setFileCount(files.length);
        const totalKB = files.reduce((acc, f) => {
          const m = f.size?.match(/(\d+)/);
          return acc + (m ? parseInt(m[1], 10) : 0);
        }, 0);
        setFileSizeMB((totalKB / 1024).toFixed(2));
      }
      if (results[9].status === 'fulfilled') {
        setPendingLeave((results[9].value || []).filter(r => r.status === 'pending').length);
      }

      // If ALL core services failed, surface an error
      const coreFailed = results.slice(0, 6).every(r => r.status === 'rejected');
      if (coreFailed) {
        setError('Unable to load insights. All data sources failed.');
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load insights');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // ---- Derived metrics (all computed from live service data) ----
  const activeProjectsCount = projects.length;
  // Health is worked out from tasks, blockers and deadlines — the same rule as the Projects screen.
  const healthById = new Map(projects.map((p) => [p.id, healthForProjectTasks(p, tasks)]));
  const onTrackProjects = projects.filter((p) => healthById.get(p.id)?.status === 'healthy').length;
  const projectsOnTrackPct = activeProjectsCount > 0 ? Math.round((onTrackProjects / activeProjectsCount) * 100) : 0;

  // Same task-based progress as the Command Centre and Projects screens.
  const progressFor = (projectId: string, stored?: number | null) =>
    taskBasedProgress(tasks.filter((t) => t.projectId === projectId), stored);

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter(t => t.status === 'completed').length;
  const inProgressTasks = tasks.filter(t => t.status === 'in_progress').length;
  const overdueTasks = tasks.filter(t => {
    if (!t.dueDate || t.dueDate === 'No deadline' || t.status === 'completed') return false;
    try { return new Date(t.dueDate) < new Date(); } catch { return false; }
  }).length;
  const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const decisionsFormalized = decisions.length;
  const upcomingMeetings = meetings.filter(m => m.status === 'upcoming').length;
  const completedMeetings = meetings.filter(m => m.status === 'completed').length;
  const totalMinutes = meetings.reduce((acc, m) => acc + parseDurationMinutes(m.duration || '45 mins'), 0);
  const totalHours = (totalMinutes / 60).toFixed(1);

  // Task status distribution
  const taskStatuses = ['backlog', 'todo', 'in_progress', 'blocked', 'review', 'completed'] as const;
  const statusCounts = taskStatuses.map(s => ({
    label: s.replace('_', ' '),
    count: tasks.filter(t => t.status === s).length
  }));
  const maxStatusCount = Math.max(...statusCounts.map(s => s.count), 1);

  const handleExportCSV = () => {
    try {
      const nowStr = new Date().toISOString().split('T')[0];
      const rows: string[] = [];

      // Header
      rows.push(`"ATLAS ORGANISATION INSIGHTS"`);
      rows.push(`"Generated Date","${nowStr}"`);
      rows.push('');

      // Section 1: Executive KPI Metrics
      rows.push(`"--- EXECUTIVE SUMMARY METRICS ---"`);
      rows.push(`"Metric","Value","Detail"`);
      rows.push(`"Active Projects","${activeProjectsCount}","${projectsOnTrackPct}% on track"`);
      rows.push(`"Task Completion Rate","${completionPct}%","${completedTasks} completed / ${totalTasks} total"`);
      rows.push(`"Overdue Tasks","${overdueTasks}","Requiring attention"`);
      rows.push(`"Decisions Formalized","${decisionsFormalized}","Architecture registry"`);
      rows.push(`"Meeting Hours","${totalHours} hrs","${meetings.length} sessions total (${upcomingMeetings} upcoming)"`);
      rows.push(`"Teammates Count","${people.length}","${departments.length} departments"`);
      rows.push(`"Active Strategic Partners","${activePartnerCount} of ${partnerCount}","Active Tier 1/2"`);
      rows.push(`"Knowledge Base Documents","${docCount}","Published SOPs"`);
      rows.push(`"Vault Storage Used","${fileSizeMB} MB","${fileCount} files"`);
      rows.push(`"Pending Leave Requests","${pendingLeave}","Awaiting manager review"`);
      rows.push('');

      // Section 2: Active Projects Velocity
      rows.push(`"--- ACTIVE PROJECTS VELOCITY ---"`);
      rows.push(`"Project Name","Category","Status","Progress (%)","Deadline"`);
      if (projects.length === 0) {
        rows.push(`"No active projects","N/A","N/A","0","N/A"`);
      } else {
        projects.forEach(p => {
          rows.push(`"${(p.name || '').replace(/"/g, '""')}","${(p.category || '').replace(/"/g, '""')}","${healthById.get(p.id)?.label ?? p.status}","${progressFor(p.id, p.progress)}%","${p.deadline || 'No deadline'}"`);
        });
      }
      rows.push('');

      // Section 3: Task Status Distribution
      rows.push(`"--- TASK DISTRIBUTION BY STATUS ---"`);
      rows.push(`"Status","Count","Percentage"`);
      statusCounts.forEach(s => {
        const pct = totalTasks > 0 ? ((s.count / totalTasks) * 100).toFixed(1) : '0';
        rows.push(`"${s.label.toUpperCase()}","${s.count}","${pct}%"`);
      });

      const csvContent = rows.join('\n');
      const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `Atlas_Insights_Report_${nowStr}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setExportNotice('Insights report downloaded as CSV.');
      setTimeout(() => setExportNotice(null), 4000);
    } catch (e: any) {
      setError(`CSV Export failed: ${e?.message || 'Unknown error'}`);
    }
  };

  const handleExportPDF = () => {
    // Triggers native browser print formatted via @media print stylesheet
    window.print();
  };

  const STATUS_COLORS: Record<string, string> = {
    backlog: 'var(--surface-sunken-strong, color-mix(in oklab, var(--text-muted) 35%, transparent))',
    todo: 'color-mix(in oklab, var(--accent-indigo) 55%, transparent)',
    'in progress': 'var(--kesar-500)',
    blocked: 'var(--status-danger)',
    review: 'var(--accent-indigo)',
    completed: 'var(--status-active)',
  };

  const cityCounts = Object.entries(
    people.reduce<Record<string, number>>((acc, p) => {
      const city = (p.location || 'Remote').split(',')[0].trim() || 'Remote';
      acc[city] = (acc[city] || 0) + 1;
      return acc;
    }, {})
  ).sort((a, b) => b[1] - a[1]);
  const maxCity = Math.max(1, ...cityCounts.map(([, n]) => n));

  const deptRows = departments
    .map((d) => ({ id: d.id, name: d.name, count: people.filter((p) => p.department === d.name).length }))
    .sort((a, b) => b.count - a.count);
  const maxDept = Math.max(1, ...deptRows.map((d) => d.count));

  return (
    <div>
      <section className="hero-band no-print">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
          <div style={{ flex: '1 1 360px' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow">Insights</span>
              <span className="badge">{new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
            </div>
            <h1 className="hero-title">Organisation <em>insights</em></h1>
            <p className="hero-subtitle">Headcount, delivery and team health across every department and city.</p>
            <div style={{ display: 'flex', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" onClick={handleExportCSV} disabled={loading}>
                <FileSpreadsheet size={15} /> Export CSV
              </button>
              <button type="button" className="btn btn-outline" onClick={handleExportPDF}>
                <Printer size={15} /> Print
              </button>
              <button type="button" className="btn btn-outline" onClick={loadData} disabled={loading} aria-label="Refresh insights">
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
          <div className="hero-stats">
            <div className="hero-stat">
              <div className="hero-stat-label"><Users size={12} /> Headcount</div>
              <div className="hero-stat-value"><CountUp value={people.length} /></div>
              <div className="hero-stat-meta">{departments.length} departments · {cityCounts.length} cities</div>
            </div>
            <div className="hero-stat">
              <div className="hero-stat-label"><CheckCircle2 size={12} /> Tasks done</div>
              <div className="hero-stat-value"><CountUp value={completionPct} />%</div>
              <div className="hero-stat-meta">{completedTasks} of {totalTasks}</div>
            </div>
            <div className="hero-stat">
              <div className="hero-stat-label"><FolderKanban size={12} /> On track</div>
              <div className="hero-stat-value"><CountUp value={projectsOnTrackPct} />%</div>
              <div className="hero-stat-meta">{onTrackProjects} of {activeProjectsCount} projects</div>
            </div>
            <div className={`hero-stat ${pendingLeave ? 'alert' : ''}`}>
              <div className="hero-stat-label"><Plane size={12} /> Leave pending</div>
              <div className="hero-stat-value"><CountUp value={pendingLeave} /></div>
              <div className="hero-stat-meta">awaiting approval</div>
            </div>
          </div>
        </div>
      </section>

      <div className="page-container insights-export-container">
        {exportNotice && (
          <div className="list-row no-print" role="status" style={{ marginBottom: 16, borderColor: 'color-mix(in oklab, var(--status-active) 30%, transparent)' }}>
            <span className="tone-icon teal"><Download size={15} /></span>
            <span className="list-row-main"><span className="list-row-title">{exportNotice}</span></span>
          </div>
        )}

        {error && (
          <div className="list-row tone-danger" role="alert" style={{ marginBottom: 16 }}>
            <span className="tone-icon danger"><AlertCircle size={15} /></span>
            <span className="list-row-main"><span className="list-row-title">{error}</span></span>
            <button type="button" className="btn btn-outline btn-sm" onClick={loadData}>Retry</button>
          </div>
        )}

        {loading ? (
          <>
            <div className="kpi-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 112, borderRadius: 'var(--radius-lg)' }} />)}</div>
            <div className="panel-grid">{[0, 1].map((i) => <div key={i} className="skeleton" style={{ height: 260, borderRadius: 'var(--radius-xl)' }} />)}</div>
          </>
        ) : (
          !error && (
            <>
              <div className="kpi-grid">
                {[
                  { icon: Clock, label: 'Overdue tasks', value: overdueTasks, sub: `${inProgressTasks} in progress`, danger: overdueTasks > 0 },
                  { icon: BarChart3, label: 'Decisions logged', value: decisionsFormalized, sub: 'In the decision register' },
                  { icon: Calendar, label: 'Meeting hours', value: Number(totalHours), decimals: 1, suffix: 'h', sub: `${completedMeetings} held · ${upcomingMeetings} upcoming` },
                  { icon: Handshake, label: 'Partners', value: partnerCount, sub: `${activePartnerCount} active` },
                ].map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <div key={kpi.label} className="kpi-card">
                      <div className="kpi-label"><span>{kpi.label}</span><Icon size={15} /></div>
                      <div className="kpi-value" style={{ color: kpi.danger ? 'var(--atlas-danger-strong)' : undefined }}>
                        <CountUp value={kpi.value} decimals={kpi.decimals || 0} />{kpi.suffix || ''}
                      </div>
                      <div className="kpi-meta">{kpi.sub}</div>
                    </div>
                  );
                })}
              </div>

              <div className="panel-grid">
                {/* Task flow */}
                <div className="atlas-card">
                  <div className="card-header">
                    <div>
                      <h2>Work in flight</h2>
                      <p className="card-sub">{totalTasks} tasks by status</p>
                    </div>
                    {overdueTasks > 0 && <span className="badge badge-danger">{overdueTasks} overdue</span>}
                  </div>
                  <div className="card-body">
                    {totalTasks === 0 ? (
                      <div className="empty-state">No tasks yet.</div>
                    ) : (
                      <>
                        <div style={{ display: 'flex', height: 14, borderRadius: 99, overflow: 'hidden', gap: 2, marginBottom: 18 }}>
                          {statusCounts.filter((x) => x.count > 0).map((x, i) => (
                            <span
                              key={x.label}
                              title={`${x.label}: ${x.count}`}
                              style={{ flex: x.count, background: STATUS_COLORS[x.label], transformOrigin: 'left', animation: `growX 700ms var(--ease-out) ${i * 80}ms both` }}
                            />
                          ))}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 10 }}>
                          {statusCounts.map((x) => (
                            <div key={x.label} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span style={{ width: 10, height: 10, borderRadius: 3, background: STATUS_COLORS[x.label], flexShrink: 0 }} />
                              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'capitalize', flex: 1 }}>{x.label}</span>
                              <span className="tabular-nums" style={{ fontSize: '0.84rem', fontWeight: 600 }}>{x.count}</span>
                            </div>
                          ))}
                        </div>
                        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border-subtle)', display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          <span><BookOpen size={13} style={{ verticalAlign: -2 }} /> <strong className="tabular-nums">{docCount}</strong> policies &amp; docs</span>
                          <span><FileText size={13} style={{ verticalAlign: -2 }} /> <strong className="tabular-nums">{fileCount}</strong> files · {fileSizeMB} MB</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Where the team is */}
                <div className="atlas-card">
                  <div className="card-header">
                    <div>
                      <h2>Where the team is</h2>
                      <p className="card-sub">Headcount by city</p>
                    </div>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/people')}>Directory</button>
                  </div>
                  <div className="card-body stack" style={{ gap: 12 }}>
                    {cityCounts.length === 0 ? (
                      <div className="empty-state">No people yet.</div>
                    ) : (
                      cityCounts.map(([city, n]) => (
                        <div key={city} style={{ display: 'grid', gridTemplateColumns: '110px 1fr 28px', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontSize: '0.82rem', fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6 }}><MapPin size={12} color="var(--text-muted)" />{city}</span>
                          <div className="meter" style={{ height: 8 }}><span style={{ width: `${(n / maxCity) * 100}%` }} /></div>
                          <span className="tabular-nums" style={{ fontSize: '0.82rem', fontWeight: 600, textAlign: 'right' }}>{n}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="panel-grid">
                {/* Departments */}
                <div className="atlas-card">
                  <div className="card-header">
                    <div>
                      <h2>Departments</h2>
                      <p className="card-sub">Share of headcount</p>
                    </div>
                  </div>
                  <div className="card-body stack" style={{ gap: 12 }}>
                    {deptRows.length === 0 ? (
                      <div className="empty-state">No departments set up.</div>
                    ) : (
                      deptRows.map((d) => (
                        <div key={d.id}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 5 }}>
                            <span style={{ fontWeight: 500 }}>{d.name}</span>
                            <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                              <strong style={{ color: 'var(--text-primary)' }}>{d.count}</strong> · {people.length ? Math.round((d.count / people.length) * 100) : 0}%
                            </span>
                          </div>
                          <div className="meter ok"><span style={{ width: `${(d.count / maxDept) * 100}%` }} /></div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Projects */}
                <div className="atlas-card">
                  <div className="card-header">
                    <div>
                      <h2>Projects</h2>
                      <p className="card-sub">Progress and status</p>
                    </div>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/projects')}>All projects</button>
                  </div>
                  <div className="card-body stack">
                    {projects.length === 0 ? (
                      <div className="empty-state">No projects yet.</div>
                    ) : (
                      projects.map((p) => {
                        const health = healthById.get(p.id);
                        const tone = health?.status === 'healthy' ? 'ok' : health?.status === 'at_risk' ? 'danger' : 'warn';
                        const progress = progressFor(p.id, p.progress);
                        return (
                          <button key={p.id} type="button" className="list-row" onClick={() => navigate(`/project/${p.id}`)}>
                            <span className="list-row-main">
                              <span className="list-row-title" style={{ display: 'block' }}>{p.name}</span>
                              <span className="list-row-meta" style={{ display: 'block' }}>{p.ownerName} · {p.category}</span>
                            </span>
                            <div style={{ width: 110 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                                <span className={`health-pill ${tone}`} style={{ padding: 0, background: 'none' }}>{health?.label ?? p.status.replace('_', ' ')}</span>
                                <span className="tabular-nums" style={{ fontSize: '0.76rem', fontWeight: 600 }}>{progress}%</span>
                              </div>
                              <div className={`meter ${tone === 'ok' ? '' : tone}`}><span style={{ width: `${progress}%` }} /></div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
};
