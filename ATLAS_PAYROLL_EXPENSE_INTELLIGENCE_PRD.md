# Atlas Payroll & Expense Intelligence — Product Requirements Document

**Add-on ID:** `payroll_expense_intel`  
**Route:** `/payroll-intel`  
**Category:** `finance_intel` (optional Atlas OS add-on, disabled by default)  
**Registry Table:** `public.plugin_registry` / `public.org_plugins`  
**Migrations:** `042_onboarding_payroll_people_addons.sql`, `043_addon_security_and_filter_hardening.sql`, `044_fix_payroll_scan_prev_record.sql`

---

## 1. Product Purpose
Payroll & Expense Intelligence is a **read-only intelligence layer** over Atlas Core's authoritative payroll and expense systems. It validates inputs, detects anomalies, flags duplicate claims, tracks reimbursement liabilities, compares periods and budgets, and provides clearly labeled financial estimates — **without ever recalculating or modifying authoritative payroll records or auto-rejecting expense claims.**

## 2. Core Data Reuse (Zero Duplicates)
- Authoritative payroll source: `public.payroll_runs`, `public.payroll_run_items`, `public.employee_salary_assignments`
- Authoritative expense source: `public.expense_claims`
- Organisation context: `public.profiles`, `public.departments`, `public.branches`
- Audit trail: `public.audit_logs`

New add-on-specific tables:
- `public.intel_budgets` (department/branch/period payroll & expense budgets)
- `public.intel_anomalies` (idempotent findings keyed by `UNIQUE (organisation_id, fingerprint)`)
- `public.intel_anomaly_reviews` (immutable status transition & reviewer audit history)

## 3. Feature Requirements & Tracker
| ID | Requirement | Status | Implementation Notes |
|---|---|---|---|
| PEI-01 | Read-only payroll validation (missing/zero basic or gross, >10% variance vs `employee_salary_assignments`, OT >25% basic, LOP deduction review) | VERIFIED | `run_payroll_expense_anomaly_scan()` |
| PEI-02 | Month-on-month payroll run swing detection (>10% gross variance) | VERIFIED | Ordered by `pay_date ASC` across `payroll_runs`; fixed PL/pgSQL `RECORD` check in `044` |
| PEI-03 | Duplicate expense claim detection (same employee + normalised title + amount) | VERIFIED | Fingerprint `exp_dup:<user>:<title>:<amount>` |
| PEI-04 | Missing receipt detection (> ₹500 without `receipt_ref` or `receipt_file_id`) | VERIFIED | Fingerprint `exp_no_rcpt:<id>` |
| PEI-05 | Policy threshold outlier flag (> ₹10,000 single claim) — never auto-rejects | VERIFIED | Fingerprint `exp_high:<id>` |
| PEI-06 | Idempotent scanning (re-running scan creates zero duplicate findings) | VERIFIED | `ON CONFLICT (organisation_id, fingerprint) DO NOTHING` |
| PEI-07 | Payroll & expense dashboards: MoM runs, department & branch spend, category breakdown, reimbursement status (pending, approved unpaid, paid, overdue >15d) | VERIFIED | `get_payroll_expense_intel_dashboard()` |
| PEI-08 | Budget vs actual tracking table (`intel_budgets`) | VERIFIED | Budgets tab in `PayrollExpenseIntelScreen.tsx` |
| PEI-09 | Clearly labeled estimates (`is_estimate: true`) with stated methodology | VERIFIED | Rolling historical averages; never presented as committed accounting figures |
| PEI-10 | Audited review workflow (`open`, `reviewed`, `valid`, `false_positive`) + immutable `intel_anomaly_reviews` | VERIFIED | Direct `INSERT`/`UPDATE`/`DELETE` revoked from `anon`/`authenticated`; RPC-only mutation |
| PEI-11 | CSV export of anomalies | VERIFIED | `payrollIntelService.exportCsv()` |
| PEI-12 | Never mutates Core `payroll_runs`, `payroll_run_items`, or `expense_claims` | VERIFIED | Verified in DB suite |
| PEI-13 | Echo tool integration (`get_payroll_expense_intel`) gated by entitlement & HR/CEO/Admin role | VERIFIED | `local-supabase-server.mjs` + `supabase/functions/atlas-echo/index.ts` |

## 4. Security & Entitlement Guarantees
- Strict `AS RESTRICTIVE tenant_isolation` + `is_addon_enabled('payroll_expense_intel')` RLS on all 3 tables.
- Restricted strictly to HR, CEO, and Admin roles (`is_hr() OR is_ceo_or_admin()`); regular employees are denied at both RLS and RPC layers.
- Direct writes to `intel_anomalies` and `intel_anomaly_reviews` are revoked; all changes go through `run_payroll_expense_anomaly_scan()` / `review_intel_anomaly()` and write to `audit_logs`.
