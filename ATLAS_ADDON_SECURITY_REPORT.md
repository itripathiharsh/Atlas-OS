# Atlas OS — Five Add-ons Security Report (`ATLAS_ADDON_SECURITY_REPORT.md`)

**Date:** 2026-12-20 · **Migrations:** `042`–`052`

## 1. Multi-Tenant & Entitlement Isolation
- Every table added in `052` (`doc_intel_categories`, `perf_continuous_feedback`, `people_workforce_plans`) enables RLS with `AS RESTRICTIVE tenant_isolation` checking `organisation_id = public.current_org_id()`.
- Every RPC checks `public.is_addon_enabled(<plugin_id>, v_org)` before returning or mutating rows. Org B (`disabled`) receives explicit errors (`not enabled`) on all tested add-ons.
- Disabling peer add-ons (`atlas_learn`) degrades `get_employee_dev_progress` and `get_people_intelligence_ecosystem_v2` safely without throwing or deleting data.

## 2. Sensitive Data Protection
- **Document Intelligence:** Sensitive fields masked via `_mask_doc_value`; pattern OCR never claims government authenticity.
- **360° Anonymity:** `perf_feedback_360_responses` remains completely revoked from `anon`/`authenticated`.
- **Continuous Feedback:** `perf_continuous_feedback` enforces `private` / `manager_and_employee` / `public` visibility via PostgreSQL RLS (verified in DB test: peer sees `0` private rows).
- **People Intelligence:** Zero individual performance reviews, zero individual resignation/flight-risk scoring, zero surveillance telemetry.
- **Integration Hub:** `integration_secrets` has zero client table access; providers without live secrets report `pending_credentials` truthfully.
- **Secret Scan:** `npm run check-secrets` PASSED with **0 leaked server secrets**.

## 3. Pending External / Production Verification
- Production Meta WhatsApp, Google Workspace, Microsoft 365, and Slack OAuth token rotation and webhook signature checks require live provider credentials.
- Hosted Supabase Edge Function (`atlas-echo`) deployment & `pg_cron` scheduling.
