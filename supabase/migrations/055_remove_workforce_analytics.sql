-- ==============================================================================
-- 055_remove_workforce_analytics.sql
-- Removes the duplicate `atlas_insights` (Workforce Analytics) placeholder from
-- the central add-on registry (`plugin_registry` / `org_plugins`). Workforce
-- analytics is consolidated under `people_intelligence`.
-- ==============================================================================

BEGIN;

DELETE FROM public.org_plugins WHERE plugin_id = 'atlas_insights';
DELETE FROM public.plugin_registry WHERE id = 'atlas_insights';

NOTIFY pgrst, 'reload schema';

COMMIT;
