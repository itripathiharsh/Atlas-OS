import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { docIntelService } from '../../src/services/docIntelService';
import { lmsService } from '../../src/services/lmsService';
import { perfOkrsService } from '../../src/services/perfOkrsService';
import { peopleIntelService } from '../../src/services/peopleIntelService';
import { integrationHubService } from '../../src/services/integrationHubService';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Five Add-ons Ecosystem (052) — services, Echo parity & safety', () => {
  it('exposes all cross-addon client service methods', () => {
    expect(docIntelService.scanExpiries).toBeTypeOf('function');
    expect(docIntelService.reprocessJob).toBeTypeOf('function');
    expect(docIntelService.upsertCategory).toBeTypeOf('function');
    expect(lmsService.syncCertificateToDocs).toBeTypeOf('function');
    expect(lmsService.assignCourseForGap).toBeTypeOf('function');
    expect(lmsService.getTrainingAnalytics).toBeTypeOf('function');
    expect(perfOkrsService.getEmployeeDevProgress).toBeTypeOf('function');
    expect(perfOkrsService.submitContinuousFeedback).toBeTypeOf('function');
    expect(peopleIntelService.getEcosystemV2).toBeTypeOf('function');
    expect(peopleIntelService.saveWorkforcePlan).toBeTypeOf('function');
    expect(integrationHubService.generateTallyExpenseXml).toBeTypeOf('function');
    expect(integrationHubService.emitAddonEvent).toBeTypeOf('function');
  });

  it('maintains Echo tool parity across local API, Edge Function, and EchoWidget', () => {
    const local = read('scripts/local-supabase-server.mjs');
    const edge = read('supabase/functions/atlas-echo/index.ts');
    const widget = read('src/components/echo/EchoWidget.tsx');
    for (const tool of ['get_lms_training_analytics', 'get_doc_expiring_summary', 'get_people_ecosystem_summary']) {
      expect(local).toContain(tool);
      expect(edge).toContain(tool);
      expect(widget).toContain(tool);
    }
  });

  it('contains zero payment/checkout or individual resignation prediction logic', () => {
    const peopleScreen = read('src/screens/PeopleIntelligenceScreen.tsx');
    const mig = read('supabase/migrations/052_cross_addon_ecosystem.sql');
    expect(peopleScreen).not.toMatch(/stripe|razorpay|resign_probability|flight_risk_score/i);
    expect(mig).not.toMatch(/flight_risk_score|surveillance/i);
  });
});
