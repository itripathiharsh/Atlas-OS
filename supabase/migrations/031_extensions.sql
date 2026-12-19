-- ==============================================================================
-- PREMIUM EXTENSIONS: 031_extensions.sql
-- ==============================================================================
-- Organisation-wide add-ons (Leadwise CRM, Recap meeting intelligence).
--
--   public.org_extensions     — non-secret connection state. Every active user can
--                               read it (so screens know what is switched on); only
--                               admins can change it, and only via the Edge Function.
--   public.extension_secrets  — API keys, AES-256-GCM encrypted by the "extensions"
--                               Edge Function. RLS on with ZERO policies: the browser
--                               can never read or write it.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.org_extensions (
    extension_id TEXT PRIMARY KEY CHECK (extension_id IN ('leadwise', 'recap')),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    workspace_url TEXT,
    connected_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    connected_at TIMESTAMPTZ,
    last_sync_at TIMESTAMPTZ,
    last_sync_count INTEGER,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.org_extensions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS org_extensions_read ON public.org_extensions;
CREATE POLICY org_extensions_read ON public.org_extensions
    FOR SELECT TO authenticated
    USING (public.is_active_user());

-- No INSERT/UPDATE/DELETE policies: writes go through the Edge Function, which
-- verifies the caller is an admin before using the service role.
REVOKE INSERT, UPDATE, DELETE ON public.org_extensions FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.extension_secrets (
    extension_id TEXT PRIMARY KEY REFERENCES public.org_extensions(extension_id) ON DELETE CASCADE,
    -- "v1.<iv_base64>.<ciphertext_base64>"
    api_key_encrypted TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.extension_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.extension_secrets FROM anon, authenticated;

INSERT INTO public.org_extensions (extension_id) VALUES ('leadwise'), ('recap')
ON CONFLICT (extension_id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
