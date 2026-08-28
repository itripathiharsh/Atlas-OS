import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { authService } from './authService';
import { accessControlService } from './accessControlService';
import { projectsService } from './projectsService';
import { tasksService } from './tasksService';
import { meetingsService } from './meetingsService';
import { knowledgeService } from './knowledgeService';
import { partnershipsService } from './partnershipsService';
import { usersService } from './usersService';
import { leaveService } from './calendarLeaveService';
import { ProfileRow } from '../types/database';

export interface AISource {
  title: string;
  type: string;
  path: string;
}

export interface AIResponse {
  answer: string;
  sources: AISource[];
}

interface AIContext {
  currentUser: ProfileRow | null;
  userName: string;
  userRole: string;
  projects: { name: string; status: string; progress: number; ownerName: string }[];
  tasks: { title: string; priority: string; status: string; projectName: string; dueDate: string }[];
  docs: { code: string; title: string; category: string; version: string }[];
  meetings: { title: string; time: string; duration: string; leadName: string; date: string; status: string }[];
  decisions: { code: string; title: string; impact: string }[];
  people: { name: string; role: string; department: string; location: string }[];
  partners: { name: string; stage: string; tier?: string }[];
  pendingLeaveCount: number;
}

/** Gather RLS-scoped operational context strictly from authorized services. */
async function gatherContext(currentUser: ProfileRow): Promise<AIContext> {
  const results = await Promise.allSettled([
    projectsService.getActiveProjects(),
    tasksService.getTasks(currentUser.id),
    knowledgeService.getDocs(),
    meetingsService.getMeetings(),
    meetingsService.getDecisions(),
    usersService.getPeopleDirectory(),
    partnershipsService.getPartners().catch(() => []),
    leaveService.getMyLeaveRequests().catch(() => [])
  ]);

  const projects = results[0].status === 'fulfilled' ? results[0].value : [];
  const tasks = results[1].status === 'fulfilled' ? results[1].value : [];
  const docs = results[2].status === 'fulfilled' ? results[2].value : [];
  const meetings = results[3].status === 'fulfilled' ? results[3].value : [];
  const decisions = results[4].status === 'fulfilled' ? results[4].value : [];
  const people = results[5].status === 'fulfilled' ? results[5].value : [];
  const partners = results[6].status === 'fulfilled' ? results[6].value : [];
  const myLeave = results[7].status === 'fulfilled' ? results[7].value : [];

  return {
    currentUser,
    userName: currentUser.name || 'Teammate',
    userRole: currentUser.role || 'employee',
    projects: (projects || []).slice(0, 10).map(p => ({
      name: p.name, status: p.status, progress: p.progress, ownerName: p.ownerName
    })),
    tasks: (tasks || []).slice(0, 15).map(t => ({
      title: t.title, priority: t.priority, status: t.status,
      projectName: t.projectName, dueDate: t.dueDate
    })),
    docs: (docs || []).slice(0, 8).map(d => ({
      code: d.code, title: d.title, category: d.category, version: d.version
    })),
    meetings: (meetings || []).slice(0, 6).map(m => ({
      title: m.title, time: m.time, duration: m.duration,
      leadName: m.leadName, date: m.date, status: m.status
    })),
    decisions: (decisions || []).slice(0, 6).map(d => ({
      code: d.code, title: d.title, impact: d.impact
    })),
    people: (people || []).slice(0, 10).map(p => ({
      name: p.name, role: p.role, department: p.department, location: p.location
    })),
    partners: (partners || []).slice(0, 6).map(p => ({
      name: p.name, stage: p.stage, tier: p.tier || undefined
    })),
    pendingLeaveCount: (myLeave || []).filter(l => l.status === 'pending').length
  };
}

/**
 * Deterministic, RLS-grounded local synthesis (§Pillar 2, 3, 4, 5, 8).
 * Guarantees zero speculation, clear distinction between facts and recommendations,
 * and handles the 3 distinct outcomes (Data Exists, Data Missing, Access Restricted).
 */
export function synthesizeLocally(prompt: string, ctx: AIContext): AIResponse {
  const q = prompt.toLowerCase().trim();
  const sources: AISource[] = [];
  const user = ctx.currentUser;

  // --------------------------------------------------------------------------
  // OUTCOME C: PERMISSION BOUNDARIES & RESTRICTED ACCESS CHECKS (§Pillar 3 & 7)
  // --------------------------------------------------------------------------

  // Restricted Domain 1: HR Operations (Onboarding, Offboarding, Payroll, Compensation)
  if (/\b(hr|onboarding|offboarding|salary|salaries|compensation|payroll|severance|disciplinary)\b/i.test(q)) {
    if (!accessControlService.isHR(user)) {
      return {
        answer: "I don't have access to that information.",
        sources: []
      };
    }
  }

  // Restricted Domain 2: CEO Command Center / Executive Telemetry
  if (/\b(ceo command center|executive risk telemetry|board meeting minutes|audit logs|audit stream)\b/i.test(q)) {
    if (!accessControlService.isCEO(user)) {
      return {
        answer: "I don't have access to that information.",
        sources: []
      };
    }
  }

  // --------------------------------------------------------------------------
  // OUTCOME B: SPECULATIVE / FINANCIAL / UNRECORDED COMPANY DATA (§Pillar 4)
  // --------------------------------------------------------------------------
  if (/\b(revenue|profit|financials|valuation|arr|mrr|bank account|funding round)\b/i.test(q)) {
    return {
      answer: "I don't have sufficient data in Atlas to answer that.",
      sources: []
    };
  }

  // --------------------------------------------------------------------------
  // OUTCOME A: GROUNDED DOMAIN QUERIES (WITH FACTS, RECOMMENDATIONS, SOURCES)
  // --------------------------------------------------------------------------

  // 1. Task-related queries
  if (/\btasks?\b|\bqueue\b|\bwork\b|\bpriorit(y|ies)\b|\bassign/i.test(q)) {
    if (ctx.tasks.length === 0) {
      sources.push({ title: 'My Work', type: 'task', path: '/my-work' });
      return {
        answer: "**FACT:** You currently have **0 active tasks** assigned to you in your personal workspace.",
        sources
      };
    }
    ctx.tasks.slice(0, 3).forEach(t =>
      sources.push({ title: `Task: ${t.title}`, type: 'task', path: `/my-work` })
    );
    const lines = ctx.tasks.slice(0, 5).map(t =>
      `• **${t.title}** [${t.priority}] — ${t.status.replace('_', ' ')}, due ${t.dueDate} (${t.projectName})`
    );

    const overdueCount = ctx.tasks.filter(t => {
      try { return new Date(t.dueDate) < new Date() && t.status !== 'completed'; }
      catch { return false; }
    }).length;

    let recommendation = '';
    if (overdueCount > 0) {
      recommendation = `\n\n**RECOMMENDATION:** Prioritize clearing the ${overdueCount} overdue item${overdueCount > 1 ? 's' : ''} before taking on new sprint deliverables.`;
    }

    return {
      answer: `**FACT:** You have **${ctx.tasks.length} tasks** in your accessible queue:\n\n${lines.join('\n')}${recommendation}`,
      sources
    };
  }

  // 2. Project-related queries
  if (/\bprojects?\b|\binitiatives?\b|\broadmaps?\b|\bmilestones?\b/i.test(q)) {
    if (ctx.projects.length === 0) {
      sources.push({ title: 'Projects Directory', type: 'project', path: '/projects' });
      return {
        answer: "**FACT:** There are currently **no active projects** in your accessible workspace.",
        sources
      };
    }
    ctx.projects.slice(0, 3).forEach(p =>
      sources.push({ title: `Project: ${p.name}`, type: 'project', path: '/projects' })
    );
    const lines = ctx.projects.map(p =>
      `• **${p.name}** — ${p.progress}% complete, status: ${p.status.replace('_', ' ')}, lead: ${p.ownerName}`
    );
    return {
      answer: `**FACT:** You have access to **${ctx.projects.length} active strategic project${ctx.projects.length !== 1 ? 's' : ''}**:\n\n${lines.join('\n')}`,
      sources
    };
  }

  // 3. Knowledge / SOP queries
  if (/\bsops?\b|\bdocs?\b|\bspecs?\b|\bknowledge\b|\bpolic(y|ies)\b|\barchitecture\b/i.test(q)) {
    if (ctx.docs.length === 0) {
      sources.push({ title: 'Knowledge Hub', type: 'doc', path: '/knowledge' });
      return {
        answer: "**FACT:** The Knowledge Hub currently has **no published documents** available to your account.",
        sources
      };
    }
    ctx.docs.slice(0, 3).forEach(d =>
      sources.push({ title: `${d.code}: ${d.title}`, type: 'doc', path: `/document/${d.code}` })
    );
    const lines = ctx.docs.map(d => `• **${d.code}: ${d.title}** (${d.category}, ${d.version})`);
    return {
      answer: `**FACT:** The Knowledge Hub contains **${ctx.docs.length} published document${ctx.docs.length !== 1 ? 's' : ''}**:\n\n${lines.join('\n')}`,
      sources
    };
  }

  // 4. Meeting queries
  if (/\bmeetings?\b|\bsessions?\b|\bcalendar\b|\bschedule\b|\bsyncs?\b/i.test(q)) {
    if (ctx.meetings.length === 0) {
      sources.push({ title: 'Meetings Calendar', type: 'meeting', path: '/meetings' });
      return {
        answer: "**FACT:** You have **no scheduled meetings** on your accessible calendar.",
        sources
      };
    }
    ctx.meetings.slice(0, 2).forEach(m =>
      sources.push({ title: `Meeting: ${m.title}`, type: 'meeting', path: '/meetings' })
    );
    const lines = ctx.meetings.slice(0, 5).map(m =>
      `• **${m.title}** — ${m.date} at ${m.time} (${m.duration}), hosted by ${m.leadName} [${m.status}]`
    );
    return {
      answer: `**FACT:** You have **${ctx.meetings.length} scheduled session${ctx.meetings.length !== 1 ? 's' : ''}**:\n\n${lines.join('\n')}`,
      sources
    };
  }

  // 5. Team / People queries
  if (/\bteams?\b|\bpeople\b|\bwho\b|\bteammates?\b|\bcolleagues?\b|\bmembers?\b/i.test(q)) {
    if (ctx.people.length === 0) {
      sources.push({ title: 'People Directory', type: 'people', path: '/people' });
      return {
        answer: "**FACT:** No team members found in the accessible directory.",
        sources
      };
    }
    ctx.people.slice(0, 3).forEach(p =>
      sources.push({ title: `${p.name}`, type: 'person', path: `/people` })
    );
    const lines = ctx.people.slice(0, 6).map(p =>
      `• **${p.name}** — ${p.role}, ${p.department} (${p.location})`
    );
    return {
      answer: `**FACT:** Your accessible team directory includes **${ctx.people.length} active member${ctx.people.length !== 1 ? 's' : ''}**:\n\n${lines.join('\n')}`,
      sources
    };
  }

  // 6. Decision queries
  if (/\bdecisions?\b|\bdecs?\b/i.test(q)) {
    if (ctx.decisions.length === 0) {
      sources.push({ title: 'Decisions Log', type: 'decision', path: '/meetings' });
      return {
        answer: "**FACT:** There are **no formalized architecture decisions** logged in your accessible workspace.",
        sources
      };
    }
    ctx.decisions.forEach(d =>
      sources.push({ title: `${d.code}: ${d.title}`, type: 'decision', path: '/meetings' })
    );
    const lines = ctx.decisions.map(d => `• **${d.code}: ${d.title}**\n  Impact: ${d.impact}`);
    return {
      answer: `**FACT:** Recorded architecture decisions:\n\n${lines.join('\n')}`,
      sources
    };
  }

  // Fallback for unrecognized questions: check if asking about specific unknown item
  if (q.length > 5 && !/summary|overview|status|help|hi|hello/i.test(q)) {
    return {
      answer: "I don't have sufficient data in Atlas to answer that.",
      sources: []
    };
  }

  // General Grounded Snapshot
  sources.push({ title: 'My Work', type: 'task', path: '/my-work' });
  return {
    answer: [
      `**FACT:** Here is your current authorized operational snapshot, ${ctx.userName.split(' ')[0]}:`,
      ``,
      `• **Active Projects:** ${ctx.projects.length}`,
      `• **Assigned Tasks:** ${ctx.tasks.length}`,
      `• **Knowledge Docs:** ${ctx.docs.length}`,
      `• **Meetings:** ${ctx.meetings.length}`,
      `• **Team Members:** ${ctx.people.length}`,
      `• **Partnerships:** ${ctx.partners.length}`,
      `• **Pending Leave Requests:** ${ctx.pendingLeaveCount}`,
      ``,
      `**RECOMMENDATION:** Ask about specific project roadmaps, task deliverables, or architecture decisions for detailed telemetry.`
    ].join('\n'),
    sources
  };
}

export const aiService = {
  /**
   * Authoritative entry point for querying Atlas AI
   */
  async queryAtlasAI(userPrompt: string): Promise<AIResponse> {
    if (!userPrompt || !userPrompt.trim()) {
      throw new Error('Prompt cannot be empty');
    }

    // 1. Mandatory Pre-Authentication Verification (§Pillar 1)
    const currentUser = await authService.getCurrentProfile();
    if (!currentUser || currentUser.account_status !== 'active') {
      throw new Error('Authentication required: You must be logged into an active Atlas account.');
    }

    // 2. Try Supabase Edge Function (External Groq AI) if deployed and configured
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase.functions.invoke('nexus-ai', {
          body: { prompt: userPrompt.trim() }
        });
        if (!error && data?.answer && typeof data.answer === 'string' && data.answer.length > 10) {
          return {
            answer: data.answer,
            sources: Array.isArray(data.sources)
              ? data.sources.filter((s: any) => s?.title && s?.path)
              : []
          };
        }
        if (error) console.warn('[AI] Edge Function returned error:', error.message);
      } catch (err: any) {
        console.warn('[AI] Edge Function unreachable:', err?.message);
      }
    }

    // 3. Local Deterministic Synthesis from live RLS-scoped Supabase data (§Pillar 2 & 9)
    try {
      const context = await gatherContext(currentUser);
      return synthesizeLocally(userPrompt, context);
    } catch (err: any) {
      throw new Error(err?.message || 'Unable to generate response from authorized records.');
    }
  },

  /** Expose formatted context for inspection & audit */
  async getContextSummary(): Promise<string> {
    const currentUser = await authService.getCurrentProfile();
    if (!currentUser) return 'Unauthenticated';
    const ctx = await gatherContext(currentUser);
    return [
      `USER: ${ctx.userName} (${ctx.userRole})`,
      `PROJECTS: ${ctx.projects.length}`,
      `TASKS: ${ctx.tasks.length}`,
      `DOCS: ${ctx.docs.length}`,
      `MEETINGS: ${ctx.meetings.length}`,
      `DECISIONS: ${ctx.decisions.length}`
    ].join('\n');
  }
};
