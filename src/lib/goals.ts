import type { GoalLevel } from '../services/hrms2026Service';
import { fiscalQuarter } from './dateUtils';

export const GOAL_LEVEL_LABEL: Record<GoalLevel, string> = {
  individual: 'Personal',
  team: 'Team',
  department: 'Department',
  organisation: 'Company',
};

/** Which goals someone may set. The database checks the same rule (can_set_goal). */
export function allowedGoalLevels(role?: string | null): GoalLevel[] {
  if (['super_admin', 'admin', 'ceo', 'hr', 'manager'].includes(role || '')) return ['individual', 'team', 'department', 'organisation'];
  if (role === 'team_lead') return ['individual', 'team'];
  return ['individual'];
}

/** First and last day of a quarter such as "Q3 FY27" (October to December 2026). Null for anything else. */
export function quarterDates(cycle?: string | null): { start: Date; end: Date } | null {
  const m = /^Q([1-4]) FY(\d{2})$/.exec((cycle || '').trim());
  if (!m) return null;
  const month = 3 + (Number(m[1]) - 1) * 3; // Q1 starts in April of the year before the one it is named after
  const year = 1999 + Number(m[2]);
  return { start: new Date(year, month, 1), end: new Date(year, month + 3, 0) };
}

/** This quarter and the next one, for picking when a goal is for. */
export function goalQuarters(today: Date = new Date()): string[] {
  return [fiscalQuarter(today), fiscalQuarter(new Date(today.getFullYear(), today.getMonth() + 3, 1))];
}

export type GoalState = { text: string; badge: 'badge-success' | 'badge-yellow' | 'badge-danger' | 'badge-outline' };

/** How a goal is going: its progress set against how much of its quarter has passed. */
export function goalState(goal: { progress: number; cycle?: string | null }, today: Date = new Date()): GoalState {
  if (goal.progress >= 100) return { text: 'Done', badge: 'badge-success' };
  const q = quarterDates(goal.cycle);
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (q && day > q.end) return { text: 'Not finished in time', badge: 'badge-danger' };
  const passed = q ? Math.max(0, ((day.getTime() - q.start.getTime()) / (q.end.getTime() - q.start.getTime())) * 100) : 0;
  if (passed - goal.progress > 30) return { text: 'Behind', badge: 'badge-yellow' };
  return goal.progress === 0 ? { text: 'Not started', badge: 'badge-outline' } : { text: 'On track', badge: 'badge-success' };
}

/** "6 days left in Q3 FY27". Empty when the goal has no quarter or the quarter is not running. */
export function timeLeft(cycle: string, today: Date = new Date()): string {
  const q = quarterDates(cycle);
  if (!q) return cycle;
  const days = Math.round((q.end.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86_400_000);
  if (days < 0 || fiscalQuarter(today) !== cycle) return cycle;
  return days === 0 ? `Last day of ${cycle}` : `${days} day${days === 1 ? '' : 's'} left in ${cycle}`;
}

export const averageProgress = (goals: Array<{ progress: number }>): number | null =>
  goals.length ? Math.round(goals.reduce((sum, g) => sum + (g.progress || 0), 0) / goals.length) : null;

/** What skill levels 1 to 5 mean in words. */
export const SKILL_LEVELS = ['Just starting', 'Learning', 'Confident', 'Strong', 'Expert'];
export const skillLevel = (n: number): string => SKILL_LEVELS[n - 1] || `Level ${n}`;
