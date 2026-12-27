import { describe, expect, it } from 'vitest';
import { daysText, leaveLeft, leaveName, LEAVE_TYPES, yearlyLeaveLeft } from '../../src/lib/leaveTypes';
import { hoursSoFar } from '../../src/lib/attendance';
import { dayFromNow, daysUntil, isMeetingOver, meetingTimeText } from '../../src/lib/dateUtils';
import { activityText } from '../../src/lib/activityText';
import { approvalSteps, describeRequest } from '../../src/lib/approvalText';

const bal = (leave_type: string, total_days: number, used_days: number, pending_days = 0) => ({ leave_type, total_days, used_days, pending_days });

describe('leave names and balances', () => {
  it('names every kind of leave', () => {
    expect(LEAVE_TYPES).toHaveLength(8);
    expect(leaveName('comp_off')).toBe('Comp off');
    expect(leaveName('leave')).toBe('Leave');
    expect(daysText(1)).toBe('1 day');
    expect(daysText('4.0')).toBe('4 days');
  });
  it('counts waiting requests, never goes below zero, and leaves out maternity and unpaid leave', () => {
    expect(leaveLeft(bal('annual', 18, 4, 3))).toBe(11);
    expect(leaveLeft(bal('annual', 2, 4))).toBe(0);
    expect(yearlyLeaveLeft([bal('annual', 18, 4), bal('casual', 8, 8), bal('maternity', 0, 120), bal('unpaid', 0, 5)])).toBe(14);
  });
});

describe('time', () => {
  it('a running day never shows nearly 24 hours', () => {
    expect(hoursSoFar('09:30', '12:00')).toBe(2.5);
    expect(hoursSoFar('10:15', '02:40')).toBe(0);
  });
  it('a meeting is over once its time has passed', () => {
    const now = new Date('2026-12-25T10:00:00+05:30');
    expect(isMeetingOver({ startsAt: '2026-12-25T09:00:00+05:30', durationMinutes: 45 }, now)).toBe(true);
    expect(isMeetingOver({ startsAt: '2026-12-25T09:30:00+05:30', durationMinutes: 45 }, now)).toBe(false);
    expect(meetingTimeText('15:30')).toBe('3:30 PM IST');
  });
  it('counts whole days', () => {
    expect(daysUntil('2026-12-28', '2026-12-25')).toBe(3);
    expect(daysUntil(dayFromNow(7))).toBe(7);
  });
});

describe('activity log', () => {
  it('says what happened in plain words', () => {
    expect(activityText('WORKFLOW_STARTED', 'leave_request')).toBe('sent a leave request');
    expect(activityText('WORKFLOW_APPROVED', 'expense_claim')).toBe('approved an expense');
    expect(activityText('PAYROLL_RUN_DISBURSED', 'payroll_run')).toBe('marked a payroll run as paid');
    expect(activityText('PROJECT_MILESTONE_CREATED')).toBe('created project milestone');
    expect(activityText('status')).toBe('status');
  });
});

describe('approval trail', () => {
  const step = (o: number, decision: string, who: string) => ({ id: String(o), instance_id: 'i', step_order: o, label: 'Step', decision, actor_id: decision === 'pending' ? null : who, assigned_approver_id: who });
  const trail = (...steps: any[]) => approvalSteps({ status: 'approved', current_step_order: 1, steps } as any, (id) => id).map((s) => `${s.who} ${s.state}`);
  it('does not say "not needed" about someone who already said yes', () => {
    expect(trail(step(1, 'approved', 'Meera'), step(2, 'skipped', 'Meera'))).toEqual(['Meera approved']);
    expect(trail(step(1, 'approved', 'Priya'), step(2, 'skipped', 'Rohan'))).toEqual(['Priya approved', 'Rohan skipped']);
  });
  it('names maternity leave', () => {
    expect(describeRequest({ entity_type: 'leave_request', payload: { leave_type: 'maternity', start_date: '2027-01-04', end_date: '2027-01-04', days: 1 } }).title).toBe('Maternity leave, 4 Jan 2027 (1 working day)');
  });
});
