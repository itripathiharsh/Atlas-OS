# Atlas OS — Payroll & Expense Intelligence Implementation Tracker (`ATLAS_PAYROLL_EXPENSE_IMPLEMENTATION_TRACKER.md`)

**Date:** 2026-12-20  
**Add-on ID:** `payroll_expense_intel` (reuses `plugin_registry` / `org_plugins`)  
**Statuses Used:** `Implemented`, `Partially implemented`, `Missing`, `Tested`, `Verified`, `Pending live verification`

| Area / Requirement | Status | Notes / Evidence |
| :--- | :---: | :--- |
| Add-on registration & independent enable/disable (`plugin_registry`, `org_plugins`) | **Verified** | Reuses `042` registration; disabled org blocked in DB test & live API (`400`). No payment gateway. |
| Role-scoped 8-tab navigation (`Overview`, `Payroll Intelligence`, `Expense Intelligence`, `Anomalies & Alerts`, `Cost Analysis`, `Forecasts`, `Reports`, `Settings`) | **Verified** | Verified in unit test, DB scoping, and live browser at `1440×900` (`0` console errors). |
| Overview KPIs, Alerts Summary & SVG charts (zero hardcoded metrics) | **Verified** | Zero-dependency SVG charts in `IntelCharts.tsx`; real DB values confirmed in browser. |
| Payroll validation rules (duplicate item/run, zero/missing comp, increase/drop, OT, deductions, LOP, MoM swing, dept spike) | **Verified** | Tested in `tests/db/payroll_expense_intel_v2.test.ts` (12 categories asserted). |
| Period-to-period payroll comparison (`compare_payroll_periods`) | **Verified** | Verified in DB test, live API (`-3333.33`), and live browser (`Oct 2026` vs `Nov 2026`). |
| Configurable thresholds (`intel_rules_config` + Settings tab) | **Verified** | Direct writes revoked; RPC update audited; 12 numeric fields + 3 toggles verified. |
| Anomaly review lifecycle v2 (assign reviewer, `confirmed_issue`, `closed`, corrective action, immutable history) | **Verified** | Verified in DB test (including assigned dept manager scoping) & browser drawer. |
| Expense duplicate & near-duplicate window detection | **Verified** | Both exact title+amount and `duplicate_lookback_days` verified in DB test. |
| Expense Core policy checks (`monthly_cap`, `annual_cap`, `requires_receipt`, late submission) | **Verified** | Cites exact Core `expense_categories` rule; `monthly_cap` & `requires_receipt` verified in DB test. `annual_cap` implemented (not separately seeded in DB test). |
| Automated receipt OCR / image similarity check | **Missing** | Out of scope for deterministic financial scanner (manual review + optional `document_intelligence` add-on). |
| Reimbursement ageing buckets (`0–7d`, `8–15d`, `16–30d`, `30+d`) & truthful paid/UTR check | **Verified** | Paid claim without `paid_at`/`utr_reference` confirmed excluded from `paid_amount`. |
| Cost Analysis & anti-double-count protection (`reimbursements_in_payroll`) | **Verified** | Verified in unit test (`446200` vs `450200`) and live browser banner (`₹24,000`). |
| Explainable forecasting + insufficient-data flag + Actual vs Forecast snapshots | **Verified** | Rolling mean with confidence badge, `save_intel_forecast_snapshot`, RLS verified. |
| 7 CSV exports with formula-injection protection | **Implemented** | All 7 report cards verified in browser; CSV formula neutralization in `intelReportsService.ts`. Excel `.xlsx` not implemented (CSV only). |
| Atlas Echo integration (3 authorised read-only tools, local + Edge parity) | **Implemented / Tested** | Parity verified in unit test; live Groq invocation pending deployed Edge Function (`Pending live verification` on hosted Supabase). |
| Atlas Notifications + anti-duplicate alert guard (`alert_sent_at`) | **Verified** | Scan 1 emits alerts; Scan 2 emits `alerts_sent = 0` in DB test. |
| Atlas Core Workflow linkage (`workflow_instances`) | **Partially implemented** | `start_workflow_on_critical` creates a Core `workflow_instances` row when an active `workflow_definitions` record exists. **Atlas Flow was removed in `041` per explicit instruction** and not re-added. |
| Dedicated `finance` enum role separate from `hr`/`admin`/`ceo` | **Partially implemented** | Uses existing `hr`/`ceo`/`admin`/`super_admin` + assigned-manager scope; dedicated `finance` role not yet split in `profiles.role`. |
| Background `pg_cron` scheduled scans | **Pending live verification** | Local dev runs scans on demand; hosted Supabase `pg_cron` setup documented in deployment guide. |
| Hosted Supabase Edge Function (`atlas-echo`) & production rollout | **Pending live verification** | Not deployed to production per instruction. |
| Read-only financial safety (no salary edits, auto-rejects, disbursements, or bank leaks) | **Verified** | Checked via code, DB test (Core `payroll_runs` untouched), and unit regex test. |
