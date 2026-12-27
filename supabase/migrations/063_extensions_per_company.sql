-- ==============================================================================
-- 063_extensions_per_company.sql
-- Leadwise and Recap connections were keyed by add-on only, so all companies shared one
-- connection and one API key. Each company now has its own.
-- Deploy the "extensions" Edge Function together with this migration.
-- ==============================================================================

BEGIN;

ALTER TABLE public.extension_secrets DROP CONSTRAINT IF EXISTS extension_secrets_extension_id_fkey;
ALTER TABLE public.extension_secrets DROP CONSTRAINT IF EXISTS extension_secrets_pkey;
ALTER TABLE public.org_extensions DROP CONSTRAINT IF EXISTS org_extensions_pkey;

ALTER TABLE public.org_extensions ADD CONSTRAINT org_extensions_pkey PRIMARY KEY (organisation_id, extension_id);
-- A stored key belongs to the company its connection belongs to.
UPDATE public.extension_secrets s SET organisation_id = e.organisation_id
FROM public.org_extensions e WHERE e.extension_id = s.extension_id AND s.organisation_id IS DISTINCT FROM e.organisation_id;
ALTER TABLE public.extension_secrets ADD CONSTRAINT extension_secrets_pkey PRIMARY KEY (organisation_id, extension_id);
ALTER TABLE public.extension_secrets ADD CONSTRAINT extension_secrets_connection_fkey
  FOREIGN KEY (organisation_id, extension_id) REFERENCES public.org_extensions (organisation_id, extension_id) ON DELETE CASCADE;

NOTIFY pgrst, 'reload schema';

COMMIT;
