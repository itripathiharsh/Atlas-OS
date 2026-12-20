# Atlas OS — Payroll & Expense Intelligence Test Report (`ATLAS_PAYROLL_EXPENSE_TEST_REPORT.md`)

**Date:** 2026-12-20  
**Branch:** `feat/atlas-core-implementation`  
**Environment:** Local Windows (D-drive), Node/Vitest + in-process PostgreSQL (`@electric-sql/pglite`, migrations `001`–`051`) + live local API (`http://127.0.0.1:54321`) + live Vite UI (`http://127.0.0.1:5173`)

---

## 1. Automated Suite Summary (Exact Results)

| Check | Command | Result | Details |
| :--- | :--- | :---: | :--- |
| Secret Scan | `npm run check-secrets` | **PASSED** | `0` leaked server secrets |
| Lint | `npm run lint` (`oxlint`) | **PASSED** | `0` errors (`188` pre-existing warnings across 216 files) |
| Typecheck & Production Build | `npm run build` (`tsc -b && vite build`) | **PASSED** | `dist/` built cleanly in `670ms` |
| Unit Regression Suite | `npx vitest run tests/unit --no-file-parallelism --maxWorkers=1` | **PASSED** | **27/27 files · 180/180 tests** (includes `payroll_expense_intel_v2.test.ts`: 5/5) |
| PostgreSQL DB & RLS Suite | `npx vitest run --config vitest.db.config.ts --no-file-parallelism --maxWorkers=1` | **PASSED** | **11/11 files · 57/57 tests** (includes `payroll_expense_intel_v2.test.ts`: 6/6 on clean `001`–`051`) |

---

## 2. Targeted Payroll & Expense Intel v2 Verification

### Database & Security (`tests/db/payroll_expense_intel_v2.test.ts` — 6/6)
1. Direct client `UPDATE` on `intel_rules_config` rejected; employee RPC update rejected; HR/Admin RPC update succeeds.
2. Idempotent scan detects all 12 categories (`duplicate_claim`, `possible_duplicate`, `missing_receipt`, `policy_threshold`, `policy_cap_exceeded`, `late_submission`, `salary_increase`, `salary_drop`, `unusual_overtime`, `unusual_deduction`, `period_variance`, `department_payroll_spike`); second scan emits `alerts_sent = 0` (anti-duplicate guard); Core `payroll_runs` totals and status stay untouched.
3. `compare_payroll_periods('Oct 2026', 'Nov 2026')` returns exact `gross_diff = 55000`, `employee_deltas` (`2`), `department_deltas` (`2`); manager call rejected (`Restricted`).
4. Department manager receives `access_scope = 'department'`, `runs = []`, `forecast_snapshots = []`, zero payroll anomalies, zero employee names, and `paid_amount = 0` when `paid_at`/`utr_reference` are absent. Employee call rejected (`Restricted`).
5. Review lifecycle v2: HR assigns Eng expense duplicate flag to `MGR_ENG`; assigned manager marks `confirmed_issue`; manager blocked from reviewing payroll anomaly; HR marks `closed`; immutable `intel_anomaly_reviews` records all `3` transitions.
6. Org B (add-on disabled) receives `not enabled` error and `0` rows from `intel_forecast_snapshots` RLS.

### Live Local API (`http://127.0.0.1:54321`, migrations tracked: `51`)
- `update_intel_rules_config` (admin): HTTP `200`
- `run_payroll_expense_anomaly_scan` (scan 1 & scan 2): HTTP `200` (`checks_evaluated: 2`, `open_anomalies: 1`, `alerts_sent: 0`, `workflows_started: 0` — existing seeded anomalies are `low`/`medium`)
- `get_payroll_expense_intel_v2` (admin): HTTP `200` (`access_scope: 'organisation'`, `runs: 2`, `anomalies: 2`, `policy_rules: 5`)
- `compare_payroll_periods` (`Oct 2026` vs `Nov 2026`): HTTP `200` (`gross_diff: -3333.33`, `gross_pct: -0.43`, `net_diff: -3333.33`, `tax_diff: 0`, `headcount_diff: 0`)
- `get_payroll_expense_intel_v2` (manager): HTTP `200` (`access_scope: 'department'`, `runs: 0`, `payroll_anoms: 0`)
- `get_payroll_expense_intel_v2` (employee): HTTP `400` (denied)
- `get_payroll_expense_intel_v2` (Org B admin): HTTP `400` (denied)

### Live Browser Walkthrough (`http://127.0.0.1:5173/payroll-intel`, 1440×900, 0 console errors)
- Verified all 8 navigation tabs render with live database values, SVG charts, Oct vs Nov period comparison, Reimbursement Ageing buckets, Review & Audit Panel, Anti-double-count banner (`₹24,000` inside payroll), Forecast Estimate card, 7 Report CSV cards, and Settings form (12 thresholds + 3 toggles).
- Minor visual padding fixes applied post-walkthrough (`padding: '6px 10px'` on Expense Intelligence table cells and `paddingBottom: 96` on `.page-container` to clear the floating Echo button).

---

## 3. Not Tested / Pending Live Production Verification
- Production Supabase Edge Function deployment (`atlas-echo`) & hosted `pg_cron` scheduled scans.
- Browser-level automated Playwright E2E spec for `/payroll-intel` (live manual/subagent walkthrough completed locally; Playwright CLI suite not run).
- Dedicated `finance` enum role split in `profiles.role`.
- Full PostgreSQL 15+ `btree_gist` exclusion constraint (stubbed in PGlite harness for `028`).
