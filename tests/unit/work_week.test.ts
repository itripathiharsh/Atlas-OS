import { describe, expect, it } from 'vitest';
import { isDayOff, workDaysText } from '../../src/lib/workWeek';
import { computeWorkingDays } from '../../src/services/calendarLeaveService';

const week = [
  { effective_from: '1900-01-01', weekly_off_days: [0, 6] },
  { effective_from: '2026-12-14', weekly_off_days: [0] },
];

describe('Working days', () => {
  it('Saturday is a day off before the change and a working day after it', () => {
    expect(isDayOff('2026-12-12', week)).toBe(true);
    expect(isDayOff('2026-12-19', week)).toBe(false);
    expect(isDayOff('2026-12-20', week)).toBe(true);
    expect(isDayOff('2026-12-19')).toBe(true);
  });

  it('leave counts Saturday from the change on', () => {
    expect(computeWorkingDays('2026-12-07', '2026-12-13', week)).toBe(5);
    expect(computeWorkingDays('2026-12-14', '2026-12-20', week)).toBe(6);
  });

  it('says the days in plain words', () => {
    const text = (weekly_off_days: number[], some_weeks_off = {}) => workDaysText({ weekly_off_days, some_weeks_off });
    expect(text([0, 6])).toBe('Monday to Friday');
    expect(text([0])).toBe('Monday to Saturday');
    expect(text([])).toBe('every day');
    expect(text([0, 3, 6])).toBe('Mon, Tue, Thu, Fri');
    expect(text([0], { 6: [4, 2] })).toBe('Monday to Saturday, with the 2nd and 4th Saturday off');
  });

  it('a day can be off only in some weeks of the month', () => {
    const some = [{ effective_from: '1900-01-01', weekly_off_days: [0], some_weeks_off: { 6: [2, 4] } }];
    const saturdays = ['2027-01-02', '2027-01-09', '2027-01-16', '2027-01-23', '2027-01-30'];
    expect(saturdays.map((d) => isDayOff(d, some))).toEqual([false, true, false, true, false]);
    expect(computeWorkingDays('2027-01-04', '2027-01-17', some)).toBe(11);
  });
});
