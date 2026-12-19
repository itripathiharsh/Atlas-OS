# Atlas Flow — Product Requirements Document (PRD)

**Product:** Atlas Flow (`atlas_flow` optional add-on)  
**Core Dependency:** Reuses Atlas Core `workflow_definitions`, `workflow_instances`, `workflow_delegations`, `notifications`, `tasks`, and `audit_logs`.

## Implementation Status Tracker
| Area | Status | Notes |
|---|---|---|
| Extensible trigger registry (`manual`, `record`, `scheduled`, `event`) | VERIFIED | `public.flow_trigger_registry` |
| Visual drag-and-drop builder (13 node types) | VERIFIED | `FlowCanvasBuilder.tsx` |
| Versioned workflow definitions & pre-publish validation | VERIFIED | `flow_workflow_versions`, `validate_flow_graph()` |
| Server-side conditional routing (`AND`/`OR`, numeric/text/date/status) | VERIFIED | `evaluate_flow_conditions()` |
| Single, multi-level, sequential & parallel approvals + merge | VERIFIED | `_advance_flow_execution()` |
| Active delegation & self-approval prohibition | VERIFIED | Reuses `workflow_delegations` |
| 10 ready-made editable templates | VERIFIED | `seed_flow_templates()` |
| Execution dashboard & filters | VERIFIED | `AtlasFlowScreen.tsx` |
| Execution history & visual step timeline | VERIFIED | `flow_execution_steps` |
| Failure handling, safe idempotent retry & background timers | VERIFIED | `retry_flow_execution_step()`, `process_flow_background_jobs()` |
| Workflow analytics (avg time, bottlenecks, department stats) | VERIFIED | `get_flow_analytics()` |
| Add-on entitlement gate & zero data loss on disable | VERIFIED | `is_addon_enabled('atlas_flow')` |

## 10 Built-in Templates
1. Leave Approval · 2. Expense Approval · 3. Employee Onboarding · 4. Employee Offboarding · 5. Resignation Processing · 6. Salary Revision Approval · 7. Probation Review · 8. Employee Document Verification · 9. Purchase Request · 10. General Internal Request.
