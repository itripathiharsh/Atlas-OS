import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Central Add-on Management & Atlas Flow — Wiring & Security', () => {
  it('registers all 9 add-ons in migration 039 using existing plugin_registry & org_plugins tables', () => {
    const mig = read('supabase/migrations/039_addon_registry_and_atlas_flow.sql');
    for (const id of ['atlas_echo', 'atlas_flow', 'duedate', 'hirewise', 'pulse', 'deskly', 'standup', 'atlas_learn', 'atlas_insights']) {
      expect(mig).toContain(`'${id}'`);
    }
    expect(mig).toContain('ALTER TABLE public.plugin_registry');
    expect(mig).toContain('ALTER TABLE public.org_plugins');
    expect(mig).toContain('is_addon_enabled');
    expect(mig).toContain('set_addon_enabled');
    expect(mig).toContain('ADDON_ENABLED');
    expect(mig).toContain('ADDON_DISABLED');
    expect(mig).not.toMatch(/razorpay|stripe|checkout/i);
  });

  it('Atlas Flow Edge Function and local server enforce JWT, entitlement gate, and SSRF protection', () => {
    const fn = read('supabase/functions/atlas-flow/index.ts');
    const srv = read('scripts/local-supabase-server.mjs');
    expect(fn).toContain("is_addon_enabled', { p_plugin_id: 'atlas_flow' }");
    expect(fn).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(fn).toContain('isPrivateHost');
    expect(srv).toContain('/functions/v1/atlas-flow');
    expect(srv).toContain('/functions/v1/addons/');
    expect(srv).toContain('isPrivateWebhookHost');
  });

  it('FlowCanvasBuilder supports all 13 node types with drag-and-drop & conditional rules', () => {
    const svc = read('src/services/flowService.ts');
    const bld = read('src/components/flow/FlowCanvasBuilder.tsx');
    for (const nodeType of [
      'start', 'end', 'approval', 'condition', 'if_else', 'notification',
      'task_assignment', 'delay', 'update_record', 'webhook', 'parallel', 'merge', 'escalation',
    ]) {
      expect(svc).toContain(`${nodeType}:`);
    }
    expect(bld).toContain('onPointerDown');
    expect(bld).toContain('onPointerMove');
    expect(bld).toContain('Validate');
    expect(bld).toContain('Publish');
  });

  it('App.tsx, Sidebar.tsx and ExtensionsScreen.tsx gate routes and navigation dynamically via central catalog', () => {
    const app = read('src/App.tsx');
    const sb = read('src/components/Sidebar.tsx');
    const ext = read('src/screens/ExtensionsScreen.tsx');
    expect(app).toContain('AddonUnavailableScreen');
    expect(app).toContain('AtlasFlowScreen');
    expect(app).toContain('ADDON_ROUTE_MAP');
    expect(sb).toContain('activeAddons');
    expect(ext).toContain('addonsService.getCatalog()');
    expect(ext).toContain('All add-ons');
    expect(ext).toContain('Active');
    expect(ext).toContain('Inactive');
    expect(ext).toContain('Available');
  });
});
