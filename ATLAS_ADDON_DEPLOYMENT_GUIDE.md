# Atlas OS — Five Add-ons Deployment Guide (`ATLAS_ADDON_DEPLOYMENT_GUIDE.md`)

## 1. Prerequisites
- Atlas Core migrations `001`–`051` applied.
- Supabase / PostgreSQL 15+ database.

## 2. Database Migration
```bash
supabase db push
```
Applies `supabase/migrations/052_cross_addon_ecosystem.sql`:
- Expands `doc_intel_jobs.source_module` check to include `'lms'` and `'performance'`.
- Creates `doc_intel_categories` (9 default categories per org), `perf_continuous_feedback`, and `people_workforce_plans` with `AS RESTRICTIVE` tenant isolation.
- Installs RPCs: `reprocess_doc_intel_job`, `scan_doc_intel_expiries`, `_fanout_integration_event`, `emit_addon_integration_event`, `generate_tally_expense_export`, `sync_lms_certificate_to_documents`, `assign_lms_course_for_gap`, `get_lms_training_analytics`, `get_employee_dev_progress`, `get_people_intelligence_ecosystem_v2`.

## 3. Edge Function Deployment (Atlas Echo Parity)
```bash
supabase functions deploy atlas-echo
```
Verify `GROQ_API_KEY` is stored as a server secret (never `VITE_*`).

## 4. Optional External Provider Secrets (Integration Hub)
Set these only on hosted Supabase when activating live outbound providers:
- **WhatsApp Business Cloud API:** Meta system-user token + phone number ID
- **Google Workspace:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- **Microsoft 365:** `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_TENANT_ID`
- **Slack:** Bot token or signed incoming webhook URL

Without those credentials, connectors truthfully stay `pending_credentials` while local Tally XML exports work offline immediately.

## 5. Independent Activation
Enable/disable each add-on independently in **`/add-ons`**:
- `people_intelligence` (`/people-intel`)
- `performance_okrs` (`/performance-okrs`)
- `document_intelligence` (`/doc-intel`)
- `atlas_learn` (`/lms`)
- `integration_hub` (`/integrations`)

## 6. Post-Deployment Checklist
- [ ] Run `scan_doc_intel_expiries()` via `pg_cron` (daily) on hosted Supabase.
- [ ] Confirm disabled add-ons return `not enabled` from RPCs without deleting historical rows.
- [ ] Confirm Org B isolation across all five add-ons.
