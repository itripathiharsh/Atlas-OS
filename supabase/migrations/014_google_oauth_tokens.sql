-- ==============================================================================
-- GOOGLE OAUTH TOKEN STORAGE: 014_google_oauth_tokens.sql — PHASE 2
-- ==============================================================================
-- Server-only credential storage for the Google Calendar/Meet integration.
--
-- SECURITY MODEL:
--   • RLS enabled with ZERO policies => deny-by-default for anon AND
--     authenticated roles. The browser Supabase client can never read or
--     write a single row through PostgREST.
--   • Only the Edge Function ("google-integration") touches this table, using
--     the service-role key inside the trusted server runtime, ALWAYS scoped
--     `user_id = <verified caller from JWT>` (never client-supplied).
--   • Refresh tokens are additionally encrypted (AES-256-GCM) by the Edge
--     Function before insertion using the GOOGLE_TOKEN_ENCRYPTION_KEY secret;
--     the plaintext never touches the database.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.google_oauth_tokens (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    google_email TEXT NOT NULL,
    -- AES-256-GCM ciphertext (format: "v1.<iv_base64>.<ciphertext_base64>")
    refresh_token_encrypted TEXT NOT NULL,
    -- Access tokens are NEVER persisted; this is the expiry of the last one issued.
    token_expiry TIMESTAMPTZ,
    -- 'connected' | 'failed' (set on invalid_grant / revoked credentials)
    connection_state TEXT NOT NULL DEFAULT 'connected'
      CHECK (connection_state IN ('connected', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Deny-by-default: enable RLS and define NO policies.
ALTER TABLE public.google_oauth_tokens ENABLE ROW LEVEL SECURITY;

-- Defence in depth: revoke any default table privileges from client roles.
REVOKE ALL ON public.google_oauth_tokens FROM anon, authenticated;

-- Keep updated_at fresh.
CREATE OR REPLACE FUNCTION public.touch_google_oauth_tokens()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_touch_google_oauth_tokens ON public.google_oauth_tokens;
CREATE TRIGGER trg_touch_google_oauth_tokens
BEFORE UPDATE ON public.google_oauth_tokens
FOR EACH ROW EXECUTE FUNCTION public.touch_google_oauth_tokens();

NOTIFY pgrst, 'reload schema';
