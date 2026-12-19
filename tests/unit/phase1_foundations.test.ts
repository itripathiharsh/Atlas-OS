import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Phase 1 Foundations — Static Architecture & Wiring', () => {
  it('migration 033 enforces restrictive tenant isolation across core tables', () => {
    const sql = read('supabase/migrations/033_phase1_multitenancy_org_rbac_workflow.sql');
    expect(sql).toContain('AS RESTRICTIVE FOR ALL TO authenticated');
    expect(sql).toContain('storage_tenant_isolation');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.organisations');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.legal_entities');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.branches');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.designations');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.workflow_instances');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.domain_events');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.notification_deliveries');
  });

  it('AdminScreen wires Organisation, Workflows, Notifications, and Custom Roles tabs', () => {
    const screen = read('src/screens/AdminScreen.tsx');
    expect(screen).toContain('OrgStructureTab');
    expect(screen).toContain('CustomRolesTab');
    expect(screen).toContain('WorkflowsTab');
    expect(screen).toContain('NotificationOpsTab');
    expect(screen).toContain("activeTab === 'org'");
    expect(screen).toContain("activeTab === 'workflows'");
    expect(screen).toContain("activeTab === 'notifications'");
  });

  it('App router, Sidebar, and routeDirectory expose /approvals unified inbox', () => {
    expect(read('src/App.tsx')).toContain('/approvals');
    expect(read('src/components/Sidebar.tsx')).toContain('/approvals');
    expect(read('src/data/routeDirectory.ts')).toContain('/approvals');
  });

  it('notifications-worker never fabricates sent status when email provider is missing', () => {
    const fn = read('supabase/functions/notifications-worker/index.ts');
    expect(fn).toContain('missing RESEND_API_KEY');
    expect(fn).toContain("status: emailRes.ok ? 'sent' : 'failed'");
    expect(fn).toContain('backoffMinutes');
  });
});
