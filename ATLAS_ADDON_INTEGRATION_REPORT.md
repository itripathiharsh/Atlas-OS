# Atlas Add-on Integration Report

Covers integration of **Employee Onboarding (`employee_onboarding`)**, **Payroll & Expense Intelligence (`payroll_expense_intel`)**, and **People Intelligence (`people_intelligence`)** into Atlas OS's Central Add-on Management system (`plugin_registry` / `org_plugins`).

---

## 1. Central Registry & Lifecycle
- **Single registry reused:** All three add-ons are registered in `public.plugin_registry` via `supabase/migrations/042_onboarding_payroll_people_addons.sql` (`availability_status = 'available'`, `is_core = FALSE`, disabled by default).
- **No payment checkout:** Activation uses Atlas's development-stage manual entitlement (`entitlement_source = 'dev_manual'`), leaving the schema ready for future plan/subscription enforcement without hardcoded pricing or gateway logic.
- **Independent control:** Enabling or disabling any add-on affects only that add-on in that organisation; cross-tenant isolation is enforced via `AS RESTRICTIVE tenant_isolation` policies and `public.current_org_id()`.
- **Zero data loss:** Disabling an add-on hides sidebar navigation, replaces direct route access (`/onboarding`, `/payroll-intel`, `/people-intel`) with `AddonUnavailableScreen`, returns HTTP `403` on `/functions/v1/addons/<id>`, and blocks RLS/RPC access — without deleting any rows. Re-enabling restores full access to existing data.
- **Audit trail:** Every enable/disable action is recorded in `public.audit_logs` (`ADDON_ENABLED` / `ADDON_DISABLED`).

## 2. Cross-Add-on Compatibility
| Integration Pair | Behaviour | When Dependency Disabled |
|---|---|---|
| Employee Onboarding ↔ Core Tasks / IT Assets / Notifications | Reuses `public.tasks`, `public.it_assets`, `public.notifications`, `public.employees` | Always available (Core) |
| Employee Onboarding ↔ Atlas Flow | Checks `public.is_addon_enabled('atlas_flow', v_org)` | Gracefully degrades (Atlas Flow removed in `041`); uses Core built-in 10-stage workflow |
| Payroll & Expense Intel ↔ Core Payroll & Expenses | Strictly read-only over `payroll_runs`, `payroll_run_items`, `employee_salary_assignments`, `expense_claims` | Always available (Core) |
| People Intelligence ↔ Pulse | Checks `public.is_addon_enabled('pulse', v_org)` | Gracefully sets `pulse_enabled: false` and explains engagement correlations are paused |
| Atlas Echo ↔ All 3 New Add-ons | Conditionally exposes `get_onboarding_addon_summary`, `get_payroll_expense_intel`, `get_people_intelligence` in both `local-supabase-server.mjs` and `supabase/functions/atlas-echo/index.ts` | Tools disappear automatically when the corresponding add-on is disabled or role lacks permission |

## 3. UI & Routing Integration
- `src/services/addonsService.ts` — registered `/onboarding`, `/payroll-intel`, `/people-intel` in `ADDON_ROUTE_MAP`.
- `src/data/routeDirectory.ts` — added routes `109` (`Employee Onboarding`), `110` (`Payroll & Expense Intel`), `111` (`People Intelligence`).
- `src/components/Sidebar.tsx` — added `ShieldAlert` icon mapping for dynamic active-addon sidebar items.
- `src/screens/ExtensionsScreen.tsx` — added `ShieldAlert` icon mapping while keeping all existing Echo labels and avoiding any payment checkout terminology.
- `src/App.tsx` — lazy-loaded all three screens behind `addonsCatalog` `runtime_access` guards rendering `<AddonUnavailableScreen>` when disabled.
- `src/components/echo/EchoWidget.tsx` & `scripts/local-supabase-server.mjs` — added live status verbs for the three Echo tools.

## 4. Security Hardening (`043_addon_security_and_filter_hardening.sql`)
During pre-test audit of migration `042`, four hardening items were caught and resolved via migration `043`:
1. Employees can no longer self-verify `onboarding_documents` (RLS restricts employee updates strictly to `status = 'submitted'`).
2. Employees can no longer insert/delete `onboarding_asset_allocations` (RLS restricts employee updates strictly to `status = 'acknowledged'`).
3. `allocate_onboarding_asset()` now scopes `UPDATE public.it_assets` with `AND organisation_id = v_org` and raises if not found.
4. `get_people_intelligence_dashboard()` now applies `p_dept_id` and `p_branch_id` filters consistently across `manager_to_employee_ratio`, `employment_types`, and `tenure_distribution`.
