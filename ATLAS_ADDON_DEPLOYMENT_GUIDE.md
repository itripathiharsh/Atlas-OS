# Atlas OS Add-ons — Deployment & Environment Guide

## 1. Migrations Order (Local Only Until Approved)
Apply sequentially via `supabase db push` on staging/production (never run on production without explicit approval):
- `042_onboarding_payroll_people_addons.sql`
- `043_addon_security_and_filter_hardening.sql`
- `044_fix_payroll_scan_prev_record.sql`
- `045_document_intelligence.sql`
- `046_performance_okrs.sql`
- `047_lms_learning_management.sql`
- `048_integration_hub.sql`
- `049_fix_perf_dashboard_updated_at.sql`

## 2. Edge Functions to Redeploy
```bash
supabase functions deploy atlas-echo
supabase functions deploy api-v1
supabase functions deploy webhooks-dispatcher
supabase functions deploy notifications-worker
supabase functions deploy extensions
```

## 3. External Provider Secrets (Optional — Pending Live Staging)
Set via `supabase secrets set` (never in `VITE_*`):
- `GROQ_API_KEY` (Atlas Echo & Employee Self-Service AI)
- `EXTENSIONS_ENCRYPTION_KEY` (32-byte base64 AES-256-GCM key for credential encryption)
- **WhatsApp Business API:** Meta Cloud API permanent token + Phone Number ID
- **Google Workspace:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- **Microsoft 365:** `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, `MS_TENANT_ID`
- **Slack:** Slack Bot Token or signed Incoming Webhook URL
- **External Vision OCR (optional):** pluggable provider endpoint behind `doc_intel_jobs`

## 4. Verification Before Go-Live
1. Run `npm run check-secrets && npm run lint && npm run build`.
2. Run `npx vitest run tests/unit --no-file-parallelism --maxWorkers=1`.
3. Run `npx vitest run --config vitest.db.config.ts --no-file-parallelism --maxWorkers=1`.
4. Confirm each add-on is toggled off by default for new customer organisations until activated.
5. Verify live OAuth/webhook callbacks and real provider tokens on staging before marking external connectors live.
