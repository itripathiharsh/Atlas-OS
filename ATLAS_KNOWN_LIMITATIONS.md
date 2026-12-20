# Atlas OS — Known Limitations & External Dependencies

This document records every honest limitation, out-of-scope item, and unverified external dependency remaining after `qa/full-e2e-stabilisation`. **None of these are masked as `PASS`.**

---

## 1. Config-Shell Add-ons (No Operational Backend Yet)

These 5 add-ons appear in `plugin_registry` and render `src/screens/AddonModuleScreen.tsx` (entitlement toggle + notes field only). They do NOT yet have dedicated domain tables, workflows, or reports:

1. **Duedate** (`duedate`, `/add-ons/duedate`)
2. **Hirewise** (`hirewise`, `/add-ons/hirewise`)
3. **Pulse** (`pulse`, `/add-ons/pulse`)
4. **Deskly** (`deskly`, `/add-ons/deskly`)
5. **Standup** (`standup`, `/add-ons/standup`)

## 2. Removed / Deprecated Add-ons (Intentionally Absent)

- **Atlas Flow** (`atlas_flow`) — removed per explicit user directive (`041_remove_atlas_flow.sql`).
- **Atlas AI** (`atlas_ai`) — duplicate removed (`053_remove_duplicate_atlas_ai.sql`); consolidated into `atlas_echo`.
- **Atlas Hiring** (`atlas_hiring`) — duplicate removed (`054_remove_duplicate_atlas_hiring.sql`); consolidated into `hirewise`.
- **Workforce Analytics** (`atlas_insights`) — duplicate removed (`055_remove_workforce_analytics.sql`); consolidated into `people_intelligence`.

## 3. Infrastructure & Hosting Differences (Local Shim vs Managed Supabase)

- **Supabase Realtime WebSockets:** `scripts/local-supabase-server.mjs` implements HTTP REST/RPC/Auth/Storage/Echo endpoints only; Phoenix WebSocket Realtime (`ws://127.0.0.1:54321/realtime/v1/websocket`) returns `404` locally. Live multi-user realtime updates require full Supabase (Docker or cloud).
- **Stubbed Edge Functions locally:** `/functions/v1/extensions` and `/functions/v1/google-integration` return `503` locally with an explicit message noting hosted deployment is required.
- **`btree_gist` Exclusion Constraint (`028`):** PGlite WASM omits the `btree_gist` contrib module; the `pgHarness` test loader bypasses that single `ALTER TABLE ... ADD CONSTRAINT` statement. Must be verified directly on PostgreSQL 15+ / Supabase.
- **`pg_cron` Scheduled Workers:** Background workers (`notifications-worker`, `webhooks-dispatcher`, scheduled expiry alerts) require hosted `pg_cron` or an external scheduler calling the Edge Functions.
- **PGlite Scale Fidelity:** DB benchmarks (`50 / 500 / 2,000` employees) ran in single-threaded WASM PGlite; native Postgres query latency and concurrent multi-connection locking (`SELECT ... FOR UPDATE`) must be load-tested in staging.

## 4. External Providers Requiring Live Credentials

- **Email / SMTP / Resend** (welcome emails, payslip alerts, approval digests)
- **SMS / WhatsApp Business API**
- **Google Cloud OAuth** (Google Calendar / Meet sync)
- **Slack / Microsoft Teams** notifications & slash commands
- **Tally / Zoho Books / QuickBooks / Razorpay / Banking APIs** (payroll export XML/CSV generation works locally; live API sync & real disbursements unverified)
- **Biometric / GPS Hardware Attendance Feeds**
- **External OCR / Document Extraction Providers** (Document Intelligence local hash/text extraction & review workflow works; cloud OCR vendor adapter needs keys)
- **Groq API Key Rotation:** Local development server loads `GROQ_API_KEY` from untracked `.env.server.local`; **rotate the key before staging/production deployment** because it was shared in a development chat session.

## 5. Minor Technical Debt (Non-Blocking)

- **`oxlint` Warnings:** `189` pre-existing lint warnings (`0` errors), mostly unused imports and React Compiler `set-state-in-effect` hints.
- **Role Granularity:** Dedicated `finance_admin` / `payroll_admin` database enum roles are not yet split from `hr` / `admin` / `ceo`.
- **Console Header Cosmetic:** `qa_comprehensive_audit.test.ts` prints `=== QA CATALOG AUDIT (001..058) ===` although it actually loads and asserts through migration `059`.
- **Scale Beyond 5,000 Employees:** Recommend adding keyset pagination and composite `(organisation_id, joining_date DESC)` index on `employees` once tenant sizes exceed ~5,000.
