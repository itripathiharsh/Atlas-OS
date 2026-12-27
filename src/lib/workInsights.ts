/** The sums behind the Insights page. No React and no requests, so each one can be tested. */
import type { Project, Task } from '../data/atlasData';
import type { ProjectHealthResult } from './projectHealth';
import { daysUntil, formatDay, getLocalDateString, isTaskOverdue } from './dateUtils';
import { isTaskBlocked } from './taskLabels';
import { CHART_COLORS, type Series, type Slice } from '../components/charts/chartMath';

export interface WorkSeries {
  today: string;
  added: Array<{ week: string; tasks: number }>;
  finished: Array<{ week: string; tasks: number; with_date: number; on_time: number }>;
  attendance: Array<{ week: string; mode: string; days: number; late: number; hour_days: number; hours: number }>;
}
export const NO_SERIES: WorkSeries = { today: '', added: [], finished: [], attendance: [] };

export interface AwayRequest { id: string; user_id: string; name: string; start: string; end: string; status: 'approved' | 'pending'; days: number }

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const total = (v: number[]) => v.reduce((a, b) => a + b, 0);

export const shiftDay = (day: string, by: number): string => {
  const [y, m, d] = day.split('-').map(Number);
  return getLocalDateString(new Date(y, m - 1, d + by));
};
/** The Monday of that day's week. */
export const weekOf = (day: string): string => {
  const [y, m, d] = day.split('-').map(Number);
  return shiftDay(day, -((new Date(y, m - 1, d).getDay() + 6) % 7));
};

/** The last `count` Mondays, without the empty weeks before the first one that has anything in it. */
export function weeksToShow(today: string, count: number, withData: string[]): string[] {
  const all = Array.from({ length: count }, (_, i) => shiftDay(weekOf(today), -7 * (count - 1 - i)));
  const first = all.findIndex((w) => withData.includes(w));
  return first < 0 ? all.slice(-1) : all.slice(first);
}

const perWeek = <T extends { week: string }>(rows: T[], weeks: string[], value: (r: T) => number): number[] => {
  const out = weeks.map(() => 0);
  for (const r of rows) { const i = weeks.indexOf(r.week); if (i >= 0) out[i] += Number(value(r) || 0); }
  return out;
};

export interface Trends {
  workWeeks: string[]; added: number[]; finished: number[]; onTime: number[]; withDate: number[];
  finishedTotal: number; finishedBefore: number | null; onTimeShare: number | null;
  dayWeeks: string[]; onTimeDays: number[]; lateDays: number[]; hours: number[]; modes: Series[];
}

const MODE: Array<[string, string]> = [['office', 'Office'], ['remote', 'Home'], ['field', 'Field'], ['focus', 'Focus']];

export function trends(s: WorkSeries, today: string, count: number): Trends {
  const workWeeks = weeksToShow(today, count, [...s.added, ...s.finished].map((r) => r.week));
  const dayWeeks = weeksToShow(today, count, s.attendance.map((r) => r.week));
  const finished = perWeek(s.finished, workWeeks, (r) => r.tasks);
  const onTime = perWeek(s.finished, workWeeks, (r) => r.on_time);
  const withDate = perWeek(s.finished, workWeeks, (r) => r.with_date);
  const start = shiftDay(weekOf(today), -7 * (count - 1));
  const older = [...s.added, ...s.finished].some((r) => r.week < start);
  const days = perWeek(s.attendance, dayWeeks, (r) => r.days);
  const lateDays = perWeek(s.attendance, dayWeeks, (r) => r.late);
  const hourDays = perWeek(s.attendance, dayWeeks, (r) => r.hour_days);
  const hours = perWeek(s.attendance, dayWeeks, (r) => r.hours);
  return {
    workWeeks, finished, onTime, withDate, added: perWeek(s.added, workWeeks, (r) => r.tasks),
    finishedTotal: total(finished),
    // Nothing to compare with when Atlas was not in use yet.
    finishedBefore: older ? total(s.finished.filter((r) => r.week < start && r.week >= shiftDay(start, -7 * count)).map((r) => r.tasks)) : null,
    onTimeShare: total(withDate) ? Math.round((total(onTime) / total(withDate)) * 100) : null,
    dayWeeks, lateDays, onTimeDays: days.map((d, i) => d - lateDays[i]),
    hours: hours.map((h, i) => (hourDays[i] ? Math.round((h / hourDays[i]) * 10) / 10 : 0)),
    modes: MODE.map(([key, name], i) => ({ key, name, color: CHART_COLORS[i], values: perWeek(s.attendance.filter((r) => r.mode === key), dayWeeks, (r) => r.days) })).filter((x) => total(x.values) > 0),
  };
}

/* ---------- Open work ---------- */

export const LATE = 'var(--status-danger)';
export const SOON = CHART_COLORS[3];
export const LATER = CHART_COLORS[1];
const hasDate = (t: Pick<Task, 'dueDate'>) => /^\d{4}-/.test(t.dueDate || '');

/** Late, due within a week (today counts), or later. */
export const dueGroup = (t: Pick<Task, 'dueDate' | 'status'>, today: string): 'late' | 'soon' | 'later' =>
  (isTaskOverdue(t.dueDate, t.status, today) ? 'late' : hasDate(t) && daysUntil(t.dueDate, today) <= 7 ? 'soon' : 'later');

/** Open tasks by when they are due. Slices are in time order, not by size. */
export function openByDue(open: Array<Pick<Task, 'dueDate' | 'status'>>, today: string): Slice[] {
  type T = (typeof open)[number];
  const n = (f: (t: T) => boolean) => open.filter(f).length;
  const left = (t: T) => daysUntil(t.dueDate, today);
  const ahead = (t: T) => hasDate(t) && dueGroup(t, today) !== 'late';
  return [
    { key: 'late', name: 'Late', color: LATE, value: n((t) => dueGroup(t, today) === 'late') },
    { key: 'today', name: 'Today', color: CHART_COLORS[0], value: n((t) => ahead(t) && left(t) === 0) },
    { key: 'week', name: 'Next 7 days', color: SOON, value: n((t) => ahead(t) && left(t) > 0 && left(t) <= 7) },
    { key: 'later', name: 'Later', color: LATER, value: n((t) => ahead(t) && left(t) > 7) },
    { key: 'none', name: 'No date', color: 'var(--chart-other)', value: n((t) => !hasDate(t)) },
  ];
}

const STAGES: Array<[Task['status'], string, string]> = [['backlog', 'Backlog', 'var(--chart-other)'], ['todo', 'To do', CHART_COLORS[4]], ['in_progress', 'In progress', CHART_COLORS[0]], ['review', 'In review', CHART_COLORS[1]], ['blocked', 'Blocked', LATE]];
export const openByStage = (open: Task[]): Slice[] => STAGES.map(([key, name, color]) => ({ key, name, color, value: open.filter((t) => t.status === key).length }));

export interface Load { id: string; name: string; avatar?: string; late: number; soon: number; later: number; open: number }

/** Open work per person: the most late first, then the most work. Tasks without an owner get their own row, last. */
export function workload(open: Task[], today: string): Load[] {
  const rows = new Map<string, Load>();
  for (const t of open) {
    const r = rows.get(t.assigneeId) ?? { id: t.assigneeId, name: t.assigneeId ? t.assigneeName : 'No owner yet', avatar: t.assigneeAvatar || undefined, late: 0, soon: 0, later: 0, open: 0 };
    r[dueGroup(t, today)] += 1;
    r.open += 1;
    rows.set(t.assigneeId, r);
  }
  return [...rows.values()].sort((a, b) => Number(!a.id) - Number(!b.id) || b.late - a.late || b.open - a.open || a.name.localeCompare(b.name));
}

/** How much of a project's time has gone, from the day it was added to its deadline. Null without both dates. */
export function timeUsed(p: Pick<Project, 'deadline' | 'createdAt'>, today: string): number | null {
  if (!p.createdAt || !/^\d{4}-/.test(p.deadline || '')) return null;
  const start = p.createdAt.length > 10 ? getLocalDateString(new Date(p.createdAt)) : p.createdAt;
  const all = daysUntil(p.deadline, start);
  if (all <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((daysUntil(today, start) / all) * 100)));
}

/* ---------- What needs attention ---------- */

export interface Attention { key: string; tone: 'danger' | 'warn' | 'info'; kind: 'project' | 'person' | 'blocked' | 'leave' | 'owner'; title: string; detail: string; path: string }

/** Up to five things worth acting on, the most serious first. Every one comes from a rule, none from a guess. */
export function needsAttention({ projects, open, away, today, waiting, me, canDecideLeave = true }: {
  projects: Array<{ project: Project; health: ProjectHealthResult }>; open: Task[]; away: AwayRequest[]; today: string; waiting?: ReadonlySet<string>; me?: string; canDecideLeave?: boolean;
}): Attention[] {
  const out: Array<Attention & { rank: number }> = [];
  for (const { project: p, health: h } of projects) {
    if (h.status === 'healthy') continue;
    const risk = h.status === 'at_risk';
    out.push({ rank: risk ? 0 : 5, key: `p-${p.id}`, tone: risk ? 'danger' : 'warn', kind: 'project', title: risk ? `${p.name} is at risk` : `${p.name} needs attention`, detail: h.reasons[0] || '', path: `/project/${p.id}` });
  }
  for (const w of workload(open, today)) {
    if (!w.id) out.push({ rank: 6, key: 'no-owner', tone: 'info', kind: 'owner', title: `${plural(w.open, 'open task has', 'open tasks have')} no owner`, detail: 'Open the project and choose who will do it.', path: `/project/${open.find((t) => !t.assigneeId)!.projectId}/tasks` });
    else if (w.late >= 2) out.push({ rank: 2, key: `w-${w.id}`, tone: 'warn', kind: 'person', title: `${w.name} has ${w.late} late tasks`, detail: `${plural(w.open, 'open task')} in all.`, path: `/person/${w.id}` });
  }
  // Someone is off while their work is due, and there is still time to move it.
  for (const a of away) {
    if (a.start <= today || daysUntil(a.start, today) > 21) continue;
    const due = open.filter((t) => t.assigneeId === a.user_id && hasDate(t) && t.dueDate >= a.start && t.dueDate <= a.end).length;
    if (due) out.push({ rank: 1, key: `a-${a.id}`, tone: 'warn', kind: 'leave', title: `${a.name} is ${a.status === 'pending' ? 'asking for leave' : 'away'} while ${plural(due, 'task is', 'tasks are')} due`, detail: a.start === a.end ? formatDay(a.start) : `${formatDay(a.start)} to ${formatDay(a.end)}`, path: `/person/${a.user_id}` });
  }
  const stuck = open.filter((t) => isTaskBlocked(t, waiting));
  if (stuck.length) out.push({ rank: 3, key: 'blocked', tone: 'warn', kind: 'blocked', title: stuck.length === 1 ? `“${stuck[0].title}” is blocked` : `${stuck.length} tasks are blocked`, detail: stuck.length === 1 ? `${stuck[0].assigneeName}, ${stuck[0].projectName}` : stuck.slice(0, 2).map((t) => t.title).join(', '), path: `/task/${stuck[0].id}` });
  const asked = away.filter((a) => a.status === 'pending' && a.user_id !== me && a.end >= today).sort((a, b) => a.start.localeCompare(b.start));
  if (asked.length && canDecideLeave) out.push({ rank: 4, key: 'leave', tone: 'info', kind: 'leave', title: `${plural(asked.length, 'leave request is', 'leave requests are')} waiting for an answer`, detail: `The first one starts ${formatDay(asked[0].start)}.`, path: '/approvals' });
  return out.sort((a, b) => a.rank - b.rank).slice(0, 5).map(({ rank: _rank, ...a }) => a);
}

/** One sentence for the top of the page. */
export function headline(t: Pick<Trends, 'finishedTotal'>, late: number, open: number, period: string): string {
  const done = t.finishedTotal ? `${plural(t.finishedTotal, 'task')} finished in the last ${period}` : `Nothing finished in the last ${period}`;
  if (!open) return `${done}, and nothing is open right now.`;
  return `${done}. ${open} still open, ${late ? `${late} of them late` : 'none of them late'}.`;
}

/** Where a leave falls in a row of `days` days from today, in percent. Null when it is outside. */
export function awaySpan(a: Pick<AwayRequest, 'start' | 'end'>, today: string, days: number): { left: number; width: number } | null {
  const from = Math.max(0, daysUntil(a.start, today));
  const to = Math.min(days, daysUntil(a.end, today) + 1);
  return to <= 0 || from >= days || to <= from ? null : { left: (from / days) * 100, width: ((to - from) / days) * 100 };
}
