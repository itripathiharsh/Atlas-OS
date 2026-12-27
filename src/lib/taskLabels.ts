import { Task } from '../data/atlasData';

export const TASK_STATUS: Record<string, { label: string; badge: string }> = {
  backlog: { label: 'Backlog', badge: 'badge-outline' },
  todo: { label: 'To do', badge: 'badge-outline' },
  in_progress: { label: 'In progress', badge: 'badge-indigo' },
  review: { label: 'In review', badge: 'badge-teal' },
  blocked: { label: 'Blocked', badge: 'badge-danger' },
  completed: { label: 'Done', badge: 'badge-success' },
};
export const taskStatus = (status: string) => TASK_STATUS[status] || { label: status.replace(/_/g, ' '), badge: 'badge-outline' };

const PRIORITY: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };
export const priorityName = (priority?: string) => PRIORITY[priority || ''] || 'Medium';

/** Blocked means someone marked it blocked, or it waits for a task that is not finished. */
export const isTaskBlocked = (task: Pick<Task, 'id' | 'status'>, waiting?: ReadonlySet<string>) =>
  task.status !== 'completed' && (task.status === 'blocked' || Boolean(waiting?.has(task.id)));

/**
 * Tasks this one can wait for, grouped by who has them, yours first. Left out: finished tasks, tasks it already waits for,
 * and tasks that wait for it (both would wait for ever).
 */
export function tasksToWaitFor<T extends Pick<Task, 'id' | 'title' | 'status' | 'assigneeId' | 'assigneeName'>>(tasks: T[], leaveOut: ReadonlySet<string>, myId?: string): { owner: string; tasks: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const t of tasks) {
    if (t.status === 'completed' || leaveOut.has(t.id)) continue;
    const key = t.assigneeId || '';
    groups.set(key, [...(groups.get(key) || []), t]);
  }
  const place = (id: string) => (id === myId ? 0 : id ? 1 : 2);
  return [...groups]
    .map(([id, list]) => ({ id, owner: !id ? 'No owner yet' : id === myId ? `${list[0].assigneeName} (you)` : list[0].assigneeName, tasks: list }))
    .sort((a, b) => place(a.id) - place(b.id) || a.owner.localeCompare(b.owner))
    .map(({ owner, tasks: list }) => ({ owner, tasks: list }));
}

const MILESTONE: Record<string, string> = { upcoming: 'coming up', active: 'in progress', done: 'reached' };

/** One plain sentence for each change, without the person who made it. */
export function changeText({ action, details: d }: { action: string; details: { title?: string; person?: string; status?: string } }): string {
  const title = d.title ? `"${d.title}"` : '';
  const person = d.person || 'someone';
  switch (action) {
    case 'TASK_ADDED': return `added the task ${title}${d.person ? ` for ${d.person}` : ''}`;
    case 'TASK_STATUS': return `moved ${title} to ${taskStatus(d.status || 'todo').label.toLowerCase()}`;
    case 'TASK_OWNER': return d.person ? `gave ${title} to ${d.person}` : `left ${title} without an owner`;
    case 'TASK_EDITED': return `edited the task ${title}`;
    case 'TASK_REMOVED': return `deleted the task ${title}`;
    case 'MILESTONE_ADDED': return `added the milestone ${title}`;
    case 'MILESTONE_STATUS': return `marked the milestone ${title} as ${MILESTONE[d.status || ''] || 'changed'}`;
    case 'MILESTONE_EDITED': return `edited the milestone ${title}`;
    case 'MILESTONE_REMOVED': return `deleted the milestone ${title}`;
    case 'MEMBER_ADDED': return `added ${person} to the project`;
    case 'MEMBER_REMOVED': return `removed ${person} from the project`;
    default: return action.replace(/_/g, ' ').toLowerCase();
  }
}
