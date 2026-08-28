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
  Loader2,
  AlertCircle,
  RefreshCw,
  Download,
  FileSpreadsheet,
  Printer
} from 'lucide-react';
import { projectsService } from '../services/projectsService';
import { tasksService } from '../services/tasksService';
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
  const onTrackProjects = projects.filter(p => p.status === 'on_track').length;
  const projectsOnTrackPct = activeProjectsCount > 0 ? Math.round((onTrackProjects / activeProjectsCount) * 100) : 0;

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
      rows.push(`"ATLAS EXECUTIVE TELEMETRY & INSIGHTS REPORT"`);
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
          rows.push(`"${(p.name || '').replace(/"/g, '""')}","${(p.category || '').replace(/"/g, '""')}","${p.status}","${p.progress}%","${p.deadline || 'No deadline'}"`);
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

      setExportNotice('CSV Report downloaded successfully!');
      setTimeout(() => setExportNotice(null), 4000);
    } catch (e: any) {
      setError(`CSV Export failed: ${e?.message || 'Unknown error'}`);
    }
  };

  const handleExportPDF = () => {
    // Triggers native browser print formatted via @media print stylesheet
    window.print();
  };

  return (
    <div className="page-container insights-export-container">
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 12 }} className="no-print">
        <div>
          <h1 style={{ fontSize: 24, marginBottom: 4 }}>Organisation Insights & Executive Velocity</h1>
          <p style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)' }}>
            Live aggregated operational telemetry across Engineering, Product, Research, and Operations.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn btn-outline btn-sm" onClick={handleExportCSV} style={{ gap: 6 }}>
            <FileSpreadsheet size={14} color="var(--status-active)" />
            <span>Export CSV</span>
          </button>
          <button className="btn btn-outline btn-sm" onClick={handleExportPDF} style={{ gap: 6 }}>
            <Printer size={14} color="var(--atlas-navy)" />
            <span>Export PDF / Print</span>
          </button>
          <button className="btn btn-outline btn-sm" onClick={loadData} disabled={loading} style={{ gap: 6 }}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div style={{ padding: '10px 16px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)', borderRadius: 8, color: 'var(--atlas-success-strong)', fontSize: 13, marginBottom: 20 }} className="no-print">
          {exportNotice}
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div style={{ padding: '12px 16px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8, color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><AlertCircle size={16} />{error}</span>
          <button className="btn btn-outline btn-sm" onClick={loadData} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'rgba(239,68,68,0.3)' }}>Retry</button>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div style={{ textAlign: 'center', padding: 60 }}>
          <Loader2 size={28} className="animate-spin" style={{ margin: '0 auto 12px', color: 'var(--atlas-navy)' }} />
          <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Aggregating organisation telemetry…</p>
        </div>
      )}

      {!loading && !error && (
        <>
          {/* KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 28 }}>
            {[
              { icon: FolderKanban, label: 'Active Projects', value: String(activeProjectsCount), sub: `${projectsOnTrackPct}% on track`, color: 'var(--atlas-navy)' },
              { icon: CheckCircle2, label: 'Task Completion', value: `${completionPct}%`, sub: `${completedTasks} of ${totalTasks} tasks`, color: '#FCA311' },
              { icon: BarChart3, label: 'Decisions Formalized', value: String(decisionsFormalized), sub: 'Architecture Registry', color: 'var(--atlas-navy)' },
              { icon: Clock, label: 'Meeting Hours', value: `${totalHours}h`, sub: `${meetings.length} sessions (${upcomingMeetings} upcoming)`, color: 'var(--atlas-navy)' },
              { icon: Users, label: 'Active Teammates', value: String(people.length), sub: `${departments.length} departments`, color: 'var(--status-active)' },
              { icon: Handshake, label: 'Partnerships', value: String(partnerCount), sub: `${activePartnerCount} active`, color: '#8B5CF6' },
              { icon: BookOpen, label: 'Knowledge Docs', value: String(docCount), sub: 'Published SOPs & specs', color: 'var(--atlas-navy)' },
              { icon: FileText, label: 'Files Stored', value: String(fileCount), sub: `${fileSizeMB} MB total`, color: '#F59E0B' },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div key={kpi.label} className="atlas-card" style={{ padding: 18 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <Icon size={15} color={kpi.color} />
                    <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)' }}>{kpi.label}</span>
                  </div>
                  <div style={{ fontSize: 30, fontWeight: 800, fontFamily: 'var(--font-ui)', color: kpi.color }}>{kpi.value}</div>
                  <div style={{ fontSize: 12, color: 'var(--atlas-text-secondary)', marginTop: 4 }}>{kpi.sub}</div>
                </div>
              );
            })}
          </div>

          {/* Task Status Distribution */}
          <div className="atlas-card" style={{ marginBottom: 24 }}>
            <div className="card-header">
              <h3 style={{ fontSize: 15 }}>Task Status Distribution</h3>
              <span className="badge badge-navy">{overdueTasks} overdue</span>
            </div>
            <div className="card-body">
              {totalTasks === 0 ? (
                <div style={{ padding: 20, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>No tasks created yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {statusCounts.map(s => (
                    <div key={s.label}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 600, marginBottom: 3 }}>
                        <span style={{ textTransform: 'capitalize' }}>{s.label}</span>
                        <span>{s.count} ({totalTasks > 0 ? Math.round((s.count / totalTasks) * 100) : 0}%)</span>
                      </div>
                      <div style={{ height: 8, background: 'var(--atlas-grey-light)', borderRadius: 4, overflow: 'hidden' }}>
                        <div style={{
                          height: '100%',
                          width: `${Math.round((s.count / maxStatusCount) * 100)}%`,
                          background: s.label === 'completed' ? 'var(--status-active)' : s.label === 'blocked' ? 'var(--status-danger)' : s.label === 'in progress' ? '#FCA311' : 'var(--atlas-navy)',
                          borderRadius: 4,
                          transition: 'width 0.3s'
                        }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Projects Table */}
          <div className="atlas-card" style={{ marginBottom: 24 }}>
            <div className="card-header">
              <h3 style={{ fontSize: 15 }}>Strategic Projects & Milestone Delivery</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => navigate('/projects')}>View All →</button>
            </div>
            <div className="card-body">
              {projects.length === 0 ? (
                <div style={{ padding: 36, textAlign: 'center', color: 'var(--atlas-text-muted)' }}>
                  <FolderKanban size={28} style={{ margin: '0 auto 8px' }} />
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--atlas-navy)', marginTop: 8 }}>No Projects Created Yet</div>
                </div>
              ) : (
                <table className="atlas-table">
                  <thead><tr><th>Project</th><th>Category</th><th>Status</th><th>Progress</th><th>Owner</th></tr></thead>
                  <tbody>
                    {projects.map(p => (
                      <tr key={p.id} onClick={() => navigate(`/project/${p.id}`)} style={{ cursor: 'pointer' }}>
                        <td style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{p.name}</td>
                        <td><span className="badge badge-navy">{p.category}</span></td>
                        <td><span className={`badge ${p.status === 'on_track' ? 'badge-success' : p.status === 'at_risk' ? 'badge-danger' : 'badge-yellow'}`}>{p.status.replace('_', ' ')}</span></td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <div style={{ width: 60, height: 6, background: 'var(--atlas-grey-light)', borderRadius: 3, overflow: 'hidden' }}>
                              <div style={{ width: `${p.progress}%`, height: '100%', background: 'var(--atlas-yellow)', borderRadius: 3 }} />
                            </div>
                            <span style={{ fontSize: 11, fontWeight: 700 }}>{p.progress}%</span>
                          </div>
                        </td>
                        <td>{p.ownerName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Department Distribution */}
          <div className="atlas-card">
            <div className="card-header"><h3 style={{ fontSize: 15 }}>Department Distribution & Active Headcount</h3></div>
            <div className="card-body">
              {departments.length === 0 ? (
                <div style={{ padding: 20, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>No departments initialized.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {departments.map(dept => {
                    const memberCount = people.filter(p => p.department === dept.name).length;
                    const pct = people.length > 0 ? Math.round((memberCount / people.length) * 100) : 0;
                    return (
                      <div key={dept.id}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                          <span>{dept.name}</span><span>{memberCount} ({pct}%)</span>
                        </div>
                        <div style={{ height: 8, background: 'var(--atlas-grey-light)', borderRadius: 4, overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: 'var(--atlas-navy)', borderRadius: 4, transition: 'width 0.3s' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
