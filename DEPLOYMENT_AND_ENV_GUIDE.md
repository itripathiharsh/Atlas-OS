# Atlas OS Core — Deployment & Environment Configuration Guide

## 1. Architecture Overview
Atlas OS Core is a **modular monolith** built on:
- **Frontend:** React 19, TypeScript 6, Vite 8, TanStack React Query
- **Backend / Database:** Supabase (PostgreSQL + Row Level Security + Storage + Realtime + Auth)
- **Serverless Workers / APIs:** Supabase Edge Functions (Deno)

All tenant data is scoped by `organisation_id` with PostgreSQL `AS RESTRICTIVE` RLS policies. No separate microservices are required.

---

## 2. Frontend Environment Variables (`.env` / Hosting Provider)
| Variable | Required | Description |
| :--- | :---: | :--- |
| `VITE_SUPABASE_URL` | **Yes** | Your Supabase project HTTPS URL (`https://<ref>.supabase.co`). |
| `VITE_SUPABASE_ANON_KEY` | **Yes** | Public anonymous key (safe for browser; RLS protects all rows). |

> **Never** expose `SUPABASE_SERVICE_ROLE_KEY`, database passwords, or provider secrets in `VITE_*` variables. Run `npm run check-secrets` before every deploy.

---

## 3. Supabase Edge Function Secrets (`supabase secrets set ...`)
| Secret | Edge Function | Purpose |
| :--- | :--- | :--- |
| `SUPABASE_URL` | All | Automatically provided on hosted Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | All | Automatically provided; used strictly after caller authz checks. |
| `NOTIFICATIONS_WORKER_SECRET` | `notifications-worker` | Shared secret header (`x-worker-secret`) for cron/queue invocation. |
| `RESEND_API_KEY` | `notifications-worker` | Email delivery provider key. If omitted, deliveries truthfully log `failed`. |
| `EMAIL_FROM` | `notifications-worker` | Verified sender address, e.g. `Atlas OS <no-reply@yourdomain.com>`. |
| `WEBHOOK_DISPATCHER_SECRET` | `webhooks-dispatcher` | Shared secret header (`x-worker-secret`) for webhook retry worker. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | `google-integration` | Optional Google Calendar/Meet OAuth credentials. |
| `EXTENSIONS_ENCRYPTION_KEY` | `extensions` | 32-byte base64 AES-256-GCM key for outbound connector secrets. |
| `GROQ_API_KEY` | `atlas-echo`, `nexus-ai` | Optional Groq AI provider key (strictly server-side). |
| `GROQ_MODEL` | `atlas-echo` | Optional Groq model override (defaults to `llama-3.3-70b-versatile`). |

---

## 4. Deployment Sequence
1. **Apply SQL Migrations** in strict numeric order:
   ```bash
   supabase db push
   ```
   Applies `001` through `036_phase4_helpdesk_api_webhooks_compliance.sql`.
2. **Deploy Edge Functions:**
   ```bash
   supabase functions deploy notifications-worker
   supabase functions deploy api-v1
   supabase functions deploy webhooks-dispatcher
   supabase functions deploy google-integration
   supabase functions deploy extensions
   supabase functions deploy atlas-echo
   supabase functions deploy nexus-ai
   ```
3. **Configure Scheduled Jobs (`pg_cron` or external scheduler):**
   - Every 1–5 min: POST `notifications-worker` with `x-worker-secret`.
   - Every 5 min: POST `webhooks-dispatcher` with `x-worker-secret`.
   - Hourly: `SELECT public.escalate_overdue_workflow_steps();` and `SELECT public.escalate_overdue_hr_requests();`.
   - Daily: `SELECT public.process_overdue_tasks();` (from `019`).
4. **Configure Auth (Supabase Dashboard → Authentication):**
   - Enable **TOTP Multi-Factor Authentication (MFA)** for users to enroll via `/settings`.
   - Set **Site URL** and redirect URLs for `/reset`, `/invite`, and `/setup`.
   - Configure custom SMTP matching `EMAIL_FROM`.
   - Optional: enable SAML 2.0 / OIDC SSO provider (Enterprise Supabase tier).
5. **Bootstrap First Super Admin:**
   Hardcoded bootstrap emails were removed in `032` (`BUG-18`). After the first operator signs up, promote them once via trusted SQL Editor:
   ```sql
   UPDATE public.profiles SET role = 'super_admin', account_status = 'active'
   WHERE email = 'founder@yourcompany.com';
   ```
6. **Build & Deploy Frontend:**
   ```bash
   npm ci && npm run lint && npm run check-secrets && npm run build
   ```
   Deploy `dist/` to Cloudflare Pages, Vercel, or Netlify with SPA fallback routing (`/* -> /index.html`).

---

## 5. API v1 & OpenAPI Spec
- OpenAPI 3.1 schema: `GET https://<ref>.supabase.co/functions/v1/api-v1/v1/openapi.json`
- Authenticated endpoints require `X-Atlas-API-Key: atl_...` (generated in `/admin → API & Plugins`; only SHA-256 hash stored).
- Endpoints: `/v1/employees`, `/v1/departments`, `/v1/attendance`, `/v1/leave`.
