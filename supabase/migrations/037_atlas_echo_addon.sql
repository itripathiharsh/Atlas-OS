-- ==============================================================================
-- 037_atlas_echo_addon.sql
-- Atlas Echo: Optional AI-Powered Workplace Assistant Add-on
--   - Disabled by default for every organisation (manual dev-stage entitlement)
--   - Ready for future subscription-driven entitlement (no pricing/checkout)
--   - Strict tenant isolation + strict per-user conversation privacy RLS
--   - Blocks Echo writes whenever add-on is disabled or expired
-- ==============================================================================

BEGIN;

-- 1. Entitlement-ready columns on org_plugins (no payment/pricing hardcoding)
ALTER TABLE public.org_plugins
  ADD COLUMN IF NOT EXISTS entitlement_source TEXT NOT NULL DEFAULT 'dev_manual'
    CHECK (entitlement_source IN ('dev_manual', 'subscription', 'trial')),
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

-- 2. Register Atlas Echo in plugin_registry (NOT enabled by default in org_plugins)
INSERT INTO public.plugin_registry (id, name, category, description, version, is_core, requires_secret, active)
VALUES (
  'atlas_echo',
  'Atlas Echo',
  'optional_plugin',
  'AI-powered conversational workplace assistant with role-scoped HR queries, document intelligence, streaming responses, and confirmed workflow actions.',
  '1.0.0',
  FALSE,
  TRUE,
  TRUE
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_core = FALSE,
  requires_secret = TRUE,
  active = TRUE;

-- 3. Entitlement check helper (server-side authoritative check)
CREATE OR REPLACE FUNCTION public.is_echo_enabled(p_org_id UUID DEFAULT public.current_org_id())
RETURNS BOOLEAN AS $$
BEGIN
  IF p_org_id IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.org_plugins op
    WHERE op.organisation_id = p_org_id
      AND op.plugin_id = 'atlas_echo'
      AND op.enabled = TRUE
      AND (op.expires_at IS NULL OR op.expires_at > NOW())
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 4. Admin-only manual activation/deactivation RPC (dev-stage entitlement)
CREATE OR REPLACE FUNCTION public.toggle_atlas_echo(p_enabled BOOLEAN)
RETURNS BOOLEAN AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL OR v_org IS NULL THEN
    RAISE EXCEPTION 'Authentication and organisation context required.';
  END IF;
  IF NOT public.is_admin_or_super() THEN
    RAISE EXCEPTION 'Only organisation administrators can activate or deactivate Atlas Echo.';
  END IF;

  INSERT INTO public.org_plugins (
    organisation_id, plugin_id, enabled, entitlement_source, expires_at,
    connected_by, connected_at, updated_at
  )
  VALUES (
    v_org, 'atlas_echo', p_enabled, 'dev_manual', NULL,
    v_uid, CASE WHEN p_enabled THEN NOW() ELSE NULL END, NOW()
  )
  ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    entitlement_source = 'dev_manual',
    connected_by = v_uid,
    connected_at = CASE WHEN EXCLUDED.enabled THEN NOW() ELSE org_plugins.connected_at END,
    updated_at = NOW();

  PERFORM public._write_audit_log(
    CASE WHEN p_enabled THEN 'ECHO_ADDON_ENABLED' ELSE 'ECHO_ADDON_DISABLED' END,
    'org_plugin',
    'atlas_echo',
    jsonb_build_object('enabled', p_enabled, 'entitlement_source', 'dev_manual')
  );

  RETURN p_enabled;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. Echo Conversations & Messages (strict own-user privacy + org isolation)
CREATE TABLE IF NOT EXISTS public.echo_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New conversation',
  context_route TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_echo_conv_user_updated ON public.echo_conversations(organisation_id, user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.echo_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES public.echo_conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'tool', 'system')),
  content TEXT NOT NULL,
  sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  pending_action JSONB,
  action_status TEXT NOT NULL DEFAULT 'none' CHECK (action_status IN ('none', 'awaiting_confirmation', 'confirmed', 'cancelled', 'failed')),
  tool_calls JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_echo_msg_conv_created ON public.echo_messages(conversation_id, created_at ASC);

-- Usage/audit telemetry (no raw sensitive content stored unnecessarily)
CREATE TABLE IF NOT EXISTS public.echo_usage_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversation_id UUID REFERENCES public.echo_conversations(id) ON DELETE SET NULL,
  event_kind TEXT NOT NULL CHECK (event_kind IN ('chat', 'tool_call', 'action_confirmed', 'action_cancelled', 'error')),
  tool_name TEXT,
  latency_ms INT,
  tokens_used INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_echo_usage_org_created ON public.echo_usage_events(organisation_id, created_at DESC);

-- Audit helper for Echo-initiated confirmed actions
CREATE OR REPLACE FUNCTION public.log_echo_action_audit(
  p_action TEXT,
  p_entity_type TEXT,
  p_entity_id TEXT,
  p_details JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF NOT public.is_echo_enabled() THEN
    RAISE EXCEPTION 'Atlas Echo is not enabled for this organisation.';
  END IF;
  PERFORM public._write_audit_log(
    'ECHO_' || upper(regexp_replace(p_action, '[^a-zA-Z0-9_]', '_', 'g')),
    p_entity_type,
    p_entity_id,
    COALESCE(p_details, '{}'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 6. RLS & Restrictive Tenant Isolation
DO $$
DECLARE
  v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['echo_conversations', 'echo_messages', 'echo_usage_events'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

-- Conversations: strictly own-user (admins CANNOT read other users' private chats)
CREATE POLICY echo_conv_select ON public.echo_conversations FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.is_active_user());
CREATE POLICY echo_conv_insert ON public.echo_conversations FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_active_user() AND public.is_echo_enabled());
CREATE POLICY echo_conv_update ON public.echo_conversations FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.is_active_user())
  WITH CHECK (user_id = auth.uid() AND public.is_active_user() AND public.is_echo_enabled());
CREATE POLICY echo_conv_delete ON public.echo_conversations FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND public.is_active_user());

-- Messages: strictly own-user & conversation ownership verified
CREATE POLICY echo_msg_select ON public.echo_messages FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.is_active_user());
CREATE POLICY echo_msg_insert ON public.echo_messages FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_active_user()
    AND public.is_echo_enabled()
    AND EXISTS (
      SELECT 1 FROM public.echo_conversations c
      WHERE c.id = echo_messages.conversation_id AND c.user_id = auth.uid()
    )
  );
CREATE POLICY echo_msg_update ON public.echo_messages FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.is_active_user())
  WITH CHECK (user_id = auth.uid() AND public.is_active_user() AND public.is_echo_enabled());
CREATE POLICY echo_msg_delete ON public.echo_messages FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND public.is_active_user());

-- Usage telemetry: own user can insert when enabled; admins see aggregate org rows (no prompts stored)
CREATE POLICY echo_usage_read ON public.echo_usage_events FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin_or_super());
CREATE POLICY echo_usage_insert ON public.echo_usage_events FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_active_user() AND public.is_echo_enabled());

NOTIFY pgrst, 'reload schema';

COMMIT;
