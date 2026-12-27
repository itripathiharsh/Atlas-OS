import type { CourseAssigned, CoursePerson } from '../services/lmsService';
import { formatDay } from './dateUtils';

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

/** What to say after a course was given out. Only the parts that happened. */
export function assignedMessage(r: CourseAssigned): string {
  const parts = [
    r.given > 0 && `“${r.course_title}” was assigned to ${people(r.given)}. They have been told.`,
    r.date_changed > 0 && `The date was changed for ${people(r.date_changed)}.`,
    r.already_had > 0 && `${people(r.already_had)} already had it.`,
    r.already_finished > 0 && `${people(r.already_finished)} already finished it.`,
  ].filter(Boolean);
  return parts.join(' ');
}

/** Is a required course late? Dates are plain days, so text comparison is enough. */
export const isCourseLate = (dueDate: string | null | undefined, status: string | null | undefined, today: string) =>
  Boolean(dueDate && status !== 'completed' && dueDate < today);

/** The short note next to a person in the Assign list. Nothing for people without the course. */
export function courseState(p: Pick<CoursePerson, 'status' | 'progress' | 'dueDate' | 'required'>, today: string): { text: string; tone: string } | null {
  if (!p.status) return null;
  if (p.status === 'completed') return { text: 'Finished', tone: 'badge-success' };
  const how = p.progress > 0 ? `${Math.round(p.progress)}% done` : 'Not started';
  if (!p.required) return { text: how, tone: 'badge-outline' };
  if (isCourseLate(p.dueDate, p.status, today)) return { text: `${how}, was due ${formatDay(p.dueDate)}`, tone: 'badge-danger' };
  return { text: p.dueDate ? `${how}, due ${formatDay(p.dueDate)}` : `${how}, assigned`, tone: 'badge-indigo' };
}

export const matchesPerson = (p: Pick<CoursePerson, 'name' | 'title' | 'department'>, search: string, department: string) =>
  (!department || p.department === department) && `${p.name} ${p.title || ''}`.toLowerCase().includes(search.trim().toLowerCase());
