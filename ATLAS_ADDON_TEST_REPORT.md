# Atlas Add-on Test Report

**Scope:** `employee_onboarding`, `payroll_expense_intel`, `people_intelligence`, Central Add-on Management, Atlas Echo conditional tools, and Atlas Core regression suite.  
**Migrations covered:** `001` through `044_fix_payroll_scan_prev_record.sql`.  
**Status Legend:** `NOT STARTED` | `IN PROGRESS` | `IMPLEMENTED` | `TESTED` | `VERIFIED` | `BLOCKED`

---

## 1. Requirement Verification Matrix
| Area | ID | Requirement | Status | Verification Evidence |
|---|---|---|---|---|
| Registry | REG-01 | All 3 add-ons registered in `plugin_registry`, disabled by default | VERIFIED | `tests/db/three_new_addons.test.ts` + live API `403`/`400` before enable |
| Registry | REG-02 | Independent enable/disable per org, cross-tenant isolation, zero data deletion | VERIFIED | `tests/db/three_new_addons.test.ts` (6 docs preserved across disable/re-enable) + Org B `false` in live API |
| Registry | REG-03 | Disabled routes render `AddonUnavailableScreen` & API returns HTTP 403 | VERIFIED | Live API `403` on `/functions/v1/addons/<id>` + browser `/add-ons/pulse` guard |
| Onboarding | ONB-01..13 | Journey creation, docs, self-verify block (`043`), tasks, org-scoped assets (`043`), probation apply-to-Core, templates, graceful Flow degradation, Echo tool | VERIFIED | DB test (`001`..`044`), live API (`total: 1`, `pending_documents: 6`), browser `/onboarding`, unit parity |
| Payroll Intel | PEI-01..13 | Anomaly scan (dup, missing receipt, >₹10k, LOP, missing component, OT, MoM `044`), idempotency, immutable review history, Core payroll untouched, RBAC, Echo tool | VERIFIED | DB test (`001`..`044`), live API (Ananya ₹12,000 + LOP detected & reviewed), browser `/payroll-intel` |
| People Intel | PI-01..10 | Headcount, attrition, aggregate absenteeism/leave privacy (zero sensitive reason leakage), consistent dept/branch filtering (`043`), Pulse disabled degradation, labeled forecast, RBAC, Echo tool | VERIFIED | DB test (`001`..`044`), live API (`total_workforce: 5`, `pulse_enabled: false`), browser `/people-intel` |
| Core Regression | CORE-01 | Existing Core DB suites, all unit suites, `check-secrets`, `oxlint`, `tsc -b && vite build` | VERIFIED | 169/169 unit, 46/46 real-Postgres DB (`42/42` existing + `4/4` new), 0 errors |

## 2. Exact Automated Test Counts
- **Secret scan (`npm run check-secrets`):** PASSED (`0 leaked server secrets found in repository code`)
- **Lint (`npm run lint` / `oxlint`):** PASSED (`0 errors`, `179 warnings`, `191 files`)
- **Type-check & Build (`npm run build` / `tsc -b && vite build`):** PASSED (`631ms`)
- **Unit test suite (`npx vitest run tests/unit --no-file-parallelism --maxWorkers=1`):** **`24 passed (24)` files, `169 passed (169)` tests**
  - Includes `tests/unit/three_new_addons.test.ts` (`5 passed`), `tests/unit/atlas_echo.test.ts` (`7 passed`), `tests/unit/addons_and_atlas_flow.test.ts` (`2 passed`)
- **Real-PostgreSQL DB test suites (`vitest.db.config.ts`, PGlite):** **`8 passed (8)` files, `46 passed (46)` tests**
  - 7 pre-existing suites on migrations `001`–`043`: **`42 passed (42)`** (`atlas_echo_addon` 5, `phase3_payroll_docs_expenses` 3, `phase4_helpdesk_api_compliance` 5, `addon_registry_and_atlas_flow` 1, `phase1_multitenancy_rbac_workflow` 11, `phase2_employee_attendance_leave` 5, `phase0_migrations_rls` 12)
  - New suite `tests/db/three_new_addons.test.ts` on migrations `001`–`044`: **`4 passed (4)`** (passed after fixing `run_payroll_expense_anomaly_scan()` PL/pgSQL unassigned `RECORD` bug in migration `044`)

## 3. Defects Caught & Fixed Before Sign-off
1. **Security hardening (`043_addon_security_and_filter_hardening.sql`):**
   - Employees could previously UPDATE their own `onboarding_documents` to `verified` under `onb_docs_write`. Split into HR/Admin full write + employee `status = 'submitted'` update only.
   - Employees could previously insert/delete `onboarding_asset_allocations`. Split into HR/Admin full write + employee `status = 'acknowledged'` update only.
   - `allocate_onboarding_asset()` updated `it_assets` without `AND organisation_id = v_org`. Scoped strictly to `v_org` and added `NOT FOUND` guard.
   - `get_people_intelligence_dashboard()` omitted `p_dept_id` / `p_branch_id` filters on manager ratio, `employment_types`, and `tenure_distribution`. Fixed consistently.
2. **PL/pgSQL runtime bug (`044_fix_payroll_scan_prev_record.sql`):**
   - Caught by real-PostgreSQL test: `record "v_prev" is not assigned yet` in `run_payroll_expense_anomaly_scan()`. Replaced with explicit scalar variables `v_has_prev`, `v_prev_period`, `v_prev_gross`.

## 4. Live API & Security Verification (`http://127.0.0.1:54321`)
- Before enabling in Org A: `/functions/v1/addons/<id>` returned HTTP **`403`** for all 3 add-ons; RPCs returned HTTP **`400`** (`not enabled`).
- After enabling all 3 in Org A: Org B `is_addon_enabled()` remained **`false`** for all 3; Org B received **`403`** on `/functions/v1/addons/payroll_expense_intel` and **`400`** on `get_onboarding_dashboard`.
- Regular Employee (`employee@atlas.local`) blocked (**`400`**) on `get_payroll_expense_intel_dashboard`, `get_people_intelligence_dashboard`, and `create_onboarding_journey`.
- Live seeded data verified:
  - `create_onboarding_journey` → `total: 1`, `upcoming: 1`, `overdue_tasks: 2`, `pending_documents: 6`, `atlas_flow_enabled: false`.
  - `run_payroll_expense_anomaly_scan` → `open_anomalies: 2` (Ananya Iyer `₹12000.00` `policy_threshold` + `1.00 LOP day (-₹3333.33)` `lop_change`); `review_intel_anomaly` → HTTP **`200`**.
  - `get_people_intelligence_dashboard` → `total_workforce: 5`, `active_employees: 5`, `attendance_logs_analyzed: 7`, `manager_to_employee_ratio: 2.5`, `pulse_enabled: false`, `leave_types: 1`.

## 5. Browser Visual Verification (`http://127.0.0.1:5173`)
- **`0` console errors** across all 6 views.
- Verified `/add-ons` (4 active: `Atlas Echo`, `Employee Onboarding`, `Payroll & Expense Intelligence`, `People Intelligence`; `Atlas Flow` absent), `/add-ons/pulse` (unavailable guard screen), `/onboarding`, `/payroll-intel` (read-only banner + Ananya Iyer anomalies), `/people-intel` (privacy banner + Pulse notice + forecast), and Atlas Echo popup (clean Markdown tables/bold/bullets, zero raw asterisks).
- Pre-existing unrelated local note: two `HTTP 503` responses from unhosted `POST /functions/v1/extensions` for external Leadwise/Recap connectors when loading `/add-ons`.
