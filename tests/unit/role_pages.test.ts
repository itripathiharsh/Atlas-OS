import { describe, expect, it } from 'vitest';
import { canStepIn, describeRequest, waitsFor } from '../../src/lib/approvalText';
import { hoursText, shiftHours } from '../../src/lib/attendance';
import { fiscalQuarter } from '../../src/lib/dateUtils';
import { roleName } from '../../src/lib/pageAccess';
import type { WorkflowInstance } from '../../src/services/workflowService';

const inst = (over: Partial<WorkflowInstance> = {}, step: Record<string, unknown> = {}) => ({
  id: 'w', requester_id: 'emp', entity_type: 'leave_request', entity_id: 'l', status: 'pending', current_step_order: 1, payload: {},
  steps: [{ step_order: 1, decision: 'pending', assigned_approver_id: 'mgr', ...step }], ...over,
}) as unknown as WorkflowInstance;

describe('whose turn is it to approve', () => {
  it('belongs to the named approver only', () => {
    expect(waitsFor(inst(), { id: 'mgr', role: 'manager' })).toBe(true);
    for (const who of [{ id: 'emp', role: 'employee' }, { id: 'x', role: 'manager' }, { id: 'a', role: 'super_admin' }, { id: 'h', role: 'hr' }]) expect(waitsFor(inst(), who)).toBe(false);
  });
  it('lets admins answer for anyone and HR for leave, never on their own request', () => {
    expect(canStepIn(inst(), { id: 'a', role: 'admin' })).toBe(true);
    expect(canStepIn(inst(), { id: 'h', role: 'hr' })).toBe(true);
    expect(canStepIn(inst({ entity_type: 'expense_claim' }), { id: 'h', role: 'hr' })).toBe(false);
    expect(canStepIn(inst({ requester_id: 'a' }), { id: 'a', role: 'admin' })).toBe(false);
    expect(canStepIn(inst(), { id: 'mgr', role: 'admin' })).toBe(false);
    expect(canStepIn(inst({ status: 'approved' }), { id: 'a', role: 'admin' })).toBe(false);
  });
  it('gives a step held by HR to HR', () => {
    const step = { assigned_approver_id: null, assigned_role_code: 'hr' };
    expect(waitsFor(inst({}, step), { id: 'h', role: 'hr' })).toBe(true);
    expect(waitsFor(inst({}, step), { id: 'm', role: 'manager' })).toBe(false);
  });
});

describe('plain words and numbers', () => {
  it('names leave the way the Leave page does', () => {
    expect(describeRequest({ entity_type: 'leave_request', payload: { leave_type: 'annual', days: 1, start_date: '2026-12-28', end_date: '2026-12-28' } }).title).toBe('Earned leave, 28 Dec 2026 (1 working day)');
    expect(describeRequest({ entity_type: 'overtime_request', payload: { minutes: 90, work_date: '2026-12-19' } }).title).toBe('Overtime, 1h 30m on 19 Dec 2026');
  });
  it('shows hours that match the punches', () => {
    expect(hoursText(shiftHours('09:22', '19:06'))).toBe('9h 44m');
    expect(hoursText(shiftHours('22:00', '06:30'))).toBe('8h 30m');
    expect(shiftHours('09:00', null)).toBe(0);
  });
  it('knows the Indian financial quarter', () => {
    expect(fiscalQuarter(new Date(2026, 11, 22))).toBe('Q3 FY27');
    expect(fiscalQuarter(new Date(2027, 2, 31))).toBe('Q4 FY27');
    expect(fiscalQuarter(new Date(2027, 3, 1))).toBe('Q1 FY28');
  });
  it('writes roles as people do', () => {
    expect(['hr', 'ceo', 'team_lead', undefined].map((r) => roleName(r))).toEqual(['HR', 'CEO', 'Team Lead', 'Employee']);
  });
});
