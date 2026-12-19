# Atlas OS Add-on Integration Architecture

```mermaid
flowchart TD
  REG["Central Add-on Registry (plugin_registry + org_plugins)"]
  CORE["Atlas Core (profiles, employees, tasks, it_assets, payroll_runs, expense_claims, hr_documents, hr_requests, attendance_regularisations, workflow_*, api_keys, webhook_*, notifications, audit_logs)"]

  ECHO["Atlas Echo + Employee Self-Service AI"]
  DOC["Document Intelligence (shared pipeline)"]
  ONB["Employee Onboarding"]
  PERF["Performance & OKRs"]
  LMS["LMS (atlas_learn)"]
  PEI["Payroll & Expense Intelligence"]
  PI["People Intelligence"]
  HUB["Integration Hub"]

  REG --> ECHO & DOC & ONB & PERF & LMS & PEI & PI & HUB
  ECHO -->|conditional tools| ONB & PEI & PI & DOC & PERF & LMS & HUB
  DOC -->|sync verify/reject| ONB
  DOC --> CORE
  PERF -->|competency gaps| LMS
  ONB -->|mandatory courses| LMS
  PEI -->|read-only| CORE
  PI -->|aggregate privacy-safe| CORE
  HUB -->|Tally XML, webhooks, API v1| CORE
```

## Key Reuse Rules
1. **Single Registry:** `plugin_registry` + `org_plugins` govern every add-on (`entitlement_source = 'dev_manual'`, subscription-ready with zero payment logic).
2. **Single AI Assistant:** Employee Self-Service AI lives inside `atlas_echo`.
3. **Single Document Pipeline:** `document_intelligence` feeds `hr_documents` and `onboarding_documents` without duplicating file storage.
4. **Single Core Workflow Engine:** Atlas Flow was removed in `041`; approvals continue to use Core `workflow_*` tables.
5. **Single API & Webhook Layer:** `integration_hub` extends Core `api_keys`, `webhook_subscriptions`, `webhook_deliveries`, `domain_events`, and `external_refs`.
