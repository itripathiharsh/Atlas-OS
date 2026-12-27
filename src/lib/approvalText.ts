import type { WorkflowInstance } from '../services/workflowService';
import { formatINR } from './indiaLocale';
import { hoursText } from './attendance';
import { leaveName } from './leaveTypes';

const day = (d?: string) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const openStep = (inst: WorkflowInstance) => ['pending', 'escalated'].includes(inst.status) ? inst.steps?.find((s) => s.step_order === inst.current_step_order && s.decision === 'pending') : undefined;

/** Is this request waiting for this person's yes or no? */
export function waitsFor(inst: WorkflowInstance, user?: { id?: string; role?: string } | null): boolean {
  const step = openStep(inst);
  if (!user?.id || !step || inst.requester_id === user.id) return false;
  if (step.assigned_approver_id) return step.assigned_approver_id === user.id;
  const admin = ['super_admin', 'admin'].includes(user.role || '');
  return admin || (user.role === 'hr' && step.assigned_role_code === 'hr');
}

/** It is with someone else, but this person may answer for them: admins for anything, HR for leave. */
export function canStepIn(inst: WorkflowInstance, user?: { id?: string; role?: string } | null): boolean {
  if (!user?.id || !openStep(inst) || inst.requester_id === user.id || waitsFor(inst, user)) return false;
  return ['super_admin', 'admin'].includes(user.role || '') || (user.role === 'hr' && inst.entity_type === 'leave_request');
}

/** Plain words for one approval, from the details saved with it. */
export function describeRequest(inst: Pick<WorkflowInstance, 'entity_type' | 'payload'>): { title: string; detail: string } {
  const p = inst.payload || {};
  const detail = [p.reason].filter(Boolean).join(' · ');
  switch (inst.entity_type) {
    case 'leave_request': {
      const days = p.days ? ` (${p.days} working day${Number(p.days) === 1 ? '' : 's'})` : '';
      const dates = p.start_date === p.end_date ? day(p.start_date) : `${day(p.start_date)} to ${day(p.end_date)}`;
      return { title: `${leaveName(p.leave_type)}${p.start_date ? `, ${dates}` : ''}${days}`.trim(), detail };
    }
    case 'overtime_request':
      return { title: `Overtime${p.work_date ? `, ${hoursText(Number(p.minutes) / 60)} on ${day(p.work_date)}` : ''}`, detail };
    case 'attendance_regularisation':
      return { title: `Attendance correction${p.work_date ? `, ${day(p.work_date)}: ${p.clock_in} to ${p.clock_out || 'no clock-out'}` : ''}`, detail };
    case 'expense_claim':
      return { title: `Expense${p.title ? `: ${p.title}` : ''}${p.amount != null ? `, ${formatINR(Number(p.amount))}` : ''}`, detail: p.category || '' };
    default:
      return { title: cap(inst.entity_type.replace(/_/g, ' ')), detail };
  }
}

export const REQUEST_KIND: Record<string, string> = {
  leave_request: 'Leave',
  expense_claim: 'Expenses',
  attendance_regularisation: 'Attendance',
  overtime_request: 'Overtime',
  payroll_run: 'Payroll',
};
export const requestKind = (type: string): string => REQUEST_KIND[type] || cap(type.replace(/_/g, ' '));

const ROLE_NAME: Record<string, string> = { hr: 'HR', finance: 'Finance', admin: 'Admin', super_admin: 'Admin', ceo: 'CEO' };

/** Who each step belongs to and how it went, for example "Priya Nair approved, Finance waiting". */
export function approvalSteps(inst: WorkflowInstance, nameOf: (id: string) => string | undefined): { who: string; state: 'approved' | 'rejected' | 'waiting' | 'next' | 'skipped'; comment?: string | null }[] {
  const open = ['pending', 'escalated'].includes(inst.status);
  const decided = new Set((inst.steps || []).filter((s) => s.decision === 'approved').map((s) => s.actor_id));
  // When one person is both the manager and HR, their second step is skipped. Saying "was not needed" next to their yes only confuses.
  return (inst.steps || []).filter((s) => !(s.decision === 'skipped' && decided.has(s.actor_id || s.assigned_approver_id))).map((s) => {
    const person = nameOf(s.actor_id || s.assigned_approver_id || '');
    const who = person || ROLE_NAME[s.assigned_role_code || ''] || s.label;
    if (s.decision === 'approved' || s.decision === 'rejected' || s.decision === 'skipped') return { who, state: s.decision, comment: s.comment };
    return { who, state: open ? (s.step_order === inst.current_step_order ? 'waiting' : 'next') : 'skipped' };
  });
}
