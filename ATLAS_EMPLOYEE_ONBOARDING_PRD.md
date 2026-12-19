# Atlas Employee Onboarding — Product Requirements Document

**Add-on ID:** `employee_onboarding`  
**Route:** `/onboarding`  
**Category:** `hr_lifecycle` (optional Atlas OS add-on, disabled by default)  
**Registry Table:** `public.plugin_registry` / `public.org_plugins`  
**Migrations:** `042_onboarding_payroll_people_addons.sql`, `043_addon_security_and_filter_hardening.sql`

---

## 1. Product Purpose
Employee Onboarding manages the end-to-end employee joining journey — from pre-joining documentation and KYC verification to IT asset allocation, welcome communication, policy acknowledgement, and probation reviews — without duplicating Atlas Core employee records, tasks, IT assets, or notifications.

## 2. Core Data Reuse (Zero Duplicates)
| Concern | Reused Atlas Core Table / Service |
|---|---|
| Canonical identity & employee status | `public.profiles`, `public.employees` |
| Journey & checklist backbone | `public.hr_onboarding`, `public.hr_onboarding_items` (extended) |
| Reusable templates | `public.onboarding_templates`, `public.onboarding_template_items` (extended) |
| Cross-team tasks | `public.tasks` (linked via `linked_task_id`) |
| IT asset inventory | `public.it_assets` (linked via `it_asset_id`) |
| Welcome & document notifications | `public.notifications` |
| Immutable audit trail | `public.audit_logs` via `_write_audit_log` |

New add-on-specific tables:
- `public.onboarding_documents` (KYC, PAN, Aadhaar, bank proof, education, previous employment, signed company docs)
- `public.onboarding_asset_allocations` (laptop, desktop, mobile, ID card, access credentials + acknowledgement history)
- `public.onboarding_probation_reviews` (manager/HR feedback, confirm/extend/terminate recommendations, Core apply flag)

## 3. Feature Requirements & Tracker
| ID | Requirement | Status | Implementation Notes |
|---|---|---|---|
| ONB-01 | Onboarding dashboard KPIs (total, upcoming, in progress, completed, overdue tasks, pending docs, completion %) | VERIFIED | `get_onboarding_dashboard()` RPC + `EmployeeOnboardingScreen.tsx` |
| ONB-02 | Filters by department, branch, status, and joining date range | VERIFIED | Parameterised server-side RPC filtering |
| ONB-03 | Configurable 10-stage journey (`offer_accepted` → `probation_initiated`) | VERIFIED | Check constraint on `hr_onboarding.stage` + `ONBOARDING_STAGES` |
| ONB-04 | Reusable onboarding templates by employee category & probation duration | VERIFIED | `seed_onboarding_templates_v2()` + Templates tab |
| ONB-05 | Document collection (PAN, Aadhaar, bank, education, relieving letter, signed handbook) | VERIFIED | Auto-seeded checklist in `create_onboarding_journey()` |
| ONB-06 | Document verification workflow (`verified`, `rejected`, `resubmission_requested`) + notifications + audit | VERIFIED | `review_onboarding_document()` RPC (HR/Admin only) |
| ONB-07 | Employees cannot self-verify documents or forge asset allocations | VERIFIED | RLS hardened in `043_addon_security_and_filter_hardening.sql` |
| ONB-08 | Role-assigned onboarding tasks linked to Core `public.tasks` | VERIFIED | Auto-created in `create_onboarding_journey()` |
| ONB-09 | Welcome notification, message & company policy acknowledgement | VERIFIED | `welcome_sent_at`, `policy_acknowledged_at`, notification insert |
| ONB-10 | Asset allocation linked cleanly to Core `public.it_assets` (org-scoped) + employee acknowledgement | VERIFIED | `allocate_onboarding_asset()` hardened with `organisation_id = v_org` |
| ONB-11 | Probation tracking, manager/HR review & authorised Core status update | VERIFIED | `submit_probation_review()` updates `employees.lifecycle_status` only for HR/Admin when `p_apply_to_core = TRUE` |
| ONB-12 | Graceful degradation when optional workflow engine (`atlas_flow`) is disabled/removed | VERIFIED | `atlas_flow_enabled` surfaced cleanly in dashboard response; uses Core stages directly |
| ONB-13 | Echo tool integration (`get_onboarding_addon_summary`) gated by entitlement & HR/Admin role | VERIFIED | `local-supabase-server.mjs` + `supabase/functions/atlas-echo/index.ts` |

## 4. Security & Entitlement Guarantees
- Every table carries `AS RESTRICTIVE` policy `tenant_isolation` enforcing `organisation_id = public.current_org_id()`.
- Every table and RPC checks `public.is_addon_enabled('employee_onboarding')`.
- Disabling the add-on hides navigation, blocks `/onboarding` with `AddonUnavailableScreen`, and blocks all RPC/table access while preserving existing records.
- Payment gateway / subscription checkout is intentionally omitted (development-stage manual activation via Central Add-on Management).
