-- ==============================================================================
-- 054_remove_duplicate_atlas_hiring.sql
-- Removes the duplicate `atlas_hiring` placeholder entry from the central add-on
-- registry (`plugin_registry` / `org_plugins`). Hiring & ATS capabilities are
-- consolidated under `hirewise`.
-- ==============================================================================

BEGIN;

DELETE FROM public.org_plugins WHERE plugin_id = 'atlas_hiring';
DELETE FROM public.plugin_registry WHERE id = 'atlas_hiring';

NOTIFY pgrst, 'reload schema';

COMMIT;
