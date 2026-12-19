import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Three Optional Atlas OS Add-ons — Wiring & Parity', () => {
  it('registers all 3 add-ons in migration 042 and hardens policies in 043', () => {
    const m42 = read('supabase/migrations/042_onboarding_payroll_people_addons.sql');
    const m43 = read('supabase/migrations/043_addon_security_and_filter_hardening.sql');

    for (const id of ['employee_onboarding', 'payroll_expense_intel', 'people_intelligence']) {
      expect(m42).toContain(`'${id}'`);
      expect(m42).toContain(`is_addon_enabled('${id}'`);
    }
    expect(m43).toContain('onb_docs_emp_submit');
    expect(m43).toContain('onb_assets_emp_ack');
    expect(m43).toContain('AND organisation_id = v_org');
    expect(m43).toContain("status = 'submitted'");
  });

  it('wires routes, navigation, AddonUnavailableScreen guards, and Add-ons registry icons', () => {
    const app = read('src/App.tsx');
    const addonsSvc = read('src/services/addonsService.ts');
    const routes = read('src/data/routeDirectory.ts');
    const sidebar = read('src/components/Sidebar.tsx');
    const ext = read('src/screens/ExtensionsScreen.tsx');

    for (const [route, screen] of [
      ['/onboarding', 'EmployeeOnboardingScreen'],
      ['/payroll-intel', 'PayrollExpenseIntelScreen'],
      ['/people-intel', 'PeopleIntelligenceScreen'],
    ] as const) {
      expect(addonsSvc).toContain(route);
      expect(routes).toContain(route);
      expect(app).toContain(route);
      expect(app).toContain(screen);
    }
    expect(app.match(/AddonUnavailableScreen/g)?.length || 0).toBeGreaterThanOrEqual(4);
    expect(sidebar).toContain("'shield-alert': ShieldAlert");
    expect(ext).toContain("'shield-alert': ShieldAlert");
  });

  it('preserves zero payment/checkout logic and required Echo labels on ExtensionsScreen', () => {
    const ext = read('src/screens/ExtensionsScreen.tsx');
    expect(ext).toContain('Atlas Echo');
    expect(ext).toContain('Optional add-on');
    expect(ext).toContain('Development-stage entitlement');
    expect(ext).toContain('Activate Atlas Echo');
    expect(ext).toContain('Deactivate Echo');
    expect(ext).toContain('EchoAdminConsole');
    expect(ext).toContain('Configure Echo');
    expect(ext).not.toMatch(/razorpay|stripe|checkout|\$\d+|₹\d+/i);
  });

  it('keeps Echo conditional tool integration in parity between local server and Edge Function', () => {
    const localSrv = read('scripts/local-supabase-server.mjs');
    const edgeFn = read('supabase/functions/atlas-echo/index.ts');
    const widget = read('src/components/echo/EchoWidget.tsx');

    for (const tool of ['get_onboarding_addon_summary', 'get_payroll_expense_intel', 'get_people_intelligence']) {
      expect(localSrv).toContain(tool);
      expect(edgeFn).toContain(tool);
      expect(widget).toContain(tool);
    }
  });

  it('exposes privacy-safe & read-only notices in Payroll Intel and People Intel screens', () => {
    const onb = read('src/screens/EmployeeOnboardingScreen.tsx');
    const pay = read('src/screens/PayrollExpenseIntelScreen.tsx');
    const ppl = read('src/screens/PeopleIntelligenceScreen.tsx');

    expect(onb).toContain('onboardingAddonService');
    expect(pay).toContain('payrollIntelService');
    expect(pay.toLowerCase()).toMatch(/read-only|never modifies/);
    expect(ppl).toContain('peopleIntelService');
    expect(ppl.toLowerCase()).toMatch(/aggregate|leave reasons/);
  });
});
