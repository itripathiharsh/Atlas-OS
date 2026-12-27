import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckSquare, LayoutGrid, List, Plus } from 'lucide-react';
import { Task } from '../../data/atlasData';
import { tasksService, TaskPerson } from '../../services/tasksService';
import { TaskPersonSelect, TaskPeopleHint } from '../../components/TaskPersonSelect';
import { UserAvatar } from '../../components/UserAvatar';
import { formatDay, getLocalDateString, isTaskOverdue } from '../../lib/dateUtils';
import { isTaskBlocked, priorityName, taskStatus } from '../../lib/taskLabels';
import { BoardColumn, canMoveTask, columnOf, dueDay, sortTasks } from '../../lib/projectBoard';
import { ProjectEmpty, ProjectError, ProjectPanel } from './ProjectPanel';
import { ProjectTaskBoard } from './ProjectTaskBoard';

export type TaskFilter = 'open' | 'overdue' | 'done' | 'all';
export type TaskView = 'board' | 'list';

export interface ProjectTasksTabProps {
  projectId: string;
  projectTasks: Task[];
  waiting: ReadonlySet<string>;
  filter: TaskFilter;
  setFilter: (filter: TaskFilter) => void;
  view: TaskView;
  setView: (view: TaskView) => void;
  /** Who is looking, to know which tasks they may move. */
  me: { id: string; role: string; onProject: boolean } | null;
  isLeadOrAdmin: boolean;
  navigate: (path: string) => void;
  onRefresh: () => void | Promise<void>;
}

// Phones and tablets cannot drag, so each task shows a list of columns there.
const MOVE_HINT = typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches ? 'Pick a column on a task to move it.' : 'Drag a task to move it along.';
const inAWeek = () => getLocalDateString(new Date(Date.now() + 7 * 86400000));

export const ProjectTasksTab: React.FC<ProjectTasksTabProps> = ({ projectId, projectTasks, waiting, filter, setFilter, view, setView, me, isLeadOrAdmin, navigate, onRefresh }) => {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(inAWeek);
  const [assignee, setAssignee] = useState('');
  const [people, setPeople] = useState<TaskPerson[]>([]);
  const [peopleFailed, setPeopleFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A moved task sits in its new column at once; it goes back if the change is not saved.
  const [moved, setMoved] = useState<Record<string, BoardColumn>>({});
  const [moveError, setMoveError] = useState<string | null>(null);
  useEffect(() => {
    if (!showForm) return;
    let open = true;
    tasksService.getPeopleForTask(projectId)
      .then((list) => { if (open) { setPeople(list); setPeopleFailed(false); } })
      .catch(() => { if (open) setPeopleFailed(true); });
    return () => { open = false; };
  }, [showForm, projectId]);

  const today = getLocalDateString();
  const late = (t: Task) => isTaskOverdue(t.dueDate, t.status, today);
  const done = (t: Task) => t.status === 'completed';
  const groups: Record<TaskFilter, Task[]> = {
    open: projectTasks.filter((t) => !done(t)),
    overdue: projectTasks.filter(late),
    done: projectTasks.filter(done),
    all: projectTasks,
  };
  const names: Record<TaskFilter, string> = { open: 'Open', overdue: 'Overdue', done: 'Done', all: 'All' };
  const rows = sortTasks(groups[filter]);

  const move = async (task: Task, to: BoardColumn) => {
    if (columnOf(task.status) === to) return;
    if (to === 'completed' && waiting.has(task.id)) {
      setMoveError(`"${task.title}" is waiting for another task. Finish that one first. You can see it under Blocked.`);
      return;
    }
    setMoveError(null);
    setMoved((m) => ({ ...m, [task.id]: to }));
    try {
      await tasksService.updateTaskStatus(task.id, to);
      await onRefresh();
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (err: any) {
      setMoveError(err?.message || `"${task.title}" was not moved. Please try again.`);
    } finally {
      setMoved(({ [task.id]: _, ...rest }) => rest);
    }
  };

  const close = () => { setShowForm(false); setTitle(''); setDueDate(inAWeek()); setAssignee(''); setError(null); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await tasksService.createTask({ title: title.trim(), projectId, assigneeId: assignee || undefined, dueDate, priority: 'medium', status: 'todo' });
      close();
      onRefresh();
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (err: any) {
      setError(err?.message || 'The task was not saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ProjectPanel
      title="Tasks"
      hint={!projectTasks.length ? 'What needs doing, who does it and by when.' : view === 'board' && projectTasks.some((t) => canMoveTask(t, me)) ? `${groups.done.length} of ${projectTasks.length} done. ${MOVE_HINT}` : `${groups.done.length} of ${projectTasks.length} done`}
      action={projectTasks.length > 0 ? (
        <div className="pj-actions">
          <div className="seg" role="group" aria-label="How to show tasks">
            <button type="button" aria-pressed={view === 'board'} onClick={() => setView('board')}><LayoutGrid size={13} /> Board</button>
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}><List size={13} /> List</button>
          </div>
          {isLeadOrAdmin && !showForm && <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowForm(true)}><Plus size={14} /> Add task</button>}
        </div>
      ) : undefined}
    >
      {showForm && (
        <form className="project-form" onSubmit={save}>
          <ProjectError message={error} />
          <label className="atlas-field"><span className="atlas-label">What needs to be done?</span><input className="atlas-input" autoFocus required maxLength={200} placeholder="Test the bank file with HDFC" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <div className="form-grid">
            <label className="atlas-field"><span className="atlas-label">Due date</span><input className="atlas-input" type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></label>
            <label className="atlas-field"><span className="atlas-label">Who will do it? (optional)</span><TaskPersonSelect none="Decide later" value={assignee} onChange={setAssignee} people={people} /></label>
          </div>
          <TaskPeopleHint projectId={projectId} people={people} failed={peopleFailed} navigate={navigate} />
          <div className="form-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={close}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>{saving ? 'Saving…' : 'Add task'}</button>
          </div>
        </form>
      )}

      <ProjectError message={moveError} />
      {projectTasks.length === 0 ? (
        !showForm && (
          <ProjectEmpty
            icon={<CheckSquare size={18} />}
            title="No tasks yet"
            action={isLeadOrAdmin ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowForm(true)}><Plus size={14} /> Add the first task</button> : undefined}
          >{isLeadOrAdmin ? 'Write down the first thing that needs doing and who will do it.' : 'They will show here once the project lead adds them.'}</ProjectEmpty>
        )
      ) : view === 'board' ? (
        <ProjectTaskBoard
          tasks={projectTasks.map((t) => (moved[t.id] ? { ...t, status: moved[t.id] } : t))}
          waiting={waiting}
          canMove={(t) => !moved[t.id] && canMoveTask(t, me)}
          onMove={move}
          navigate={navigate}
        />
      ) : (
        <>
          <div className="seg project-filter" role="group" aria-label="Show tasks">
            {(Object.keys(names) as TaskFilter[]).map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{names[f]} <span className="projects-count tabular-nums">{groups[f].length}</span></button>
            ))}
          </div>
          {rows.length === 0 ? (
            <ProjectEmpty tone="teal" icon={<CheckSquare size={18} />} title={filter === 'overdue' ? 'Nothing is overdue' : filter === 'done' ? 'Nothing is finished yet' : 'No open tasks'} />
          ) : (
            <div className="pj-table">
              <div className="pj-table-head" aria-hidden="true"><span>Task</span><span>Who</span><span>Due</span><span>Priority</span><span>Status</span></div>
              {rows.map((t) => {
                const isLate = late(t);
                const status = taskStatus(isTaskBlocked(t, waiting) ? 'blocked' : t.status);
                return (
                  <button key={t.id} type="button" className={`pj-table-row ${done(t) ? 'is-done' : ''}`} onClick={() => navigate(`/task/${t.id}`)}>
                    <span className="pj-table-title">{t.title}</span>
                    <span className="project-person">{t.assigneeId && <UserAvatar name={t.assigneeName} src={t.assigneeAvatar} size={24} />}<span>{t.assigneeId ? t.assigneeName : 'No owner yet'}</span></span>
                    <span className={`project-task-due ${isLate ? 'late' : ''}`}>{isLate && <AlertTriangle size={12} />}{dueDay(t) ? `${isLate ? 'Was due ' : ''}${formatDay(t.dueDate)}` : 'No date'}</span>
                    <span className={`project-task-priority ${t.priority === 'high' || t.priority === 'urgent' ? 'strong' : ''}`}>{priorityName(t.priority)}</span>
                    <span><span className={`badge ${status.badge}`}>{status.label}</span></span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </ProjectPanel>
  );
};
