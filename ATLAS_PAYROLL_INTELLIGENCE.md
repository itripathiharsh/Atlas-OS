# Atlas OS — Payroll Intelligence (`ATLAS_PAYROLL_INTELLIGENCE.md`)

**Add-on ID:** `payroll_expense_intel`  
**Route:** `/payroll-intel` → `Payroll Intelligence` tab  
**Migration:** `051_payroll_expense_intel_v2.sql` (builds on `042_onboarding_payroll_people_addons.sql`)  
**Role Scope:** `hr`, `ceo`, `admin`, `super_admin` (hidden from department managers & employees)

---

## 1. Purpose & Financial Safety Boundary

Payroll Intelligence is a **read-only decision-support and monitoring layer** over Atlas Core payroll tables (`payroll_runs`, `payroll_run_items`, `employee_salary_assignments`, `payslips`). It:

- **NEVER** modifies salary structures, payroll calculations, payroll run items, or payslips.
- **NEVER** approves, locks, or disburses payroll runs.
- **NEVER** duplicates Core payroll engine math or statutory PF/ESI/PT/TDS calculators.
- Leaves all corrections to authorized Atlas Core HR/Payroll workflows.

---

## 2. Capabilities Implemented

### 2.1 Payroll Validation Rules (Configurable per Organisation)
All thresholds reside in `public.intel_rules_config` and are editable through the `Settings` tab (`update_intel_rules_config`, audit-logged as `INTEL_RULES_UPDATED`):

| Rule Key | Default | Category | Severity | What It Detects |
| :--- | :---: | :--- | :---: | :--- |
| `duplicate_payroll_item` | Exact | `duplicate_payroll_entry` | Critical | Employee appears >1 time in a single `payroll_run_id` |
| `duplicate_payroll_run` | Exact | `duplicate_payroll_run` | Critical | Multiple `payroll_runs` share the same `period` label |
| `missing_component` | `<= 0` | `missing_component` | Critical | Zero/negative `basic` or `gross_earnings` in a run item |
| `salary_variance_pct` | `10%` | `salary_increase` | High | `gross_earnings` exceeds active `employee_salary_assignments` gross by > threshold |
| `salary_drop_pct` | `10%` | `salary_drop` | High | `gross_earnings` drops below active salary structure by > threshold |
| `ot_basic_pct` | `25%` | `unusual_overtime` | High | `overtime_pay` exceeds configured % of monthly basic |
| `deduction_gross_pct` | `50%` | `unusual_deduction` | High | Combined `epf_employee + esi_employee + tds_deduction + other_deductions` exceeds % of gross |
| `lop_alert_days` | `1` day | `lop_change` | Low | Loss-of-pay days >= configured threshold |
| `mom_run_variance_pct` | `10%` | `period_variance` | Medium | Total gross payroll shifted > threshold vs previous cycle |
| `dept_payroll_spike_pct` | `15%` | `department_payroll_spike` | High | Department gross shifted > threshold between latest two cycles |

### 2.2 Month-on-Month / Period Comparison
RPC `public.compare_payroll_periods(p_period_a, p_period_b)` returns:
- Run-level `gross_diff`, `gross_pct`, `net_diff`, `tax_diff`, `headcount_diff`.
- Department-level deltas (`department_deltas`).
- Employee-level movements (`joined`, `exited`, `continuing`) with `gross_diff`, `ot_diff`, `lop_diff` (strictly restricted to HR/CEO/Admin).

### 2.3 Anomaly Review Lifecycle
RPC `public.review_intel_anomaly_v2` supports:
- Statuses: `open`, `reviewed`, `valid`, `confirmed_issue`, `false_positive`, `closed`.
- Reviewer assignment (`assigned_reviewer_id`), `corrective_action`, and resolution notes.
- Append-only transition audit trail in `public.intel_anomaly_reviews` + `public.audit_logs`.

### 2.4 Reports & CSV Exports
Via `src/services/intel/intelReportsService.ts` (formula-injection protected `csvCell`):
- Payroll Validation Report
- Month-on-Month Comparison CSV
- Department Payroll Report
- Salary Component Analysis
- Deductions & Overtime Report
- Anomalies & Alerts Export

---

## 3. Service Module
- `src/services/intel/payrollAnalysisService.ts`
- `src/services/intel/anomalyService.ts`
- `src/services/intel/intelReportsService.ts`
