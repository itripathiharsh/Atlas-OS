import { Task } from '../data/atlasData';
import { daysUntil } from './dateUtils';

export type BoardColumn = 'todo' | 'in_progress' | 'review' | 'completed';

export const BOARD_COLUMNS: { id: BoardColumn; label: string }[] = [
  { id: 'todo', label: 'To do' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'review', label: 'In review' },
  { id: 'completed', label: 'Done' },
];

/** The due date as YYYY-MM-DD, or '' when there is none. */
export const dueDay = (t: Pick<Task, 'dueDate'>) => (t.dueDate && t.dueDate !== 'No deadline' ? t.dueDate : '');

/** Backlog sits with To do. A task marked blocked had already started, so it stays in In progress and gets a red tag. */
export function columnOf(status: Task['status']): BoardColumn {
  if (status === 'backlog') return 'todo';
  if (status === 'blocked') return 'in_progress';
  return status;
}

/** Open work: the earliest due date first, no date last. Done: the newest first. */
export function sortTasks<T extends Pick<Task, 'status' | 'dueDate'>>(tasks: T[]): T[] {
  const done = (t: T) => t.status === 'completed';
  const key = (t: T) => dueDay(t) || '9999';
  return [...tasks].sort((a, b) => Number(done(a)) - Number(done(b)) || (done(a) ? dueDay(b).localeCompare(dueDay(a)) : key(a).localeCompare(key(b))));
}

export function boardColumns(tasks: Task[]): Record<BoardColumn, Task[]> {
  const out: Record<BoardColumn, Task[]> = { todo: [], in_progress: [], review: [], completed: [] };
  for (const t of sortTasks(tasks)) (out[columnOf(t.status)] || out.todo).push(t);
  return out;
}

/** The same rule as the database: admins, the task owner, and people on the project who are not guests. */
export function canMoveTask(task: Pick<Task, 'assigneeId'>, me: { id: string; role: string; onProject: boolean } | null): boolean {
  if (!me) return false;
  if (['super_admin', 'admin'].includes(me.role) || task.assigneeId === me.id) return true;
  return me.onProject && me.role !== 'guest';
}

/** "today", "tomorrow", "in 5 days" or "3 days late". */
export function dayDistance(day: string, today: string): string {
  const n = daysUntil(day, today);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  return n > 0 ? `in ${n} days` : `${-n} day${n === -1 ? '' : 's'} late`;
}
