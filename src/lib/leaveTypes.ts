import type { LeaveType } from '../types/database';

/** Every kind of leave, in the order people pick from. */
export const LEAVE_NAMES: Record<LeaveType, string> = {
  annual: 'Earned leave',
  casual: 'Casual leave',
  sick: 'Sick leave',
  comp_off: 'Comp off',
  maternity: 'Maternity leave',
  paternity: 'Paternity leave',
  bereavement: 'Bereavement leave',
  unpaid: 'Unpaid leave',
};

export const LEAVE_TYPES = Object.keys(LEAVE_NAMES) as LeaveType[];

/** The kinds everyone gets a number of days of each year. The rest are agreed with HR when they are needed. */
export const YEARLY_LEAVE: LeaveType[] = ['annual', 'casual', 'sick'];

export const leaveName = (type?: string | null): string => LEAVE_NAMES[type as LeaveType] || 'Leave';

type Balance = { leave_type: string; total_days: number | string; used_days: number | string; pending_days: number | string };

/** Days still free to ask for, after leave taken and requests that are waiting. */
export const leaveLeft = (b: Balance): number => Math.max(0, Number(b.total_days) - Number(b.used_days) - Number(b.pending_days));

/** Days left across the kinds everyone gets each year. */
export const yearlyLeaveLeft = (balances: Balance[]): number =>
  balances.filter((b) => (YEARLY_LEAVE as string[]).includes(b.leave_type)).reduce((sum, b) => sum + leaveLeft(b), 0);

export const daysText = (n: number | string): string => `${Number(n)} day${Number(n) === 1 ? '' : 's'}`;
