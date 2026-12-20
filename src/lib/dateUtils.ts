/**
 * Robust date and timezone utilities for local dashboard computations.
 * Ensures consistent local timezone comparison without UTC offset distortion.
 */

/**
 * Returns the local date formatted as YYYY-MM-DD for a given Date object.
 */
export function getLocalDateString(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Check if a task's due date is today.
 * Excludes completed/done tasks.
 */
export function isTaskDueToday(
  dueDate?: string | null,
  status?: string | null,
  todayStr: string = getLocalDateString()
): boolean {
  if (!dueDate || dueDate === 'No deadline') return false;
  if (status === 'completed' || status === 'done') return false;
  const cleanDate = dueDate.split('T')[0];
  return cleanDate === todayStr;
}

/**
 * Check if a task is overdue (strictly before today).
 * Excludes completed/done tasks.
 */
export function isTaskOverdue(
  dueDate?: string | null,
  status?: string | null,
  todayStr: string = getLocalDateString()
): boolean {
  if (!dueDate || dueDate === 'No deadline') return false;
  if (status === 'completed' || status === 'done') return false;
  const cleanDate = dueDate.split('T')[0];
  return cleanDate < todayStr;
}

/**
 * Check if a meeting is scheduled for today.
 * Excludes completed or cancelled meetings.
 */
export function isMeetingToday(
  meeting: { date?: string | null; startsAt?: string | null; status?: string | null },
  todayStr: string = getLocalDateString()
): boolean {
  if (meeting.status === 'completed') return false;

  if (meeting.date) {
    const cleanDate = meeting.date.split('T')[0];
    if (cleanDate === todayStr) return true;
  }

  if (meeting.startsAt) {
    try {
      const localDate = getLocalDateString(new Date(meeting.startsAt));
      if (localDate === todayStr) return true;
    } catch {}
  }

  return false;
}

/**
 * Check if a meeting falls within the upcoming next N days (strictly after today up to today + N days).
 * Excludes completed or past meetings.
 */
export function isMeetingUpcoming(
  meeting: { date?: string | null; startsAt?: string | null; status?: string | null },
  todayStr: string = getLocalDateString(),
  daysAhead: number = 7
): boolean {
  if (meeting.status === 'completed') return false;

  let mDateStr = meeting.date ? meeting.date.split('T')[0] : '';
  if (!mDateStr && meeting.startsAt) {
    try {
      mDateStr = getLocalDateString(new Date(meeting.startsAt));
    } catch {}
  }

  if (!mDateStr) return false;

  // Compute maximum upper bound date string relative to todayStr
  const baseDate = /^\d{4}-\d{2}-\d{2}$/.test(todayStr)
    ? new Date(`${todayStr}T00:00:00`)
    : new Date();
  const maxDate = new Date(baseDate);
  maxDate.setDate(baseDate.getDate() + daysAhead);
  const maxDateStr = getLocalDateString(maxDate);

  return mDateStr > todayStr && mDateStr <= maxDateStr;
}

/**
 * Sorts meetings chronologically by start date/time.
 */
export function sortMeetingsChronological<T extends { date?: string | null; time?: string | null; startsAt?: string | null }>(
  meetings: T[]
): T[] {
  return [...meetings].sort((a, b) => {
    if (a.startsAt && b.startsAt) {
      return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
    }
    const dateA = a.date || '';
    const dateB = b.date || '';
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    const timeA = a.time || '';
    const timeB = b.time || '';
    return timeA.localeCompare(timeB);
  });
}

/**
 * Formats an ISO date or timestamp (e.g. "2026-12-10T00:00:00.000Z" or "2026-12-10")
 * into a concise human-readable label ("10 Dec 2026"), preserving non-date fallbacks.
 */
export function formatShortDate(value?: string | null): string {
  if (!value) return '—';
  const trimmed = String(value).trim();
  if (!trimmed || trimmed === 'No deadline') return trimmed || '—';
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return trimmed;
  const [, y, mo, d] = m;
  const dt = new Date(Number(y), Number(mo) - 1, Number(d));
  if (Number.isNaN(dt.getTime())) return trimmed;
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
