/** The small rules of the CEO's Command Centre. No React and no requests, so they can be tested. */
import type { CEOAuditItem, CEOCommandCenterData } from '../services/ceoService';
import { activityText } from './activityText';
import { describeRequest } from './approvalText';
import type { WorkflowInstance } from '../services/workflowService';
import { dayFromNow, daysUntil, formatDay, getLocalDateString } from './dateUtils';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export interface NeedsYou {
  key: string;
  kind: 'decision' | 'approvals' | 'stuck' | 'notes' | 'partner';
  title: string;
  detail: string;
  path?: string;
  decisionId?: string;
}

/** Answers the CEO owes first, then what is stuck. */
export function needsYou(data: Pick<CEOCommandCenterData, 'decisions' | 'blockers' | 'meetings' | 'partnerships'>, approvals: Array<Pick<WorkflowInstance, 'id' | 'entity_type' | 'payload'>>, today: string = getLocalDateString()): NeedsYou[] {
  const age = (days: number) => (days === 0 ? 'since today' : days === 1 ? 'since yesterday' : `for ${days} days`);
  return [
    ...[...data.decisions].sort((a, b) => b.ageDays - a.ageDays).map((d): NeedsYou => ({ key: `d-${d.id}`, kind: 'decision', title: d.title, detail: `Decision from ${d.authorName}, waiting ${age(d.ageDays)}`, decisionId: d.id })),
    // A few requests are named one by one. A pile of them is one line.
    ...(approvals.length > 3
      ? [{ key: 'approvals', kind: 'approvals', title: `${approvals.length} requests wait for your answer`, detail: 'Leave, expenses and corrections', path: '/approvals' } as NeedsYou]
      : approvals.map((a): NeedsYou => ({ key: `a-${a.id}`, kind: 'approvals', title: describeRequest(a).title, detail: 'A request that needs your answer', path: '/approvals' }))),
    ...data.blockers.map((b): NeedsYou => ({ key: `b-${b.id}`, kind: 'stuck', title: `“${b.blockedTaskTitle}” is stuck`, detail: `${b.assigneeName} waits for “${b.blockingTaskTitle}”`, path: `/task/${b.blockedTaskId}` })),
    ...data.partnerships.filter((p) => p.nextAction && p.nextActionDate && daysUntil(p.nextActionDate, today) < 0).map((p): NeedsYou => ({ key: `p-${p.id}`, kind: 'partner', title: `${p.partnerName}: next step is late`, detail: `${p.nextAction}, was due ${formatDay(p.nextActionDate)}`, path: `/partner/${p.id}` })),
    ...data.meetings.filter((m) => m.isOver && !m.hasMom).map((m): NeedsYou => ({ key: `m-${m.id}`, kind: 'notes', title: `No notes from “${m.title}”`, detail: `Held ${formatDay(m.day || m.startDate)}${m.leadName ? `, led by ${m.leadName}` : ''}`, path: `/meeting/${m.id}` })),
  ];
}

/** One line under the title. */
export function situation(s: CEOCommandCenterData['snapshot']): string {
  if (!s.activeProjectsTotal) return s.tasksOverdue ? `No projects are running. ${plural(s.tasksOverdue, 'task is', 'tasks are')} late.` : 'No projects are running yet.';
  const of = (n: number, one: string, many: string) => (n === s.activeProjectsTotal && n > 1 ? `All ${n} projects ${many}` : `${n} of ${plural(s.activeProjectsTotal, 'project')} ${n === 1 ? one : many}`);
  const projects = s.projectsAtRisk ? of(s.projectsAtRisk, 'is at risk', 'are at risk')
    : s.projectsNeedsAttention ? of(s.projectsNeedsAttention, 'needs attention', 'need attention')
    : s.activeProjectsTotal === 1 ? 'The one project is on track' : `All ${s.activeProjectsTotal} projects are on track`;
  return `${projects}, and ${s.tasksOverdue ? `${plural(s.tasksOverdue, 'task is', 'tasks are')} late` : 'no task is late'}.`;
}

export interface Coming { key: string; kind: 'meeting' | 'deadline' | 'milestone'; day: string; title: string; detail: string; late: boolean; path: string }

/** Meetings, milestones and project deadlines in the next 30 days, by date. Milestones and deadlines that slipped stay on top until they are done. */
export function comingUp(data: Pick<CEOCommandCenterData, 'meetings' | 'milestones' | 'projects'>, today: string = getLocalDateString()): Coming[] {
  const last = dayFromNow(30);
  const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return [
    ...data.meetings.filter((m) => !m.isOver).map((m): Coming => ({ key: `m-${m.id}`, kind: 'meeting', day: m.day || getLocalDateString(new Date(m.startDate)), title: m.title, detail: `Meeting at ${time(m.startDate)}`, late: false, path: `/meeting/${m.id}` })),
    ...data.milestones.map((m): Coming => ({ key: `s-${m.id}`, kind: 'milestone', day: m.dueDate.slice(0, 10), title: m.title, detail: m.projectName, late: m.isOverdue, path: m.projectId ? `/project/${m.projectId}` : '/calendar' })),
    ...data.projects.filter((p) => p.targetDate).map((p): Coming => ({ key: `p-${p.id}`, kind: 'deadline', day: p.targetDate!.slice(0, 10), title: p.name, detail: 'Project deadline', late: daysUntil(p.targetDate!, today) < 0, path: `/project/${p.id}` })),
  ].filter((c) => c.day <= last).sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title));
}

export const inDays = (day: string, today: string = getLocalDateString()): string => {
  const n = daysUntil(day, today);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 0 ? `In ${n} days` : n === -1 ? '1 day late' : `${-n} days late`;
};

export interface Change { id: string; who: string; text: string; at: string; times: number }

/** One change in words. Doing something for yourself reads differently, and "the project" gets its name. */
function changeLine(a: CEOAuditItem): string {
  const { title, person } = a.details || {};
  const project = a.projectName || 'a project';
  const self = person && person === a.actorName;
  if (a.action === 'TASK_OWNER' && self && title) return `took the task "${title}"`;
  if (a.action === 'MEMBER_ADDED' && self) return `joined ${project}`;
  if (a.action === 'TASK_ADDED' && self) return activityText(a.action, a.entityType, { title });
  const text = activityText(a.action, a.entityType, a.details);
  return a.action.startsWith('MEMBER_') ? text.replace('the project', project) : text;
}

/** What people did, newest first. The same thing done several times in a row is one line. */
export function changes(logs: CEOAuditItem[], period: 'today' | '7d' | '30d', now: Date = new Date()): Change[] {
  const out: Change[] = [];
  for (const a of logs) {
    const at = new Date(a.createdAt);
    if (period === 'today' ? getLocalDateString(at) !== getLocalDateString(now) : now.getTime() - at.getTime() > (period === '7d' ? 7 : 30) * 86_400_000) continue;
    const text = changeLine(a);
    const last = out[out.length - 1];
    if (last && last.who === a.actorName && last.text === text) last.times += 1;
    else out.push({ id: a.id, who: a.actorName, text, at: a.createdAt, times: 1 });
  }
  return out;
}

const STAGES = ['Prospect', 'Talking', 'Proposal', 'Negotiation', 'Active'];
export const partnersByStage = (list: CEOCommandCenterData['partnerships']) => STAGES.map((stage) => ({ stage, count: list.filter((p) => p.stage === stage).length }));
