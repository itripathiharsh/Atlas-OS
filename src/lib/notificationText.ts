import { formatDay, getLocalDateString } from './dateUtils';

/** Saved notification text carries a leading emoji and dates like 2026-12-22. People read "22 Dec". */
export function plainText(text?: string | null): string {
  return (text || '')
    .replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '')
    .replace(/^Overdue Task: /, 'Overdue: ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, (d) => formatDay(d))
    .replace(/ → /g, ' to ');
}

export type DayGroup = 'Today' | 'Yesterday' | 'Earlier';

export function dayGroup(createdAt: string, now: Date = new Date()): DayGroup {
  const day = getLocalDateString(new Date(createdAt));
  if (day >= getLocalDateString(now)) return 'Today';
  return day === getLocalDateString(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)) ? 'Yesterday' : 'Earlier';
}

/** A clock time for today and yesterday, the date for anything older. */
export function whenText(createdAt: string, now: Date = new Date()): string {
  const d = new Date(createdAt);
  const mins = Math.floor((now.getTime() - d.getTime()) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  return dayGroup(createdAt, now) === 'Earlier' ? formatDay(getLocalDateString(d)) : d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}
