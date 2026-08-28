# ATLAS — Enterprise Intranet Operating System

**Atlas** is a production-grade, real-time enterprise operating system for modern organizations — unifying People Directory, Project Velocity, Task Kanban, Realtime Channels & Discussions, Google Meet/Calendar Sync, Knowledge Base with Version History, Storage Vault, Availability/Leave Tracking, Executive Insights, and AI Intelligence.

---

## 1. Technology Stack (§₹0 First Architecture)

* **Frontend Framework**: **React 19.2**, **TypeScript 6.0**, **Vite 8.2**
* **Styling & Design System**: Custom Atlas Token Architecture ([`src/styles/tokens.css`](file:///f:/intra%20v2/src/styles/tokens.css)) with **Light / Dark / System** themes, **League Spartan** (UI), and **Libre Baskerville** (Editorial).
* **State Management**: **TanStack React Query v5** (`@tanstack/react-query`) with optimistic updates and caching.
* **Backend & Security**: **Supabase** (PostgreSQL 15+, Row Level Security, Realtime CDC Publications, Storage, Edge Functions).
* **Calendar & Conferencing**: Google Calendar & Google Meet OAuth 2.0 Integration via Supabase Edge Function (`/functions/v1/google-integration`).
* **Push Notifications**: Native Browser Web Push + Service Worker ([`public/sw.js`](file:///f:/intra%20v2/public/sw.js)) with ₹0 external provider dependency.
* **Executive Telemetry**: Client-side RFC-4180 CSV export + `@media print` high-fidelity PDF generation.
* **Testing & Quality Assurance**: **Vitest** (unit/service testing), **Playwright** (E2E browser testing), **Oxlint** (linter), **Gitleaks** (secret scanning).

---

## 2. Workspace Architecture

```
src/
├── components/          # Reusable UI cards, tables, drawers, ErrorBoundary, Logo
│   ├── ErrorBoundary.tsx          # Application & module crash recovery UI
│   ├── MarkdownViewer.tsx         # Zero-dependency rich markdown renderer
│   ├── Sidebar.tsx                # Deep Navy navigation & Light/Dark/System switcher
│   ├── TopBar.tsx                 # Breadcrumbs, universal search, quick actions
│   └── CommandPaletteModal.tsx    # ⌘K / Ctrl+K quick switcher
├── context/             # Global contexts
│   ├── AuthContext.tsx            # Supabase session & RBAC profile gate
│   ├── ThemeContext.tsx           # Light / Dark / System theme provider
│   └── ToastContext.tsx           # Reusable floating toast notification system
├── hooks/
│   └── queries/                   # Typed TanStack React Query hooks
├── lib/
│   ├── supabase.ts                # Configured Supabase JS client
│   └── realtime.ts                # Realtime subscription channel management
├── screens/             # Route screens (Code-split with React.lazy + Suspense)
│   ├── projects/                  # Split modular tabs (Milestones, Tasks, Decisions, Doubts, Members)
│   ├── meetings/                  # Split modular views (GoogleConnectionControl, Details)
│   ├── HomeScreen.tsx
│   ├── MyWorkScreen.tsx
│   ├── TaskDetailScreen.tsx
│   ├── ProjectsScreen.tsx
│   ├── KnowledgeScreen.tsx        # Rich text editor & version history modal
│   ├── InsightsScreen.tsx         # Executive KPI telemetry, CSV & PDF export
│   └── ...
└── services/            # Typed Database & Integration Service Layer
    ├── accessControlService.ts
    ├── authService.ts
    ├── tasksService.ts
    ├── meetingsService.ts
    ├── googleIntegrationService.ts
    ├── knowledgeService.ts
    ├── webPushService.ts
    └── ...

supabase/
├── functions/
│   └── google-integration/        # Google OAuth 2.0 & Meet Link Generation
└── migrations/                    # 18 Applied SQL Schema Migrations (001 - 018)
```

---

## 3. Quick Start (Local Development)

### Prerequisites
* Node.js v20+ & npm

### Installation
```bash
# Clone repository and install dependencies
npm install

# Start the local development server
npm run dev
```

The application will be available at `http://localhost:5173/`.

---

## 4. Environment Variables

Create a `.env` file in the project root:

```env
# Supabase Configuration (Public Anon Key)
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key

# Optional Google OAuth Client ID (For client-side OAuth initiation)
VITE_GOOGLE_CLIENT_ID=your-google-oauth-client-id.apps.googleusercontent.com
```

> **Security Note**: Never place `SUPABASE_SERVICE_ROLE_KEY` or `GOOGLE_CLIENT_SECRET` in `.env` or any client-side bundle. Server secrets belong exclusively in Supabase Edge Function Secrets.

---

## 5. Development & Testing Commands

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts Vite local development server |
| `npm run build` | Compiles TypeScript and builds production distribution |
| `npm run lint` | Runs fast Oxlint static analysis |
| `npm run check-secrets` | Scans codebase for accidental server secrets or private keys |
| `npm run test:unit` | Executes all Vitest unit and service test suites |
| `npm run test:e2e` | Runs Playwright browser end-to-end tests |
| `npm run preview` | Previews production build locally |

---

## 6. Realtime Subscriptions

Atlas connects to Supabase Realtime using Postgres Change Data Capture (`supabase_realtime` publication) for:
* **Tasks & Action Items**: Live Kanban sync without page refresh.
* **Task Comments**: Live conversation streaming.
* **Channels & Messages**: Instant chat messaging with full CRUD sync.
* **Notifications**: Unread count badge updates and desktop push dispatch.
* **Knowledge Document Versions**: Realtime synchronization of revisions.

---

## 7. Security & Secret Protection

* **Gitleaks Integration**: Monitored via `.gitleaks.toml` and GitHub Actions CI.
* **Row Level Security (RLS)**: Enforced across all PostgreSQL tables.
* **Zero-Trust Role Hierarchy**:
  - `super_admin`: Full organizational governance and SOC2 audit logs.
  - `admin`: User directory, security operations, and project oversight.
  - `manager`: Department insights, partnerships CRM, and leave approvals.
  - `team_lead`: Task assignments, decision formalization, and sprint milestones.
  - `employee`: Personal tasks, knowledge base, calendar, and team channels.
