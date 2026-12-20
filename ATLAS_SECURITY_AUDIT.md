# Atlas OS — Security & RLS Audit Report

**Scope:** Migrations `001`–`059`, frontend source (`src/`), secrets scan, 3-Org isolation (`ORG_A`, `ORG_B`, `ORG_C`), negative RBAC, and XSS/URL safety.

---

## 1. Automated PostgreSQL Catalog Security Audit (`001`–`059`)

Executed via `tests/db/qa_comprehensive_audit.test.ts` against a clean PostgreSQL build applying every migration `001` through `059`:

| Security Check | Before `058`/`059` | After `058`/`059` | Verdict |
|---|---|---|---|
| `public` tables with RLS disabled (`rowsecurity = FALSE`) | `2` (`employee_code_counters`, `hr_ticket_counters`) | **`0` (`[]`)** | `PASS` |
| Tenant tables (`organisation_id`) missing `AS RESTRICTIVE` policy | `4` (`employee_code_counters`, `hr_ticket_counters`, `org_settings`, `org_memberships`) | **`0` (`[]`)** | `PASS` |
| `SECURITY DEFINER` functions missing `SET search_path` | `8` (`005`, `007`, `029`) | **`0` (`[]`)** | `PASS` |
| Permissive policies using `qual = 'true'` or `with_check = 'true'` | `2` (`permissions.permissions_read`, `plugin_registry.plugin_registry_read` — `SELECT` only) | `2` (same global read-only catalogs only) | `PASS` |
| Full-catalog `42P17` RLS recursion sweep (`SELECT 1 FROM public."<tbl>" LIMIT 1` as `authenticated`) | `2` (`workflow_instances`, `workflow_step_actions`) | **`0` recursions** | `PASS` |
| Direct client access to internal counter tables (`employee_code_counters`, `hr_ticket_counters`) | Allowed without RLS | **DENIED (`REVOKE ALL` + RLS)** | `PASS` |
| Secret scanner (`npm run check-secrets`) | `0` leaked | **`0` leaked** | `PASS` |

---

## 2. Multi-Tenant & Negative RBAC Verification

Executed across three isolated organisations (`ORG_A` Small, `ORG_B` Medium, `ORG_C` Enterprise):

1. **Cross-Employee Privacy:** Employee 2 in `ORG_A` querying `public.payslips` receives `0` rows (cannot read Employee 1's payslip).
2. **Cross-Tenant Isolation:** `ORG_A` Super Admin querying `ORG_B` `payslips`, `ORG_C` `profiles`, `ORG_B` `org_settings`, and `ORG_B` `org_memberships` (other users) all return **`0` rows**.
3. **Multi-Org Switching Preserved:** A user holding memberships in both `ORG_A` and `ORG_B` can still read both of their own `org_memberships` rows without exposing other tenants' members.
4. **JWT Org-Claim Spoofing Blocked:** `ORG_A` HR setting `request.jwt.claim.org_id = ORG_B` returns **`0` rows** from `ORG_B` `profiles` (`current_org_id()` verifies real `org_memberships` before honoring the claim).
5. **Self-Approval Blocked:** `ORG_A` Employee attempting `UPDATE public.expense_claims SET status = 'approved', reviewed_by = self` hits RLS (`affectedRows = 0`), database status remains `'pending'`.
6. **Unauthorized Broadcast Blocked:** `ORG_A` Intern cannot `INSERT` into `public.announcements` (throws RLS error) and cannot invoke `send_notification(..., 'announcement', ...)` (throws `Not authorized`). HR and Team Lead succeed.
7. **Disabled Add-on Server Guard:** With `payroll_expense_intel` disabled in `org_plugins`, calling `public.get_payroll_expense_intel_v2()` directly as HR raises `not enabled` server-side.
8. **Duplicate Period Isolation:** `ORG_A` cannot insert duplicate `'Jan 2027'` in `payroll_runs`, while `ORG_B` CAN independently create `'Jan 2027'`.
9. **Notification Dedupe Race Guard:** Duplicate inserts with identical `dedupe_key` persist exactly `1` row.
10. **Pre-Mount Frontend RBAC:** Employee navigating directly to `/payroll-intel`, `/people-intel`, `/integrations`, or `/admin` is blocked before screen mount/RPC call (`e2e-critical-flows.spec.ts` Test 8).

---

## 3. Frontend Static Security Scan (`src/`)

| Sink / Pattern | Matches Found | Status |
|---|---|---|
| `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write` | `0` (comment reference only in `AtlasMessageContent.tsx:7`) | `PASS` |
| `eval(`, `new Function` | `0` | `PASS` |
| Unsafe `window.open(..., '_blank')` without protocol validation / `noopener,noreferrer` | `3` before fix → **`0`** after `src/lib/urlSafety.ts` (`openSafeExternalUrl`) | `PASS` |
| Exposed server API keys (`GROQ_API_KEY`, service role keys) in client bundle / git | `0` (`npm run check-secrets` passed; `.env.server.local` untracked) | `PASS` |

---

## 4. Residual Security Risks & Staging Actions

- **`finance` Role Split:** Currently finance-equivalent access maps through `hr`/`admin`/`super_admin`/`ceo` helpers; separate `finance_admin` / `payroll_admin` roles should be verified before selling to large enterprises requiring strict HR vs Finance segregation of duties.
- **TOTP MFA Enforcement:** UI and policy controls exist in `/settings` (`SecurityMfaCard.tsx`), but full end-to-end TOTP challenge/enrollment must be verified against hosted Supabase Auth in staging.
- **Hosted Edge Function CORS & Rate Limiting:** Confirm rate limits and allowed origins for `api-v1`, `atlas-echo`, `onboarding-invite`, and `webhooks-dispatcher` when deployed to Supabase Edge Runtime.
- **PII / Document Storage Buckets:** Confirm Supabase Storage bucket policies match `storage_tenant_isolation` (`033`) and signed URL TTLs are tight (<= 5–15 min) in staging.
