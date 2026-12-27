# Atlas: the people OS for teams everywhere

Atlas is an HRMS and work OS in one place: attendance, leave, payroll (PF, PT, TDS), performance and assets, alongside projects, tasks, meetings, a calendar with gazetted holidays, a knowledge base and an executive command centre. The demo company is Indian, and so are the built-in pay rules, times (IST) and number formats (₹, lakh and crore) for now.

---

## Quick start

Requires Node.js 20+.

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173/`).

**No Supabase project?** In dev, Atlas runs on a built-in mock backend with seeded Indian data. On the sign-in page pick a demo role (Super Admin, CEO, HR, Manager, Employee, Intern); any password works. The mock never runs in production builds.

---

## Stack

- **Frontend:** React 19, TypeScript 6, Vite 8, TanStack Query 5, lucide-react
- **Design system ("Kesar"):** tokens in `src/styles/tokens.css`, components and layout kit in `src/styles/main.css`, motion helpers (`CountUp`, `ProgressRing`) in `src/components/motion.tsx`. Light, dark and match-device themes.
- **Backend:** Supabase (Postgres with RLS, Realtime, Storage, Edge Functions)
- **Quality:** Vitest, Playwright, Oxlint, a secret scanner (`npm run check-secrets`)

---

## Project layout

```
src/
├── components/        Shared UI (Sidebar, TopBar, dialogs, motion helpers)
│   └── extensions/    Leadwise and Recap add-on panels
├── context/           Auth, theme, toasts
├── data/              Types and the route directory (titles, breadcrumbs, ⌘K palette)
├── lib/               Supabase client, dev mock backend + Indian seed data, date and ₹ helpers,
│                      project health rules
├── screens/           One file per route, code-split with React.lazy
├── services/          Typed data and integration layer
└── styles/            Design tokens and component styles

supabase/
├── functions/
│   ├── google-integration/   Google Calendar + Meet sync (OAuth)
│   └── extensions/           Premium add-ons (Leadwise, Recap)
└── migrations/               001 – 031
```

---

## Environment variables

Create `.env` in the project root:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com   # optional
```

Server secrets never go in `.env`. Set them as Supabase Edge Function secrets:

| Secret | Used by |
| :--- | :--- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_TOKEN_ENCRYPTION_KEY`, `GOOGLE_REDIRECT_URI`, `APP_URL` | `google-integration` (see `GOOGLE_CLOUD_SETUP.md`) |
| `EXTENSIONS_ENCRYPTION_KEY` | `extensions`, `hirewise` — 32 random bytes, base64 (`openssl rand -base64 32`) |

---

## Premium add-ons

Admins connect add-ons from **Add-ons** in the sidebar (`/add-ons`). Each is a separate product.

| Add-on | What appears in Atlas | How it connects |
| :--- | :--- | :--- |
| **Leadwise** (partnership CRM) | Pipeline by stage and upcoming follow-ups on **Partnerships**, linking into each Leadwise account | Workspace URL + a Leadwise API key (`sm_live_…`). The `extensions` function checks the key with Leadwise's `/api/v1/organisations`, then stores it AES-256-GCM encrypted in `extension_secrets`, which the browser cannot read. Atlas sees what the key's owner sees in Leadwise. |
| **Recap** (Google Meet recording and summaries) | A Recap panel on meetings that have a Google Meet link | Workspace URL only; hands off to the Recap console. |

**Hirewise** (hiring) is connected on its own page by an admin. HR, admins, the CEO and hiring managers open it from there. From then on jobs and candidates are changed in Hirewise only; Atlas keeps referrals, applications and a read-only summary, and passes hired people to Employee Onboarding. On one computer, run `node scripts/link-hirewise.mjs` once and restart both apps. Hosted: apply migrations `086_hirewise_connection.sql` and `087_ceo_opens_hirewise.sql`, set `HIREWISE_URL`, `HIREWISE_PROVISION_SECRET` (same value on Hirewise) and `HIREWISE_CRON_SECRET`, run `supabase functions deploy hirewise --no-verify-jwt`, and schedule a `POST` with the header `x-cron-secret` once a minute.

Deploy: apply migration `031_extensions.sql`, set `EXTENSIONS_ENCRYPTION_KEY`, then `supabase functions deploy extensions`.

---

## Commands

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Dev server (mock backend if no Supabase env is set) |
| `npm run build` | Typecheck and production build |
| `npm run lint` | Oxlint |
| `npm run check-secrets` | Scan for committed secrets or private keys |
| `npm run test:unit` | Vitest unit and service tests |
| `npm run test:e2e` | Playwright end-to-end tests |
| `npm run preview` | Serve the production build |

On a heavily loaded machine Vitest workers can time out on start-up; run `npx vitest run --no-file-parallelism --maxWorkers=1`.

---

## Access model

Row Level Security is on for every table, and screens are gated by role (`src/services/accessControlService.ts`, which the router and the sidebar both read).

| Role | Typical access |
| :--- | :--- |
| `super_admin` | Everything, including Administration and add-ons |
| `ceo` | Command Centre, Insights, Partnerships |
| `admin` | People, access, audit log, add-ons |
| `hr` | HR Operations, leave, onboarding and exits |
| `manager` | Insights, Partnerships, approvals for their team |
| `team_lead`, `employee`, `intern` | Their own work, leave, calendar and knowledge base |
| `guest` | Partnerships they are a contact on |

## Ownership

Copyright © 2026 Harsh Vardhan Tripathi. All rights reserved.

Atlas is not open source. Nobody may use, copy or share it without an agreement signed by Harsh Vardhan Tripathi. Seeing the code, getting a copy or getting a login is not permission. Anyone who breaks this will face legal action. See [LICENSE](LICENSE).
