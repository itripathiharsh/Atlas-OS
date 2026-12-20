# Atlas OS — Production Readiness Report

**Assessment Date:** 2026-12-20  
**Branch:** `qa/full-e2e-stabilisation`  
**Recommendation:** **CONDITIONAL GO — Staging Ready / Complete External Gates Before General Availability**

---

## 1. Readiness Gate Matrix

| Gate | Status | Evidence / Required Action |
|---|---|---|
| Clean Migrations (`001`–`059`) | `PASS (Local)` / `VERIFY (Hosted)` | Passed clean build & upgrade on PGlite & `.local-pgdata/`. Re-run against staging Postgres 15+ to validate `btree_gist` exclusion constraint in `028`. |
| Multi-Tenancy & RLS Isolation | `PASS` | `0` tables without RLS, `0` missing `RESTRICTIVE` tenant policy, `0` `42P17` recursions, `3`-Org negative tests pass. |
| `SECURITY DEFINER` Hardening | `PASS` | `0` functions missing `SET search_path = public` post-`058`/`059`. |
| Secret Hygiene | `PASS` | `npm run check-secrets` → `0` leaks. Rotate any API keys previously pasted in chat/dev environments before production launch. |
| Frontend XSS / URL Safety | `PASS` | `0` `dangerouslySetInnerHTML`/`innerHTML`/`eval`; `window.open` routed through `openSafeExternalUrl`. |
| RBAC Enforcement (Server + Router) | `PASS (Core Roles)` | Pre-mount `App.tsx` guards aligned with SQL RPC rules. Dedicated `finance_admin` vs `hr` split remains a roadmap enhancement for enterprise tenants. |
| Build & Code Splitting | `PASS` | `tsc -b && vite build` in `934ms`; feature routes lazy-loaded (`<15 kB` gzip per screen). |
| Automated Tests (Unit / DB / E2E) | `PASS` | `263 / 263` passing (`186` unit + `67` DB + `10` Playwright Chromium). |
| Unimplemented Add-ons Gating | **ACTION REQUIRED** | 5 config-shell add-ons (`duedate`, `hirewise`, `pulse`, `deskly`, `standup`) MUST be marked `coming_soon` / disabled in production `plugin_registry` until their domain builds ship. |
| External Edge Functions & Realtime | **BLOCKED (Staging)** | Deploy all `8` Edge Functions (`supabase/functions/*`), set secrets (`GROQ_API_KEY`, SMTP, Google OAuth, webhook signing secrets), verify Realtime WebSocket & `pg_cron` schedules. |
| Backup, Restore & Monitoring | **ACTION REQUIRED** | Enable automated PITR backups on managed Postgres, configure uptime/error monitoring (e.g. Sentry), and test one full restore drill (see `DB_MIGRATION_AND_BACKUP_GUIDE.md`). |
| Legal / Compliance Review | **ACTION REQUIRED** | Validate India statutory payroll rules (PF/ESIC/PT/TDS slabs for FY) and DPDP privacy notices with qualified legal/CA advisors before live payroll runs. |

---

## 2. Pre-Launch Blocking Checklist

1. **Provision Staging Supabase / Postgres 15+** → apply `001`–`059`, verify `btree_gist` (`028`) and `pg_cron` schedules.
2. **Deploy all 8 Edge Functions** and configure server secrets (`GROQ_API_KEY` rotated from dev key, Google OAuth, SMTP/Resend, integration tokens).
3. **Update `plugin_registry.availability_status`** to `'coming_soon'` for `duedate`, `hirewise`, `pulse`, `deskly`, `standup` (or ship their backends before exposing toggles).
4. **Verify TOTP MFA, Storage signed URLs, and Live Realtime WS** end-to-end on staging.
5. **Run CA/Payroll Parallel Run** comparing one real historical payroll month before customer disbursement.
6. **Confirm Error Observability & Zero Test Creds** (ensure `.local-pgdata` dev accounts are NEVER seeded into staging or production).
