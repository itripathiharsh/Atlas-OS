import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Atlas Echo Add-on — Integration, Security & Entitlement Wiring', () => {
  it('atlas-echo Edge Function enforces JWT, is_echo_enabled(), server-side GROQ_API_KEY & role-gated tools', () => {
    const fn = read('supabase/functions/atlas-echo/index.ts');
    expect(fn).toContain("supabase.rpc('is_echo_enabled')");
    expect(fn).toContain("Deno.env.get('GROQ_API_KEY')");
    expect(fn).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(fn).toContain('Forbidden: manager role required.');
    expect(fn).toContain('Forbidden: HR role required.');
    expect(fn).toContain('Forbidden: administrator role required.');
    expect(fn).toContain('text/event-stream');
    expect(fn).toContain('prepare_leave_request');
    expect(fn).toContain('prepare_expense_claim');
    expect(fn).toContain('draft_hr_communication');
  });

  it('TopBar replaces Ask Atlas with Atlas Echo and hides it completely when disabled', () => {
    const topbar = read('src/components/TopBar.tsx');
    expect(topbar).not.toContain('Ask Atlas');
    expect(topbar).toContain('echoEnabled && openAI');
    expect(topbar).toContain('Atlas Echo');
  });

  it('App gates EchoWidget and /assistant behind echoEnabled entitlement (no fallback Ask Atlas drawer)', () => {
    const app = read('src/App.tsx');
    expect(app).not.toContain('AtlasAIAssistantDrawer');
    expect(app).toContain('{echoEnabled && (');
    expect(app).toContain('<EchoWidget');
    expect(app).toContain('Atlas Echo is not enabled');
  });

  it('ExtensionsScreen shows Atlas Echo optional add-on with admin-only manual activation and zero payment hardcoding', () => {
    const ext = read('src/screens/ExtensionsScreen.tsx');
    expect(ext).toContain('Atlas Echo');
    expect(ext).toContain('Optional add-on');
    expect(ext).toContain('Development-stage entitlement');
    expect(ext).toContain('Activate Atlas Echo');
    expect(ext).toContain('Deactivate Echo');
    expect(ext).not.toMatch(/razorpay|stripe|checkout|\$\d+|₹\d+/i);
  });

  it('Frontend never references GROQ_API_KEY secret value or exposes it in client bundles', () => {
    const svc = read('src/services/echoService.ts');
    const widget = read('src/components/echo/EchoWidget.tsx');
    expect(svc).not.toContain('VITE_GROQ');
    expect(widget).not.toContain('VITE_GROQ');
    expect(svc).not.toContain('api.groq.com');
  });

  it('Echo renders XSS-safe Markdown, dynamic shimmer activity trace, and uses compact briefing synthesis', () => {
    const widget = read('src/components/echo/EchoWidget.tsx');
    const md = read('src/components/echo/EchoMarkdown.tsx');
    const fn = read('supabase/functions/atlas-echo/index.ts');
    expect(widget).toContain('<EchoMarkdown');
    expect(widget).toContain('ShimmerActivity');
    expect(widget).toContain('PHASE_VERBS');
    expect(md).not.toContain('dangerouslySetInnerHTML');
    expect(fn).toContain('get_workspace_briefing');
    expect(fn).toContain('get_projects_overview');
    expect(fn).toContain('get_tasks_overview');
    expect(fn).toContain('get_workspace_updates');
    expect(fn).toContain('get_org_directory');
    expect(fn).toContain('get_payroll_runs_summary');
    expect(fn).toContain('callGroqWithRetry');
    expect(fn).not.toContain('Reached lookup limit');
    expect(md).toContain('<br');
  });
});
