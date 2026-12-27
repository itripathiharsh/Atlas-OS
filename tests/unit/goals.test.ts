import { describe, expect, it } from 'vitest';
import { averageProgress, goalQuarters, goalState, quarterDates, skillLevel, timeLeft } from '../../src/lib/goals';
import { fiscalQuarter } from '../../src/lib/dateUtils';
import { resultText } from '../../src/components/performance/OkrGoalCard';
import { reviewSummary } from '../../src/components/performance/ReviewsPanel';

const day = (s: string) => new Date(`${s}T12:00:00`);
const state = (progress: number, on: string, cycle = 'Q3 FY27') => goalState({ progress, cycle }, day(on)).text;

describe('goals', () => {
  it('knows when an Indian financial quarter starts and ends', () => {
    const q = (c: string) => { const d = quarterDates(c)!; return [d.start, d.end].map((x) => x.toLocaleDateString('en-CA')); };
    expect(q('Q1 FY27')).toEqual(['2026-04-01', '2026-06-30']);
    expect(q('Q3 FY27')).toEqual(['2026-10-01', '2026-12-31']);
    expect(q('Q4 FY27')).toEqual(['2027-01-01', '2027-03-31']);
    expect([quarterDates('H1 FY27'), quarterDates(''), quarterDates(null)]).toEqual([null, null, null]);
    for (const d of ['2026-04-01', '2026-12-31', '2027-01-01', '2028-02-29']) {
      const { start, end } = quarterDates(fiscalQuarter(day(d)))!;
      expect(start <= day(d) && day(d) <= new Date(end.getTime() + 86_400_000)).toBe(true);
    }
  });

  it('offers this quarter and the next, also from the last day of a long month', () => {
    expect(goalQuarters(day('2026-12-31'))).toEqual(['Q3 FY27', 'Q4 FY27']);
    expect(goalQuarters(day('2027-03-31'))).toEqual(['Q4 FY27', 'Q1 FY28']);
  });

  it('judges a goal against the time that has passed, not by its percentage alone', () => {
    expect(state(0, '2026-10-02')).toBe('Not started');
    expect(state(10, '2026-10-10')).toBe('On track');
    expect(state(10, '2026-12-20')).toBe('Behind');
    expect(state(0, '2026-12-20')).toBe('Behind');
    expect(state(90, '2026-12-31')).toBe('On track');
    expect(state(90, '2027-01-01')).toBe('Not finished in time');
    expect(state(100, '2027-01-01')).toBe('Done');
    expect(state(0, '2026-12-20', 'Q4 FY27')).toBe('Not started');
    expect(state(5, '2026-12-20', 'This year')).toBe('On track');
  });

  it('says how long is left', () => {
    expect(timeLeft('Q3 FY27', day('2026-12-25'))).toBe('6 days left in Q3 FY27');
    expect(timeLeft('Q3 FY27', day('2026-12-30'))).toBe('1 day left in Q3 FY27');
    expect(timeLeft('Q3 FY27', day('2026-12-31'))).toBe('Last day of Q3 FY27');
    expect(timeLeft('Q4 FY27', day('2026-12-25'))).toBe('Q4 FY27');
    expect(timeLeft('Q2 FY27', day('2026-12-25'))).toBe('Q2 FY27');
  });

  it('puts results, averages, levels and reviews into words', () => {
    const kr = { id: '1', goal_id: 'g', title: 't', start_value: 0, target_value: 40, current_value: 12, unit: 'returns', milestones: [{ label: 'a', done: true }, { label: 'b', done: false }], binary_completed: false, progress_pct: 0 };
    expect((['milestone', 'numeric', 'percentage', 'binary'] as const).map((measurement_type) => resultText({ ...kr, measurement_type }))).toEqual(['1 of 2 steps done', 'Now 12, target 40 returns', '12% done', 'Not done yet']);
    expect([averageProgress([]), averageProgress([{ progress: 0 }, { progress: 67 }])]).toEqual([null, 34]);
    expect([skillLevel(1), skillLevel(5), skillLevel(9)]).toEqual(['Just starting', 'Expert', 'Level 9']);
    const r = { id: 'r', employee_id: 'me', reviewer_id: 'boss', cycle: 'Q3 review', self_status: 'pending', manager_status: 'scheduled' };
    expect([[], [r], [{ ...r, self_status: 'submitted' }], [{ ...r, self_status: 'submitted', manager_status: 'completed' }]].map((x) => reviewSummary(x, 'me').value)).toEqual(['None planned', 'Write your part', 'With your manager', 'Finished']);
    // The one due soonest is the one to talk about.
    expect(reviewSummary([{ ...r, due_date: '2027-01-08' }, { ...r, cycle: 'Check-in', due_date: '2027-01-06' }], 'me').meta).toMatch(/^Check-in, due 6 Jan/);
  });
});
