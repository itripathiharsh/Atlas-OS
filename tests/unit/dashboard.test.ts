import { describe, it, expect } from 'vitest';
import {
  getLocalDateString,
  isTaskDueToday,
  isTaskOverdue,
  isMeetingToday,
  isMeetingUpcoming,
  sortMeetingsChronological
} from '../../src/lib/dateUtils';

describe('Home & My Work Dashboard Computations', () => {
  const mockToday = '2026-08-26';

  describe('1. Due Today Task Calculations (§Feature 1)', () => {
    it('accurately identifies tasks due today and excludes completed tasks', () => {
      expect(isTaskDueToday('2026-08-26', 'todo', mockToday)).toBe(true);
      expect(isTaskDueToday('2026-08-26', 'in_progress', mockToday)).toBe(true);
      expect(isTaskDueToday('2026-08-26', 'review', mockToday)).toBe(true);

      // Completed / done tasks must NEVER be counted as due today
      expect(isTaskDueToday('2026-08-26', 'completed', mockToday)).toBe(false);
      expect(isTaskDueToday('2026-08-26', 'done', mockToday)).toBe(false);

      // Past or future tasks must not be due today
      expect(isTaskDueToday('2026-08-25', 'todo', mockToday)).toBe(false);
      expect(isTaskDueToday('2026-08-27', 'todo', mockToday)).toBe(false);

      // No deadline or null handles safely
      expect(isTaskDueToday('No deadline', 'todo', mockToday)).toBe(false);
      expect(isTaskDueToday(null, 'todo', mockToday)).toBe(false);
      expect(isTaskDueToday(undefined, 'todo', mockToday)).toBe(false);
    });

    it('handles ISO timestamp strings with date splitting', () => {
      expect(isTaskDueToday('2026-08-26T15:30:00.000Z', 'in_progress', mockToday)).toBe(true);
    });
  });

  describe('2. Overdue Task Calculations (§Feature 2)', () => {
    it('accurately identifies overdue tasks and excludes completed/done tasks', () => {
      expect(isTaskOverdue('2026-08-25', 'in_progress', mockToday)).toBe(true);
      expect(isTaskOverdue('2026-08-20', 'todo', mockToday)).toBe(true);
      expect(isTaskOverdue('2026-08-01', 'review', mockToday)).toBe(true);

      // Completed / done tasks must NEVER be counted as overdue
      expect(isTaskOverdue('2026-08-25', 'completed', mockToday)).toBe(false);
      expect(isTaskOverdue('2026-08-20', 'done', mockToday)).toBe(false);

      // Today or future tasks must not be overdue
      expect(isTaskOverdue('2026-08-26', 'todo', mockToday)).toBe(false);
      expect(isTaskOverdue('2026-08-27', 'todo', mockToday)).toBe(false);

      // No deadline handles safely
      expect(isTaskOverdue('No deadline', 'todo', mockToday)).toBe(false);
      expect(isTaskOverdue(null, 'todo', mockToday)).toBe(false);
    });
  });

  describe('3. Today’s Meetings Calculations (§Feature 3)', () => {
    it('matches meetings happening today and excludes completed meetings', () => {
      expect(isMeetingToday({ date: '2026-08-26', status: 'upcoming' }, mockToday)).toBe(true);
      expect(isMeetingToday({ date: '2026-08-26', status: 'live' }, mockToday)).toBe(true);

      // Excludes completed meetings
      expect(isMeetingToday({ date: '2026-08-26', status: 'completed' }, mockToday)).toBe(false);

      // Excludes past or future dates
      expect(isMeetingToday({ date: '2026-08-25', status: 'upcoming' }, mockToday)).toBe(false);
      expect(isMeetingToday({ date: '2026-08-27', status: 'upcoming' }, mockToday)).toBe(false);
    });
  });

  describe('4. Upcoming Meetings in Next 7 Days (§Feature 4)', () => {
    it('accurately identifies meetings in the next 7 days (strictly tomorrow to today + 7)', () => {
      // Days within 7 days window (e.g. today is 2026-08-26, so 2026-08-27 through 2026-09-02)
      expect(isMeetingUpcoming({ date: '2026-08-27', status: 'upcoming' }, mockToday, 7)).toBe(true);
      expect(isMeetingUpcoming({ date: '2026-08-30', status: 'upcoming' }, mockToday, 7)).toBe(true);

      // Today's meetings belong in Today's sessions, not upcoming
      expect(isMeetingUpcoming({ date: '2026-08-26', status: 'upcoming' }, mockToday, 7)).toBe(false);

      // Past meetings must be excluded
      expect(isMeetingUpcoming({ date: '2026-08-24', status: 'upcoming' }, mockToday, 7)).toBe(false);

      // Far future meetings beyond 7 days must be excluded
      expect(isMeetingUpcoming({ date: '2026-10-15', status: 'upcoming' }, mockToday, 7)).toBe(false);

      // Completed meetings must be excluded
      expect(isMeetingUpcoming({ date: '2026-08-28', status: 'completed' }, mockToday, 7)).toBe(false);
    });
  });

  describe('5. Chronological Meeting Sorting', () => {
    it('sorts meetings chronologically by date and time', () => {
      const meetings = [
        { id: '1', date: '2026-08-28', time: '02:00 PM', title: 'Sprint Review' },
        { id: '2', date: '2026-08-26', time: '11:00 AM', title: 'Architecture Sync' },
        { id: '3', date: '2026-08-26', time: '09:00 AM', title: 'Daily Standup' },
        { id: '4', date: '2026-08-27', time: '10:00 AM', title: 'Design Review' },
      ];

      const sorted = sortMeetingsChronological(meetings);
      expect(sorted.map(m => m.id)).toEqual(['3', '2', '4', '1']);
    });
  });
});
