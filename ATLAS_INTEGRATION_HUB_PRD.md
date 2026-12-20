# Atlas OS — Integration Hub PRD (`ATLAS_INTEGRATION_HUB_PRD.md`)

**Add-on ID:** `integration_hub` · **Route:** `/integrations` · **Migrations:** `048`, `052`  
**Core Reuse:** Sits directly over Core `api_keys`, `webhook_subscriptions`, `webhook_deliveries`, `domain_events`, `external_refs`, and `google-integration` Edge Function.

## 1. Product Purpose
Centralised connector registry, configuration UI, vaulted credential model, event fanout, field mappings, sync retry/dead-letter queue, and real Tally XML accounting exports.

## 2. Connector Honesty Policy
Providers requiring live OAuth/API secrets (`whatsapp_business`, `google_workspace`, `microsoft_365`, `slack`, `custom_rest`) truthfully remain `status = 'pending_credentials'` until server secrets are configured — **never** misrepresented as connected.

## 3. Implemented Capabilities
- **Catalog (`integration_catalog`):** WhatsApp Business (Meta Cloud API), Tally Prime / ERP 9, Google Workspace, Microsoft 365, Slack, Custom REST API.
- **Real Tally XML Accounting Exports:**
  - `generate_tally_payroll_export()` (XML-escaped journal voucher from Core `payroll_runs`)
  - `generate_tally_expense_export()` (`052`, XML-escaped journal voucher from approved Core `expense_claims`)
- **Cross-Add-on Event Fanout (`_fanout_integration_event` / `emit_addon_integration_event`, `052`):** Fans out events (`document.expiring`, `course.assigned`, `course.completed`, etc.) idempotently to subscribed `org_integrations`; logs `pending_credentials` honestly if live secrets aren't present.
- **Field Mappings & Retries:** `integration_field_mappings` creator UI, `integration_sync_jobs` idempotency + exponential backoff `retry_integration_job` + `dead_letter` status, zero-secret-leak `integration_execution_logs`.
- **Vault Security:** `integration_secrets` has **zero** client/anon/authenticated table access.
