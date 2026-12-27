import type { Project, Task } from '../data/atlasData';
import { daysUntil, formatDay, getLocalDateString } from './dateUtils';

export const TASK_STATUSES: { id: Task['status']; title: string }[] = [
  { id: 'backlog', title: 'Backlog' },
  { id: 'todo', title: 'To do' },
  { id: 'in_progress', title: 'In progress' },
  { id: 'blocked', title: 'Blocked' },
  { id: 'review', title: 'In review' },
  { id: 'completed', title: 'Done' },
];

export type TaskGroupKey = 'late' | 'today' | 'week' | 'later' | 'none';
export interface TaskGroup {
  key: TaskGroupKey;
  title: string;
  tasks: Task[];
}

const GROUPS: [TaskGroupKey, string][] = [['late', 'Late'], ['today', 'Today'], ['week', 'Next 7 days'], ['later', 'Later'], ['none', 'No date']];
const PRIORITY: Record<Task['priority'], number> = { urgent: 0, high: 1, medium: 2, low: 3 };

/** The due day as YYYY-MM-DD, or null when the task has none. */
export const dueDay = (t: Pick<Task, 'dueDate'>): string | null => (/^\d{4}-\d{2}-\d{2}/.test(t.dueDate || '') ? t.dueDate.slice(0, 10) : null);

export const isOpen = (t: Pick<Task, 'status'>): boolean => t.status !== 'completed';

export function dueText(t: Pick<Task, 'dueDate'>, today: string = getLocalDateString()): string {
  const day = dueDay(t);
  if (!day) return '';
  const n = daysUntil(day, today);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n < 0) return n === -1 ? '1 day late' : `${-n} days late`;
  return formatDay(day);
}

function groupOf(t: Task, today: string): TaskGroupKey {
  const day = dueDay(t);
  if (!day) return 'none';
  const n = daysUntil(day, today);
  return n < 0 ? 'late' : n === 0 ? 'today' : n <= 7 ? 'week' : 'later';
}

/** Open tasks by when they are due. Every task is in exactly one group, and empty groups are left out. */
export function groupTasks(tasks: Task[], today: string = getLocalDateString()): TaskGroup[] {
  const open = tasks.filter(isOpen).sort((a, b) => (dueDay(a) || '9999').localeCompare(dueDay(b) || '9999') || PRIORITY[a.priority] - PRIORITY[b.priority]);
  return GROUPS.map(([key, title]) => ({ key, title, tasks: open.filter((t) => groupOf(t, today) === key) })).filter((g) => g.tasks.length > 0);
}

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** The one line under the greeting. */
export function daySummary(tasks: Task[], meetingsToday: number, today: string = getLocalDateString()): string {
  const count = (key: TaskGroupKey) => tasks.filter((t) => isOpen(t) && groupOf(t, today) === key).length;
  const late = count('late');
  const due = count('today');
  const parts = [
    late && `${many(late, 'task is', 'tasks are')} late`,
    due && `${many(due, 'task is', 'tasks are')} due today`,
    meetingsToday && `you have ${many(meetingsToday, 'meeting', 'meetings')} today`,
  ].filter(Boolean) as string[];
  if (!parts.length) return 'Nothing is due today.';
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

/** Projects this person runs or has open tasks in come first. Leaders can see every project, but only theirs belong here. */
export function projectsForMe(projects: Project[], tasks: Task[], userId: string | undefined, seesAll: boolean): (Project & { myOpen: number })[] {
  return projects
    .map((p) => ({ ...p, myOpen: tasks.filter((t) => t.projectId === p.id && isOpen(t)).length }))
    .filter((p) => p.status !== 'completed' && (!seesAll || p.ownerId === userId || p.myOpen > 0))
    .sort((a, b) => Number(b.myOpen > 0) - Number(a.myOpen > 0));
}
