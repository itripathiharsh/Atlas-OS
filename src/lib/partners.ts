/** The words and small rules of the partner pipeline. No React and no requests, so they can be tested. */
import type { Partner, PartnerRequirement } from '../data/atlasData';
import { daysUntil, getLocalDateString } from './dateUtils';

export type PartnerStage = Partner['stage'];
export const PARTNER_STAGES: Array<{ id: PartnerStage; means: string }> = [
  { id: 'Prospect', means: 'Found, not spoken to yet' },
  { id: 'Talking', means: 'First calls and meetings' },
  { id: 'Proposal', means: 'An offer is on the table' },
  { id: 'Negotiation', means: 'Settling price and terms' },
  { id: 'Active', means: 'Signed and working together' },
  { id: 'Ended', means: 'Over, or one side said no' },
];

export const REQUIREMENT_KIND = { requirement: 'Requirement', change: 'Technical change' } as const;
export const REQUIREMENT_STATUS = { open: 'Asked', agreed: 'Agreed', done: 'Done', dropped: 'Not doing' } as const;

/** Still to be done: asked for or agreed. */
export const isOpenRequirement = (r: Pick<PartnerRequirement, 'status'>) => r.status === 'open' || r.status === 'agreed';

/** Late first, then by date, then the ones without a date. Newest first when nothing else decides. */
export function openRequirements(p: Pick<Partner, 'requirements'>): PartnerRequirement[] {
  return p.requirements.filter(isOpenRequirement).sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || b.createdAt.localeCompare(a.createdAt));
}

export const isPast = (day: string | null | undefined, today: string = getLocalDateString()) => Boolean(day) && daysUntil(day!, today) < 0;
/** A next step is late only while there is still something to do with the partner. */
export const nextStepLate = (p: Pick<Partner, 'stage' | 'nextAction' | 'nextActionDate'>, today?: string) => p.stage !== 'Ended' && Boolean(p.nextAction) && isPast(p.nextActionDate, today);

export type PartnerFilter = 'all' | 'mine' | 'requirements';
export function filterPartners(list: Partner[], filter: PartnerFilter, search: string, me?: string): Partner[] {
  const q = search.trim().toLowerCase();
  return list.filter((p) => (filter === 'all' || (filter === 'mine' ? p.ownerId === me : p.stage !== 'Ended' && openRequirements(p).length > 0))
    && (!q || [p.name, p.domain, p.website, p.ownerName, p.nextAction, ...p.requirements.map((r) => r.title)].some((x) => x.toLowerCase().includes(q))));
}
