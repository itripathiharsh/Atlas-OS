# Atlas OS — Cross-Add-on Ecosystem Architecture (`ATLAS_CROSS_ADDON_ARCHITECTURE.md`)

**Migrations:** `042`–`052` · **Registry:** `public.plugin_registry` + `public.org_plugins` (zero duplicates)

## 1. Connected Data Flow

```mermaid
flowchart LR
  Core["Atlas Core (profiles, hr_documents, notifications, workflow_instances, expense_claims, payroll_runs)"]
  Doc["Document Intelligence (045, 052)"]
  LMS["LMS / atlas_learn (047, 052)"]
  Perf["Performance & OKRs (046, 049, 052)"]
  People["People Intelligence (042, 052)"]
  Hub["Integration Hub (048, 052)"]
  Echo["Atlas Echo (local + Edge parity)"]

  Perf -- "competency_code gaps" --> LMS
  LMS -- "assign_lms_course_for_gap / progress" --> Perf
  LMS -- "sync_lms_certificate_to_documents" --> Core
  LMS -- "doc_intel_jobs (source=lms)" --> Doc
  Doc -- "scan_doc_intel_expiries" --> Core
  Doc -- "document.expiring" --> Hub
  LMS -- "course.assigned / completed" --> Hub
  Perf -- "aggregate OKR signals" --> People
  LMS -- "aggregate training signals" --> People
  Doc -- "aggregate compliance counts" --> People
  Core -- "HR / Payroll / Expenses" --> People
  Core -- "Tally Payroll + Expense XML" --> Hub
  Echo --> Doc
  Echo --> LMS
  Echo --> Perf
  Echo --> People
  Echo --> Hub
```

## 2. Shared Infrastructure Decisions
- **Add-on Activation:** Every RPC checks `public.is_addon_enabled(plugin_id, v_org)`. Disabling a peer add-on degrades gracefully (`lms_enabled: false`, `lms_summary: null`) without breaking active add-ons or deleting data.
- **Workflow Engine Note:** **Atlas Flow was removed in migration `041` per explicit user instruction.** All automated reminder/approval workflows (`doc_intel_expiry`, critical payroll anomalies) reuse Atlas Core's built-in `workflow_definitions` / `workflow_instances` tables.
- **Echo Read-Only Cross-Add-on Tools (parity in `local-supabase-server.mjs` & `supabase/functions/atlas-echo/index.ts`):**
  - Existing: `get_people_intelligence`, `get_my_doc_intel_status`, `get_my_goals_and_okrs`, `get_my_learning_status`, `get_integration_health_summary`
  - Added in `052`: `get_lms_training_analytics`, `get_doc_expiring_summary`, `get_people_ecosystem_summary`
- **No Payment Gateways / No Microservices:** Entire ecosystem lives inside the existing React + TypeScript + Vite + Supabase/PostgreSQL modular monolith.
