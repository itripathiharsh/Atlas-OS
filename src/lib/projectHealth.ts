import { Task } from '../data/atlasData';
import { formatShortDate, getLocalDateString, isTaskOverdue } from './dateUtils';
import { isTaskBlocked } from './taskLabels';

/**
 * Project progress = share of the project's tasks that are completed. Falls back to the stored
 * `projects.progress` only when the project has no tasks yet. Every screen that shows a project's
 * progress uses this, so the CEO view, Projects and Insights always agree.
 */
export function taskBasedProgress(tasks: { status: string }[], storedProgress?: number | null): number {
  if (tasks.length === 0) return Math.min(100, Math.max(0, Math.round(storedProgress ?? 0)));
  const done = tasks.filter((t) => t.status === 'completed').length;
  return Math.round((done / tasks.length) * 100);
}

const dueIn = (days: number) => (days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `Due in ${days} days`);

export type ProjectHealthStatus = 'healthy' | 'needs_attention' | 'at_risk';

export interface ProjectHealthResult {
  status: ProjectHealthStatus;
  badgeClass: 'badge-green' | 'badge-yellow' | 'badge-danger';
  colorHex: string;
  label: string;
  score: number; // 0 - 100
  reasons: string[];
  metrics: {
    totalTasks: number;
    completedTasks: number;
    progress: number;
    overdueTasksCount: number;
    blockersCount: number;
    daysRemaining: number | null;
    openDoubtsCount: number;
  };
}

export interface TeamMemberWorkload {
  memberId: string;
  name: string;
  avatar: string;
  role: string;
  totalAssigned: number;
  openTasks: number;
  inProgressTasks: number;
  overdueTasks: number;
  dueSoonTasks: number;
  completedTasks: number;
  workloadLevel: 'Light' | 'Moderate' | 'Heavy';
  tasks: Task[];
}

/**
 * Calculates project health transparently using deterministic rules from live metrics.
 */
export function calculateProjectHealth(params: {
  progress: number;
  totalTasks: number;
  completedTasks: number;
  overdueTasksCount: number;
  blockersCount: number;
  deadline?: string | null;
  openDoubtsCount?: number;
  todayStr?: string;
}): ProjectHealthResult {
  const today = params.todayStr || getLocalDateString();
  const reasons: string[] = [];
  let daysRemaining: number | null = null;
  let isDeadlinePassed = false;

  if (params.deadline && params.deadline !== 'No deadline') {
    const cleanDeadline = params.deadline.split('T')[0];
    const todayDate = new Date(today);
    const deadlineDate = new Date(cleanDeadline);
    const diffTime = deadlineDate.getTime() - todayDate.getTime();
    daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    if (cleanDeadline < today) {
      isDeadlinePassed = true;
    }
  }

  const openDoubts = params.openDoubtsCount || 0;
  const overdueCount = params.overdueTasksCount;
  const blockers = params.blockersCount;
  const progress = Math.min(100, Math.max(0, params.progress));
  const incompleteTasks = params.totalTasks - params.completedTasks;

  // 1. Red / At Risk Checks
  let isAtRisk = false;
  if (overdueCount >= 3) {
    isAtRisk = true;
    reasons.push(`${overdueCount} tasks are past their due date.`);
  }
  if (blockers >= 2) {
    isAtRisk = true;
    reasons.push(`${blockers} tasks are blocked.`);
  }
  if (isDeadlinePassed && incompleteTasks > 0) {
    isAtRisk = true;
    reasons.push(`The deadline (${formatShortDate(params.deadline)}) has passed with ${incompleteTasks} open ${incompleteTasks === 1 ? 'task' : 'tasks'}.`);
  }
  if (daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 3 && progress < 50 && params.totalTasks > 0) {
    isAtRisk = true;
    reasons.push(`${dueIn(daysRemaining)} and only ${progress}% done.`);
  }

  if (isAtRisk) {
    const baseScore = Math.max(10, Math.round(progress * 0.4 - overdueCount * 8 - blockers * 10));
    return {
      status: 'at_risk',
      badgeClass: 'badge-danger',
      colorHex: 'var(--status-danger)',
      label: 'At Risk',
      score: Math.max(10, Math.min(45, baseScore)),
      reasons,
      metrics: {
        totalTasks: params.totalTasks,
        completedTasks: params.completedTasks,
        progress,
        overdueTasksCount: overdueCount,
        blockersCount: blockers,
        daysRemaining,
        openDoubtsCount: openDoubts
      }
    };
  }

  // 2. Amber / Needs Attention Checks
  let isNeedsAttention = false;
  if (overdueCount > 0) {
    isNeedsAttention = true;
    reasons.push(`${overdueCount} task${overdueCount === 1 ? ' is' : 's are'} past the due date.`);
  }
  if (blockers > 0) {
    isNeedsAttention = true;
    reasons.push(`${blockers} task is blocked.`);
  }
  if (openDoubts > 2) {
    isNeedsAttention = true;
    reasons.push(`${openDoubts} questions are waiting for an answer.`);
  }
  if (daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 7 && progress < 70 && params.totalTasks > 0) {
    isNeedsAttention = true;
    reasons.push(`${dueIn(daysRemaining)} and ${progress}% done.`);
  }
  if (progress < 25 && params.totalTasks >= 4) {
    isNeedsAttention = true;
    reasons.push(`Only ${progress}% of ${params.totalTasks} tasks are done.`);
  }

  if (isNeedsAttention) {
    return {
      status: 'needs_attention',
      badgeClass: 'badge-yellow',
      colorHex: '#FCA311',
      label: 'Needs Attention',
      score: Math.max(50, Math.min(75, Math.round(50 + progress * 0.25 - overdueCount * 5))),
      reasons,
      metrics: {
        totalTasks: params.totalTasks,
        completedTasks: params.completedTasks,
        progress,
        overdueTasksCount: overdueCount,
        blockersCount: blockers,
        daysRemaining,
        openDoubtsCount: openDoubts
      }
    };
  }

  // 3. Green / Healthy
  if (params.totalTasks === 0) {
    reasons.push('Project initialized with no blockers.');
  } else if (params.completedTasks === params.totalTasks) {
    reasons.push('All milestone tasks completed.');
  } else {
    reasons.push(`0 overdue tasks, 0 blockers, on track (${progress}% completed).`);
    if (daysRemaining !== null && daysRemaining > 0) {
      reasons.push(`${daysRemaining} days remaining until target deadline.`);
    }
  }

  return {
    status: 'healthy',
    badgeClass: 'badge-green',
    colorHex: 'var(--status-active)',
    label: 'Healthy',
    score: Math.max(80, Math.min(100, Math.round(80 + progress * 0.2))),
    reasons,
    metrics: {
      totalTasks: params.totalTasks,
      completedTasks: params.completedTasks,
      progress,
      overdueTasksCount: 0,
      blockersCount: 0,
      daysRemaining,
      openDoubtsCount: openDoubts
    }
  };
}

/**
 * Aggregates real task workload per team member.
 */
export function calculateTeamWorkload(
  tasks: Task[],
  members: { id: string; name: string; avatar: string; role: string }[],
  todayStr: string = getLocalDateString()
): TeamMemberWorkload[] {
  const threeDaysLater = new Date();
  threeDaysLater.setDate(threeDaysLater.getDate() + 3);
  const threeDaysStr = getLocalDateString(threeDaysLater);

  // Group tasks by assignee
  const tasksByMember = new Map<string, Task[]>();
  for (const t of tasks) {
    const aId = t.assigneeId || 'unassigned';
    if (!tasksByMember.has(aId)) tasksByMember.set(aId, []);
    tasksByMember.get(aId)!.push(t);
  }

  return members.map(m => {
    const mTasks = tasksByMember.get(m.id) || [];
    const openTasksList = mTasks.filter(t => t.status !== 'completed');
    const inProgressCount = mTasks.filter(t => t.status === 'in_progress').length;
    const completedCount = mTasks.filter(t => t.status === 'completed').length;
    const overdueCount = mTasks.filter(t => isTaskOverdue(t.dueDate, t.status, todayStr)).length;
    const dueSoonCount = openTasksList.filter(t => t.dueDate && t.dueDate !== 'No deadline' && t.dueDate >= todayStr && t.dueDate <= threeDaysStr).length;

    let workloadLevel: 'Light' | 'Moderate' | 'Heavy' = 'Light';
    if (openTasksList.length >= 6 || overdueCount >= 2) {
      workloadLevel = 'Heavy';
    } else if (openTasksList.length >= 3 || overdueCount === 1) {
      workloadLevel = 'Moderate';
    }

    return {
      memberId: m.id,
      name: m.name,
      avatar: m.avatar,
      role: m.role,
      totalAssigned: mTasks.length,
      openTasks: openTasksList.length,
      inProgressTasks: inProgressCount,
      overdueTasks: overdueCount,
      dueSoonTasks: dueSoonCount,
      completedTasks: completedCount,
      workloadLevel,
      tasks: mTasks
    };
  });
}

/**
 * Health for a project from its own tasks — the one rule the Projects list and Insights share.
 * Pass openDoubtsCount when the project's doubts are loaded (the project page does).
 */
export function healthForProjectTasks(
  project: { id: string; progress?: number | null; deadline?: string | null },
  allTasks: Task[],
  opts: { todayStr?: string; openDoubtsCount?: number; waiting?: ReadonlySet<string> } = {}
): ProjectHealthResult {
  const todayStr = opts.todayStr || getLocalDateString();
  const projTasks = allTasks.filter((t) => t.projectId === project.id);
  return calculateProjectHealth({
    progress: taskBasedProgress(projTasks, project.progress),
    totalTasks: projTasks.length,
    completedTasks: projTasks.filter((t) => t.status === 'completed').length,
    overdueTasksCount: projTasks.filter((t) => isTaskOverdue(t.dueDate, t.status, todayStr)).length,
    blockersCount: projTasks.filter((t) => isTaskBlocked(t, opts.waiting)).length,
    deadline: project.deadline,
    openDoubtsCount: opts.openDoubtsCount,
    todayStr,
  });
}
