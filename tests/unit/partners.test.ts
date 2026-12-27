import { describe, expect, it } from 'vitest';
import { filterPartners, nextStepLate, openRequirements, PARTNER_STAGES } from '../../src/lib/partners';
import { accessControlService } from '../../src/services/accessControlService';
import type { Partner, PartnerRequirement } from '../../src/data/atlasData';

const ask = (over: Partial<PartnerRequirement> = {}): PartnerRequirement => ({ id: 'r', kind: 'change', title: 'Move backups', details: '', status: 'open', dueDate: null, createdBy: null, createdByName: '', createdAt: '2026-12-01', ...over });
const partner = (over: Partial<Partner> = {}): Partner => ({ id: 'p', name: 'Sahyadri', tier: null, stage: 'Active', domain: 'Cloud', website: '', partnershipPriority: '', professionalsCount: null, contactPerson: '', contactRole: '', contactEmail: '', ownerId: 'a', ownerName: 'Asha', scope: '', statusText: '', nextAction: 'Renew', nextActionDate: '2026-12-20', endedReason: '', requirements: [], comments: [], ...over });

describe('partner pipeline', () => {
  it('has six stages, the end last', () => {
    expect(PARTNER_STAGES.map((s) => s.id)).toEqual(['Prospect', 'Talking', 'Proposal', 'Negotiation', 'Active', 'Ended']);
  });
  it('lists open requirements by date, the ones without a date last', () => {
    const p = partner({ requirements: [ask({ id: '1' }), ask({ id: '2', dueDate: '2027-01-05' }), ask({ id: '3', status: 'done', dueDate: '2026-12-01' }), ask({ id: '4', status: 'agreed', dueDate: '2026-12-10' }), ask({ id: '5', status: 'dropped' })] });
    expect(openRequirements(p).map((r) => r.id)).toEqual(['4', '2', '1']);
  });
  it('a next step is late only when it has a date in the past and the partnership goes on', () => {
    expect(nextStepLate(partner(), '2026-12-25')).toBe(true);
    expect(nextStepLate(partner(), '2026-12-20')).toBe(false);
    expect(nextStepLate(partner({ stage: 'Ended' }), '2026-12-25')).toBe(false);
    expect(nextStepLate(partner({ nextActionDate: '' }), '2026-12-25')).toBe(false);
    expect(nextStepLate(partner({ nextAction: '' }), '2026-12-25')).toBe(false);
  });
  it('finds partners by name, owner or requirement', () => {
    const list = [partner({ requirements: [ask()] }), partner({ id: 'q', name: 'Kavach', ownerId: 'b', ownerName: 'Bela' }), partner({ id: 'e', name: 'Old', stage: 'Ended', requirements: [ask()] })];
    const ids = (...a: Parameters<typeof filterPartners> extends [unknown, ...infer R] ? R : never) => filterPartners(list, ...a).map((p) => p.id);
    expect(ids('all', 'backups')).toEqual(['p', 'e']);
    expect(ids('all', ' BELA ')).toEqual(['q']);
    expect(ids('mine', '', 'b')).toEqual(['q']);
    expect(ids('requirements', '')).toEqual(['p']);
  });
});

describe('who adds and edits courses', () => {
  const as = (role: string) => ({ id: 'me', role }) as never;
  it('HR, managers and the CEO add; leads and employees do not', () => {
    expect(['super_admin', 'admin', 'hr', 'ceo', 'manager', 'team_lead', 'employee', 'intern', 'guest'].filter((r) => accessControlService.canAddCourses(as(r)))).toEqual(['super_admin', 'admin', 'hr', 'ceo', 'manager']);
  });
  it('a manager edits only their own course', () => {
    expect(accessControlService.canEditCourse(as('manager'), { created_by: 'me' })).toBe(true);
    expect(accessControlService.canEditCourse(as('manager'), { created_by: 'hr' })).toBe(false);
    expect(accessControlService.canEditCourse(as('manager'), { created_by: null })).toBe(false);
    expect(accessControlService.canEditCourse(as('hr'), { created_by: null })).toBe(true);
    expect(accessControlService.canEditCourse(as('employee'), { created_by: 'me' })).toBe(false);
  });
});
