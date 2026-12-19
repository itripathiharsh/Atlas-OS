import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { buildSeedDb } from '../../src/lib/mockSeedIndia';

describe('Phase 0 Regression & Remediation Checks', () => {
  it('BUG-01: authService VALID_ROLES includes ceo, hr, and intern', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/services/authService.ts'), 'utf8');
    expect(src).toMatch(/'ceo'/);
    expect(src).toMatch(/'hr'/);
    expect(src).toMatch(/'intern'/);
  });

  it('BUG-02: ceoService never queries non-existent scheduled_at column', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/services/ceoService.ts'), 'utf8');
    expect(src).not.toContain('scheduled_at');
  });

  it('BUG-04: AuthScreens implements dedicated forgot, reset, invite, and setup handlers', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/AuthScreens.tsx'), 'utf8');
    expect(src).toContain("screenType === 'forgot'");
    expect(src).toContain("screenType === 'reset'");
    expect(src).toContain("screenType === 'invite'");
    expect(src).toContain('sendPasswordReset');
    expect(src).toContain('updatePassword');
  });

  it('BUG-14: PeopleScreen org chart builds hierarchy from managerId', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/PeopleScreen.tsx'), 'utf8');
    expect(src).toContain('p.managerId');
    expect(src).not.toContain('closestParent');
  });

  it('BUG-15: nexus-ai queries knowledge_categories relation instead of missing category column', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'supabase/functions/nexus-ai/index.ts'), 'utf8');
    expect(src).not.toContain("select('code, title, category, version')");
    expect(src).toContain('knowledge_categories');
  });

  it('BUG-17: mockSeedIndia notifications use subtitle and link_url matching DB schema', () => {
    const db = buildSeedDb();
    for (const n of db.notifications) {
      expect(n).toHaveProperty('subtitle');
      expect(n).toHaveProperty('link_url');
      expect(n).not.toHaveProperty('message');
      expect(n).not.toHaveProperty('link');
    }
  });

  it('BUG-18: no Sentio Mind branding remains in Google integration or MeetingsScreen', () => {
    const fn = fs.readFileSync(path.resolve(process.cwd(), 'supabase/functions/google-integration/index.ts'), 'utf8');
    const ms = fs.readFileSync(path.resolve(process.cwd(), 'src/screens/MeetingsScreen.tsx'), 'utf8');
    const gs = fs.readFileSync(path.resolve(process.cwd(), 'src/services/googleIntegrationService.ts'), 'utf8');
    expect(fn).not.toContain('Sentio Mind');
    expect(ms).not.toContain('Sentio Mind');
    expect(gs).not.toContain('Sentio Mind');
  });
});
