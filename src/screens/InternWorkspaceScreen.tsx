import React, { useState, useEffect } from 'react';
import {
  Home,
  CheckSquare,
  FolderKanban,
  BookOpen,
  Radio,
  Video,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Bell,
  Search,
  ChevronRight,
  Loader2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { internService, InternHomeData } from '../services/internService';
import { tasksService } from '../services/tasksService';
import { TaskStatus } from '../types/database';
import { getLocalDateString } from '../lib/dateUtils';

interface InternWorkspaceScreenProps {
  navigate: (path: string) => void;
  initialTab?: 'home' | 'tasks' | 'projects' | 'knowledge' | 'communication' | 'meetings';
}

export const InternWorkspaceScreen: React.FC<InternWorkspaceScreenProps> = ({
  navigate,
  initialTab = 'home'
}) => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'home' | 'tasks' | 'projects' | 'knowledge' | 'communication' | 'meetings'>(initialTab);

  const [data, setData] = useState<InternHomeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Task filter in Tasks tab
  const [taskFilter, setTaskFilter] = useState<'all' | 'due_today' | 'overdue' | 'in_progress' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await internService.getInternHomeData(user?.id);
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load intern workspace data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    if (!user?.id) return;
    const unsub = tasksService.subscribeToTasks(() => {
      loadData();
    });

    const handler = () => loadData();
    window.addEventListener('atlas:refresh-data', handler);

    return () => {
      unsub();
      window.removeEventListener('atlas:refresh-data', handler);
    };
  }, [user?.id]);

  const handleUpdateTaskStatus = async (taskId: string, newStatus: TaskStatus) => {
    try {
      await tasksService.updateTask(taskId, { status: newStatus });
      await loadData();
    } catch (err: any) {
      alert(`Could not update task: ${err?.message || err}`);
    }
  };

  if (loading) {
    return (
      <div className="page-container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', gap: 12 }}>
        <Loader2 size={32} className="animate-spin" style={{ color: 'var(--atlas-navy)' }} />
        <span style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)' }}>Loading your intern workspace…</span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="page-container" style={{ padding: 40 }}>
        <div className="atlas-card" style={{ padding: 32, textAlign: 'center', border: '1px solid rgba(239,68,68,0.2)' }}>
          <AlertTriangle size={32} color="var(--atlas-danger-strong)" style={{ margin: '0 auto 12px' }} />
          <h3 style={{ fontSize: 16, color: 'var(--atlas-danger-strong)', marginBottom: 6 }}>Workspace Connection Issue</h3>
          <p style={{ fontSize: 13, color: 'var(--atlas-text-secondary)', marginBottom: 16 }}>{error || 'Unable to retrieve your intern data.'}</p>
          <button className="btn btn-primary btn-sm" onClick={loadData}>Retry</button>
        </div>
      </div>
    );
  }

  const { metrics, assignedTasks, myProjects, upcomingMeetings, recentNotifications, relevantKnowledge } = data;

  // Filter tasks in Tasks tab
  const today = getLocalDateString();
  const filteredTasks = assignedTasks.filter(t => {
    if (taskFilter === 'due_today') return t.status !== 'completed' && t.due_date === today;
    if (taskFilter === 'overdue') return t.status !== 'completed' && t.due_date && t.due_date < today;
    if (taskFilter === 'in_progress') return t.status === 'in_progress';
    if (taskFilter === 'completed') return t.status === 'completed';
    return true;
  }).filter(t => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return t.title.toLowerCase().includes(q) || (t.description && t.description.toLowerCase().includes(q));
  });

  return (
    <div className="page-container">
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
              Intern Workspace
            </h1>
            <span className="badge badge-navy" style={{ fontSize: 10 }}>INTERN OS</span>
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', margin: 0 }}>
            Welcome back, {user?.name || 'Teammate'}. Here is your focused work, active projects, and learning guides.
          </p>
        </div>

        {/* Global Task Search */}
        <div style={{ position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 9, color: 'var(--atlas-text-muted)' }} />
          <input
            type="text"
            placeholder="Search my tasks & projects…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              padding: '6px 12px 6px 30px',
              fontSize: 12.5,
              border: '1px solid var(--atlas-grey)',
              borderRadius: 6,
              background: 'var(--atlas-card-bg)',
              color: 'var(--atlas-text-primary)',
              width: 240
            }}
          />
        </div>
      </div>

      {/* Internal Navigation Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--atlas-grey)', marginBottom: 20, gap: 4, overflowX: 'auto' }}>
        {[
          { id: 'home', label: 'Intern Home', icon: Home },
          { id: 'tasks', label: `My Tasks (${metrics.totalAssigned - metrics.completed})`, icon: CheckSquare },
          { id: 'projects', label: `My Projects (${myProjects.length})`, icon: FolderKanban },
          { id: 'knowledge', label: `Knowledge (${relevantKnowledge.length})`, icon: BookOpen },
          { id: 'communication', label: 'Communication', icon: Radio },
          { id: 'meetings', label: `Meetings (${upcomingMeetings.length})`, icon: Video }
        ].map((t) => {
          const Icon = t.icon;
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as any)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                fontSize: 13,
                fontWeight: isActive ? 600 : 500,
                color: isActive ? 'var(--atlas-navy)' : 'var(--atlas-text-secondary)',
                borderBottom: isActive ? '2px solid var(--atlas-navy)' : '2px solid transparent',
                background: 'transparent',
                borderTop: 'none',
                borderLeft: 'none',
                borderRight: 'none',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease'
              }}
            >
              <Icon size={14} color={isActive ? 'var(--atlas-navy)' : 'var(--atlas-text-muted)'} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* =====================================================================
          TAB 1: INTERN HOME
         ===================================================================== */}
      {activeTab === 'home' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Top KPI Metric Row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
            <div
              className="atlas-card"
              onClick={() => { setActiveTab('tasks'); setTaskFilter('due_today'); }}
              style={{ padding: '16px', cursor: 'pointer', borderLeft: metrics.dueToday > 0 ? '4px solid #3B82F6' : '4px solid var(--atlas-grey)' }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Due Today</span>
              <div style={{ fontSize: 24, fontWeight: 700, color: metrics.dueToday > 0 ? 'var(--atlas-info-strong)' : 'var(--atlas-navy)', marginTop: 4 }}>
                {metrics.dueToday}
              </div>
              <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginTop: 2, display: 'block' }}>Requires Attention</span>
            </div>

            <div
              className="atlas-card"
              onClick={() => { setActiveTab('tasks'); setTaskFilter('overdue'); }}
              style={{ padding: '16px', cursor: 'pointer', borderLeft: metrics.overdue > 0 ? '4px solid #DC2626' : '4px solid var(--atlas-grey)' }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Overdue</span>
              <div style={{ fontSize: 24, fontWeight: 700, color: metrics.overdue > 0 ? 'var(--atlas-danger-strong)' : 'var(--atlas-navy)', marginTop: 4 }}>
                {metrics.overdue}
              </div>
              <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginTop: 2, display: 'block' }}>Past Deadline</span>
            </div>

            <div
              className="atlas-card"
              onClick={() => { setActiveTab('tasks'); setTaskFilter('in_progress'); }}
              style={{ padding: '16px', cursor: 'pointer', borderLeft: '4px solid #F59E0B' }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>In Progress</span>
              <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--atlas-warning-strong)', marginTop: 4 }}>
                {metrics.inProgress}
              </div>
              <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginTop: 2, display: 'block' }}>Currently Active</span>
            </div>

            <div
              className="atlas-card"
              onClick={() => { setActiveTab('tasks'); setTaskFilter('completed'); }}
              style={{ padding: '16px', cursor: 'pointer', borderLeft: '4px solid #10B981' }}
            >
              <span style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Completed</span>
              <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--atlas-success-strong)', marginTop: 4 }}>
                {metrics.completed} / {metrics.totalAssigned}
              </div>
              <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginTop: 2, display: 'block' }}>{metrics.completionRatePct}% Completed</span>
            </div>
          </div>

          {/* Main 2-Column Section */}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.6fr) minmax(0, 1.4fr)', gap: 20, alignItems: 'flex-start' }}>
            {/* Left Column: Due Today & My Active Tasks */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Due Today / Urgent Tasks */}
              <div className="atlas-card" style={{ padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Clock size={16} color="var(--atlas-navy)" />
                    <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                      Action Items & Tasks ({assignedTasks.filter(t => t.status !== 'completed').length})
                    </h3>
                  </div>
                  <button className="btn btn-ghost btn-sm" onClick={() => setActiveTab('tasks')} style={{ fontSize: 11.5 }}>
                    View All Tasks
                  </button>
                </div>

                {assignedTasks.filter(t => t.status !== 'completed').length === 0 ? (
                  <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--atlas-text-secondary)', fontSize: 13 }}>
                    <CheckCircle2 size={24} color="var(--status-active)" style={{ margin: '0 auto 8px' }} />
                    All assigned tasks completed! Great work.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {assignedTasks.filter(t => t.status !== 'completed').slice(0, 5).map((t) => {
                      const isOver = t.due_date && t.due_date < today;
                      const isDueT = t.due_date === today;
                      return (
                        <div
                          key={t.id}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 6,
                            border: '1px solid var(--atlas-grey)',
                            background: isOver ? 'rgba(239,68,68,0.08)' : isDueT ? 'rgba(59,130,246,0.08)' : 'var(--atlas-surface-muted)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                            <input
                              type="checkbox"
                              checked={t.status === 'completed'}
                              onChange={() => handleUpdateTaskStatus(t.id, t.status === 'completed' ? 'todo' : 'completed')}
                              style={{ cursor: 'pointer', width: 16, height: 16 }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {t.title}
                              </div>
                              <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', display: 'flex', gap: 8, marginTop: 2 }}>
                                {t.due_date && (
                                  <span style={{ color: isOver ? 'var(--atlas-danger-strong)' : isDueT ? 'var(--atlas-info-strong)' : 'var(--atlas-text-secondary)', fontWeight: isOver || isDueT ? 600 : 400 }}>
                                    Due: {t.due_date}
                                  </span>
                                )}
                                <span className={`badge ${t.priority === 'urgent' ? 'badge-danger' : t.priority === 'high' ? 'badge-yellow' : 'badge-navy'}`} style={{ fontSize: 9.5 }}>
                                  {t.priority}
                                </span>
                              </div>
                            </div>
                          </div>

                          <select
                            value={t.status}
                            onChange={(e) => handleUpdateTaskStatus(t.id, e.target.value as TaskStatus)}
                            style={{ padding: '3px 6px', fontSize: 11, borderRadius: 4, border: '1px solid var(--atlas-grey)', background: 'var(--atlas-card-bg)', color: 'var(--atlas-text-primary)' }}
                          >
                            <option value="todo">To Do</option>
                            <option value="in_progress">In Progress</option>
                            <option value="review">Review</option>
                            <option value="completed">Completed</option>
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* My Projects */}
              <div className="atlas-card" style={{ padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <FolderKanban size={16} color="var(--atlas-navy)" />
                    <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                      My Project Memberships ({myProjects.length})
                    </h3>
                  </div>
                </div>

                {myProjects.length === 0 ? (
                  <div style={{ padding: '20px 0', textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 12.5 }}>
                    You are not currently assigned to any projects.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {myProjects.map((p) => (
                      <div
                        key={p.id}
                        onClick={() => navigate(`/project/${p.id}`)}
                        style={{
                          padding: '12px 14px',
                          borderRadius: 6,
                          border: '1px solid var(--atlas-grey)',
                          background: 'var(--atlas-bg)',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>{p.name}</span>
                          <span className="badge badge-navy" style={{ fontSize: 10, textTransform: 'capitalize' }}>
                            {p.status.replace('_', ' ')}
                          </span>
                        </div>
                        {p.description && (
                          <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {p.description}
                          </div>
                        )}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 }}>
                          <div style={{ flex: 1, height: 6, background: 'var(--atlas-grey)', borderRadius: 3, overflow: 'hidden' }}>
                            <div style={{ width: `${p.progressPct}%`, height: '100%', background: p.progressPct === 100 ? 'var(--status-active)' : 'var(--atlas-navy)' }} />
                          </div>
                          <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>
                            {p.myTaskCount} task{p.myTaskCount !== 1 ? 's' : ''} assigned ({p.progressPct}% project total)
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Meetings, Notifications, Knowledge */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Upcoming Meetings */}
              <div className="atlas-card" style={{ padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Video size={16} color="var(--atlas-navy)" />
                    <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                      Upcoming Meetings & Syncs
                    </h3>
                  </div>
                </div>

                {upcomingMeetings.length === 0 ? (
                  <div style={{ padding: '16px 0', textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 12.5 }}>
                    No upcoming meetings scheduled.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {upcomingMeetings.map((m) => (
                      <div
                        key={m.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 6,
                          border: '1px solid var(--atlas-grey)',
                          background: 'var(--atlas-card-bg)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center'
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--atlas-navy)' }}>{m.title}</div>
                          <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
                            {m.startDate} {m.projectName ? `· ${m.projectName}` : ''}
                          </div>
                        </div>
                        <span className="badge badge-navy" style={{ fontSize: 10, textTransform: 'capitalize' }}>
                          {m.eventType}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Learning & Knowledge Base Guides */}
              <div className="atlas-card" style={{ padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <BookOpen size={16} color="var(--atlas-navy)" />
                    <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                      Knowledge & SOP Guides
                    </h3>
                  </div>
                  <button className="btn btn-ghost btn-sm" onClick={() => setActiveTab('knowledge')} style={{ fontSize: 11.5 }}>
                    Browse
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {relevantKnowledge.slice(0, 4).map((doc) => (
                    <div
                      key={doc.id}
                      onClick={() => navigate(`/document/${doc.id}`)}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: '1px solid var(--atlas-grey)',
                        background: 'var(--atlas-bg)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}
                    >
                      <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--atlas-navy)' }}>{doc.title}</span>
                      <ChevronRight size={13} color="var(--atlas-text-muted)" />
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Notifications */}
              <div className="atlas-card" style={{ padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Bell size={16} color="var(--atlas-navy)" />
                    <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                      Recent Notifications
                    </h3>
                  </div>
                </div>

                {recentNotifications.length === 0 ? (
                  <div style={{ padding: '12px 0', textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 12 }}>
                    No unread notifications.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {recentNotifications.map((notif) => (
                      <div
                        key={notif.id}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 6,
                          background: notif.is_read ? 'transparent' : 'rgba(59,130,246,0.06)',
                          borderBottom: '1px solid var(--atlas-grey)',
                          fontSize: 12
                        }}
                      >
                        <div style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{notif.title}</div>
                        {notif.subtitle && <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>{notif.subtitle}</div>}
                        <div style={{ fontSize: 10, color: 'var(--atlas-text-muted)', marginTop: 2 }}>
                          {new Date(notif.created_at).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: MY TASKS
         ===================================================================== */}
      {activeTab === 'tasks' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Filter Bar */}
          <div className="atlas-card" style={{ padding: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {(['all', 'due_today', 'overdue', 'in_progress', 'completed'] as const).map((f) => (
              <button
                key={f}
                className={`btn btn-sm ${taskFilter === f ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setTaskFilter(f)}
                style={{ fontSize: 12, textTransform: 'capitalize' }}
              >
                {f.replace('_', ' ')}
              </button>
            ))}

            <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--atlas-text-secondary)' }}>
              Showing {filteredTasks.length} of {assignedTasks.length} task(s)
            </span>
          </div>

          {/* Task List */}
          <div className="atlas-card" style={{ padding: 0, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: 'var(--atlas-bg)', borderBottom: '1px solid var(--atlas-grey)', textAlign: 'left', color: 'var(--atlas-text-secondary)' }}>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Task Title</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Priority</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Due Date</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600 }}>Status</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600, textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-muted)' }}>
                      No tasks found in this view.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((t) => (
                    <tr key={t.id} style={{ borderBottom: '1px solid var(--atlas-grey)' }}>
                      <td style={{ padding: '10px 16px' }}>
                        <div style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{t.title}</div>
                        {t.description && (
                          <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', maxWidth: 350, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {t.description}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <span className={`badge ${t.priority === 'urgent' ? 'badge-danger' : t.priority === 'high' ? 'badge-yellow' : 'badge-navy'}`} style={{ fontSize: 10, textTransform: 'capitalize' }}>
                          {t.priority}
                        </span>
                      </td>
                      <td style={{ padding: '10px 16px', color: t.due_date && t.due_date < today ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-body)', fontWeight: t.due_date && t.due_date < today ? 600 : 400 }}>
                        {t.due_date || '—'}
                      </td>
                      <td style={{ padding: '10px 16px' }}>
                        <select
                          value={t.status}
                          onChange={(e) => handleUpdateTaskStatus(t.id, e.target.value as TaskStatus)}
                          style={{ padding: '4px 8px', borderRadius: 4, border: '1px solid var(--atlas-grey)', background: 'var(--atlas-card-bg)', color: 'var(--atlas-text-primary)', fontSize: 11.5 }}
                        >
                          <option value="todo">To Do</option>
                          <option value="in_progress">In Progress</option>
                          <option value="review">Review</option>
                          <option value="completed">Completed</option>
                        </select>
                      </td>
                      <td style={{ padding: '10px 16px', textAlign: 'right' }}>
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={() => navigate(`/tasks/${t.id}`)}
                          style={{ padding: '4px 8px', fontSize: 11 }}
                        >
                          Open Details
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: MY PROJECTS
         ===================================================================== */}
      {activeTab === 'projects' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
            {myProjects.length === 0 ? (
              <div className="atlas-card" style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-muted)', gridColumn: '1 / -1' }}>
                You are not currently assigned to any projects.
              </div>
            ) : (
              myProjects.map((p) => (
                <div
                  key={p.id}
                  className="atlas-card"
                  onClick={() => navigate(`/project/${p.id}`)}
                  style={{ padding: 18, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>{p.name}</h3>
                    <span className="badge badge-navy" style={{ fontSize: 10, textTransform: 'capitalize' }}>
                      {p.status.replace('_', ' ')}
                    </span>
                  </div>

                  <p style={{ fontSize: 12, color: 'var(--atlas-text-secondary)', margin: 0, minHeight: 32 }}>
                    {p.description || 'Active project workspace.'}
                  </p>

                  <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--atlas-grey)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--atlas-text-secondary)', marginBottom: 4 }}>
                      <span>My Assigned Tasks</span>
                      <span style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{p.myTaskCount}</span>
                    </div>
                    <div style={{ height: 6, background: 'var(--atlas-grey)', borderRadius: 3, overflow: 'hidden' }}>
                      <div style={{ width: `${p.progressPct}%`, height: '100%', background: p.progressPct === 100 ? 'var(--status-active)' : 'var(--atlas-navy)' }} />
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: KNOWLEDGE
         ===================================================================== */}
      {activeTab === 'knowledge' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="atlas-card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 14 }}>
              Accessible Knowledge & Onboarding Resources
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {relevantKnowledge.map((doc) => (
                <div
                  key={doc.id}
                  onClick={() => navigate(`/document/${doc.id}`)}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 6,
                    border: '1px solid var(--atlas-grey)',
                    background: 'var(--atlas-bg)',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>{doc.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
                      Updated: {new Date(doc.updated_at).toLocaleDateString()}
                    </div>
                  </div>
                  <ChevronRight size={14} color="var(--atlas-text-muted)" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 5: COMMUNICATION
         ===================================================================== */}
      {activeTab === 'communication' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="atlas-card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 12 }}>
              Announcements & Team Communication
            </h3>
            <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', marginBottom: 16 }}>
              Stay updated with company-wide broadcasts, team updates, and active discussion channels.
            </p>
            <button className="btn btn-primary btn-sm" onClick={() => navigate('/announcements')} style={{ alignSelf: 'flex-start' }}>
              Open Communication Feed
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 6: MEETINGS
         ===================================================================== */}
      {activeTab === 'meetings' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="atlas-card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 14 }}>
              My Scheduled Meetings
            </h3>
            {upcomingMeetings.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>
                No scheduled meetings found.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {upcomingMeetings.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 6,
                      border: '1px solid var(--atlas-grey)',
                      background: 'var(--atlas-bg)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>{m.title}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
                        {m.startDate} {m.endDate ? `→ ${m.endDate}` : ''} {m.projectName ? `· ${m.projectName}` : ''}
                      </div>
                      {m.description && <div style={{ fontSize: 11, color: 'var(--atlas-text-body-muted)', marginTop: 4 }}>{m.description}</div>}
                    </div>
                    <button className="btn btn-outline btn-sm" onClick={() => navigate('/meetings')} style={{ fontSize: 11 }}>
                      View Meeting
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
