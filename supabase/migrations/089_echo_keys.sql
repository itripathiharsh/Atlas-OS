-- 089: Whose AI key Atlas Echo uses.
--      By default everyone uses the key of the Atlas owner, up to a maximum per company that only the owner can change.
--      A company can add its own Groq key instead. Then the company pays Groq, and only its own limits count.

BEGIN;

-- The key of a company, locked by the Edge Function before it gets here (AES-256-GCM). The browser can never read it.
CREATE TABLE IF NOT EXISTS public.echo_company_keys (
  organisation_id UUID PRIMARY KEY REFERENCES public.organisations(id) ON DELETE CASCADE,
  key_encrypted   TEXT NOT NULL,
  last4           TEXT NOT NULL CHECK (char_length(last4) = 4),
  added_by        UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  added_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Set when Groq stops accepting the key, for example after someone deleted it there.
  refused_at      TIMESTAMPTZ
);
ALTER TABLE public.echo_company_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.echo_company_keys FROM PUBLIC, anon, authenticated;

-- How much of the owner's key a company may use. No row means the normal amount.
CREATE TABLE IF NOT EXISTS public.echo_maximums (
  organisation_id UUID PRIMARY KEY REFERENCES public.organisations(id) ON DELETE CASCADE,
  included        BOOLEAN NOT NULL DEFAULT TRUE,
  daily_tokens    INT NOT NULL DEFAULT 250000 CHECK (daily_tokens BETWEEN 0 AND 1000000000),
  monthly_chats   INT NOT NULL DEFAULT 5000 CHECK (monthly_chats BETWEEN 0 AND 100000000),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.echo_maximums ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.echo_maximums FROM PUBLIC, anon, authenticated;

-- Whose key paid for a chat.
ALTER TABLE public.echo_usage_events ADD COLUMN IF NOT EXISTS own_key BOOLEAN NOT NULL DEFAULT FALSE;

-- What the whole company used of one of the two keys. Each key has its own limits, so each is counted by itself. A chat that failed half-way has cost tokens too, but does not count as a chat.
CREATE OR REPLACE FUNCTION public.echo_used(p_org UUID, p_own_key BOOLEAN)
RETURNS JSONB AS $$
  SELECT jsonb_build_object(
    'today_tokens', COALESCE(sum(tokens_used) FILTER (WHERE event_kind IN ('chat', 'error') AND created_at >= date_trunc('day', NOW())), 0),
    'month_chats', count(*) FILTER (WHERE event_kind = 'chat'))
  FROM public.echo_usage_events
  WHERE organisation_id = p_org AND created_at >= date_trunc('month', NOW()) AND own_key = p_own_key;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Only the server writes down what a chat used. The browser may note what people confirmed or cancelled, never tokens or chats.
CREATE OR REPLACE FUNCTION public.echo_record_use(p_user UUID, p_kind TEXT, p_conversation UUID, p_ms INT, p_prompt_tokens INT, p_completion_tokens INT, p_tokens INT, p_cost NUMERIC, p_model TEXT, p_own_key BOOLEAN, p_error_code TEXT DEFAULT NULL, p_error TEXT DEFAULT NULL)
RETURNS VOID AS $$
  INSERT INTO public.echo_usage_events (organisation_id, user_id, conversation_id, event_kind, latency_ms, prompt_tokens, completion_tokens, tokens_used, estimated_cost_usd, model_used, own_key, error_code, error_message)
  SELECT p.organisation_id, p.id, (SELECT c.id FROM public.echo_conversations c WHERE c.id = p_conversation AND c.user_id = p.id), p_kind, p_ms, p_prompt_tokens, p_completion_tokens, GREATEST(p_tokens, 0), p_cost, p_model, p_own_key, p_error_code, left(p_error, 240)
  FROM public.profiles p WHERE p.id = p_user;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

DROP POLICY IF EXISTS echo_usage_insert ON public.echo_usage_events;
CREATE POLICY echo_usage_insert ON public.echo_usage_events FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_active_user() AND public.is_echo_enabled() AND event_kind IN ('action_confirmed', 'action_cancelled', 'tool_call')
    AND COALESCE(tokens_used, 0) = 0 AND NOT own_key);

CREATE OR REPLACE FUNCTION public.echo_maximum(p_org UUID)
RETURNS JSONB AS $$
  SELECT jsonb_build_object('included', COALESCE(m.included, TRUE), 'daily_tokens', COALESCE(m.daily_tokens, 250000), 'monthly_chats', COALESCE(m.monthly_chats, 5000))
  FROM (SELECT p_org AS id) o LEFT JOIN public.echo_maximums m ON m.organisation_id = o.id;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- Everything the server needs to choose a key for one person. Null when the account is not active.
CREATE OR REPLACE FUNCTION public.echo_access(p_user UUID)
RETURNS JSONB AS $$
  SELECT jsonb_build_object(
    'org', p.organisation_id,
    'admin', p.role IN ('super_admin', 'admin'),
    'on', public.is_echo_enabled(p.organisation_id),
    'key', CASE WHEN k.organisation_id IS NOT NULL THEN jsonb_build_object('encrypted', k.key_encrypted, 'last4', k.last4, 'added_at', k.added_at, 'added_by', a.name, 'refused_at', k.refused_at) END,
    'limits', jsonb_build_object('daily_tokens', COALESCE(s.daily_token_limit, 250000), 'monthly_chats', COALESCE(s.monthly_request_limit, 5000)),
    'maximum', public.echo_maximum(p.organisation_id),
    'used_own_key', public.echo_used(p.organisation_id, TRUE),
    'used_owner_key', public.echo_used(p.organisation_id, FALSE))
  FROM public.profiles p
  LEFT JOIN public.echo_company_keys k ON k.organisation_id = p.organisation_id
  LEFT JOIN public.profiles a ON a.id = k.added_by
  LEFT JOIN public.echo_org_settings s ON s.organisation_id = p.organisation_id
  WHERE p.id = p_user AND p.account_status = 'active' AND p.organisation_id IS NOT NULL;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- The company comes from the person, never from the request, and the database checks the role again.
CREATE OR REPLACE FUNCTION public.echo_admin_org(p_user UUID)
RETURNS UUID AS $$
DECLARE v_org UUID;
BEGIN
  SELECT organisation_id INTO v_org FROM public.profiles WHERE id = p_user AND account_status = 'active' AND role IN ('super_admin', 'admin');
  IF v_org IS NULL THEN RAISE EXCEPTION 'Only an admin can change the API key.'; END IF;
  RETURN v_org;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.echo_save_key(p_user UUID, p_key_encrypted TEXT, p_last4 TEXT)
RETURNS VOID AS $$
DECLARE v_org UUID := public.echo_admin_org(p_user);
BEGIN
  INSERT INTO public.echo_company_keys (organisation_id, key_encrypted, last4, added_by) VALUES (v_org, p_key_encrypted, p_last4, p_user)
  ON CONFLICT (organisation_id) DO UPDATE SET key_encrypted = EXCLUDED.key_encrypted, last4 = EXCLUDED.last4, added_by = EXCLUDED.added_by, added_at = NOW(), refused_at = NULL;
  INSERT INTO public.audit_logs (organisation_id, actor_id, action, entity_type, entity_id, details)
  VALUES (v_org, p_user, 'ECHO_KEY_SAVED', 'addon', 'atlas_echo', jsonb_build_object('last4', p_last4));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.echo_remove_key(p_user UUID)
RETURNS VOID AS $$
DECLARE v_org UUID := public.echo_admin_org(p_user);
BEGIN
  DELETE FROM public.echo_company_keys WHERE organisation_id = v_org;
  IF FOUND THEN
    INSERT INTO public.audit_logs (organisation_id, actor_id, action, entity_type, entity_id, details)
    VALUES (v_org, p_user, 'ECHO_KEY_REMOVED', 'addon', 'atlas_echo', '{}'::jsonb);
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Groq said no. The admins hear about it once, not after every question. A key saved in the meantime is left alone.
CREATE OR REPLACE FUNCTION public.echo_key_refused(p_org UUID, p_key_encrypted TEXT)
RETURNS VOID AS $$
BEGIN
  UPDATE public.echo_company_keys SET refused_at = NOW() WHERE organisation_id = p_org AND key_encrypted = p_key_encrypted AND refused_at IS NULL;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
  SELECT p_org, id, 'Atlas Echo needs a new API key', 'Groq does not accept the saved key any more', '/add-ons?echo=key', 'echo_action', FALSE
  FROM public.profiles WHERE organisation_id = p_org AND account_status = 'active' AND role IN ('super_admin', 'admin');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DO $$
DECLARE f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY['echo_used(UUID, BOOLEAN)', 'echo_record_use(UUID, TEXT, UUID, INT, INT, INT, INT, NUMERIC, TEXT, BOOLEAN, TEXT, TEXT)', 'echo_maximum(UUID)', 'echo_access(UUID)', 'echo_admin_org(UUID)', 'echo_save_key(UUID, TEXT, TEXT)', 'echo_remove_key(UUID)', 'echo_key_refused(UUID, TEXT)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', f);
  END LOOP;
END $$;

-- For the owner of Atlas only: what every company uses of the owner's key, and how much it may use.
CREATE OR REPLACE FUNCTION public.echo_companies()
RETURNS TABLE (id UUID, name TEXT, echo_on BOOLEAN, own_key BOOLEAN, maximum JSONB, used JSONB) AS $$
BEGIN
  IF NOT public.is_product_owner() THEN RAISE EXCEPTION 'Only the owner of Atlas can do this.'; END IF;
  RETURN QUERY
  SELECT o.id, o.name::TEXT, public.is_echo_enabled(o.id), EXISTS (SELECT 1 FROM public.echo_company_keys k WHERE k.organisation_id = o.id), public.echo_maximum(o.id), public.echo_used(o.id, FALSE)
  FROM public.organisations o ORDER BY public.is_echo_enabled(o.id) DESC, o.name;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.echo_set_maximum(p_org UUID, p_included BOOLEAN, p_daily_tokens INT, p_monthly_chats INT)
RETURNS VOID AS $$
BEGIN
  IF NOT public.is_product_owner() THEN RAISE EXCEPTION 'Only the owner of Atlas can do this.'; END IF;
  INSERT INTO public.echo_maximums (organisation_id, included, daily_tokens, monthly_chats) VALUES (p_org, p_included, p_daily_tokens, p_monthly_chats)
  ON CONFLICT (organisation_id) DO UPDATE SET included = EXCLUDED.included, daily_tokens = EXCLUDED.daily_tokens, monthly_chats = EXCLUDED.monthly_chats, updated_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.echo_companies() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.echo_set_maximum(UUID, BOOLEAN, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.echo_companies() TO authenticated;
GRANT EXECUTE ON FUNCTION public.echo_set_maximum(UUID, BOOLEAN, INT, INT) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
