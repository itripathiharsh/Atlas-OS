import { describe, expect, it } from 'vitest';
import { changes, comingUp, inDays, needsYou, partnersByStage, situation } from '../../src/lib/commandCentre';
import { dayFromNow } from '../../src/lib/dateUtils';
import { activityText } from '../../src/lib/activityText';

const today = dayFromNow(0);
const none: any = { decisions: [], blockers: [], meetings: [], partnerships: [], milestones: [], projects: [] };
const claim = (id: string): any => ({ id, entity_type: 'expense_claim', payload: { title: `Taxi ${id}`, amount: 100 } });

describe('what waits for the CEO', () => {
  it('puts the CEO’s own answers first, the oldest decision on top, then what is stuck', () => {
    const items = needsYou({
      ...none,
      blockers: [{ id: 'b', blockedTaskTitle: 'Map fields', blockedTaskId: 't1', blockingTaskTitle: 'Verify file', assigneeName: 'Arjun' }],
      decisions: [{ id: 'd1', title: 'New', authorName: 'Meera', ageDays: 0 }, { id: 'd2', title: 'Old', authorName: 'Meera', ageDays: 9 }],
    } as any, [claim('1')], today);
    expect(items.map((i) => i.key)).toEqual(['d-d2', 'd-d1', 'a-1', 'b-b']);
    expect(items[0].detail).toBe('Decision from Meera, waiting for 9 days');
    expect(items[1].detail).toBe('Decision from Meera, waiting since today');
  });
  it('turns a pile of requests into one line', () => {
    const items = needsYou(none, ['1', '2', '3', '4'].map(claim), today);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('4 requests wait for your answer');
  });
  it('shows late partner steps and held meetings without notes, and leaves out the rest', () => {
    const items = needsYou({
      ...none,
      partnerships: [{ id: 'p1', partnerName: 'Kavach', nextAction: 'Call', nextActionDate: dayFromNow(-1) }, { id: 'p2', partnerName: 'Other', nextAction: 'Call', nextActionDate: today }, { id: 'p3', partnerName: 'Third', nextAction: '', nextActionDate: dayFromNow(-9) }],
      meetings: [{ id: 'm1', title: 'Review', day: dayFromNow(-2), isOver: true, hasMom: false }, { id: 'm2', title: 'Done', day: dayFromNow(-2), isOver: true, hasMom: true }, { id: 'm3', title: 'Next', day: today, isOver: false, hasMom: false }],
    } as any, [], today);
    expect(items.map((i) => i.key)).toEqual(['p-p1', 'm-m1']);
  });
});

describe('the line under the title', () => {
  const s = (over: object): any => ({ activeProjectsTotal: 4, projectsAtRisk: 0, projectsNeedsAttention: 0, projectsHealthy: 4, tasksOverdue: 0, ...over });
  it('says the worst thing first, with correct grammar', () => {
    expect(situation(s({ projectsAtRisk: 2, tasksOverdue: 11 }))).toBe('2 of 4 projects are at risk, and 11 tasks are late.');
    expect(situation(s({ projectsNeedsAttention: 1, tasksOverdue: 1 }))).toBe('1 of 4 projects needs attention, and 1 task is late.');
    expect(situation(s({ projectsAtRisk: 4 }))).toBe('All 4 projects are at risk, and no task is late.');
    expect(situation(s({}))).toBe('All 4 projects are on track, and no task is late.');
    expect(situation(s({ activeProjectsTotal: 1, projectsAtRisk: 1 }))).toBe('1 of 1 project is at risk, and no task is late.');
    expect(situation(s({ activeProjectsTotal: 0 }))).toBe('No projects are running yet.');
  });
});

describe('coming up', () => {
  it('mixes meetings, milestones and deadlines by date, keeps late ones and stops after 30 days', () => {
    const items = comingUp({
      meetings: [{ id: 'm', title: 'Board', day: dayFromNow(3), startDate: `${dayFromNow(3)}T10:00:00`, isOver: false }, { id: 'old', title: 'Held', day: today, startDate: `${today}T00:00:00`, isOver: true }],
      milestones: [{ id: 's', title: 'Go-live', projectName: 'HRMS', projectId: 'p', dueDate: dayFromNow(-2), isOverdue: true }],
      projects: [{ id: 'p', name: 'HRMS', targetDate: dayFromNow(5) }, { id: 'far', name: 'Far', targetDate: dayFromNow(31) }, { id: 'open', name: 'Open', targetDate: null }],
    } as any, today);
    expect(items.map((i) => i.key)).toEqual(['s-s', 'm-m', 'p-p']);
    expect(items.map((i) => i.late)).toEqual([true, false, false]);
  });
  it('says when in words', () => {
    expect([0, 1, 4, -1, -3].map((n) => inDays(dayFromNow(n), today))).toEqual(['Today', 'Tomorrow', 'In 4 days', '1 day late', '3 days late']);
  });
});

describe('what changed', () => {
  const at = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
  const log = (id: string, action: string, details: object, hoursAgo: number, actorName = 'Priya', projectName?: string): any => ({ id, action, actorName, entityType: 'project', details, createdAt: at(hoursAgo), projectName });
  it('joins repeats in a row and keeps to the period', () => {
    const rows = changes([log('1', 'TASK_OWNER', { title: 'Plan', person: 'Dev' }, 0), log('2', 'TASK_OWNER', { title: 'Plan', person: 'Dev' }, 0), log('3', 'MEMBER_ADDED', { person: 'Dev' }, 100, 'Priya', 'HRMS'), log('4', 'TASK_ADDED', { title: 'Old' }, 24 * 20)], '7d');
    expect(rows.map((r) => [r.text, r.times])).toEqual([['gave "Plan" to Dev', 2], ['added Dev to HRMS', 1]]);
  });
  it('does not say that someone gave a task to themselves', () => {
    const rows = changes([log('1', 'TASK_OWNER', { title: 'Plan', person: 'Dev' }, 1, 'Dev'), log('2', 'MEMBER_ADDED', { person: 'Dev' }, 1, 'Dev', 'HRMS'), log('3', 'TASK_ADDED', { title: 'Plan', person: 'Dev' }, 1, 'Dev')], '30d');
    expect(rows.map((r) => r.text)).toEqual(['took the task "Plan"', 'joined HRMS', 'added the task "Plan"']);
  });
  it('has plain words when the log has no names in it', () => {
    expect(activityText('TASK_STATUS', 'project')).toBe('moved a task');
    expect(activityText('LMS_COURSE_ASSIGNED', 'lms_enrollment')).toBe('assigned a course');
  });
});

it('counts partners in every stage', () => {
  expect(partnersByStage([{ stage: 'Active' }, { stage: 'Active' }, { stage: 'Proposal' }] as any).map((s) => s.count)).toEqual([0, 0, 1, 0, 2]);
});
