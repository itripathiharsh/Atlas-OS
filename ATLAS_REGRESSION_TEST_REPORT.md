# Atlas OS — Regression Test Report

**Branch:** `qa/full-e2e-stabilisation`  
**Final Migration Verified:** `059_fix_workflow_rls_recursion.sql` (`59` migrations clean-applied from scratch in every DB test file)

---

## 1. Static Analysis, Secret Scan & Build

| Gate | Command | Result | Details |
|---|---|---|---|
| Secret Scan | `npm run check-secrets` | `PASS` | `0 leaked server secrets found in repository code` |
| Linter | `npm run lint` (`oxlint`) | `PASS` | `0 errors`, `189` pre-existing warnings (`222` files, `591ms`) |
| Type-check & Bundle | `npm run build` (`tsc -b && vite build`) | `PASS` | Built in `934ms` (`2041` modules) |

---

## 2. Unit Test Suite (`tests/unit` — `29/29` Files, `186/186` Tests PASSED, `89.04s`)

| File | Tests | Result |
|---|---:|---|
| `knowledge.test.ts` | 2 | `PASS` |
| `dashboard.test.ts` | 6 | `PASS` |
| `ceo_command_center.test.ts` | 8 | `PASS` |
| `atlas_echo.test.ts` | 7 | `PASS` |
| `hr_operations.test.ts` | 10 | `PASS` |
| `three_new_addons.test.ts` | 5 | `PASS` |
| `five_new_addons.test.ts` | 4 | `PASS` |
| `phase0_fixes.test.ts` | 7 | `PASS` |
| `leave.test.ts` | 24 | `PASS` |
| `payroll_expense_intel_v2.test.ts` | 5 | `PASS` |
| `tasks.test.ts` | 9 | `PASS` |
| `notifications.test.ts` | 17 | `PASS` |
| `mentions.test.ts` | 10 | `PASS` |
| `atlas_ai_security.test.ts` | 9 | `PASS` |
| `urlSafety.test.ts` *(new — `BUG-QA-01`)* | 3 | `PASS` |
| `addons_and_atlas_flow.test.ts` | 2 | `PASS` |
| `phase4_core_final.test.ts` | 4 | `PASS` |
| `onboarding_v2.test.ts` | 2 | `PASS` |
| `phase3_payroll_docs_expenses.test.ts` | 5 | `PASS` |
| `phase1_foundations.test.ts` | 4 | `PASS` |
| `cross_addon_ecosystem.test.ts` | 3 | `PASS` |
| `files_knowledge.test.ts` | 10 | `PASS` |
| `projects.test.ts` | 9 | `PASS` |
| `intern_workspace.test.ts` | 11 | `PASS` |
| `phase2_hr_attendance_leave.test.ts` | 3 | `PASS` |
| `insights.test.ts` | 2 | `PASS` |
| `auth.test.ts` | 3 | `PASS` |
| `meetings.test.ts` | 1 | `PASS` |
| `security.test.ts` | 1 | `PASS` |
| **Total** | **`186`** | **`PASS`** |

---

## 3. PostgreSQL / RLS / Integration Suite (`tests/db` — Post-Migration `059`, `14/14` Files, `67/67` Tests PASSED, `70.86s`)

Every DB test file initializes a clean in-process PGlite PostgreSQL instance and executes migrations `001` through `059` from scratch with RLS enabled (`SET ROLE authenticated`).

| File | Tests | Duration | Result |
|---|---:|---:|---|
| `qa_comprehensive_audit.test.ts` *(new — catalog, 3-Org, 42P17 sweep, perf)* | 4 | `8472ms` | `PASS` |
| `phase1_multitenancy_rbac_workflow.test.ts` | 11 | `4310ms` | `PASS` |
| `addon_registry_and_atlas_flow.test.ts` | 1 | `5581ms` | `PASS` |
| `atlas_echo_addon.test.ts` | 5 | `6912ms` | `PASS` |
| `cross_addon_ecosystem.test.ts` | 5 | `5647ms` | `PASS` |
| `five_new_addons.test.ts` | 4 | `5436ms` | `PASS` |
| `hr_announcements.test.ts` | 1 | `4687ms` | `PASS` |
| `onboarding_v2.test.ts` | 1 | `3922ms` | `PASS` |
| `payroll_expense_intel_v2.test.ts` | 6 | `4063ms` | `PASS` |
| `phase0_migrations_rls.test.ts` | 12 | `2831ms` | `PASS` |
| `phase2_employee_attendance_leave.test.ts` | 5 | `3272ms` | `PASS` |
| `phase3_payroll_docs_expenses.test.ts` | 3 | `3311ms` | `PASS` |
| `phase4_helpdesk_api_compliance.test.ts` | 5 | `3364ms` | `PASS` |
| `three_new_addons.test.ts` | 4 | `3834ms` | `PASS` |
| **Total** | **`67`** | **`70.86s`** | **`PASS`** |

*(Note: `qa_comprehensive_audit.test.ts` ran `createAtlasTestDb(59)`; its initial `console.log` header string still reads `(001..058)` and is cosmetic only.)*

---

## 4. Playwright Browser E2E Regression (`tests/e2e` — `10/10` PASSED, `56.6s`)

- `e2e-critical-flows.spec.ts`: **`8/8` PASSED**
- `qa-routes-and-mobile.spec.ts`: **`2/2` PASSED**

---

## 5. Aggregate Automated Count

- **Total Automated Test Executions Passed:** `186 + 67 + 10` = **`263 / 263` PASSED** (`0` failed, `0` skipped, `0` disabled).
