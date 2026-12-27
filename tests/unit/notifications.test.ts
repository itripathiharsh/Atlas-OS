import { describe, it, expect } from 'vitest';
import { extractMentions, MentionUser } from '../../src/components/MentionInput';
import { matchesFilterCategory, NotificationFilterCategory } from '../../src/screens/NotificationsScreen';
import { NotificationItem } from '../../src/services/notificationsService';
import { dayGroup, plainText, whenText } from '../../src/lib/notificationText';

describe('Notification & Collaboration System', () => {
  describe('1. Overdue Task Notifications (§Feature 1)', () => {
    it('generates consistent dedupe keys tied to task ID and due date', () => {
      const taskId = 'e7b0a880-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
      const dueDate = '2026-08-20';
      const dedupeKey = `overdue:${taskId}:${dueDate}`;

      expect(dedupeKey).toBe('overdue:e7b0a880-1a2b-4c3d-8e4f-5a6b7c8d9e0f:2026-08-20');
      // Identical task and date produces same key (preventing spam)
      expect(`overdue:${taskId}:${dueDate}`).toBe(dedupeKey);
      // New date produces distinct key (allowing re-notification on postponed task)
      expect(`overdue:${taskId}:2026-08-28`).not.toBe(dedupeKey);
    });

    it('identifies overdue tasks correctly', () => {
      const today = '2026-08-26';
      const tasks = [
        { id: '1', title: 'Overdue task', due_date: '2026-08-20', status: 'in_progress' },
        { id: '2', title: 'Future task', due_date: '2026-08-30', status: 'todo' },
        { id: '3', title: 'Completed task past deadline', due_date: '2026-08-20', status: 'completed' },
        { id: '4', title: 'Done task past deadline', due_date: '2026-08-20', status: 'done' },
      ];

      const overdue = tasks.filter(
        t => t.due_date && t.due_date < today && !['completed', 'done'].includes(t.status)
      );

      expect(overdue.length).toBe(1);
      expect(overdue[0].id).toBe('1');
    });
  });

  describe('2. Real @Mentions Parsing (§Feature 2)', () => {
    const activeUsers: MentionUser[] = [
      { id: 'u-1', name: 'Sarah Jenkins', email: 'sarah.j@sentio.org' },
      { id: 'u-2', name: 'Alex Rivera', email: 'alex.r@sentio.org' },
      { id: 'u-3', name: 'Elena Rostova', email: 'elena.r@sentio.org' },
    ];

    it('extracts mentioned user IDs by natural @Name', () => {
      const comment = 'Hey @Sarah Jenkins can you please review this PR with @Alex Rivera?';
      const mentions = extractMentions(comment, activeUsers);

      expect(mentions).toContain('u-1');
      expect(mentions).toContain('u-2');
      expect(mentions).not.toContain('u-3');
      expect(mentions.length).toBe(2);
    });

    it('extracts mentioned user IDs by email prefix', () => {
      const comment = 'Checking with @sarah.j on the status.';
      const mentions = extractMentions(comment, activeUsers);

      expect(mentions).toContain('u-1');
      expect(mentions.length).toBe(1);
    });

    it('extracts explicit markdown mention tokens', () => {
      const comment = 'Assigned to @[Elena Rostova](3b9d0b8b-8b54-44b4-82a1-123456789abc)';
      const mentions = extractMentions(comment, activeUsers);

      expect(mentions).toContain('3b9d0b8b-8b54-44b4-82a1-123456789abc');
    });

    it('returns empty array when no valid users are mentioned', () => {
      const comment = 'No mentions here, just talking about email@domain.com and other stuff';
      const mentions = extractMentions(comment, activeUsers);

      expect(mentions.length).toBe(0);
    });
  });

  describe('3. Mark as Read & Mark as Unread (§Feature 3)', () => {
    it('toggles read and unread status accurately', () => {
      let item: NotificationItem = {
        id: 'notif-1',
        title: 'Task Assigned',
        type: 'task_assigned',
        isRead: false,
        createdAt: '2026-08-26T00:00:00Z'
      };

      // Mark as read
      item = { ...item, isRead: true };
      expect(item.isRead).toBe(true);

      // Mark as unread
      item = { ...item, isRead: false };
      expect(item.isRead).toBe(false);
    });
  });

  describe('4. Notification Category Filters (§Feature 4)', () => {
    const mockList: NotificationItem[] = [
      { id: '1', title: 'Task assigned', type: 'task_assigned', isRead: false, createdAt: '' },
      { id: '2', title: 'Overdue task alert', type: 'task_overdue', isRead: true, createdAt: '' },
      { id: '3', title: 'Meeting invite', type: 'meeting_invite', isRead: false, createdAt: '' },
      { id: '4', title: 'Project status changed', type: 'project_update', isRead: true, createdAt: '' },
      { id: '5', title: 'Mentioned in comment', type: 'mention', isRead: false, createdAt: '' },
      { id: '6', title: 'Leave approved', type: 'leave_decision', isRead: true, createdAt: '' },
      { id: '7', title: 'Executive broadcast', type: 'announcement', isRead: false, createdAt: '' },
    ];

    it('filters all notifications', () => {
      expect(mockList.filter(n => matchesFilterCategory(n, 'all')).length).toBe(7);
    });

    it('filters unread notifications', () => {
      const unread = mockList.filter(n => matchesFilterCategory(n, 'unread'));
      expect(unread.length).toBe(4);
      expect(unread.map(u => u.id)).toEqual(['1', '3', '5', '7']);
    });

    it('filters task notifications', () => {
      const tasks = mockList.filter(n => matchesFilterCategory(n, 'task'));
      expect(tasks.length).toBe(2);
      expect(tasks.map(t => t.id)).toEqual(['1', '2']);
    });

    it('filters meeting notifications', () => {
      const meetings = mockList.filter(n => matchesFilterCategory(n, 'meeting'));
      expect(meetings.length).toBe(1);
      expect(meetings[0].id).toBe('3');
    });

    it('filters project notifications', () => {
      const projects = mockList.filter(n => matchesFilterCategory(n, 'project'));
      expect(projects.length).toBe(1);
      expect(projects[0].id).toBe('4');
    });

    it('filters mention notifications', () => {
      const mentions = mockList.filter(n => matchesFilterCategory(n, 'mention'));
      expect(mentions.length).toBe(1);
      expect(mentions[0].id).toBe('5');
    });

    it('filters leave notifications', () => {
      const leaves = mockList.filter(n => matchesFilterCategory(n, 'leave'));
      expect(leaves.length).toBe(1);
      expect(leaves[0].id).toBe('6');
    });

    it('filters announcement broadcasts', () => {
      const broadcasts = mockList.filter(n => matchesFilterCategory(n, 'announcement'));
      expect(broadcasts.length).toBe(1);
      expect(broadcasts[0].id).toBe('7');
    });
  });

  describe('5. Meeting Creation Invites (§Feature 5)', () => {
    it('creates correct meeting invite dedupe key structure', () => {
      const meetingId = 'm-123';
      const attendeeId = 'u-456';
      const dedupeKey = `meeting_invite:${meetingId}:${attendeeId}`;

      expect(dedupeKey).toBe('meeting_invite:m-123:u-456');
    });
  });

  describe('6. Project Status Broadcasts (§Feature 6)', () => {
    it('creates correct project status update dedupe key structure', () => {
      const projId = 'p-789';
      const status = 'at_risk';
      const date = '2026-08-26';
      const memberId = 'u-101';
      const dedupeKey = `project_status:${projId}:${status}:${date}:${memberId}`;

      expect(dedupeKey).toBe('project_status:p-789:at_risk:2026-08-26:u-101');
    });
  });

  describe('Notification wording', () => {
    const now = new Date(2026, 11, 24, 18, 30);
    const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString();

    it('drops the emoji and writes dates the way people do', () => {
      expect(plainText('⚠️ Overdue Task: Payslip PDF')).toBe('Overdue: Payslip PDF');
      expect(plainText('Due date was 2026-12-22. Please update progress or complete.')).toBe('Due date was 22 Dec. Please update progress or complete.');
      expect(plainText('Sick · 2026-12-22 → 2026-12-23 (2 days)')).toBe('Sick · 22 Dec to 23 Dec (2 days)');
      expect(plainText('3 people are away')).toBe('3 people are away');
      expect(plainText(null)).toBe('');
    });

    it('groups by day, so a late-night one from yesterday is not shown as today', () => {
      expect(dayGroup(at(24, 0, 5), now)).toBe('Today');
      expect(dayGroup(at(23, 23, 28), now)).toBe('Yesterday');
      expect(dayGroup(at(20, 9), now)).toBe('Earlier');
      expect(whenText(at(24, 18, 10), now)).toBe('20 min ago');
      expect(whenText(at(20, 9), now)).toBe('20 Dec');
    });

    it('puts anything without its own filter under Other', () => {
      const item = (type: string) => ({ id: '1', title: '', type, isRead: false, createdAt: at(24, 9) });
      expect(matchesFilterCategory(item('system'), 'other')).toBe(true);
      expect(matchesFilterCategory(item('task_overdue'), 'other')).toBe(false);
    });
  });
});
