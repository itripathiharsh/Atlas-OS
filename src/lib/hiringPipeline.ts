/**
 * The steps of hiring, as Atlas shows them. People are moved along in Hirewise; Atlas follows (migration 086).
 *
 *   Applied -> Screening -> Interview -> Offer -> Hired -> (Employee Onboarding takes over)
 */
export type CandidateStage = 'applied' | 'screening' | 'technical' | 'offer' | 'hired' | 'rejected' | 'withdrawn';

export const OPEN_STAGES = ['applied', 'screening', 'technical', 'offer', 'hired'] as const;

export const STAGE_LABEL: Record<CandidateStage, string> = {
  applied: 'Applied',
  screening: 'Screening',
  technical: 'Interview',
  offer: 'Offer',
  hired: 'Hired',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

/** The same steps in the words of someone following a referral, or their own application. */
export const MY_STAGE_LABEL: Record<CandidateStage, string> = {
  applied: 'Sent to HR',
  screening: 'In review',
  technical: 'Shortlisted',
  offer: 'Offer made',
  hired: 'Hired',
  rejected: 'Not selected',
  withdrawn: 'Withdrawn',
};

export interface MyStep { label: string; state: 'done' | 'now' | 'next' | 'stopped' }

/** The road from "Sent to HR" to "Hired". If it ended early, it stops after the last step they reached. */
export function mySteps(stage: CandidateStage, closedFrom?: string | null): MyStep[] {
  const reached = Math.max(0, OPEN_STAGES.indexOf((isClosed(stage) ? closedFrom : stage) as (typeof OPEN_STAGES)[number]));
  if (isClosed(stage)) return [...OPEN_STAGES.slice(0, reached + 1).map((s) => ({ label: MY_STAGE_LABEL[s], state: 'done' as const })), { label: MY_STAGE_LABEL[stage], state: 'stopped' }];
  return OPEN_STAGES.map((s, i) => ({ label: MY_STAGE_LABEL[s], state: i < reached || stage === 'hired' ? 'done' : i === reached ? 'now' : 'next' }));
}

/** One sentence that says what is happening. */
export function myStatus(stage: CandidateStage, who: { own: boolean; name: string }): string {
  const { own, name } = who;
  switch (stage) {
    case 'applied': return own ? 'HR has your application. Nobody has reviewed it yet.' : `HR has ${name}’s details. Nobody has reviewed them yet.`;
    case 'screening': return own ? 'HR is reviewing your application.' : `HR is reviewing ${name}.`;
    case 'technical': return own ? 'You are shortlisted for interviews.' : `${name} is shortlisted for interviews.`;
    case 'offer': return own ? 'You have an offer. HR is waiting for your answer.' : `${name} has an offer and has not answered yet.`;
    case 'hired': return own ? 'You got the job.' : `${name} said yes to the offer.`;
    case 'rejected': return own ? 'You were not selected this time.' : `${name} was not selected this time.`;
    case 'withdrawn': return own ? 'Your application is closed.' : `${name} is no longer taking part.`;
  }
}

export const isClosed = (stage: CandidateStage) => stage === 'rejected' || stage === 'withdrawn';
/** Still waiting for an answer from us or from them. */
export const isRunning = (stage: CandidateStage) => !isClosed(stage) && stage !== 'hired';

export function stageCounts(list: Array<{ stage: CandidateStage }>): Record<(typeof OPEN_STAGES)[number], number> {
  const out = { applied: 0, screening: 0, technical: 0, offer: 0, hired: 0 };
  for (const { stage } of list) if (!isClosed(stage)) out[stage as keyof typeof out] += 1;
  return out;
}

/** Hired people who still need a joining form: not colleagues, not invited yet, and without an account. */
export function readyToJoin<T extends { stage: CandidateStage; email: string; applicant_id: string | null }>(candidates: T[], invites: Array<{ candidate_email: string }>, staff: Array<{ email: string }> = []): T[] {
  const known = new Set([...invites.map((i) => i.candidate_email), ...staff.map((s) => s.email)].map((e) => (e || '').toLowerCase()));
  return candidates.filter((c) => c.stage === 'hired' && !c.applicant_id && !known.has(c.email.toLowerCase()));
}
