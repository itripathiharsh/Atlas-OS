# Atlas OS — Payroll & Expense Intelligence Security Report (`ATLAS_PAYROLL_EXPENSE_SECURITY_REPORT.md`)

**Date:** 2026-12-20  
**Scope:** Migration `051_payroll_expense_intel_v2.sql`, `src/services/intel/*`, `src/screens/PayrollExpenseIntelScreen.tsx`, Atlas Echo tools

---

## 1. Multi-Tenant Isolation & RLS

- `public.intel_rules_config` and `public.intel_forecast_snapshots` (plus `intel_budgets`, `intel_anomalies`, `intel_anomaly_reviews` from `042`) enforce:
  - `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`
  - `AS RESTRICTIVE` `tenant_isolation` policy checking `organisation_id = public.current_org_id()` for both `USING` and `WITH CHECK`.
- Every RPC checks `public.is_addon_enabled('payroll_expense_intel', v_org)` before returning or modifying data. Disabling the add-on blocks all RPCs, reads, and UI routes immediately without deleting historical data.

---

## 2. Granular Role Access Matrix

| Capability | Employee | Dept Manager | HR / Payroll | CEO | Admin / Super Admin |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `get_payroll_expense_intel_v2` | Denied | Own-dept expense aggregates only (`runs=[]`, zero salary anomalies, no employee names) | Full org | Full org | Full org |
| `compare_payroll_periods` | Denied | Denied | Full | Full | Full |
| `run_payroll_expense_anomaly_scan` | Denied | Denied | Allowed | Allowed | Allowed |
| `review_intel_anomaly_v2` | Denied | Own-dept **expense** anomalies assigned to self only | Full | Full | Full |
| `intel_anomaly_reviews` SELECT | Denied | Own assigned expense anomaly only | Full | Full | Full |
| `update_intel_rules_config` | Denied | Denied | Allowed | Read-only | Allowed |
| `save_intel_forecast_snapshot` | Denied | Denied | Allowed | Read-only | Allowed |
| Direct write to `intel_rules_config` / `intel_anomalies` / `intel_anomaly_reviews` | Revoked | Revoked | Revoked | Revoked | Revoked |
| Echo intel tools | Hidden + denied | Hidden + denied | Allowed (add-on on) | Allowed (add-on on) | Allowed (add-on on) |

---

## 3. Financial Safety & Data Protection Verification

1. **Zero Core mutation:** No RPC or UI code performs `INSERT`/`UPDATE`/`DELETE` on `payroll_runs`, `payroll_run_items`, `payslips`, `employee_salary_assignments`, or `expense_claims`.
2. **No disbursement / payment APIs:** Zero Stripe/Razorpay/payout/auto-reject paths exist (verified via unit test regex check).
3. **No bank details exposed:** Neither `get_payroll_expense_intel_v2` nor `compare_payroll_periods` queries or returns bank account numbers, IFSC codes, PAN, Aadhaar, or UAN.
4. **CSV Formula Injection Protection:** `intelReportsService.ts` prefixes cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'`.
5. **Audit Trail:** `INTEL_RULES_UPDATED`, `INTEL_ANOMALY_SCAN_RUN`, `INTEL_ANOMALY_REVIEWED`, and `INTEL_FORECAST_SAVED` all write to immutable `public.audit_logs`.
6. **Secret Scan:** `npm run check-secrets` passed with **0 leaked server secrets**.

---

## 4. Residual Risks & Production Requirements
- Dedicated `finance` enum role is not yet separate from `hr`/`admin`/`ceo` in `profiles.role`; RBAC currently uses `is_hr() || is_ceo_or_admin()` for full financial intelligence access. Introduce a granular `finance` permission grant when Core custom-role assignments are assigned to finance staff.
- Background scheduled scans via `pg_cron` require deployment on full Supabase/PostgreSQL (local dev runs scans on demand).
- Verify live Supabase Edge Function (`atlas-echo`) deployment secrets and network policies before production rollout.
