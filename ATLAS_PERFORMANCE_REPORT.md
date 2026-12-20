# Atlas OS — Performance Benchmark Report

All figures below are **actual measured timings** from this QA run — zero synthetic estimates.

---

## 1. Database Scale Benchmark (`50 / 500 / 2,000` Employees, Org C)

- **Engine:** PGlite (PostgreSQL in WebAssembly, single-threaded in-process) — absolute latency on native multi-core PostgreSQL 15+ will typically be significantly lower, so these numbers represent a conservative upper bound for query plans and scaling shape.
- **Test:** `tests/db/qa_comprehensive_audit.test.ts` (post-migration `058`/`059`, with all `organisation_id`-leading indexes applied).
- **Data seeded per tier:** `auth.users` + `public.profiles` + `public.employees` + `public.attendance_logs` (today) + `public.payroll_run_items` (single run).

| Employee Scale | Seed Batch (ms) | Directory `ORDER BY joining_date DESC LIMIT 50` (ms) | Lifecycle `GROUP BY` Aggregation (ms) | Attendance Today `COUNT(*)` (ms) | Payroll Run Items `COUNT` + `SUM(gross)` (ms) |
|---:|---:|---:|---:|---:|---:|
| **50** | `45` | `7` | `6` | `5` | `7` |
| **500** | `265` | `30` | `24` | `29` | `25` |
| **2,000** | `807` | `98` | `105` | `92` | `91` |

*(Initial `058` run timings for reference: 50 → `57 / 11 / 8 / 6 / 8`; 500 → `353 / 36 / 38 / 39 / 31`; 2,000 → `1055 / 127 / 156 / 116 / 123`. Both runs show smooth linear-to-sublinear scaling with zero query explosions.)*

**Optimization Applied (`058`):** Added `24` `organisation_id`-leading B-tree indexes across all previously unindexed tenant tables (`doc_intel_*`, `echo_messages`, `integration_execution_logs`, `intel_anomaly_reviews`, `lms_*`, `onboarding_*`, `perf_*`).

**Recommendation for 5,000+ Employees:** Add cursor/keyset pagination on `/people` and `/attendance` history views and composite `(organisation_id, joining_date DESC)` index on `employees` once tenants exceed ~5,000 active records.

---

## 2. Production Bundle Size Analysis (`tsc -b && vite build` — `934ms`)

| Asset Chunk | Raw Size | Gzip Size | Notes |
|---|---:|---:|---|
| `index-*.js` (App shell + router) | `448.84 kB` | `128.73 kB` | Main shell |
| `supabase-*.js` (vendor SDK) | `243.88 kB` | `64.77 kB` | Long-cacheable vendor chunk |
| `index-*.css` | `87.83 kB` | `17.65 kB` | Kesar design system |
| `AdminScreen-*.js` | `69.40 kB` | `14.23 kB` | Lazy-loaded |
| `ProjectsScreen-*.js` | `64.08 kB` | `12.93 kB` | Lazy-loaded |
| `HROperationsScreen-*.js` | `62.93 kB` | `13.72 kB` | Lazy-loaded |
| `PayrollExpenseIntelScreen-*.js` | `60.36 kB` | `13.43 kB` | Lazy-loaded |
| `EmployeeOnboardingScreen-*.js` | `53.65 kB` | `11.67 kB` | Lazy-loaded |
| `MeetingsScreen-*.js` | `52.97 kB` | `12.06 kB` | Lazy-loaded |
| `ExtensionsScreen-*.js` | `34.94 kB` | `8.98 kB` | Lazy-loaded |
| `LandingScreen-*.css` | `33.79 kB` | `8.03 kB` | Route-scoped CSS |

Route-level code splitting keeps every feature module well under `15 kB` gzip.

---

## 3. Live Desktop Route Load Timings (`1440×900`, Local Vite + Local API)

Measured via `tests/e2e/qa-routes-and-mobile.spec.ts` (time from `page.goto()` until first visible `<h1>`/`<h2>` + `250ms` settle):

| Route | Time (ms) | Route | Time (ms) | Route | Time (ms) |
|---|---:|---|---:|---|---:|
| `/expenses` | `605` | `/approvals` | `664` | `/projects` | `927` |
| `/announcements` | `610` | `/reports` | `672` | `/lms` | `1296` |
| `/requests` | `611` | `/knowledge` | `694` | `/performance-okrs` | `1320` |
| `/settings` | `628` | `/organisation` | `744` | `/integrations` | `1361` |
| `/payroll` | `634` | `/add-ons` | `797` | `/onboarding` | `1366` |
| `/import-export` | `639` | `/calendar` | `808` | `/payroll-intel` | `1504` |
| `/my-team` | `642` | `/attendance` | `811` | `/people-intel` | `1580` |
| `/documents` | `649` | `/my-work` | `823` | `/doc-intel` | `1623` |
| `/files` | `651` | `/leave` | `841` | | |
| `/notifications` | `654` | `/admin` | `848` | | |
| `/people` | `661` | `/meetings` | `862` | | |

Notice the 7 lazy-loaded add-on screens (`/lms`..`/doc-intel`) take `~1.3–1.6s` on cold Vite dev-server module transform (expected in dev mode; production minified builds serve pre-chunked JS).
