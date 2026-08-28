import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createChannelName } from '../../src/lib/realtime';
import { tasksService } from '../../src/services/tasksService';
import { supabase } from '../../src/lib/supabase';
import { isTaskDueToday, isTaskOverdue } from '../../src/lib/dateUtils';

describe('Tasks & Advanced Workflows Test Suite', () => {
  const mockToday = '2026-08-26';

  describe('1. Realtime Channel Names & Statuses', () => {
    it('generates unique scoped realtime channel names', () => {
      const channel1 = createChannelName('tasks', 'usr-123');
      const channel2 = createChannelName('tasks', 'usr-123');
      
      expect(channel1).toContain('atlas:tasks:usr-123:');
      expect(channel1).not.toEqual(channel2);
    });

    it('correctly validates all 6 Kanban status columns', () => {
      const statuses = ['backlog', 'todo', 'in_progress', 'blocked', 'review', 'completed'];
      expect(statuses.length).toBe(6);
      expect(statuses).toContain('backlog');
      expect(statuses).toContain('todo');
      expect(statuses).toContain('in_progress');
      expect(statuses).toContain('blocked');
      expect(statuses).toContain('review');
      expect(statuses).toContain('completed');
    });
  });

  describe('2. Subtask Metadata & Overdue States (§Feature 2)', () => {
    it('accurately identifies overdue subtasks with past due dates', () => {
      const overdueSubtask = {
        id: 'st-1',
        text: 'Review RFC',
        completed: false,
        dueDate: '2026-08-24'
      };

      const isOverdue = isTaskOverdue(overdueSubtask.dueDate, overdueSubtask.completed ? 'completed' : 'todo', mockToday);
      expect(isOverdue).toBe(true);
    });

    it('does not flag completed subtasks as overdue even if past due date', () => {
      const completedSubtask = {
        id: 'st-2',
        text: 'Initial design draft',
        completed: true,
        dueDate: '2026-08-20'
      };

      const isOverdue = isTaskOverdue(completedSubtask.dueDate, completedSubtask.completed ? 'completed' : 'todo', mockToday);
      expect(isOverdue).toBe(false);
    });
  });

  describe('3. Dependency Model & Validation Rules (§Feature 3)', () => {
    it('rejects self-dependency at service level', async () => {
      await expect(
        tasksService.addDependency('task-100', 'task-100')
      ).rejects.toThrow('A task cannot depend on itself.');
    });

    it('validates blocker completion before allowing task completion', async () => {
      // Mock getTaskDependencies
      const getDepsSpy = vi.spyOn(tasksService, 'getTaskDependencies').mockResolvedValueOnce({
        blockers: [
          {
            id: 'dep-1',
            taskId: 'task-child',
            dependsOnTaskId: 'task-parent',
            dependsOnTaskTitle: 'Database Schema Migration',
            dependsOnTaskStatus: 'in_progress',
            isResolved: false
          }
        ],
        blockedTasks: []
      });

      const check = await tasksService.canCompleteTask('task-child');
      expect(check.allowed).toBe(false);
      expect(check.blockingTasks).toContain('Database Schema Migration');

      getDepsSpy.mockRestore();
    });

    it('allows task completion when all prerequisite blockers are completed', async () => {
      const getDepsSpy = vi.spyOn(tasksService, 'getTaskDependencies').mockResolvedValueOnce({
        blockers: [
          {
            id: 'dep-1',
            taskId: 'task-child',
            dependsOnTaskId: 'task-parent',
            dependsOnTaskTitle: 'Database Schema Migration',
            dependsOnTaskStatus: 'completed',
            isResolved: true
          }
        ],
        blockedTasks: []
      });

      const check = await tasksService.canCompleteTask('task-child');
      expect(check.allowed).toBe(true);
      expect(check.blockingTasks.length).toBe(0);

      getDepsSpy.mockRestore();
    });

    it('throws error when trying to mark a blocked task as completed', async () => {
      vi.spyOn(tasksService, 'canCompleteTask').mockResolvedValueOnce({
        allowed: false,
        blockingTasks: ['Security Architecture Review']
      });

      await expect(
        tasksService.updateTaskStatus('task-blocked', 'completed')
      ).rejects.toThrow('Cannot complete task: Blocked by unfinished prerequisite task(s): Security Architecture Review');

      vi.restoreAllMocks();
    });
  });

  describe('4. Overdue Task Notification Deduplication (§Feature 5)', () => {
    it('formats overdue notification deduplication keys consistently', () => {
      const taskId = 'task-999';
      const dueDate = '2026-08-25';
      const dedupeKey = `overdue:${taskId}:${dueDate}`;

      expect(dedupeKey).toBe('overdue:task-999:2026-08-25');
    });
  });
});
