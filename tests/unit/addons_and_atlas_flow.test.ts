import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Central Add-on Management — Wiring & Atlas Flow Removal', () => {
  it('migration 041 removes Atlas Flow cleanly while preserving plugin_registry & org_plugins', () => {
    const mig = read('supabase/migrations/041_remove_atlas_flow.sql');
    expect(mig).toContain("DELETE FROM public.plugin_registry WHERE id = 'atlas_flow'");
    expect(mig).toContain('DROP TABLE IF EXISTS public.flow_workflows CASCADE');
  });

  it('App.tsx, Sidebar.tsx, ExtensionsScreen.tsx and addonsService.ts have zero Atlas Flow references', () => {
    const app = read('src/App.tsx');
    const sb = read('src/components/Sidebar.tsx');
    const ext = read('src/screens/ExtensionsScreen.tsx');
    const svc = read('src/services/addonsService.ts');
    const srv = read('scripts/local-supabase-server.mjs');
    const routes = read('src/data/routeDirectory.ts');

    expect(app).not.toContain('AtlasFlowScreen');
    expect(app).not.toContain("'/flow'");
    expect(sb).not.toContain('Workflow');
    expect(ext).not.toContain('Atlas Flow');
    expect(svc).not.toContain('atlas_flow');
    expect(srv).not.toContain('atlas-flow');
    expect(routes).not.toContain('/flow');

    expect(app).toContain('AddonUnavailableScreen');
    expect(app).toContain('ADDON_ROUTE_MAP');
    expect(ext).toContain('addonsService.getCatalog()');
    expect(ext).toContain('All add-ons');
    expect(srv).toContain('/functions/v1/addons/');
  });
});
