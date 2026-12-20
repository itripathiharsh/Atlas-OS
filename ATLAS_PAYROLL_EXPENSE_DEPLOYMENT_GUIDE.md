# Atlas OS — Payroll & Expense Intelligence Deployment Guide (`ATLAS_PAYROLL_EXPENSE_DEPLOYMENT_GUIDE.md`)

---

## 1. Prerequisites
- Atlas Core migrations `001` through `050` already applied (including `041` Atlas Flow removal and `042`/`044` base `payroll_expense_intel` schema).
- Supabase project or PostgreSQL 15+ database with `auth`, `public`, and `storage` schemas configured.
- No extra npm dependencies or third-party AI SDKs are required for this add-on.

---

## 2. Database Migration
Apply `supabase/migrations/051_payroll_expense_intel_v2.sql` strictly in order:
```bash
supabase db push
```
- Creates `public.intel_rules_config` (auto-backfills default thresholds for every existing organisation).
- Extends `public.intel_anomalies` non-destructively with `rule_key`, `corrective_action`, `resolution_notes`, `workflow_instance_id`, `alert_sent_at`, and `closed_at`.
- Creates `public.intel_forecast_snapshots`.
- Creates/updates RPCs: `_get_intel_rules`, `update_intel_rules_config`, `run_payroll_expense_anomaly_scan`, `review_intel_anomaly_v2`, `compare_payroll_periods`, `get_payroll_expense_intel_v2`, and `save_intel_forecast_snapshot`.
- Applies `AS RESTRICTIVE` tenant isolation RLS and revokes direct client writes from `intel_rules_config`.
- Sends `NOTIFY pgrst, 'reload schema'`.

**Rollback note:** Migration is additive; if rollback is ever required, revert `atlas-echo` Edge Function and frontend bundle first, then drop only new objects created in `051` without touching `payroll_runs`, `expense_claims`, or `intel_anomalies` historical rows.

---

## 3. Edge Function Deployment (Atlas Echo Parity)
Deploy updated `supabase/functions/atlas-echo/index.ts` so the three read-only intel tools (`get_payroll_expense_intel`, `compare_payroll_periods_intel`, `get_reimbursement_ageing_intel`) run with server-side RBAC:
```bash
supabase functions deploy atlas-echo
```
Ensure `GROQ_API_KEY` is configured as a Supabase Edge Function secret (never in `VITE_*` frontend variables).

---

## 4. Add-on Activation
1. Sign in as an organisation administrator.
2. Open **`/add-ons`**.
3. Toggle **Payroll & Expense Intelligence** ON for the target organisation.
4. Open **`/payroll-intel`** → **`Settings`** to tune thresholds, notification flags, and optional Core approval workflow triggers for critical flags.
5. Click **`Run Validation Scan`** to run the first idempotent scan.

Disabling the add-on in `/add-ons` hides navigation and blocks RPCs immediately while preserving all anomaly, review, budget, and forecast snapshot history.

---

## 5. Optional Scheduled Scanning (`pg_cron` on Production)
For automated daily/post-payroll validation scans on hosted Supabase, schedule an authorised Edge Function or service-context call invoking `run_payroll_expense_anomaly_scan()`. Because `fingerprint` uniqueness and `alert_sent_at` are idempotent, repeated schedules will not duplicate anomaly rows or notifications.

---

## 6. Post-Deployment Verification Checklist
- [ ] `payroll_expense_intel` disabled org receives `not enabled` error from `get_payroll_expense_intel_v2`.
- [ ] Employee receives `Restricted` error from `get_payroll_expense_intel_v2`.
- [ ] Department manager receives `access_scope: 'department'`, `runs: []`, and zero payroll anomalies.
- [ ] HR/CEO/Admin receives full 8-tab dashboard, period comparison, and CSV exports.
- [ ] Second anomaly scan emits `alerts_sent: 0` for previously alerted open flags.
- [ ] Confirm Core `payroll_runs` totals and `expense_claims` statuses remain unchanged after scan & review.
