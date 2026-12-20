# Atlas OS — Payroll & Expense Intelligence Architecture (`ATLAS_PAYROLL_EXPENSE_ARCHITECTURE.md`)

**Add-on ID:** `payroll_expense_intel` (reuses `public.plugin_registry` + `public.org_plugins` — zero duplicate plugin tables)  
**Architecture Style:** Modular monolith extension inside React + TypeScript + Vite + Supabase/PostgreSQL  
**Migrations:** `042_onboarding_payroll_people_addons.sql`, `044_...` (scalar `v_has_prev` fix), `051_payroll_expense_intel_v2.sql`

---

## 1. Data & Control Flow

```mermaid
flowchart LR
  CorePay["Core Payroll (payroll_runs, payroll_run_items, employee_salary_assignments)"] --> Scan["run_payroll_expense_anomaly_scan()"]
  CoreExp["Core Expenses (expense_claims, expense_categories)"] --> Scan
  Cfg["intel_rules_config (per org thresholds)"] --> Scan
  Scan --> Anom["intel_anomalies (idempotent fingerprint)"]
  Scan --> Notif["notifications (alert_sent_at anti-duplicate)"]
  Scan -. optional if active .-> CoreWF["Core workflow_instances (workflow_definitions)"]
  Anom --> Rev["review_intel_anomaly_v2()"]
  Rev --> Hist["intel_anomaly_reviews + audit_logs"]
  CorePay --> Dash["get_payroll_expense_intel_v2() & compare_payroll_periods()"]
  CoreExp --> Dash
  Anom --> Dash
  Dash --> UI["PayrollExpenseIntelScreen (8 role-scoped tabs + SVG charts)"]
  Dash --> Echo["Atlas Echo (3 read-only authorised tools)"]
```

---

## 2. Scoped Service Modules (`src/services/intel/`)

- `types.ts` — shared TypeScript contracts (`PayrollExpenseIntelV2Dashboard`, `IntelRulesConfig`, `IntelAnomaly`, `PayrollPeriodComparison`, etc.).
- `payrollAnalysisService.ts` — period-to-period comparison RPC wrapper, component & employer statutory summaries, latest run delta.
- `expenseAnalysisService.ts` — ordered ageing buckets, truthful paid/UTR verification, overdue/missing-receipt summaries.
- `anomalyService.ts` — scan execution, v2 review lifecycle, immutable review history, configurable rules read/update.
- `costAnalyticsService.ts` — combined spend calculation with reimbursement anti-double-count logic, monthly trend series, budgets CRUD.
- `forecastingService.ts` — data-sufficiency check, forecast snapshot persistence (`save_intel_forecast_snapshot`), actual-vs-forecast variance calculation.
- `intelReportsService.ts` — 7 CSV exports with spreadsheet formula-injection neutralization (`csvCell`).
- `src/services/payrollIntelService.ts` — backward-compatible barrel re-exporting all scoped services.

---

## 3. UI & Visualization

- `src/components/intel/IntelCharts.tsx` — zero-dependency, Kesar-themed SVG visualizations (`PayrollExpenseTrendChart`, `HorizontalBarChart`, `SalaryComponentStackedBar`, `ReimbursementAgeingChart`, `AnomalySeverityBars`, `AnomalyTrendChart`).
- `src/screens/PayrollExpenseIntelScreen.tsx` — 8 role-scoped tabs (`Overview`, `Payroll Intelligence`, `Expense Intelligence`, `Anomalies & Alerts`, `Cost Analysis`, `Forecasts`, `Reports`, `Settings`) with global cycle-window, department, and branch filters, plus sticky Review & Audit Panel.

---

## 4. Integrations

- **Central Add-on Registry:** Gated behind `is_addon_enabled('payroll_expense_intel')` in PostgreSQL RLS, RPCs, `App.tsx`, `Sidebar.tsx`, and `ExtensionsScreen.tsx`. No payment/checkout code.
- **Notifications:** Inserts into `public.notifications` on new unresolved critical/high anomalies; sets `alert_sent_at` so repeated scans never send duplicate alerts.
- **Workflows:** **Atlas Flow was removed in migration `041` per explicit user instruction.** Rather than re-introducing Atlas Flow or a duplicate engine, `start_workflow_on_critical` optionally creates a `workflow_instances` row against an existing active Core `workflow_definitions` record (`payroll_run` / `expense_claim`).
- **Atlas Echo (parity in `scripts/local-supabase-server.mjs` and `supabase/functions/atlas-echo/index.ts`):**
  - `get_payroll_expense_intel` (calls `get_payroll_expense_intel_v2(6, NULL, NULL)`)
  - `compare_payroll_periods_intel` (calls `compare_payroll_periods`)
  - `get_reimbursement_ageing_intel` (extracts ageing, expenses, overdue threshold & Core policy rules)
  - All gated by `activeAddons.payroll_expense_intel` AND `isHr || ceo || admin`.

---

## 5. Forecasting Model
- Deterministic rolling mean over stored Core `payroll_runs` and monthly `expense_claims`.
- Marks forecasts explicitly as `ESTIMATE` with confidence tiering (`Insufficient / Low (<2 payroll runs)`, `Low (2–3 payroll runs)`, `Moderate`).
- Snapshots saved via `save_intel_forecast_snapshot()` into `intel_forecast_snapshots` for historical actual-vs-forecast variance tracking.
