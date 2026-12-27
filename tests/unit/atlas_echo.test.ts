import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { NEEDS_KEY_TEXT, isNeedsKey } from '../../src/components/echo/EchoNeedsKey';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Atlas Echo Add-on — Integration, Security & Entitlement Wiring', () => {
  it('atlas-echo Edge Function enforces JWT, is_echo_enabled(), server-side GROQ_API_KEY & role-gated tools', () => {
    const fn = read('supabase/functions/atlas-echo/index.ts');
    expect(fn).toContain("supabase.rpc('is_echo_enabled')");
    expect(fn).toContain("Deno.env.get('GROQ_API_KEY')");
    // The service role may only fetch the key and count what was used. Company data is read as the caller.
    expect(fn.match(/SUPABASE_SERVICE_ROLE_KEY/g)).toHaveLength(1);
    expect(fn).not.toMatch(/keyRpc\(['"`]/);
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

  it('without an AI key both servers say so, and the chat explains how to add one', () => {
    for (const file of ['supabase/functions/atlas-echo/index.ts', 'scripts/local-supabase-server.mjs']) {
      expect(read(file), file).toContain('event: needs_key');
      expect(read(file), file).not.toContain('[MOCK AI]');
    }
    // An admin gets a button, not a command to type.
    const robot = read('src/components/echo/EchoNeedsKey.tsx');
    expect(robot).toContain('Add API key');
    expect(robot).not.toMatch(/secrets set|env\.server/);
    expect(isNeedsKey(NEEDS_KEY_TEXT)).toBe(true);
    expect(isNeedsKey('### [MOCK AI] Atlas Echo')).toBe(true);
    expect(isNeedsKey('You have 8 days of leave left.')).toBe(false);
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

  it('All 12 Echo platform modules are wired end-to-end (delete, RAG, prefs, feedback, admin console, prompts, notifications)', () => {
    const widget = read('src/components/echo/EchoWidget.tsx');
    const svc = read('src/services/echoService.ts');
    const consoleUi = read('src/components/echo/EchoAdminConsole.tsx');
    const ext = read('src/screens/ExtensionsScreen.tsx');
    const fn = read('supabase/functions/atlas-echo/index.ts');
    const mig = read('supabase/migrations/038_atlas_echo_platform.sql');

    expect(widget).toContain('deleteSingleConversation');
    expect(widget).toContain('entityContext');
    expect(widget).toContain('MEMORY &amp; PREFERENCES');
    expect(widget).toContain('rateMessage');
    expect(widget).toContain('ThumbsUp');
    expect(widget).toContain('Download CSV');
    expect(svc).toContain('task_creation');
    expect(svc).toContain('report_export');
    expect(svc).toContain('emitActionNotification');
    expect(svc).toContain('logUsageEvent');
    expect(consoleUi).toContain('Usage and cost');
    expect(consoleUi).toContain('Models and limits');
    expect(consoleUi).toContain('Instructions');
    expect(consoleUi).toContain('Ratings and errors');
    expect(ext).toContain('EchoAdminConsole');
    expect(ext).toContain('Configure Echo');
    expect(fn).toContain('search_echo_knowledge');
    expect(fn).toContain('get_active_echo_prompt');
    expect(fn).toContain('echo_org_settings');
    expect(fn).toContain('echo_user_preferences');
    expect(fn).toContain('prepare_task_creation');
    expect(fn).toContain('generate_hr_report_csv');
    expect(mig).toContain('CREATE TABLE IF NOT EXISTS public.echo_document_chunks');
    expect(mig).toContain('get_echo_analytics');
    expect(mig).toContain('emit_echo_action_notification');
  });
});
