import type { WorkMode } from '../services/hrms2026Service';

export const WORK_MODE_LABEL: Record<WorkMode, string> = { office: 'Office', remote: 'Home', field: 'Field', focus: 'Focus' };

export const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export const fromMinutes = (mins: number): string => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(Math.round(mins % 60)).padStart(2, '0')}`;

/** Time between two punches in hours, to the minute. The saved total is rounded to six minutes, so it did not match the times beside it. */
export function shiftHours(clockIn: string, clockOut?: string | null): number {
  if (!clockOut) return 0;
  const mins = toMinutes(clockOut) - toMinutes(clockIn);
  return (mins < 0 ? mins + 1440 : mins) / 60;
}

/** Hours of a day that is still running. A clock-in later than now (a corrected or imported time) is 0, not nearly 24. */
export const hoursSoFar = (clockIn: string, now: string): number => Math.max(0, toMinutes(now) - toMinutes(clockIn)) / 60;

/** 9.5 becomes "9h 30m". */
export function hoursText(hours: number): string {
  const mins = Math.round(hours * 60);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}
