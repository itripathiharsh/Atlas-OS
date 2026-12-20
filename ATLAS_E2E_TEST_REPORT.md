# Atlas OS — End-to-End (Playwright) Test Report

**Runner:** Playwright Test (`workers: 1`, headless Chromium)  
**Browser Binary:** `D:\dev\ms-playwright\chromium_headless_shell-1243\chrome-headless-shell-win64\chrome-headless-shell.exe` (via `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`)  
**Target Stack:** Live Vite dev server (`http://127.0.0.1:5173`) + live local PostgreSQL/REST server (`http://127.0.0.1:54321`, `59` migrations applied)  
**Overall Result:** **`10 passed (10)` — `0 failed` (`56.6s`)**

---

## 1. Test Cases Executed

### `tests/e2e/e2e-critical-flows.spec.ts` (`8/8` PASSED)

| # | Test Case | Duration | Outcome | Key Assertions |
|---:|---|---:|---|---|
| 1 | Login page renders brand & auth fields | `1.6s` | `PASS` | `Atlas`, `input[type="email"]`, `input[type="password"]` visible |
| 2 | Super Admin login → My Work KPIs & formatted dates | `2.3s` | `PASS` | Breadcrumb `My Work`, hero heading `Namaste, <first>`, `Due Today`/`Overdue` visible, **zero raw `T00:00:00.000Z` timestamps** (`BUG-QA-06` regression) |
| 3 | Knowledge Hub (`Policies & playbooks`) | `2.4s` | `PASS` | Heading & search input visible |
| 4 | Files & Vault (`File Hub & Enterprise Assets`) | `2.1s` | `PASS` | Heading visible |
| 5 | Settings, Theme & Security/MFA card | `3.0s` | `PASS` | `Profile`, `Appearance`, `Security, MFA` visible |
| 6 | Add-ons catalog excludes removed duplicates | `2.6s` | `PASS` | `Atlas Echo` present; `Atlas Flow` (`0`) & `Atlas Hiring` (`0`) absent |
| 7 | Announcements screen loads cleanly for Admin | `2.7s` | `PASS` | Heading rendered |
| 8 | Negative RBAC for Employee role | `3.5s` | `PASS` | Employee blocked from `/payroll-intel`, `/people-intel`, `/integrations`, and `/admin` before mount (`BUG-QA-03` regression) |

### `tests/e2e/qa-routes-and-mobile.spec.ts` (`2/2` PASSED)

| # | Test Case | Duration | Outcome | Key Assertions |
|---:|---|---:|---|---|
| 9 | Desktop (`1440×900`) 30-route sweep | `28.2s` | `PASS` | All `30/30` routes rendered headings & content; `unexpectedHttpErrors: []`; `pageErrors: []`; `consoleErrors: []` (incl. `/approvals` post-`059`!) |
| 10 | Mobile (`390×844`) overflow audit (8 routes) | `6.6s` | `PASS` | `/my-work`, `/attendance`, `/leave`, `/payroll`, `/expenses`, `/add-ons`, `/settings`, `/announcements` → **`[]` horizontal overflow** |

---

## 2. Issues Caught & Fixed During E2E Execution

1. **`BUG-QA-02` (P2):** Original spec targeted `http://localhost:5173`, deleted credentials (`alex.vance@atlasorg.internal`), and stale headings (`<h1>My Work</h1>`, `Knowledge Hub`, `Employee Profile & Settings`). Fixed and expanded to `10` tests.
2. **`BUG-QA-06` (P3):** DOM snapshot on `/my-work` revealed raw ISO timestamps (`2026-12-10T00:00:00.000Z`). Fixed via `formatShortDate()` in `src/lib/dateUtils.ts`.
3. **`BUG-QA-07` (P1 — CRITICAL):** 30-route sweep caught **4× HTTP `400`** on `/approvals` (`42P17: infinite recursion detected in policy for relation "workflow_instances"` / `"workflow_step_actions"`). Fixed in `059_fix_workflow_rls_recursion.sql` and re-verified (`0` HTTP errors!).

---

## 3. Transparently Logged Local-Shim Stubs

The Playwright sweep explicitly logged (and did NOT hide) the only non-2xx responses in the local environment:
- `ws://127.0.0.1:54321/realtime/v1/websocket` (`404` — local HTTP shim has no Phoenix Realtime WS server)
- `503 http://127.0.0.1:54321/functions/v1/google-integration` (×2 on `/meetings` — requires hosted Google OAuth Edge Function)
- `503 http://127.0.0.1:54321/functions/v1/extensions` (×2 on `/add-ons` — requires hosted Edge Function deployment)

Any other HTTP `>=400`, `pageerror`, or `console.error` strictly fails the test suite.

---

## 4. Not Covered by Local E2E (Pending Staging)

- Hosted Supabase Auth TOTP MFA QR enrollment & verification challenge
- Live OAuth callback flows (Google Calendar / Meet, Slack, Teams)
- File upload round-trip against live Supabase Storage CDN signed URLs
- Real email/SMS/WhatsApp delivery assertions
