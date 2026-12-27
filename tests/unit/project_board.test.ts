import { describe, expect, it } from 'vitest';
import { boardColumns, canMoveTask, columnOf, dayDistance, sortTasks } from '../../src/lib/projectBoard';

const task = (id: string, status: string, dueDate = 'No deadline') => ({ id, status, dueDate, assigneeId: 'a' }) as any;

describe('project board', () => {
  it('puts every status in one of the four columns', () => {
    expect(['backlog', 'todo', 'in_progress', 'blocked', 'review', 'completed'].map((s) => columnOf(s as any)))
      .toEqual(['todo', 'todo', 'in_progress', 'in_progress', 'review', 'completed']);
    const tasks = ['backlog', 'todo', 'in_progress', 'blocked', 'review', 'completed'].map((s) => task(s, s));
    expect(Object.values(boardColumns(tasks)).flat()).toHaveLength(tasks.length);
  });

  it('shows open work by due date, no date last, then finished work newest first', () => {
    const list = [task('none', 'todo'), task('old', 'completed', '2026-12-01'), task('late', 'todo', '2026-12-20'), task('new', 'completed', '2026-12-10'), task('soon', 'review', '2026-12-27')];
    expect(sortTasks(list).map((t) => t.id)).toEqual(['late', 'soon', 'none', 'new', 'old']);
  });

  it('lets the same people move a task as the database does', () => {
    const t = { assigneeId: 'owner' };
    expect(canMoveTask(t, { id: 'x', role: 'admin', onProject: false })).toBe(true);
    expect(canMoveTask(t, { id: 'x', role: 'employee', onProject: true })).toBe(true);
    expect(canMoveTask(t, { id: 'x', role: 'ceo', onProject: false })).toBe(false);
    expect(canMoveTask(t, { id: 'x', role: 'guest', onProject: true })).toBe(false);
    expect(canMoveTask(t, { id: 'owner', role: 'guest', onProject: true })).toBe(true);
    expect(canMoveTask(t, null)).toBe(false);
  });

  it('says how far a date is in plain words', () => {
    expect(['2026-12-25', '2026-12-26', '2026-12-30', '2026-12-24', '2026-12-22'].map((d) => dayDistance(d, '2026-12-25')))
      .toEqual(['today', 'tomorrow', 'in 5 days', '1 day late', '3 days late']);
  });
});
