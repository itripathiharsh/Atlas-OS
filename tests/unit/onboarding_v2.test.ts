import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Employee Onboarding v2 — Proofs, Assets, Probation, Welcome & Candidate Portal', () => {
  it('wires /onboard-invite public portal before auth gate in App.tsx', () => {
    const app = read('src/App.tsx');
    expect(app).toContain('CandidateOnboardingPortal');
    expect(app.indexOf("currentPath.startsWith('/onboard-invite/')")).toBeLessThan(app.indexOf('if (!user) {'));
  });

  it('provides inline proof preview, equipment, probation, welcome & candidate invites', () => {
    const screen = read('src/screens/EmployeeOnboardingScreen.tsx');
    const preview = read('src/components/onboarding/DocumentProofPreview.tsx');
    const portal = read('src/screens/CandidateOnboardingPortal.tsx');
    const localSrv = read('scripts/local-supabase-server.mjs');
    const edgeFn = read('supabase/functions/onboarding-invite/index.ts');

    expect(screen).toContain('DocumentProofPreview');
    expect(screen).toContain('Invite Candidate');
    expect(screen).toContain('Pick from IT stock');
    expect(screen).toContain('onboardingAddonService.updateProbation(');
    expect(screen).toContain('onboardingAddonService.updateWelcome(');
    // Tab names are for the person joining, so no notes to ourselves in them.
    expect(screen).not.toMatch(/\((Dynamic|Editable)\)/);
    // These go through the database function: a plain update changed nothing for a new joiner and said nothing.
    const service = read('src/services/onboardingAddonService.ts');
    expect(service).toContain("rpc('acknowledge_onboarding_handbook'");
    expect(service).toContain("rpc('set_onboarding_item_done'");
    expect(preview).toContain('iframe');
    expect(preview).toContain('<img');
    expect(portal).toContain('Upload Document Proofs');
    expect(portal).toContain('Submit to HR');
    expect(localSrv).toContain('/functions/v1/onboarding-invite');
    expect(edgeFn).toContain('onboarding_candidate_invites');
    expect(localSrv).toContain("'X-Content-Type-Options': 'nosniff'");
  });
});
