import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, BookOpen, Check, ChevronRight, FolderKanban, Inbox, Kanban, List, Plane, Plus, Search, Undo2, Video } from 'lucide-react';
import { TodayPulse } from '../components/TodayPulse';
import { useAuth } from '../context/AuthContext';
import type { Meeting, Project, Task } from '../data/atlasData';
import { daysUntil, formatDay, getLocalDateString, isMeetingToday, isMeetingUpcoming, sortMeetingsChronological } from '../lib/dateUtils';
import { greetingIST } from '../lib/indiaLocale';
import { daySummary, dueDay, dueText, groupTasks, isOpen, projectsForMe, TASK_STATUSES } from '../lib/myWork';
import { canOpenPage } from '../lib/pageAccess';
import { accessControlService } from '../services/accessControlService';
import { knowledgeService } from '../services/knowledgeService';
import { meetingsService } from '../services/meetingsService';
import { projectsService } from '../services/projectsService';
import { tasksService } from '../services/tasksService';

interface MyWorkScreenProps {
  navigate: (path: string) => void;
  openCreate: () => void;
}

type View = 'list' | 'board';
const VIEW_KEY = 'atlas_my_work_view';
const savedView = (): View => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'board' ? 'board' : 'list';
  } catch {
    return 'list';
  }
};

/** Everyone's first page: what to do, who to meet and the projects it belongs to. Each task is shown once. */
export const MyWorkScreen: React.FC<MyWorkScreenProps> = ({ navigate, openCreate }) => {
  const { user } = useAuth();
  const [view, setView] = useState<View>(savedView);
  const [showDone, setShowDone] = useState(false);
  const [priority, setPriority] = useState('all');
  const [search, setSearch] = useState('');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [guides, setGuides] = useState<{ id: string; title: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; title: string; status: Task['status'] } | null>(null);
  const [overColumn, setOverColumn] = useState<Task['status'] | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);

  const today = getLocalDateString();
  const isIntern = accessControlService.isIntern(user);
  const isLead = accessControlService.isAdminOrLead(user?.role);
  const canCreateTask = accessControlService.canCreateTask(user, projects.length);

  const load = async () => {
    if (!user?.id) return;
    try {
      const [t, p, m] = await Promise.all([tasksService.getTasks(user.id), projectsService.getUserProjects(user.id, user.role), meetingsService.getMyMeetings(user.id)]);
      setTasks(t || []);
      setProjects(p || []);
      setMeetings(m || []);
      setError(null);
      tasksService.checkAndNotifyOverdueTasks(user.id).catch(() => {});
    } catch (e: any) {
      setError(e?.message || 'Could not load your work.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    if (!user?.id) return undefined;
    if (isIntern) knowledgeService.getDocs().then((d) => setGuides(d.slice(0, 3))).catch(() => {});
    const stop = tasksService.subscribeToTasks((event) => {
      if (event.eventType === 'DELETE') {
        const gone = event.old?.id;
        if (gone) setTasks((prev) => prev.filter((t) => t.id !== gone));
        return;
      }
      const task = event.new;
      if (!task) return;
      setTasks((prev) => {
        if (task.assigneeId !== user.id) return prev.filter((t) => t.id !== task.id);
        return prev.some((t) => t.id === task.id) ? prev.map((t) => (t.id === task.id ? task : t)) : [task, ...prev];
      });
    });
    const refresh = () => void load();
    window.addEventListener('atlas:refresh-data', refresh);
    return () => {
      stop();
      window.removeEventListener('atlas:refresh-data', refresh);
      window.clearTimeout(undoTimer.current);
    };
  }, [user?.id, user?.role]);

  const chooseView = (next: View) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      /* the choice just is not remembered */
    }
  };

  /** Changes at once on screen, and goes back if it could not be saved. */
  const setStatus = async (id: string, status: Task['status']) => {
    const before = tasks.find((t) => t.id === id);
    if (!before || before.status === status) return;
    setError(null);
    setUndo(null);
    window.clearTimeout(undoTimer.current);
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status } : t)));
    try {
      await tasksService.updateTaskStatus(id, status);
      if (status === 'completed') {
        setUndo({ id, title: before.title, status: before.status });
        undoTimer.current = window.setTimeout(() => setUndo(null), 8000);
      }
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (e: any) {
      setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status: before.status } : t)));
      setError(e?.message || 'The task could not be changed.');
    }
  };

  const query = search.trim().toLowerCase();
  const matching = tasks.filter((t) => (priority === 'all' || t.priority === priority) && (!query || `${t.title} ${t.projectName}`.toLowerCase().includes(query)));
  const openTasks = tasks.filter(isOpen);
  const doneTasks = matching.filter((t) => !isOpen(t)).sort((a, b) => (dueDay(b) || '').localeCompare(dueDay(a) || ''));
  const groups = groupTasks(matching, today);
  const todayMeetings = sortMeetingsChronological(meetings.filter((m) => isMeetingToday(m, today)));
  const nextMeetings = sortMeetingsChronological(meetings.filter((m) => isMeetingUpcoming(m, today, 7) && !isMeetingToday(m, today)));
  const shownMeetings = [...todayMeetings, ...nextMeetings].slice(0, 4);
  const myProjects = projectsForMe(projects, tasks, user?.id, isLead);
  const first = loading && tasks.length === 0;

  const row = (t: Task) => {
    const day = dueDay(t);
    const late = isOpen(t) && day !== null && day < today;
    return (
      <li key={t.id} className={`work-row ${isOpen(t) ? '' : 'done'}`}>
        <button type="button" className="work-tick" aria-label={isOpen(t) ? `Mark "${t.title}" as done` : `Open "${t.title}" again`} onClick={() => void setStatus(t.id, isOpen(t) ? 'completed' : 'todo')}><Check size={13} /></button>
        <div className="work-main">
          <button type="button" className="work-title" onClick={() => navigate(`/task/${t.id}`)}>{t.title}</button>
          <span className="work-meta">
            {t.projectName}
            {isOpen(t) && (t.priority === 'urgent' || t.priority === 'high') && <span className={`work-flag ${t.priority}`}>{t.priority === 'urgent' ? 'Urgent' : 'High priority'}</span>}
          </span>
        </div>
        {isOpen(t) && day && <span className={`work-due tabular-nums ${late ? 'late' : day === today ? 'today' : ''}`} title={formatDay(day, { weekday: 'long' })}>{dueText(t, today)}</span>}
        {isOpen(t) && (
          <select className="work-status" aria-label={`Status of "${t.title}"`} value={t.status} onChange={(e) => void setStatus(t.id, e.target.value as Task['status'])}>
            {TASK_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        )}
      </li>
    );
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 24 }}>
          <div style={{ flex: '1 1 380px', minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow">{greetingIST()}</span>
              <span className="badge">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
            </div>
            <h1 className="hero-title">{user?.name ? <>Namaste, <em>{user.name.split(' ')[0]}</em></> : 'Namaste'}</h1>
            <p className="hero-subtitle">{first ? 'Pulling together your day…' : daySummary(tasks, todayMeetings.length, today)}</p>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 18 }}>
              {canCreateTask && <button type="button" className="btn btn-primary" onClick={openCreate}><Plus size={15} /> New task</button>}
              {canOpenPage(user, '/leave') && <button type="button" className="btn btn-outline" onClick={() => navigate('/leave')}><Plane size={15} /> Apply leave</button>}
            </div>
          </div>
          {canOpenPage(user, '/attendance') && <TodayPulse navigate={navigate} />}
        </div>
      </section>

      <div className="page-container">
        {error && (
          <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
            <span className="tone-icon danger"><AlertCircle size={14} /></span>
            <span className="list-row-main" style={{ fontSize: '0.86rem' }}>{error}</span>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void load()}>Refresh</button>
          </div>
        )}

        <div className={`work-layout ${view}`}>
          <section className="atlas-card" aria-label="My tasks">
            <div className="card-header">
              <h2>My tasks</h2>
              {tasks.length > 0 && (
                <div className="work-tools">
                  <label className="work-search"><Search size={13} aria-hidden="true" /><input type="search" aria-label="Search my tasks" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
                  <select className="work-status" aria-label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
                    <option value="all">Any priority</option>
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                  {view === 'list' && (
                    <div className="seg">
                      <button type="button" aria-pressed={!showDone} onClick={() => setShowDone(false)}>Open {openTasks.length}</button>
                      <button type="button" aria-pressed={showDone} onClick={() => setShowDone(true)}>Done {tasks.length - openTasks.length}</button>
                    </div>
                  )}
                  <div className="seg">
                    <button type="button" aria-pressed={view === 'list'} aria-label="List" title="List" onClick={() => chooseView('list')}><List size={14} /></button>
                    <button type="button" aria-pressed={view === 'board'} aria-label="Board" title="Board" onClick={() => chooseView('board')}><Kanban size={14} /></button>
                  </div>
                </div>
              )}
            </div>

            <div className="card-body">
              {undo && (
                <div role="status" className="work-undo">
                  <span><Check size={14} /> “{undo.title}” is done.</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void setStatus(undo.id, undo.status)}><Undo2 size={13} /> Undo</button>
                </div>
              )}
              {first ? (
                <div className="stack" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 54 }} />)}</div>
              ) : tasks.length === 0 ? (
                <div className="empty-state">
                  <Inbox size={22} />
                  <strong>No tasks yet</strong>
                  <span>{projects.length === 0 && !isLead ? 'They show up here once you are added to a project.' : 'Tasks given to you show up here.'}</span>
                </div>
              ) : view === 'board' ? (
                <div className="kanban-board">
                  {TASK_STATUSES.map((col) => {
                    const inColumn = matching.filter((t) => t.status === col.id);
                    return (
                      <div
                        key={col.id}
                        className={`kanban-column ${overColumn === col.id ? 'work-over' : ''}`}
                        onDragOver={(e) => { e.preventDefault(); if (overColumn !== col.id) setOverColumn(col.id); }}
                        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOverColumn(null); }}
                        onDrop={(e) => { e.preventDefault(); setOverColumn(null); void setStatus(e.dataTransfer.getData('text/plain'), col.id); }}
                      >
                        <div className="kanban-column-header"><span>{col.title}</span><span className="work-count">{inColumn.length}</span></div>
                        <div className="kanban-cards-container">
                          {inColumn.map((t) => {
                            const day = dueDay(t);
                            return (
                              <div key={t.id} className="kanban-card work-card" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} onDragEnd={() => setOverColumn(null)}>
                                <button type="button" className="work-title" onClick={() => navigate(`/task/${t.id}`)}>{t.title}</button>
                                <span className="work-meta">{t.projectName}</span>
                                <span className="work-meta">
                                  {isOpen(t) && day && <span className={`work-due ${day < today ? 'late' : day === today ? 'today' : ''}`}>{dueText(t, today)}</span>}
                                  {isOpen(t) && (t.priority === 'urgent' || t.priority === 'high') && <span className={`work-flag ${t.priority}`}>{t.priority === 'urgent' ? 'Urgent' : 'High priority'}</span>}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : showDone ? (
                doneTasks.length ? <ul className="work-list">{doneTasks.map(row)}</ul> : <div className="empty-state">{query || priority !== 'all' ? 'No done tasks match.' : 'Nothing done yet.'}</div>
              ) : groups.length ? (
                groups.map((g) => (
                  <section key={g.key} className="work-group">
                    <h3 className={g.key === 'late' ? 'late' : ''}>{g.title} <span className="work-count">{g.tasks.length}</span></h3>
                    <ul className="work-list">{g.tasks.map(row)}</ul>
                  </section>
                ))
              ) : openTasks.length ? (
                <div className="empty-state">No open tasks match.</div>
              ) : (
                <div className="empty-state"><Check size={22} /><strong>All done</strong><span>You have no open tasks.</span></div>
              )}
            </div>
          </section>

          <aside className="work-side">
            <section className="atlas-card">
              <div className="card-header"><h2>My meetings</h2><button type="button" className="link-btn" onClick={() => navigate('/calendar')}>Calendar</button></div>
              <div className="work-side-list">
                {first ? <div className="skeleton" style={{ height: 44 }} /> : shownMeetings.length === 0 ? <p className="work-none"><Video size={15} /> None in the next 7 days.</p> : shownMeetings.map((m) => (
                  <div key={m.id} className="work-link">
                    <button type="button" onClick={() => navigate(`/meeting/${m.id}`)}>
                      <strong>{m.title}</strong>
                      <span>{isMeetingToday(m, today) ? 'Today' : daysUntil(m.date, today) === 1 ? 'Tomorrow' : formatDay(m.date, { weekday: 'short' })}, {m.time}</span>
                    </button>
                    {m.meetingLink && isMeetingToday(m, today) && <a className="btn btn-primary btn-sm" href={m.meetingLink} target="_blank" rel="noreferrer">Join</a>}
                  </div>
                ))}
              </div>
            </section>

            <section className="atlas-card">
              <div className="card-header"><h2>My projects</h2><button type="button" className="link-btn" onClick={() => navigate('/projects')}>All projects</button></div>
              <div className="work-side-list">
                {first ? <div className="skeleton" style={{ height: 44 }} /> : myProjects.length === 0 ? <p className="work-none"><FolderKanban size={15} /> You are not in a project yet.</p> : myProjects.slice(0, 4).map((p) => (
                  <div key={p.id} className="work-link">
                    <button type="button" onClick={() => navigate(`/project/${p.id}`)}>
                      <strong>{p.name}</strong>
                      <span>{p.myOpen ? `${p.myOpen} open ${p.myOpen === 1 ? 'task' : 'tasks'} for you` : 'Nothing open for you'} · {p.progress}% done</span>
                      <span className="work-bar" aria-hidden="true"><i style={{ width: `${p.progress}%` }} /></span>
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {isIntern && guides.length > 0 && (
              <section className="atlas-card">
                <div className="card-header"><h2>Guides to help you</h2><button type="button" className="link-btn" onClick={() => navigate('/knowledge')}>All guides</button></div>
                <div className="work-side-list">
                  {guides.map((g) => <div key={g.id} className="work-link"><button type="button" className="work-guide" onClick={() => navigate(`/document/${g.id}`)}><BookOpen size={14} /><strong>{g.title}</strong><ChevronRight size={14} /></button></div>)}
                </div>
              </section>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
};
