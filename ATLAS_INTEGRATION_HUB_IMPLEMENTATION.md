# Atlas Integration Hub — Implementation Summary

**Add-on ID:** `integration_hub` · **Route:** `/integrations` · **Migration:** `048_integration_hub.sql`

## Reused Core Infrastructure (Zero Duplicate Gateway / Webhook Engine)
- `public.api_keys` (SHA-256 hashed keys for `/functions/v1/api-v1`)
- `public.webhook_subscriptions` & `public.webhook_deliveries` (HMAC-SHA256 via `webhooks-dispatcher`)
- `public.external_refs`, `public.domain_events`, `public.org_extensions`, `public.extension_secrets`

## Catalog & Truthful Connection Status
- **WhatsApp Business API** (official Meta Cloud API — no unofficial scraping): reports `pending_credentials` when server tokens are absent.
- **Tally Prime / ERP 9**: **Real working local Tally XML voucher export** (`generate_tally_payroll_export()`) generated from live Core `payroll_runs` with configurable ledger mappings and proper XML escaping (`&amp;`, `&lt;`, `&gt;`).
- **Google Workspace**, **Microsoft 365**, **Slack**: schema, event subscriptions, sync modes, conflict policy (`atlas_wins`/`external_wins`/`manual_review`), and credential-vault architecture ready; truthfully report `pending_credentials` until OAuth/Bot secrets are configured.
- **Custom REST & Webhooks**: built directly over Core API v1 and HMAC webhooks.

## Reliability & Security
- `integration_secrets` has **zero client RLS access** (`REVOKE ALL FROM anon, authenticated`).
- `integration_sync_jobs` enforces idempotency via `UNIQUE (organisation_id, idempotency_key)`, exponential backoff retry (`retry_integration_job()`), and `dead_letter` after `max_attempts`.
- `integration_execution_logs` stores redacted metadata only (no secrets/tokens/PII).

## Files
- Migration: `supabase/migrations/048_integration_hub.sql`
- Service: `src/services/integrationHubService.ts`
- Screen: `src/screens/IntegrationHubScreen.tsx`
