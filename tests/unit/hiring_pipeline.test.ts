import { describe, expect, it } from 'vitest';
import { isRunning, myStatus, mySteps, readyToJoin, stageCounts } from '../../src/lib/hiringPipeline';

describe('hiring pipeline rules', () => {
  it('counts who is where, without the people who are out', () => {
    const list = (['applied', 'applied', 'technical', 'hired', 'rejected', 'withdrawn'] as const).map((stage) => ({ stage }));
    expect(stageCounts(list)).toEqual({ applied: 2, screening: 0, technical: 1, offer: 0, hired: 1 });
    expect(list.filter((c) => isRunning(c.stage))).toHaveLength(3);
  });

  it('lists hired people who still need a joining form', () => {
    const person = (email: string, stage: 'hired' | 'offer' = 'hired', applicant_id: string | null = null) => ({ email, stage, applicant_id });
    const all = [person('New@x.in'), person('invited@x.in'), person('joined@x.in'), person('colleague@x.in', 'hired', 'u1'), person('waiting@x.in', 'offer')];
    expect(readyToJoin(all, [{ candidate_email: 'Invited@x.in' }], [{ email: 'joined@x.in' }]).map((c) => c.email)).toEqual(['New@x.in']);
  });

  it('shows someone who referred a friend how far it has got', () => {
    const road = (...a: Parameters<typeof mySteps>) => mySteps(...a).map((s) => `${s.label}:${s.state}`);
    expect(road('applied')).toEqual(['Sent to HR:now', 'In review:next', 'Shortlisted:next', 'Offer made:next', 'Hired:next']);
    expect(road('technical')).toEqual(['Sent to HR:done', 'In review:done', 'Shortlisted:now', 'Offer made:next', 'Hired:next']);
    expect(road('hired').every((s) => s.endsWith(':done'))).toBe(true);
    expect(road('rejected', 'screening')).toEqual(['Sent to HR:done', 'In review:done', 'Not selected:stopped']);
    expect(road('withdrawn', null)).toEqual(['Sent to HR:done', 'Withdrawn:stopped']);
    expect(myStatus('technical', { own: false, name: 'Asha' })).toBe('Asha is shortlisted for interviews.');
    expect(myStatus('rejected', { own: true, name: 'Asha' })).toBe('You were not selected this time.');
  });
});
