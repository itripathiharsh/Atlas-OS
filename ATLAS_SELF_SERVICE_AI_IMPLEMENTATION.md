# Atlas Employee Self-Service AI — Implementation Summary

**Architecture Decision:** Implemented strictly **inside Atlas Echo** (`atlas_echo`) — zero competing AI assistant, zero duplicate conversation manager, RAG, tool engine, RBAC, or LLM provider configuration.

## Reused Echo Platform Modules
- Conversation manager (`echo_conversations`, `echo_messages`)
- Context engine (screen route + role + user focus entity)
- Groq server-side tool calling & synthesis loop (`local-supabase-server.mjs` and `supabase/functions/atlas-echo/index.ts`)
- Knowledge Base / RAG (`search_company_documents`) with policy citations
- Action Confirmation Engine (explicit confirm cards before every write)
- Usage tracking, feedback ratings, admin settings, prompt versioning, and audit logging (`log_echo_action_audit`)

## Added Employee Self-Service Tools (Both Local Server & Edge Function)
- `get_my_profile_summary`: Own employment profile, code, department, branch, manager, joining/confirmation dates.
- `get_my_shift_info`: Assigned shift timings, grace period, and work hours.
- `prepare_attendance_regularisation`: Generates confirmation card → submits real row to `public.attendance_regularisations`.
- `prepare_document_request`: Generates confirmation card → opens real ticket in `public.hr_requests`.
- Conditional cross-add-on tools (exposed **only** when the corresponding add-on is enabled and role permits):
  - `get_my_doc_intel_status` (`document_intelligence`)
  - `get_my_goals_and_okrs` (`performance_okrs`)
  - `get_my_learning_status` (`atlas_learn`)
  - `get_integration_health_summary` (`integration_hub`, HR/Admin only)

## Security
- Zero direct LLM DB access; all queries pass authenticated JWT / RLS or RBAC-checked RPCs.
- Employees cannot invoke HR/Admin/CEO tools or access peers' private records.
- Every write requires explicit user confirmation and records audit logs + notifications.
