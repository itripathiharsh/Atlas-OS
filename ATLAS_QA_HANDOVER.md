# Atlas OS — QA Handover & Runbook

**Active QA Branch:** `qa/full-e2e-stabilisation`  
**Base Branch:** `feat/atlas-core-implementation` (`7e4379c`)  
**Total Migrations:** `59` (`001`–`059`)

---

## 1. Local Environment & Services

All caches, temp folders, and Playwright browsers are pinned to **`D:\`**:

```powershell
$env:TEMP = 'D:\tmp'
$env:TMP = 'D:\tmp'
$env:TMPDIR = 'D:\tmp'
$env:NPM_CONFIG_CACHE = 'D:\.cache\npm'
$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = 'D:\dev\ms-playwright\chromium_headless_shell-1243\chrome-headless-shell-win64\chrome-headless-shell.exe'
```

- **Local API Server:** `node scripts/local-supabase-server.mjs` → `http://127.0.0.1:54321` (persistent PGlite store in `.local-pgdata/`, `59` migrations tracked, reads `.env.server.local`).
- **Frontend Dev Server:** `npm run dev -- --host 127.0.0.1 --port 5173` → `http://127.0.0.1:5173`.

### Local-Only Test Credentials (`.local-pgdata/`, NEVER use in staging/prod)

| Role | Email | Password |
|---|---|---|
| Org A Super Admin | `admin@atlas.local` | `Atlas@Admin2026!` |
| Org A CEO | `ceo@atlas.local` | `Atlas@Ceo2026!` |
| Org A HR | `hr@atlas.local` | `Atlas@Hr2026!` |
| Org A Manager | `manager@atlas.local` | `Atlas@Mgr2026!` |
| Org A Employee | `employee@atlas.local` | `Atlas@Emp2026!` |
| Org B Super Admin | `admin@beta.local` | `Beta@Admin2026!` |

---

## 2. How to Re-Run Every QA Suite

```powershell
# Secret scan, lint, and production build
npm run check-secrets
npm run lint
npm run build

# Unit tests (29 files / 186 tests)
npx vitest run tests/unit --no-file-parallelism --maxWorkers=1

# Clean-DB PostgreSQL RLS, 3-Org, 42P17 recursion & perf suite (14 files / 67 tests)
npx vitest run --config vitest.db.config.ts --no-file-parallelism --maxWorkers=1

# Real Chromium Playwright E2E suite (10 tests; expects API server running on :54321)
npx playwright test
```

---

## 3. Priority Next Steps After QA Handover

1. Merge `qa/full-e2e-stabilisation` after PR review into `feat/atlas-core-implementation`.
2. Provision staging Supabase Postgres 15+ and run migrations `001`–`059`, verifying `btree_gist` (`028`), `pg_cron`, Realtime WS, and all `8` Edge Functions.
3. Rotate `GROQ_API_KEY` and configure real external provider credentials in staging secret manager.
4. Set `availability_status = 'coming_soon'` on `duedate`, `hirewise`, `pulse`, `deskly`, and `standup` (or schedule their domain implementation sprints).
5. Clean up `189` non-blocking `oxlint` warnings iteratively as modules are touched.
6. Split `finance_admin` / `payroll_admin` roles from `hr` / `admin` for enterprise segregation of duties.
