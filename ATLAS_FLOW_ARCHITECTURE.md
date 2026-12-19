# Atlas Flow — Architecture

## Design Alignment
Atlas Flow **extends** Atlas Core's existing workflow engine rather than replacing it:
- `flow_workflows.core_workflow_id` links directly to `public.workflow_definitions(id)`.
- `flow_executions.core_instance_id` links to `public.workflow_instances(id)`.
- Approver resolution reuses `public.profiles.manager_id`, `public.departments.lead_id`, `public.roles`, and `public.workflow_delegations`.
- Side-effect nodes write directly to `public.notifications`, `public.tasks`, and `public.audit_logs`.

## Schema (`039_addon_registry_and_atlas_flow.sql`)
- `public.flow_trigger_registry`
- `public.flow_workflows`
- `public.flow_workflow_versions`
- `public.flow_executions` (unique `idempotency_key` per org)
- `public.flow_execution_steps` (unique `idempotency_token`, attempt counters, error snapshots)

All tenant tables enforce `AS RESTRICTIVE` `tenant_isolation` AND `public.is_addon_enabled('atlas_flow')`. Direct client `INSERT`/`UPDATE`/`DELETE` on `flow_executions` and `flow_execution_steps` are revoked; mutations flow strictly through audited `SECURITY DEFINER` RPCs.

## Execution & Failure Model
1. `start_flow_execution()` checks entitlement, deduplicates `idempotency_key`, resolves `start` node, and calls `_advance_flow_execution()`.
2. `_advance_flow_execution()` traverses graph edges transactionally with row locking (`FOR UPDATE`), per-node `idempotency_token`, parallel fan-out, and `merge` barrier counting.
3. Webhook nodes validate URLs via SSRF guard (`isPrivateHost` / `isPrivateWebhookHost`) and never silently succeed on failure; failed steps pause the execution as `failed` and can be safely retried via `retry_flow_execution_step()`.
4. `process_flow_background_jobs()` (invoked via `/functions/v1/atlas-flow` `action: "tick"` or UI trigger) resumes expired `delay` steps and escalates overdue `approval` steps. Immediately no-ops if `atlas_flow` is disabled.

## Edge Function Parity
- Production: [supabase/functions/atlas-flow/index.ts](supabase/functions/atlas-flow/index.ts)
- Local Dev Server: `/functions/v1/atlas-flow` in [scripts/local-supabase-server.mjs](scripts/local-supabase-server.mjs)
