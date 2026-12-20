-- ==============================================================================
-- 053_remove_duplicate_atlas_ai.sql
-- Removes the duplicate `atlas_ai` placeholder entry from the central add-on
-- registry (`plugin_registry` / `org_plugins`). Atlas Echo (`atlas_echo`) is the
-- single unified AI workplace assistant across Atlas OS.
-- ==============================================================================

BEGIN;

DELETE FROM public.org_plugins WHERE plugin_id = 'atlas_ai';
DELETE FROM public.plugin_registry WHERE id = 'atlas_ai';

NOTIFY pgrst, 'reload schema';

COMMIT;
