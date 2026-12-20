import React, { useState, useEffect } from 'react';
import {
  Kanban,
  List,
  Plus,
  Filter,
  Search,
  Clock,
  AlertTriangle,
  AlertCircle,
  Calendar,
  Video,
  Inbox,
  FolderKanban,
  Loader2,
  X,
  ArrowUpRight,
  Plane,
  Wallet
} from 'lucide-react';
import { TodayPulse } from '../components/TodayPulse';
import { CountUp } from '../components/motion';
import { greetingIST } from '../lib/indiaLocale';
import { Task, Project, Meeting } from '../data/atlasData';
import { tasksService } from '../services/tasksService';
import { projectsService } from '../services/projectsService';
import { meetingsService } from '../services/meetingsService';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import {
  getLocalDateString,
  isTaskDueToday,
  isTaskOverdue,
  isMeetingToday,
  isMeetingUpcoming,
  formatShortDate,
  sortMeetingsChronological
} from '../lib/dateUtils';

interface MyWorkScreenProps {
  navigate: (path: string) => void;
  openCreate: () => void;
  openAI: () => void;
}

export const MyWorkScreen: React.FC<MyWorkScreenProps> = ({
  navigate,
  openCreate,
  openAI: _openAI
}) => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'kanban' | 'list'>('kanban');
  const [filterPriority, setFilterPriority] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [userProjects, setUserProjects] = useState<Project[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<Task['status'] | null>(null);

  const isAdminOrLead = accessControlService.isAdminOrLead(user?.role);
  const canCreateTask = accessControlService.canCreateTask(user, userProjects.length);
  const todayStr = getLocalDateString();

  const refreshData = async () => {
    if (!user?.id) return;
    setLoading(true);
    setError(null);
    try {
      const [liveTasks, pList, mList] = await Promise.all([
        tasksService.getTasks(user.id),
        projectsService.getUserProjects(user.id, user.role),
        meetingsService.getMeetings()
      ]);
      setTasks(liveTasks || []);
      setUserProjects(pList || []);
      setMeetings(mList || []);

      // Check overdue tasks for active user (§₹0 Cost Rule)
      tasksService.checkAndNotifyOverdueTasks(user.id).catch(() => {});
    } catch (err: any) {
      setError(err?.message || 'Failed to load work data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshData();

    if (!user?.id) return;

    // Realtime tasks subscription
    const unsubTasks = tasksService.subscribeToTasks((event) => {
      if (event.eventType === 'INSERT' && event.new) {
        const task = event.new;
        if (task.assigneeId === user.id) {
          setTasks((prev) => {
            if (prev.some((t) => t.id === task.id)) return prev.map((t) => (t.id === task.id ? task : t));
            return [task, ...prev];
          });
        }
      } else if (event.eventType === 'UPDATE' && event.new) {
        const task = event.new;
        if (task.assigneeId === user.id) {
          setTasks((prev) => {
            if (prev.some((t) => t.id === task.id)) {
              return prev.map((t) => (t.id === task.id ? task : t));
            } else {
              return [task, ...prev];
            }
          });
        } else {
          setTasks((prev) => prev.filter((t) => t.id !== task.id));
        }
      } else if (event.eventType === 'DELETE' && event.old?.id) {
        const delId = event.old.id;
        setTasks((prev) => prev.filter((t) => t.id !== delId));
      }
    });

    const handler = () => refreshData();
    window.addEventListener('atlas:refresh-data', handler);
    return () => {
      unsubTasks();
      window.removeEventListener('atlas:refresh-data', handler);
    };
  }, [user?.id, user?.role]);

  const columns: { id: Task['status']; title: string }[] = [
    { id: 'backlog', title: 'Backlog' },
    { id: 'todo', title: 'To Do' },
    { id: 'in_progress', title: 'In Progress' },
    { id: 'blocked', title: 'Blocked' },
    { id: 'review', title: 'In Review' },
    { id: 'completed', title: 'Completed' }
  ];

  const handleToggleTask = async (taskId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const current = tasks.find(t => t.id === taskId);
    if (!current) return;
    const newStatus: Task['status'] = current.status === 'completed' ? 'in_progress' : 'completed';
    try {
      await tasksService.updateTaskStatus(taskId, newStatus);
      await refreshData();
    } catch (err: any) {
      setError(err?.message || 'Failed to update task status');
    }
  };

  const handleDropTask = async (taskId: string, targetStatus: Task['status']) => {
    const current = tasks.find(t => t.id === taskId);
    if (!current || current.status === targetStatus) return;

    const previousTasks = [...tasks];
    // Optimistic update
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, status: targetStatus } : t));
    setError(null);

    try {
      await tasksService.updateTaskStatus(taskId, targetStatus);
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (err: any) {
      // Rollback on permission or blocker failure
      setTasks(previousTasks);
      setError(err?.message || `Failed to move task to ${targetStatus}`);
    }
  };

  // Accurate Date & Task Computations — all derived from live user data
  const overdueTasks = tasks.filter(t => isTaskOverdue(t.dueDate, t.status, todayStr));
  const dueTodayTasks = tasks.filter(t => isTaskDueToday(t.dueDate, t.status, todayStr));
  const inProgressCount = tasks.filter(t => t.status === 'in_progress').length;
  const inReviewCount = tasks.filter(t => t.status === 'review').length;
  const completedCount = tasks.filter(t => t.status === 'completed').length;

  const todayMeetings = sortMeetingsChronological(meetings.filter(m => isMeetingToday(m, todayStr)));
  const upcomingMeetings = sortMeetingsChronological(meetings.filter(m => isMeetingUpcoming(m, todayStr, 7)));

  // Next Up: soonest future deadlines that are not already in the action area
  const nextUpTasks = tasks
    .filter(t => t.status !== 'completed' && !isTaskOverdue(t.dueDate, t.status, todayStr) && !isTaskDueToday(t.dueDate, t.status, todayStr) && t.dueDate && t.dueDate !== 'No deadline')
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))
    .slice(0, 3);

  const query = searchQuery.trim().toLowerCase();
  const filteredTasks = tasks.filter(
    (t) =>
      (filterPriority === 'all' || t.priority === filterPriority) &&
      (!query || t.title.toLowerCase().includes(query))
  );

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 24 }}>
          <div style={{ flex: '1 1 380px', minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow">{greetingIST()}</span>
              <span className="badge">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
            </div>
            <h1 className="hero-title">
              {user?.name ? <>Namaste, <em>{user.name.split(' ')[0]}</em></> : 'Namaste'}
            </h1>
            <p className="hero-subtitle">
              {loading
                ? 'Pulling together your day…'
                : (() => {
                    const urgent = overdueTasks.length + dueTodayTasks.length;
                    const m = todayMeetings.length;
                    const meet = m ? `${m} meeting${m === 1 ? '' : 's'} on the calendar` : '';
                    return urgent > 0
                      ? `${urgent} task${urgent === 1 ? '' : 's'} need${urgent === 1 ? 's' : ''} you today${meet ? ` and ${meet}` : ''}.`
                      : `You're all caught up${meet ? ` — ${meet}` : ''}. Make it count.`;
                  })()}
            </p>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 18 }}>
              {canCreateTask && (
                <button type="button" className="btn btn-primary" onClick={openCreate}>
                  <Plus size={15} />
                  <span>New task</span>
                </button>
              )}
              <button type="button" className="btn btn-outline" onClick={() => navigate('/leave')}>
                <Plane size={15} />
                <span>Apply leave</span>
              </button>
              <button type="button" className="btn btn-outline" onClick={() => navigate('/payroll')}>
                <Wallet size={15} />
                <span>Payslips</span>
              </button>
              <button type="button" className="btn btn-outline" onClick={() => navigate('/calendar')}>
                <Calendar size={15} />
                <span>Schedule</span>
              </button>
            </div>
          </div>
          <TodayPulse navigate={navigate} />
        </div>
      </section>

      <div className="page-container">
      {error && (
        <div style={{ padding: '12px 16px', background: 'var(--status-danger-bg)', border: '1px solid color-mix(in oklab, var(--status-danger) 25%, transparent)', borderRadius: 8, color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><AlertCircle size={16} />{error}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={refreshData} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'color-mix(in oklab, var(--status-danger) 30%, transparent)' }}>Retry</button>
        </div>
      )}

      {/* =========================================================================
          A. PERSONAL KPI SUMMARY — live counters from the user's real tasks
         ========================================================================= */}
      <div className="kpi-grid">
        <div className="kpi-card" style={{ borderColor: overdueTasks.length > 0 ? 'color-mix(in oklab, var(--status-danger) 35%, transparent)' : undefined }}>
          <div className="kpi-label">
            <span>Overdue</span>
            <AlertTriangle size={14} color={overdueTasks.length > 0 ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-secondary)'} />
          </div>
          <div className="kpi-value tabular-nums" style={{ color: overdueTasks.length > 0 ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-secondary)' }}>
            {loading ? <span className="skeleton" style={{ display: 'inline-block', width: 34, height: 28 }} /> : <CountUp value={overdueTasks.length} />}
          </div>
        </div>

        <div className="kpi-card" style={{ borderColor: dueTodayTasks.length > 0 ? 'color-mix(in oklab, var(--status-warning) 45%, transparent)' : undefined }}>
          <div className="kpi-label">
            <span>Due Today</span>
            <Clock size={14} color={dueTodayTasks.length > 0 ? 'var(--atlas-warning-strong)' : 'var(--atlas-text-secondary)'} />
          </div>
          <div className="kpi-value tabular-nums" style={{ color: dueTodayTasks.length > 0 ? 'var(--atlas-warning-strong)' : 'var(--atlas-text-secondary)' }}>
            {loading ? <span className="skeleton" style={{ display: 'inline-block', width: 34, height: 28 }} /> : <CountUp value={dueTodayTasks.length} />}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>In Progress</span>
            <Kanban size={14} color="var(--accent-indigo)" />
          </div>
          <div className="kpi-value tabular-nums">
            {loading ? <span className="skeleton" style={{ display: 'inline-block', width: 34, height: 28 }} /> : <CountUp value={inProgressCount} />}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>In Review</span>
            <FolderKanban size={14} color="var(--atlas-info-strong)" />
          </div>
          <div className="kpi-value tabular-nums">
            {loading ? <span className="skeleton" style={{ display: 'inline-block', width: 34, height: 28 }} /> : <CountUp value={inReviewCount} />}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Completed</span>
            <Calendar size={14} color="var(--atlas-success-strong)" />
          </div>
          <div className="kpi-value tabular-nums" style={{ color: 'var(--atlas-success-strong)' }}>
            {loading ? <span className="skeleton" style={{ display: 'inline-block', width: 34, height: 28 }} /> : <CountUp value={completedCount} />}
          </div>
        </div>
      </div>

      {/* =========================================================================
          B. PRIORITY / ACTION AREA — compact summary before the main workspace
         ========================================================================= */}
      {(overdueTasks.length > 0 || dueTodayTasks.length > 0 || nextUpTasks.length > 0) && (
        <div
          className="atlas-card"
          style={{
            padding: '16px 20px',
            marginBottom: 24,
            border: overdueTasks.length > 0 ? '1px solid color-mix(in oklab, var(--status-danger) 35%, transparent)' : '1px solid color-mix(in oklab, var(--accent-gold-bright) 35%, transparent)',
            background: overdueTasks.length > 0 ? 'color-mix(in oklab, var(--status-danger) 4%, transparent)' : 'color-mix(in oklab, var(--accent-gold-bright) 4%, transparent)'
          }}
        >
          {overdueTasks.length > 0 && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <AlertTriangle size={17} color="var(--status-danger)" />
                <h3 style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--atlas-danger-strong)' }}>
                  Overdue ({overdueTasks.length})
                </h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: dueTodayTasks.length > 0 || nextUpTasks.length > 0 ? 16 : 0 }}>
                {overdueTasks.slice(0, 5).map((t) => (
                  <ActionRow key={t.id} task={t} tone="danger" todayStr={todayStr} onOpen={() => navigate(`/task/${t.id}`)} onToggle={(e) => handleToggleTask(t.id, e)} />
                ))}
                {overdueTasks.length > 5 && (
                  <span style={{ fontSize: 11.5, color: 'var(--atlas-text-muted)' }}>+{overdueTasks.length - 5} more overdue — see the board below.</span>
                )}
              </div>
            </>
          )}

          {dueTodayTasks.length > 0 && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <Clock size={17} color="var(--accent-gold-bright)" />
                <h3 style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--atlas-navy)' }}>
                  Due Today ({dueTodayTasks.length})
                </h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: nextUpTasks.length > 0 ? 16 : 0 }}>
                {dueTodayTasks.slice(0, 5).map((t) => (
                  <ActionRow key={t.id} task={t} tone="warning" todayStr={todayStr} onOpen={() => navigate(`/task/${t.id}`)} onToggle={(e) => handleToggleTask(t.id, e)} />
                ))}
              </div>
            </>
          )}

          {nextUpTasks.length > 0 && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <ArrowUpRight size={15} color="var(--atlas-text-secondary)" />
                <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Next Up
                </h3>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 8 }}>
                {nextUpTasks.map((t) => (
                  <button
                    type="button"
                    key={`next-${t.id}`}
                    className="interactive-card-btn"
                    onClick={() => navigate(`/task/${t.id}`)}
                    style={{ padding: '9px 12px', borderRadius: 8, background: 'var(--atlas-white)', border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                  >
                    <span style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{t.title}</span>
                    <span style={{ color: 'var(--atlas-text-muted)', marginLeft: 8 }}>{formatShortDate(t.dueDate)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* =========================================================================
          C. MY TASKS — primary work area (Kanban / List)
         ========================================================================= */}
      <div className="atlas-card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {/* Priority Filter */}
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <Filter size={14} color="var(--atlas-text-secondary)" />
              {['all', 'urgent', 'high', 'medium', 'low'].map((p) => (
                <button
                  key={p}
                  onClick={() => setFilterPriority(p)}
                  className={`btn btn-sm ${filterPriority === p ? 'btn-secondary' : 'btn-outline'}`}
                  style={{ fontSize: 11, padding: '2px 8px', textTransform: 'capitalize' }}
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Search */}
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={13} color="var(--atlas-text-muted)" style={{ position: 'absolute', left: 9, pointerEvents: 'none' }} />
              <input
                type="text"
                aria-label="Search my tasks"
                className="atlas-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search my tasks…"
                style={{ padding: '5px 28px 5px 28px', fontSize: 12.5, minWidth: 180 }}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  title="Clear search"
                  style={{ position: 'absolute', right: 6, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--atlas-text-muted)', display: 'flex', padding: 2 }}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', background: 'var(--atlas-surface-muted)', borderRadius: 6, padding: 2, border: '1px solid var(--atlas-border)' }}>
            <button
              className="btn btn-sm"
              onClick={() => setActiveTab('kanban')}
              style={{
                gap: 4,
                background: activeTab === 'kanban' ? 'var(--atlas-card-bg)' : 'transparent',
                color: activeTab === 'kanban' ? 'var(--atlas-text-primary)' : 'var(--atlas-text-secondary)',
                border: activeTab === 'kanban' ? '1px solid var(--atlas-border)' : '1px solid transparent',
                boxShadow: activeTab === 'kanban' ? 'var(--shadow-sm)' : 'none',
                fontWeight: activeTab === 'kanban' ? 600 : 400
              }}
            >
              <Kanban size={13} />
              <span>Kanban</span>
            </button>
            <button
              className="btn btn-sm"
              onClick={() => setActiveTab('list')}
              style={{
                gap: 4,
                background: activeTab === 'list' ? 'var(--atlas-card-bg)' : 'transparent',
                color: activeTab === 'list' ? 'var(--atlas-text-primary)' : 'var(--atlas-text-secondary)',
                border: activeTab === 'list' ? '1px solid var(--atlas-border)' : '1px solid transparent',
                boxShadow: activeTab === 'list' ? 'var(--shadow-sm)' : 'none',
                fontWeight: activeTab === 'list' ? 600 : 400
              }}
            >
              <List size={13} />
              <span>List</span>
            </button>
          </div>
        </div>
        <div className="card-body">
          {loading && tasks.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 32 }}>
              <Loader2 size={20} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
              <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 12.5 }}>Loading your tasks…</p>
            </div>
          ) : tasks.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
              <Inbox size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
              <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>
                {!isAdminOrLead && userProjects.length === 0 ? 'No Active Projects' : 'Your Task Queue is Clean'}
              </h3>
              <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)', maxWidth: 420, margin: '0 auto 16px' }}>
                {!isAdminOrLead && userProjects.length === 0
                  ? 'Tasks assigned to you will appear here once you are added to a project.'
                  : 'You do not have any active tasks in your queue.'}
              </p>
              {canCreateTask && (
                <button className="btn btn-primary btn-sm" onClick={openCreate} style={{ gap: 6, margin: '0 auto' }}>
                  <Plus size={14} />
                  <span>Create Your First Task</span>
                </button>
              )}
            </div>
          ) : filteredTasks.length === 0 ? (
            <div style={{ padding: 28, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>
              No tasks match{query ? ` “${searchQuery.trim()}”` : ''}{filterPriority !== 'all' ? ` with ${filterPriority} priority` : ''}.
            </div>
          ) : activeTab === 'kanban' ? (
            /* Kanban Board with Native HTML5 Drag & Drop */
            <div className="kanban-board">
              {columns.map((col) => {
                const colTasks = filteredTasks.filter((t) => t.status === col.id);
                const isOver = dragOverColId === col.id;

                return (
                  <div
                    key={col.id}
                    className="kanban-column"
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverColId !== col.id) setDragOverColId(col.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverColId === col.id) setDragOverColId(null);
                    }}
                    onDrop={async (e) => {
                      e.preventDefault();
                      setDragOverColId(null);
                      const tId = e.dataTransfer.getData('text/plain') || draggedTaskId;
                      if (tId) await handleDropTask(tId, col.id);
                    }}
                    style={{
                      border: isOver ? '2px dashed var(--atlas-yellow)' : undefined,
                      background: isOver ? 'color-mix(in oklab, var(--accent-gold-bright) 5%, transparent)' : undefined,
                      transition: 'background 0.15s, border 0.15s'
                    }}
                  >
                    <div className="kanban-column-header">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span>{col.title}</span>
                        <span className="badge badge-navy" style={{ fontSize: 10 }}>{colTasks.length}</span>
                      </div>
                    </div>
                    <div className="kanban-cards-container">
                      {colTasks.map((task) => {
                        const isOverdue = isTaskOverdue(task.dueDate, task.status, todayStr);
                        const isDueToday = isTaskDueToday(task.dueDate, task.status, todayStr);
                        const isDragging = draggedTaskId === task.id;

                        return (
                          <div
                            key={task.id}
                            className="kanban-card"
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', task.id);
                              setDraggedTaskId(task.id);
                            }}
                            onDragEnd={() => {
                              setDraggedTaskId(null);
                              setDragOverColId(null);
                            }}
                            onClick={() => navigate(`/task/${task.id}`)}
                            style={{
                              opacity: isDragging ? 0.4 : 1,
                              cursor: 'grab',
                              border: isOverdue
                                ? '1px solid color-mix(in oklab, var(--status-danger) 40%, transparent)'
                                : isDueToday
                                ? '1px solid color-mix(in oklab, var(--accent-gold-bright) 50%, transparent)'
                                : undefined
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                              <span className={`badge ${task.priority === 'urgent' ? 'badge-danger' : 'badge-yellow'}`}>
                                {task.priority}
                              </span>
                              {isOverdue && <span className="badge badge-danger" style={{ fontSize: 9 }}>Overdue</span>}
                              {isDueToday && <span className="badge badge-yellow" style={{ fontSize: 9 }}>Due Today</span>}
                              <span style={{ fontSize: 11, color: isOverdue ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-secondary)', fontWeight: isOverdue ? 700 : 400 }}>
                                {formatShortDate(task.dueDate)}
                              </span>
                            </div>
                            <h4 style={{ fontSize: 14, marginBottom: 8, lineHeight: 1.35 }}>{task.title}</h4>
                            <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', marginBottom: 8 }}>
                              {task.projectName}
                            </div>
                            {task.checklist && task.checklist.length > 0 && (
                              <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                                <span>{task.checklist.filter((c) => c.completed).length}/{task.checklist.length} subtasks</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* List View */
            <div className="table-scroll">
            <table className="atlas-table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Project</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Due Date</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredTasks.map((task) => {
                  const isOverdue = isTaskOverdue(task.dueDate, task.status, todayStr);
                  const isDueToday = isTaskDueToday(task.dueDate, task.status, todayStr);

                  return (
                    <tr
                      key={task.id}
                      onClick={() => navigate(`/task/${task.id}`)}
                      style={{
                        cursor: 'pointer',
                        background: isOverdue
                          ? 'color-mix(in oklab, var(--status-danger) 4%, transparent)'
                          : isDueToday
                          ? 'color-mix(in oklab, var(--accent-gold-bright) 4%, transparent)'
                          : undefined
                      }}
                    >
                      <td style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>
                        {task.title}
                      </td>
                      <td style={{ color: 'var(--atlas-text-secondary)' }}>
                        {task.projectName}
                      </td>
                      <td>
                        <span className={`badge ${task.priority === 'urgent' ? 'badge-danger' : 'badge-yellow'}`}>
                          {task.priority}
                        </span>
                      </td>
                      <td style={{ textTransform: 'capitalize' }}>
                        {task.status.replace('_', ' ')}
                      </td>
                      <td className="tabular-nums" style={{ color: isOverdue ? 'var(--atlas-danger-strong)' : isDueToday ? 'var(--atlas-warning-strong)' : 'var(--atlas-text-secondary)', fontWeight: isOverdue || isDueToday ? 700 : 400 }}>
                        {formatShortDate(task.dueDate)}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={(e) => handleToggleTask(task.id, e)}
                          style={{ fontSize: 11.5, padding: '3px 8px' }}
                        >
                          {task.status === 'completed' ? 'Reopen' : 'Complete'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          )}
        </div>
      </div>

      {/* =========================================================================
          D & E. MY PROJECTS + MEETINGS — compact sections
         ========================================================================= */}
      <div className="bento-grid">
        {/* My Projects */}
        <div className="atlas-card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FolderKanban size={18} color="var(--atlas-navy)" />
              <h3 style={{ fontSize: 15 }}>My Projects ({userProjects.length})</h3>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/projects')} style={{ fontSize: 12 }}>
              View All →
            </button>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {loading && userProjects.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 20 }}>
                <Loader2 size={18} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
                <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 12.5 }}>Loading projects…</p>
              </div>
            ) : userProjects.length === 0 ? (
              <div style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
                <FolderKanban size={22} style={{ margin: '0 auto 8px', color: 'var(--atlas-text-muted)' }} />
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>No projects assigned</div>
                <div style={{ fontSize: 11.5, color: 'var(--atlas-text-muted)' }}>Ask your team lead to add you to an initiative.</div>
              </div>
            ) : (
              userProjects.slice(0, 4).map((proj) => (
                <button
                  type="button"
                  key={proj.id}
                  className="interactive-card-btn"
                  onClick={() => navigate(`/project/${proj.id}`)}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--atlas-grey)',
                    background: 'var(--surface-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span className="badge badge-navy">{proj.category}</span>
                    <span className="tabular-nums" style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--atlas-warning-strong)' }}>{proj.progress}%</span>
                  </div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 6 }}>{proj.name}</div>
                  <div className="progress-bar-container" style={{ marginBottom: 8 }}>
                    <div className="progress-fill" style={{ width: `${proj.progress}%` }} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--atlas-text-secondary)' }}>
                    <span>Lead: <strong>{proj.ownerName}</strong></span>
                    <span>Target: {formatShortDate(proj.deadline)}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Meetings */}
        <div className="atlas-card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Video size={18} color="var(--atlas-navy)" />
              <h3 style={{ fontSize: 15 }}>My Meetings</h3>
              {todayMeetings.length > 0 && <span className="badge badge-navy">{todayMeetings.length} today</span>}
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/meetings')} style={{ fontSize: 12 }}>
              Full Calendar →
            </button>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {loading && meetings.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 20 }}>
                <Loader2 size={18} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
                <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 12.5 }}>Loading meetings…</p>
              </div>
            ) : todayMeetings.length === 0 && upcomingMeetings.length === 0 ? (
              <div style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
                <Video size={22} style={{ margin: '0 auto 8px', color: 'var(--atlas-text-muted)' }} />
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>No scheduled sessions</div>
                <div style={{ fontSize: 11.5, color: 'var(--atlas-text-muted)' }}>You have no meetings today or in the next 7 days.</div>
              </div>
            ) : (
              <>
                {todayMeetings.map(m => (
                  <div
                    key={m.id}
                    onClick={() => navigate(`/meeting/${m.id}`)}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 8,
                      border: '1px solid color-mix(in oklab, var(--accent-gold-bright) 40%, transparent)',
                      background: 'color-mix(in oklab, var(--accent-gold-bright) 4%, transparent)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--atlas-navy)' }}>{m.title}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)' }}>
                        Today · {m.time} ({m.duration}) · Lead: {m.leadName}
                      </div>
                    </div>
                    {m.meetingLink ? (
                      <a
                        href={m.meetingLink}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="btn btn-sm btn-primary"
                        style={{ fontSize: 11.5, padding: '3px 8px' }}
                      >
                        Join
                      </a>
                    ) : (
                      <span className="badge badge-navy">View</span>
                    )}
                  </div>
                ))}

                {upcomingMeetings.slice(0, 4).map(m => (
                  <div
                    key={m.id}
                    onClick={() => navigate(`/meeting/${m.id}`)}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 6,
                      border: '1px solid var(--atlas-grey)',
                      background: 'var(--atlas-bg)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>{m.title}</div>
                      <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>{formatShortDate(m.date)} at {m.time}</div>
                    </div>
                    <span className="badge badge-navy" style={{ fontSize: 10.5 }}>Upcoming</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};

/* Compact actionable task row for the Priority/Action area */
const ActionRow: React.FC<{
  task: Task;
  tone: 'danger' | 'warning';
  todayStr: string;
  onOpen: () => void;
  onToggle: (e: React.MouseEvent) => void;
}> = ({ task, tone, todayStr, onOpen, onToggle }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '10px 14px',
      borderRadius: 8,
      background: 'var(--atlas-white)',
      border: tone === 'danger' ? '1px solid color-mix(in oklab, var(--status-danger) 30%, transparent)' : '1px solid color-mix(in oklab, var(--status-warning) 35%, transparent)',
      flexWrap: 'wrap',
      gap: 8
    }}
  >
    <button type="button" className="btn-link" onClick={onOpen} style={{ textAlign: 'left', flex: '1 1 220px' }}>
      <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--atlas-navy)' }}>{task.title}</div>
      <div style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--atlas-text-secondary)' }}>
        Project: {task.projectName} · Priority: <span style={{ textTransform: 'capitalize' }}>{task.priority}</span>
      </div>
    </button>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span className="tabular-nums" style={{ fontSize: 12, fontWeight: 700, color: tone === 'danger' ? 'var(--atlas-danger-strong)' : 'var(--atlas-warning-strong)' }}>
        {isTaskOverdue(task.dueDate, task.status, todayStr) ? `Due ${formatShortDate(task.dueDate)}` : 'Due Today'}
      </span>
      <button
        type="button"
        className="btn btn-sm btn-primary"
        onClick={onToggle}
        style={{ fontSize: 11.5, padding: '3px 8px' }}
      >
        Complete
      </button>
    </div>
  </div>
);
