import { describe, expect, it } from 'vitest';
import { daySummary, dueText, groupTasks, projectsForMe } from '../../src/lib/myWork';
import { ALL_ROUTES } from '../../src/data/routeDirectory';
import type { Project, Task } from '../../src/data/atlasData';

const TODAY = '2026-12-25';
const task = (id: string, dueDate: string, over: Partial<Task> = {}): Task => ({ id, title: id, projectId: 'p1', projectName: 'P', assigneeId: 'me', assigneeName: '', assigneeAvatar: '', priority: 'medium', status: 'todo', dueDate, tags: [], description: '', checklist: [], commentsCount: 0, ...over });

describe('My Work', () => {
  it('shows every open task exactly once, under when it is due', () => {
    const tasks = [task('a', '2026-12-22'), task('b', '2026-12-25T00:00:00Z'), task('c', '2027-01-01'), task('d', '2027-01-02'), task('e', 'No deadline'), task('f', '2026-12-20', { status: 'completed' })];
    const groups = groupTasks(tasks, TODAY);
    expect(groups.map((g) => [g.key, g.tasks.map((t) => t.id)])).toEqual([['late', ['a']], ['today', ['b']], ['week', ['c']], ['later', ['d']], ['none', ['e']]]);
    expect(groupTasks([], TODAY)).toEqual([]);
  });
  it('puts the more important task first when the day is the same', () => {
    expect(groupTasks([task('low', TODAY, { priority: 'low' }), task('urgent', TODAY, { priority: 'urgent' })], TODAY)[0].tasks.map((t) => t.id)).toEqual(['urgent', 'low']);
  });
  it('says the due day in words', () => {
    expect(['2026-12-25', '2026-12-26', '2026-12-24', '2026-12-22', 'No deadline'].map((d) => dueText({ dueDate: d }, TODAY))).toEqual(['Today', 'Tomorrow', '1 day late', '3 days late', '']);
  });
  it('sums up the day in one line', () => {
    expect(daySummary([], 0, TODAY)).toBe('Nothing is due today.');
    expect(daySummary([task('a', '2026-12-22'), task('b', TODAY)], 0, TODAY)).toBe('1 task is late and 1 task is due today.');
    expect(daySummary([task('a', TODAY), task('b', TODAY)], 1, TODAY)).toBe('2 tasks are due today and you have 1 meeting today.');
  });
  it('a leader sees their own projects here, not every project', () => {
    const p = (id: string, ownerId: string, status = 'on_track') => ({ id, name: id, ownerId, status, progress: 1 }) as Project;
    const all = [p('p1', 'x'), p('p2', 'me'), p('p3', 'x'), p('p4', 'me', 'completed')];
    expect(projectsForMe(all, [task('a', TODAY)], 'me', true).map((x) => x.id)).toEqual(['p1', 'p2']);
    expect(projectsForMe(all.slice(0, 3), [], 'me', false)).toHaveLength(3);
  });
  it('there is one page for it, found by its old names', () => {
    expect(ALL_ROUTES.some((r) => r.path === '/people/intern' || r.path.startsWith('/my-work/'))).toBe(false);
    expect(ALL_ROUTES.find((r) => r.path === '/my-work')?.keywords).toContain('intern workspace');
  });
});
