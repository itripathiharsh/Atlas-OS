import { useCallback, useEffect, useState } from 'react';
import { workWeekService } from '../services/workWeekService';

/** Day of the week (0 is Sunday) to the weeks of the month it is off: { 6: [2, 4] } is the 2nd and 4th Saturday. */
export type SomeWeeksOff = Record<string, number[]>;

/** The days off from a date on. Oldest first. */
export interface WorkWeek {
  effective_from: string;
  weekly_off_days: number[];
  some_weeks_off?: SomeWeeksOff;
}

export const DEFAULT_WORK_WEEK: WorkWeek[] = [{ effective_from: '1900-01-01', weekly_off_days: [0, 6], some_weeks_off: {} }];
/** Monday first, as the week is written in India. */
export const WEEK_DAYS = [1, 2, 3, 4, 5, 6, 0];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th'];
export const dayName = (d: number, long = false) => (long ? LONG : SHORT)[d];

export function workWeekOn(day: string, week: WorkWeek[] = DEFAULT_WORK_WEEK): WorkWeek {
  const all = week.length ? week : DEFAULT_WORK_WEEK;
  return all.filter((w) => w.effective_from <= day).pop() || all[0];
}

export function isDayOff(day: string, week?: WorkWeek[]): boolean {
  const w = workWeekOn(day, week);
  const date = new Date(`${day}T00:00:00`);
  const weekday = date.getDay();
  return w.weekly_off_days.includes(weekday) || Boolean(w.some_weeks_off?.[weekday]?.includes(Math.ceil(date.getDate() / 7)));
}

const joined = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
export const weeksText = (weeks: number[]) => joined([...weeks].sort().map((n) => ORDINAL[n]));

/** "Monday to Saturday, with the 2nd and 4th Saturday off", or "Mon, Tue, Thu" when the days are not in a row. */
export function workDaysText(w: Pick<WorkWeek, 'weekly_off_days' | 'some_weeks_off'>): string {
  const on = WEEK_DAYS.filter((d) => !w.weekly_off_days.includes(d));
  const first = WEEK_DAYS.indexOf(on[0]);
  const inARow = on.every((d, i) => d === WEEK_DAYS[first + i]);
  const days =
    on.length === 7 ? 'every day'
      : on.length === 1 ? dayName(on[0], true)
        : inARow && on.length > 2 ? `${dayName(on[0], true)} to ${dayName(on[on.length - 1], true)}`
          : on.map((d) => dayName(d)).join(', ');
  const some = on.filter((d) => w.some_weeks_off?.[d]?.length).map((d) => `the ${weeksText(w.some_weeks_off![d])} ${dayName(d, true)}`);
  return some.length ? `${days}, with ${joined(some)} off` : days;
}

export function useWorkWeek(): { week: WorkWeek[]; reload: () => Promise<void> } {
  const [week, setWeek] = useState<WorkWeek[]>(DEFAULT_WORK_WEEK);
  const reload = useCallback(async () => {
    try {
      setWeek(await workWeekService.getMine());
    } catch (e) {
      console.warn('[Atlas] Working days did not load, showing Monday to Friday.', e);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { week, reload };
}
