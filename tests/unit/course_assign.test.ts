import { describe, expect, it } from 'vitest';
import { assignedMessage, courseState, isCourseLate, matchesPerson } from '../../src/lib/courseAssign';
import { accessControlService } from '../../src/services/accessControlService';

const none = { course_title: 'Data safety', given: 0, date_changed: 0, already_finished: 0, already_had: 0 };

describe('assigning a course', () => {
  it('says only what happened', () => {
    expect(assignedMessage({ ...none, given: 1 })).toBe('“Data safety” was assigned to 1 person. They have been told.');
    expect(assignedMessage({ ...none, given: 3, already_finished: 2 })).toBe('“Data safety” was assigned to 3 people. They have been told. 2 people already finished it.');
    expect(assignedMessage({ ...none, already_had: 1 })).toBe('1 person already had it.');
  });

  it('shows how far each person is', () => {
    const p = { status: 'enrolled' as const, progress: 0, dueDate: '2027-01-05', required: true };
    expect(courseState({ ...p, status: null, required: false, dueDate: null }, '2026-12-25')).toBeNull();
    expect(courseState(p, '2026-12-25')?.text).toMatch(/^Not started, due /);
    expect(courseState(p, '2027-01-05')?.tone).toBe('badge-indigo');
    expect(courseState(p, '2027-01-06')).toMatchObject({ tone: 'badge-danger' });
    expect(courseState({ ...p, progress: 33.3 }, '2026-12-25')?.text).toMatch(/^33% done/);
    expect(courseState({ ...p, status: 'completed', progress: 100 }, '2028-01-01')?.text).toBe('Finished');
    expect(isCourseLate(null, 'enrolled', '2027-01-06')).toBe(false);
  });

  it('finds people by name, job or department', () => {
    const p = { name: 'Dev Kapoor', title: 'Intern', department: 'Engineering' };
    expect(matchesPerson(p, ' dev ', '')).toBe(true);
    expect(matchesPerson(p, 'intern', 'Engineering')).toBe(true);
    expect(matchesPerson(p, '', 'Finance')).toBe(false);
  });

  it('offers it to HR and people who lead, not to others', () => {
    const can = (role: string) => accessControlService.canAssignCourses({ id: 'x', role } as any);
    for (const role of ['super_admin', 'admin', 'ceo', 'hr', 'manager', 'team_lead']) expect(can(role), role).toBe(true);
    for (const role of ['employee', 'intern', 'guest']) expect(can(role), role).toBe(false);
    expect(accessControlService.canAssignCourses(null)).toBe(false);
  });
});
