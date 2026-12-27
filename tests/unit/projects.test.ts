import { describe, it, expect } from 'vitest';
import { calculateProjectHealth, calculateTeamWorkload, healthForProjectTasks, taskBasedProgress } from '../../src/lib/projectHealth';
import { Task } from '../../src/data/atlasData';

describe('Project Management — Health & Execution Test Suite', () => {
  const mockToday = '2026-08-26';

  describe('1. Project Health Calculations & Formula (§Feature 1)', () => {
    it('evaluates healthy projects correctly with 0 overdue and 0 blockers', () => {
      const result = calculateProjectHealth({
        progress: 80,
        totalTasks: 10,
        completedTasks: 8,
        overdueTasksCount: 0,
        blockersCount: 0,
        deadline: '2026-09-30',
        openDoubtsCount: 0,
        todayStr: mockToday
      });

      expect(result.status).toBe('healthy');
      expect(result.badgeClass).toBe('badge-green');
      expect(result.score).toBeGreaterThanOrEqual(80);
      expect(result.reasons.some(r => r.includes('0 overdue tasks, 0 blockers'))).toBe(true);
    });

    it('evaluates needs_attention status when 1-2 overdue tasks or 1 blocker exists', () => {
      const result = calculateProjectHealth({
        progress: 50,
        totalTasks: 10,
        completedTasks: 5,
        overdueTasksCount: 1,
        blockersCount: 0,
        deadline: '2026-09-30',
        openDoubtsCount: 0,
        todayStr: mockToday
      });

      expect(result.status).toBe('needs_attention');
      expect(result.badgeClass).toBe('badge-yellow');
      expect(result.score).toBeLessThan(80);
      expect(result.score).toBeGreaterThanOrEqual(50);
      expect(result.reasons.some(r => r.includes('1 task is past the due date'))).toBe(true);
    });

    it('evaluates at_risk status when 3+ overdue tasks exist', () => {
      const result = calculateProjectHealth({
        progress: 30,
        totalTasks: 10,
        completedTasks: 3,
        overdueTasksCount: 3,
        blockersCount: 0,
        deadline: '2026-09-30',
        openDoubtsCount: 0,
        todayStr: mockToday
      });

      expect(result.status).toBe('at_risk');
      expect(result.badgeClass).toBe('badge-danger');
      expect(result.score).toBeLessThanOrEqual(45);
      expect(result.reasons.some(r => r.includes('3 tasks are past their due date'))).toBe(true);
    });

    it('evaluates at_risk status when 2+ blockers exist', () => {
      const result = calculateProjectHealth({
        progress: 60,
        totalTasks: 10,
        completedTasks: 6,
        overdueTasksCount: 0,
        blockersCount: 2,
        deadline: '2026-09-30',
        openDoubtsCount: 0,
        todayStr: mockToday
      });

      expect(result.status).toBe('at_risk');
      expect(result.badgeClass).toBe('badge-danger');
      expect(result.reasons.some(r => r.includes('2 tasks are blocked'))).toBe(true);
    });

    it('evaluates at_risk when target deadline has passed with open tasks', () => {
      const result = calculateProjectHealth({
        progress: 80,
        totalTasks: 10,
        completedTasks: 8,
        overdueTasksCount: 0,
        blockersCount: 0,
        deadline: '2026-08-20', // past deadline
        openDoubtsCount: 0,
        todayStr: mockToday
      });

      expect(result.status).toBe('at_risk');
      expect(result.badgeClass).toBe('badge-danger');
      expect(result.reasons.some(r => r.includes('The deadline (20 Aug 2026) has passed'))).toBe(true);
    });
  });

  describe('2. Team Task Workload Aggregation (§Feature 5)', () => {
    const mockMembers = [
      { id: 'usr-1', name: 'Alice Engineer', avatar: '', role: 'lead' },
      { id: 'usr-2', name: 'Bob Developer', avatar: '', role: 'contributor' }
    ];

    const mockTasks: Task[] = [
      {
        id: 't-1',
        title: 'Auth Microservice',
        projectId: 'proj-1',
        projectName: 'Core Platform',
        assigneeId: 'usr-1',
        assigneeName: 'Alice Engineer',
        assigneeAvatar: '',
        priority: 'high',
        status: 'in_progress',
        dueDate: '2026-08-25', // Overdue
        tags: [],
        description: '',
        checklist: [],
        commentsCount: 0
      },
      {
        id: 't-2',
        title: 'API Gateway',
        projectId: 'proj-1',
        projectName: 'Core Platform',
        assigneeId: 'usr-1',
        assigneeName: 'Alice Engineer',
        assigneeAvatar: '',
        priority: 'urgent',
        status: 'in_progress',
        dueDate: '2026-08-27', // Due soon
        tags: [],
        description: '',
        checklist: [],
        commentsCount: 0
      },
      {
        id: 't-3',
        title: 'Database Migration',
        projectId: 'proj-1',
        projectName: 'Core Platform',
        assigneeId: 'usr-2',
        assigneeName: 'Bob Developer',
        assigneeAvatar: '',
        priority: 'medium',
        status: 'completed',
        dueDate: '2026-08-20',
        tags: [],
        description: '',
        checklist: [],
        commentsCount: 0
      }
    ];

    it('accurately groups open, overdue, due soon, and completed tasks by team member', () => {
      const workloads = calculateTeamWorkload(mockTasks, mockMembers, mockToday);

      const aliceWl = workloads.find(w => w.memberId === 'usr-1')!;
      expect(aliceWl.totalAssigned).toBe(2);
      expect(aliceWl.openTasks).toBe(2);
      expect(aliceWl.inProgressTasks).toBe(2);
      expect(aliceWl.overdueTasks).toBe(1);
      expect(aliceWl.dueSoonTasks).toBe(1);
      expect(aliceWl.completedTasks).toBe(0);
      expect(aliceWl.workloadLevel).toBe('Moderate');

      const bobWl = workloads.find(w => w.memberId === 'usr-2')!;
      expect(bobWl.totalAssigned).toBe(1);
      expect(bobWl.openTasks).toBe(0);
      expect(bobWl.completedTasks).toBe(1);
      expect(bobWl.workloadLevel).toBe('Light');
    });
  });
});

describe('taskBasedProgress — one progress number for every screen', () => {
  it('is the share of completed tasks, rounded', () => {
    const tasks = [{ status: 'completed' }, { status: 'todo' }, { status: 'in_progress' }];
    expect(taskBasedProgress(tasks, 90)).toBe(33);
  });

  it('ignores the stored value once the project has tasks', () => {
    expect(taskBasedProgress([{ status: 'todo' }], 75)).toBe(0);
    expect(taskBasedProgress([{ status: 'completed' }], 10)).toBe(100);
  });

  it('falls back to the stored value (clamped) when there are no tasks', () => {
    expect(taskBasedProgress([], 42)).toBe(42);
    expect(taskBasedProgress([], null)).toBe(0);
    expect(taskBasedProgress([], 140)).toBe(100);
  });
});

describe('blocked tasks are counted one way everywhere', () => {
  const task = (id: string, status: string) => ({ id, status, projectId: 'p', dueDate: '2099-01-01' }) as Task;
  const blocked = (tasks: Task[], waiting?: Set<string>) => healthForProjectTasks({ id: 'p' }, tasks, { waiting }).metrics.blockersCount;

  it('counts a task marked blocked, and one that waits for unfinished work, once each', () => {
    const tasks = [task('a', 'blocked'), task('b', 'todo'), task('c', 'in_progress')];
    expect(blocked(tasks)).toBe(1);
    expect(blocked(tasks, new Set(['a', 'b']))).toBe(2);
  });
  it('never counts a finished task', () => {
    expect(blocked([task('a', 'completed')], new Set(['a']))).toBe(0);
  });
});
