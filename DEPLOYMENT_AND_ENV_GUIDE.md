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
| `EXTENSIONS_ENCRYPTION_KEY` | `extensions` | 32-byte base64 AES-256-GCM key for outbound connector secrets. Also used by `hirewise`, and by `atlas-echo` to lock the API key a company adds for Echo. If it changes, every saved key has to be added again. |
| `HIREWISE_URL`, `HIREWISE_PROVISION_SECRET`, `HIREWISE_CRON_SECRET` | `hirewise` | Where Hirewise runs, the secret both servers share (32+ characters), and the secret for the once-a-minute schedule. |
| `GROQ_API_KEY` | `atlas-echo`, `nexus-ai` | The Groq key of the owner of Atlas. Every company uses it, up to the maximum the owner sets in Add-ons, Configure Echo, API key. Without it, each company has to add its own key there. For local work, put it in `.env.server.local`. |
| `GROQ_MODEL` | `atlas-echo` | Optional Groq model override (defaults to `openai/gpt-oss-120b`). |

---

## 4. Deployment Sequence
1. **Apply SQL Migrations** in strict numeric order:
   ```bash
   supabase db push
   ```
   Applies every file in `supabase/migrations`, in number order. Take a backup first if the database already has records.
   Then say who owns the product, once, in the SQL editor. This person (and nobody else) gets the messages from the public contact page:
   ```sql
   INSERT INTO public.product_owners (user_id) SELECT id FROM public.profiles WHERE email = '<your sign-in email>';
   ```
2. **Deploy Edge Functions:**
   ```bash
   # --no-verify-jwt: these check their callers themselves (an API key, an invite link or a server password)
   supabase functions deploy notifications-worker --no-verify-jwt
   supabase functions deploy api-v1 --no-verify-jwt
   supabase functions deploy webhooks-dispatcher --no-verify-jwt
   supabase functions deploy onboarding-invite --no-verify-jwt
   supabase functions deploy google-integration --no-verify-jwt
   supabase functions deploy extensions
   supabase functions deploy hirewise --no-verify-jwt   # checks the session itself; the schedule has no session
   supabase functions deploy atlas-echo
   supabase functions deploy nexus-ai
   ```
3. **Turn on the background jobs:** save the values named at the top of `supabase/schedule.sql` in Supabase Vault, then run that file once in the SQL editor. It sends notifications every 2 minutes and webhooks every 5, keeps Hirewise in step every minute, and checks overdue approvals, requests and tasks.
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
   Then `wrangler deploy` (settings in `wrangler.jsonc`). Any other static host works too, with SPA fallback routing (`/* -> /index.html`).

---

## 5. API v1 & OpenAPI Spec
- OpenAPI 3.1 schema: `GET https://<ref>.supabase.co/functions/v1/api-v1/v1/openapi.json`
- Authenticated endpoints require `X-Atlas-API-Key: atl_...` (generated in `/admin → API & Plugins`; only SHA-256 hash stored).
- Endpoints: `/v1/employees`, `/v1/departments`, `/v1/attendance`, `/v1/leave`.
