import { describe, expect, it } from 'vitest';
import { awaySpan, dueGroup, headline, needsAttention, openByDue, openByStage, timeUsed, trends, weekOf, weeksToShow, workload, type AwayRequest, type WorkSeries } from '../../src/lib/workInsights';
import { calculateProjectHealth } from '../../src/lib/projectHealth';
import type { Project, Task } from '../../src/data/atlasData';

const TODAY = '2026-12-25'; // a Friday
let n = 0;
const task = (over: Partial<Task> = {}): Task => ({ id: `t${n += 1}`, title: `Task ${n}`, projectId: 'p1', projectName: 'Payroll', assigneeId: 'a', assigneeName: 'Asha', assigneeAvatar: '', priority: 'medium', status: 'todo', dueDate: '2026-12-28', tags: [], description: '', checklist: [], commentsCount: 0, ...over });
const project = (over: Partial<Project> = {}) => ({ id: 'p1', name: 'Payroll', deadline: '2027-01-14', createdAt: '2026-12-05', ...over }) as Project;
const health = (over = {}) => calculateProjectHealth({ progress: 60, totalTasks: 5, completedTasks: 3, overdueTasksCount: 0, blockersCount: 0, deadline: '2027-01-14', todayStr: TODAY, ...over });
const leave = (over: Partial<AwayRequest> = {}): AwayRequest => ({ id: 'l1', user_id: 'a', name: 'Asha', start: '2026-12-27', end: '2026-12-30', status: 'approved', days: 3, ...over });

describe('weeks', () => {
  it('start on Monday, also across a year', () => {
    expect(weekOf(TODAY)).toBe('2026-12-21');
    expect(weekOf('2026-12-27')).toBe('2026-12-21');
    expect(weekOf('2027-01-01')).toBe('2026-12-28');
  });
  it('leave out the empty ones before Atlas was used, but not the empty ones after', () => {
    expect(weeksToShow(TODAY, 4, ['2026-12-07'])).toEqual(['2026-12-07', '2026-12-14', '2026-12-21']);
    expect(weeksToShow(TODAY, 4, [])).toEqual(['2026-12-21']);
  });
});

describe('numbers over time', () => {
  const s: WorkSeries = {
    today: TODAY,
    added: [{ week: '2026-11-30', tasks: 4 }, { week: '2026-12-21', tasks: 2 }],
    finished: [{ week: '2026-12-07', tasks: 3, with_date: 3, on_time: 3 }, { week: '2026-12-21', tasks: 2, with_date: 1, on_time: 0 }],
    attendance: [{ week: '2026-12-21', mode: 'office', days: 6, late: 2, hour_days: 5, hours: 41 }, { week: '2026-12-21', mode: 'remote', days: 4, late: 0, hour_days: 4, hours: 31 }],
  };
  it('adds up the period and compares it with the one before', () => {
    const t = trends(s, TODAY, 2);
    expect(t.workWeeks).toEqual(['2026-12-21']);
    expect([t.finishedTotal, t.finishedBefore, t.onTimeShare]).toEqual([2, 3, 0]);
    expect([t.onTimeDays, t.lateDays, t.hours]).toEqual([[8], [2], [8]]);
    expect(t.modes.map((m) => [m.name, m.values])).toEqual([['Office', [6]], ['Home', [4]]]);
  });
  it('compares with nothing when there was nothing before', () => {
    const t = trends(s, TODAY, 12);
    expect([t.finishedTotal, t.finishedBefore, t.onTimeShare]).toEqual([5, null, 75]);
  });
  it('is quiet without data', () => {
    const t = trends({ today: '', added: [], finished: [], attendance: [] }, TODAY, 12);
    expect([t.finishedTotal, t.onTimeShare, t.modes.length]).toEqual([0, null, 0]);
    expect(headline(t, 0, 0, '12 weeks')).toBe('Nothing finished in the last 12 weeks, and nothing is open right now.');
    expect(headline({ finishedTotal: 1 }, 2, 9, '4 weeks')).toBe('1 task finished in the last 4 weeks. 9 still open, 2 of them late.');
  });
});

describe('open work', () => {
  const open = [task({ dueDate: '2026-12-20' }), task({ dueDate: TODAY }), task({ dueDate: '2027-01-01' }), task({ dueDate: '2027-01-02' }), task({ dueDate: 'No deadline', status: 'blocked' })];
  it('puts every task in exactly one group', () => {
    expect(openByDue(open, TODAY).map((x) => x.value)).toEqual([1, 1, 1, 1, 1]);
    expect(openByStage(open).reduce((a, x) => a + x.value, 0)).toBe(open.length);
    expect(open.map((t) => dueGroup(t, TODAY))).toEqual(['late', 'soon', 'soon', 'later', 'later']);
  });
  it('lists the most late person first and tasks without an owner last', () => {
    const rows = workload([...open, task({ assigneeId: 'b', assigneeName: 'Bela', dueDate: '2026-12-01' }), task({ assigneeId: 'b', assigneeName: 'Bela', dueDate: '2026-12-01' }), task({ assigneeId: '', assigneeName: 'Unassigned', dueDate: '2026-12-01' })], TODAY);
    expect(rows.map((r) => [r.name, r.late, r.open])).toEqual([['Bela', 2, 2], ['Asha', 1, 5], ['No owner yet', 1, 1]]);
  });
  it('knows how much time a project has used', () => {
    expect(timeUsed(project(), TODAY)).toBe(50);
    expect(timeUsed(project({ deadline: '2026-12-20' }), TODAY)).toBe(100);
    expect(timeUsed(project({ deadline: 'No deadline' }), TODAY)).toBeNull();
    expect(timeUsed(project({ createdAt: '2027-02-01' }), TODAY)).toBeNull();
  });
});

describe('needs attention', () => {
  it('says what is wrong, the most serious first, five at most', () => {
    const items = needsAttention({
      projects: [{ project: project({ id: 'p2', name: 'Slow' }), health: health({ overdueTasksCount: 1 }) }, { project: project(), health: health({ overdueTasksCount: 3 }) }],
      open: [task({ dueDate: '2026-12-01' }), task({ dueDate: '2026-12-02' }), task({ dueDate: '2026-12-28', status: 'blocked', title: 'Map the data' }), task({ assigneeId: '', projectId: 'p2' })],
      away: [leave(), leave({ id: 'l2', user_id: 'z', name: 'Zoya', status: 'pending' })], today: TODAY,
    });
    expect(items.map((i) => i.title)).toEqual(['Payroll is at risk', 'Asha is away while 1 task is due', 'Asha has 2 late tasks', '“Map the data” is blocked', '1 leave request is waiting for an answer']);
    expect(items[0].path).toBe('/project/p1');
  });
  it('stays quiet when all is well, and never lists your own leave request', () => {
    expect(needsAttention({ projects: [{ project: project(), health: health() }], open: [task()], away: [leave({ user_id: 'me', status: 'pending' })], today: TODAY, me: 'me' })).toEqual([]);
  });
});

describe('leave on the three week line', () => {
  it('is cut to the days that are shown', () => {
    expect(awaySpan(leave({ start: '2026-12-20', end: TODAY }), TODAY, 20)).toEqual({ left: 0, width: 5 });
    expect(awaySpan(leave({ start: '2026-12-27', end: '2026-12-28' }), TODAY, 20)).toEqual({ left: 10, width: 10 });
    expect(awaySpan(leave({ start: '2027-01-10', end: '2027-02-20' }), TODAY, 20)).toEqual({ left: 80, width: 20 });
    expect(awaySpan(leave({ start: '2026-12-01', end: '2026-12-24' }), TODAY, 20)).toBeNull();
    expect(awaySpan(leave({ start: '2027-03-01', end: '2027-03-02' }), TODAY, 20)).toBeNull();
  });
});
