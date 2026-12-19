import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Five New Capabilities — Wiring, Reuse & Echo Parity', () => {
  it('registers document_intelligence, performance_okrs, integration_hub and upgrades atlas_learn in migrations 045-048', () => {
    expect(read('supabase/migrations/045_document_intelligence.sql')).toContain("'document_intelligence'");
    expect(read('supabase/migrations/046_performance_okrs.sql')).toContain("'performance_okrs'");
    expect(read('supabase/migrations/047_lms_learning_management.sql')).toContain("WHERE id = 'atlas_learn'");
    expect(read('supabase/migrations/048_integration_hub.sql')).toContain("'integration_hub'");
  });

  it('wires all 4 new routes behind AddonUnavailableScreen entitlement guards in App.tsx', () => {
    const app = read('src/App.tsx');
    const addonsSvc = read('src/services/addonsService.ts');
    const routes = read('src/data/routeDirectory.ts');
    for (const [route, screen] of [
      ['/doc-intel', 'DocumentIntelligenceScreen'],
      ['/performance-okrs', 'PerformanceOkrsScreen'],
      ['/lms', 'LmsScreen'],
      ['/integrations', 'IntegrationHubScreen'],
    ] as const) {
      expect(app).toContain(route);
      expect(app).toContain(screen);
      expect(addonsSvc).toContain(route);
      expect(routes).toContain(route);
    }
  });

  it('integrates Employee Self-Service AI & cross-addon tools inside Atlas Echo (no competing assistant)', () => {
    const localSrv = read('scripts/local-supabase-server.mjs');
    const edgeFn = read('supabase/functions/atlas-echo/index.ts');
    const echoSvc = read('src/services/echoService.ts');
    const widget = read('src/components/echo/EchoWidget.tsx');

    for (const tool of [
      'get_my_profile_summary',
      'get_my_shift_info',
      'prepare_attendance_regularisation',
      'prepare_document_request',
      'get_my_doc_intel_status',
      'get_my_goals_and_okrs',
      'get_my_learning_status',
      'get_integration_health_summary',
    ]) {
      expect(localSrv).toContain(tool);
      expect(edgeFn).toContain(tool);
      expect(widget).toContain(tool);
    }
    expect(echoSvc).toContain('attendance_regularisations');
    expect(echoSvc).toContain('hr_requests');
  });

  it('keeps Integration Hub visible in Central Add-ons Management and keeps zero payment checkout terms', () => {
    const ext = read('src/screens/ExtensionsScreen.tsx');
    expect(ext).toContain("a.id === 'integration_hub'");
    expect(ext).not.toMatch(/razorpay|stripe|checkout|\$\d+|₹\d+/i);
    expect(ext).not.toContain('Atlas Flow');
    expect(read('src/App.tsx')).not.toContain('AtlasFlowScreen');
  });
});
