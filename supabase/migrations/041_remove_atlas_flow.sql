-- ==============================================================================
-- 041_remove_atlas_flow.sql
-- Removes Atlas Flow optional add-on cleanly while preserving Central Add-on
-- Management (plugin_registry & org_plugins) and Atlas Core's workflow engine.
-- ==============================================================================

BEGIN;

-- Drop tables (and their RLS policies) before dropping helper functions
DROP TABLE IF EXISTS public.flow_execution_steps CASCADE;
DROP TABLE IF EXISTS public.flow_executions CASCADE;
DROP TABLE IF EXISTS public.flow_workflow_versions CASCADE;
DROP TABLE IF EXISTS public.flow_workflows CASCADE;
DROP TABLE IF EXISTS public.flow_trigger_registry CASCADE;

-- Drop Atlas Flow functions in dependency order
DROP FUNCTION IF EXISTS public.get_flow_analytics(INT);
DROP FUNCTION IF EXISTS public.process_flow_background_jobs();
DROP FUNCTION IF EXISTS public.retry_flow_execution_step(UUID);
DROP FUNCTION IF EXISTS public.decide_flow_approval(UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.start_flow_execution(UUID, JSONB, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public._advance_flow_execution(UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.duplicate_flow_workflow(UUID, TEXT);
DROP FUNCTION IF EXISTS public.publish_flow_workflow(UUID, UUID);
DROP FUNCTION IF EXISTS public.resolve_flow_approver(UUID, UUID, JSONB);
DROP FUNCTION IF EXISTS public.validate_flow_graph(JSONB, JSONB);
DROP FUNCTION IF EXISTS public.evaluate_flow_conditions(JSONB, JSONB);
DROP FUNCTION IF EXISTS public.evaluate_flow_rule_leaf(JSONB, JSONB);
DROP FUNCTION IF EXISTS public.seed_flow_templates(UUID);
DROP FUNCTION IF EXISTS public.is_flow_execution_participant(UUID);
DROP FUNCTION IF EXISTS public.is_flow_execution_initiator(UUID);

-- Remove Atlas Flow from Central Add-on Registry & org activation rows
DELETE FROM public.org_plugins WHERE plugin_id = 'atlas_flow';
DELETE FROM public.plugin_registry WHERE id = 'atlas_flow';

NOTIFY pgrst, 'reload schema';

COMMIT;
