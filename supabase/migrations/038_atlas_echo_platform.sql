-- ==============================================================================
-- 038_atlas_echo_platform.sql
-- Atlas Echo Platform Expansion (12-module complete architecture):
--   - echo_org_settings (models, fallback, limits, capabilities, role access, cost rates, notifications)
--   - echo_prompt_versions (DB-backed versioned system prompts & audited activation)
--   - echo_user_preferences (strictly own-user memory & response preferences)
--   - echo_feedback (thumbs up/down + optional QA comment per assistant message)
--   - echo_document_chunks + search_echo_knowledge() (chunked ranked FTS/hybrid RAG, RLS-bound)
--   - echo_usage_events enhancements (model, prompt/completion tokens, USD cost, error details)
--   - get_echo_analytics() admin-only aggregation RPC
--   - emit_echo_action_notification() SECURITY DEFINER notification bridge
-- ==============================================================================

BEGIN;

-- 1. Organisation-level Echo Admin Configuration & Guardrails
CREATE TABLE IF NOT EXISTS public.echo_org_settings (
  organisation_id UUID PRIMARY KEY DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  primary_model TEXT NOT NULL DEFAULT 'openai/gpt-oss-120b',
  fallback_model TEXT NOT NULL DEFAULT 'openai/gpt-oss-20b',
  daily_token_limit INT NOT NULL DEFAULT 250000 CHECK (daily_token_limit >= 1000),
  monthly_request_limit INT NOT NULL DEFAULT 5000 CHECK (monthly_request_limit >= 10),
  enabled_capabilities JSONB NOT NULL DEFAULT '{
    "briefing": true,
    "projects": true,
    "tasks": true,
    "updates": true,
    "directory": true,
    "hr": true,
    "payroll": true,
    "documents": true,
    "actions": true,
    "reports": true
  }'::jsonb,
  role_access JSONB NOT NULL DEFAULT '{
    "employee": true,
    "team_lead": true,
    "manager": true,
    "ceo": true,
    "hr": true,
    "admin": true,
    "super_admin": true
  }'::jsonb,
  notify_on_action BOOLEAN NOT NULL DEFAULT TRUE,
  cost_per_1k_input_usd NUMERIC(10,6) NOT NULL DEFAULT 0.000150 CHECK (cost_per_1k_input_usd >= 0),
  cost_per_1k_output_usd NUMERIC(10,6) NOT NULL DEFAULT 0.000600 CHECK (cost_per_1k_output_usd >= 0),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Versioned System Prompts (per organisation, audited activation & rollback)
CREATE TABLE IF NOT EXISTS public.echo_prompt_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  version INT NOT NULL,
  label TEXT NOT NULL DEFAULT 'Custom prompt',
  prompt_text TEXT NOT NULL CHECK (char_length(prompt_text) BETWEEN 10 AND 4000),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, version)
);
CREATE INDEX IF NOT EXISTS idx_echo_prompt_org_active ON public.echo_prompt_versions(organisation_id, is_active);

-- 3. Strictly Own-User Memory & Personalisation Preferences
CREATE TABLE IF NOT EXISTS public.echo_user_preferences (
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  response_style TEXT NOT NULL DEFAULT 'balanced' CHECK (response_style IN ('concise', 'balanced', 'detailed')),
  preferred_format TEXT NOT NULL DEFAULT 'auto' CHECK (preferred_format IN ('auto', 'bullets', 'tables')),
  remember_context BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 600),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (organisation_id, user_id)
);

-- 4. Response Feedback System (thumbs up/down + optional comment; never copies prompt/response text)
CREATE TABLE IF NOT EXISTS public.echo_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  message_id UUID NOT NULL REFERENCES public.echo_messages(id) ON DELETE CASCADE,
  conversation_id UUID NOT NULL REFERENCES public.echo_conversations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating IN (-1, 1)),
  comment TEXT CHECK (comment IS NULL OR char_length(comment) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (message_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_echo_feedback_org_created ON public.echo_feedback(organisation_id, created_at DESC);

-- 5. Chunked Knowledge Base Index (PostgreSQL ranked full-text RAG, zero external embedding leak)
CREATE TABLE IF NOT EXISTS public.echo_document_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('company_document', 'knowledge_document')),
  source_id UUID NOT NULL,
  doc_code TEXT,
  doc_title TEXT NOT NULL,
  doc_version TEXT,
  section_label TEXT NOT NULL DEFAULT 'Overview',
  chunk_index INT NOT NULL DEFAULT 0,
  content TEXT NOT NULL,
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(doc_title, '') || ' ' || coalesce(section_label, '') || ' ' || coalesce(content, ''))) STORED,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_echo_chunks_org ON public.echo_document_chunks(organisation_id, source_kind, source_id);
CREATE INDEX IF NOT EXISTS idx_echo_chunks_tsv ON public.echo_document_chunks USING GIN(tsv);

-- 6. Enhance echo_usage_events with cost, token split, model, and error telemetry
ALTER TABLE public.echo_usage_events
  ADD COLUMN IF NOT EXISTS model_used TEXT,
  ADD COLUMN IF NOT EXISTS prompt_tokens INT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completion_tokens INT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS estimated_cost_usd NUMERIC(10,6) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS error_code TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT;

-- 7. Chunk builder functions & triggers for automatic RAG indexing
CREATE OR REPLACE FUNCTION public.rebuild_echo_chunks_for_company_doc(p_doc_id UUID)
RETURNS VOID AS $$
DECLARE
  v_doc RECORD;
  v_part TEXT;
  v_idx INT := 0;
BEGIN
  SELECT id, organisation_id, title, summary, version INTO v_doc
  FROM public.company_documents WHERE id = p_doc_id;
  IF NOT FOUND THEN RETURN; END IF;

  DELETE FROM public.echo_document_chunks
  WHERE source_kind = 'company_document' AND source_id = p_doc_id;

  FOR v_part IN
    SELECT trim(seg) FROM regexp_split_to_table(COALESCE(v_doc.summary, ''), E'\\n{2,}|(?<=\\.)\\s+(?=[A-Z])') AS seg
    WHERE length(trim(seg)) > 0
  LOOP
    INSERT INTO public.echo_document_chunks (
      organisation_id, source_kind, source_id, doc_title, doc_version, section_label, chunk_index, content, updated_at
    ) VALUES (
      v_doc.organisation_id, 'company_document', v_doc.id, v_doc.title, 'v' || COALESCE(v_doc.version::TEXT, '1'),
      'Company Policy', v_idx, left(v_part, 900), NOW()
    );
    v_idx := v_idx + 1;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.rebuild_echo_chunks_for_kb_doc(p_doc_id UUID)
RETURNS VOID AS $$
DECLARE
  v_doc RECORD;
  v_part TEXT;
  v_idx INT := 0;
  v_section TEXT;
BEGIN
  SELECT kd.id, kd.organisation_id, kd.code, kd.title, kd.version, kd.content, COALESCE(kc.name, 'Knowledge Hub') AS category_name
  INTO v_doc
  FROM public.knowledge_documents kd
  LEFT JOIN public.knowledge_categories kc ON kc.id = kd.category_id
  WHERE kd.id = p_doc_id;
  IF NOT FOUND THEN RETURN; END IF;

  DELETE FROM public.echo_document_chunks
  WHERE source_kind = 'knowledge_document' AND source_id = p_doc_id;

  FOR v_part IN
    SELECT trim(seg) FROM regexp_split_to_table(COALESCE(v_doc.content, ''), E'\\n+') AS seg
    WHERE length(trim(seg)) > 0
  LOOP
    v_section := CASE
      WHEN v_part ~* '^(section|clause|article)\s+\d+[^:–-]*[:–-]' THEN left(split_part(v_part, '—', 1), 60)
      ELSE v_doc.category_name
    END;
    INSERT INTO public.echo_document_chunks (
      organisation_id, source_kind, source_id, doc_code, doc_title, doc_version, section_label, chunk_index, content, updated_at
    ) VALUES (
      v_doc.organisation_id, 'knowledge_document', v_doc.id, v_doc.code, v_doc.title, COALESCE(v_doc.version, 'v1.0'),
      v_section, v_idx, left(v_part, 900), NOW()
    );
    v_idx := v_idx + 1;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.trg_echo_chunk_company_doc() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.echo_document_chunks WHERE source_kind = 'company_document' AND source_id = OLD.id;
    RETURN OLD;
  END IF;
  PERFORM public.rebuild_echo_chunks_for_company_doc(NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.trg_echo_chunk_kb_doc() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.echo_document_chunks WHERE source_kind = 'knowledge_document' AND source_id = OLD.id;
    RETURN OLD;
  END IF;
  PERFORM public.rebuild_echo_chunks_for_kb_doc(NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_company_docs_echo_chunks ON public.company_documents;
CREATE TRIGGER trg_company_docs_echo_chunks
  AFTER INSERT OR UPDATE OF title, summary, version OR DELETE ON public.company_documents
  FOR EACH ROW EXECUTE FUNCTION public.trg_echo_chunk_company_doc();

DROP TRIGGER IF EXISTS trg_kb_docs_echo_chunks ON public.knowledge_documents;
CREATE TRIGGER trg_kb_docs_echo_chunks
  AFTER INSERT OR UPDATE OF title, content, version, category_id OR DELETE ON public.knowledge_documents
  FOR EACH ROW EXECUTE FUNCTION public.trg_echo_chunk_kb_doc();

-- Backfill existing documents into echo_document_chunks
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT id FROM public.company_documents LOOP
    PERFORM public.rebuild_echo_chunks_for_company_doc(r.id);
  END LOOP;
  FOR r IN SELECT id FROM public.knowledge_documents LOOP
    PERFORM public.rebuild_echo_chunks_for_kb_doc(r.id);
  END LOOP;
END $$;

-- 8. RLS & Restrictive Tenant Isolation on all new Echo tables
DO $$
DECLARE
  v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['echo_org_settings', 'echo_prompt_versions', 'echo_user_preferences', 'echo_feedback', 'echo_document_chunks'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

-- echo_org_settings: any active org member can read (runtime checks caps/role_access); only admins write
CREATE POLICY echo_settings_select ON public.echo_org_settings FOR SELECT TO authenticated
  USING (public.is_active_user());
CREATE POLICY echo_settings_insert ON public.echo_org_settings FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_or_super());
CREATE POLICY echo_settings_update ON public.echo_org_settings FOR UPDATE TO authenticated
  USING (public.is_admin_or_super())
  WITH CHECK (public.is_admin_or_super());

-- echo_prompt_versions: admins manage; server runtime reads active prompt under caller check via helper RPC
CREATE POLICY echo_prompts_admin ON public.echo_prompt_versions FOR ALL TO authenticated
  USING (public.is_admin_or_super())
  WITH CHECK (public.is_admin_or_super());

-- echo_user_preferences: strictly own-user privacy (even admins cannot read other users' memory notes)
CREATE POLICY echo_prefs_own ON public.echo_user_preferences FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.is_active_user())
  WITH CHECK (user_id = auth.uid() AND public.is_active_user());

-- echo_feedback: own-user write/read; admins read feedback rows for QA (zero chat transcripts in table)
CREATE POLICY echo_feedback_select ON public.echo_feedback FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin_or_super());
CREATE POLICY echo_feedback_insert ON public.echo_feedback FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_active_user()
    AND EXISTS (
      SELECT 1 FROM public.echo_messages m
      WHERE m.id = echo_feedback.message_id AND m.user_id = auth.uid()
    )
  );
CREATE POLICY echo_feedback_update ON public.echo_feedback FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.is_active_user())
  WITH CHECK (user_id = auth.uid() AND public.is_active_user());
CREATE POLICY echo_feedback_delete ON public.echo_feedback FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND public.is_active_user());

-- echo_document_chunks: active org members can read (tenant_isolation restricts to own org)
CREATE POLICY echo_chunks_select ON public.echo_document_chunks FOR SELECT TO authenticated
  USING (public.is_active_user());

-- 9. SECURITY DEFINER / INVOKER Helper RPCs

-- Safe runtime lookup of active org prompt text (org-scoped, never leaks other orgs)
CREATE OR REPLACE FUNCTION public.get_active_echo_prompt()
RETURNS TABLE(version INT, label TEXT, prompt_text TEXT) AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_user() THEN RETURN; END IF;
  RETURN QUERY
  SELECT pv.version, pv.label, pv.prompt_text
  FROM public.echo_prompt_versions pv
  WHERE pv.organisation_id = public.current_org_id() AND pv.is_active = TRUE
  ORDER BY pv.version DESC
  LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- Atomic audited activation of a prompt version (admin-only)
CREATE OR REPLACE FUNCTION public.activate_echo_prompt_version(p_version_id UUID)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_ver INT;
BEGIN
  IF NOT public.is_admin_or_super() THEN
    RAISE EXCEPTION 'Only organisation administrators can manage Echo prompt versions.';
  END IF;
  SELECT version INTO v_ver FROM public.echo_prompt_versions WHERE id = p_version_id AND organisation_id = v_org;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Prompt version not found in this organisation.';
  END IF;

  UPDATE public.echo_prompt_versions SET is_active = FALSE WHERE organisation_id = v_org;
  UPDATE public.echo_prompt_versions SET is_active = TRUE WHERE id = p_version_id AND organisation_id = v_org;

  PERFORM public._write_audit_log(
    'ECHO_PROMPT_ACTIVATED',
    'echo_prompt_version',
    p_version_id::TEXT,
    jsonb_build_object('version', v_ver)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Ranked chunked knowledge search (SECURITY INVOKER — 100% bound to caller's RLS!)
CREATE OR REPLACE FUNCTION public.search_echo_knowledge(p_query TEXT, p_limit INT DEFAULT 6)
RETURNS TABLE(
  source_kind TEXT,
  doc_code TEXT,
  doc_title TEXT,
  doc_version TEXT,
  section_label TEXT,
  snippet TEXT,
  rank REAL
) AS $$
DECLARE
  v_q TEXT := trim(COALESCE(p_query, ''));
  v_lim INT := GREATEST(1, LEAST(15, COALESCE(p_limit, 6)));
  v_tsq tsquery;
BEGIN
  IF v_q = '' THEN
    RETURN QUERY
    SELECT c.source_kind, c.doc_code, c.doc_title, c.doc_version, c.section_label, left(c.content, 450), 0.1::REAL
    FROM public.echo_document_chunks c
    ORDER BY c.updated_at DESC, c.chunk_index ASC
    LIMIT v_lim;
    RETURN;
  END IF;

  v_tsq := websearch_to_tsquery('english', v_q);
  RETURN QUERY
  SELECT c.source_kind, c.doc_code, c.doc_title, c.doc_version, c.section_label, left(c.content, 450),
    GREATEST(
      ts_rank_cd(c.tsv, v_tsq),
      CASE WHEN c.content ILIKE '%' || v_q || '%' OR c.doc_title ILIKE '%' || v_q || '%' THEN 0.25 ELSE 0 END
    )::REAL AS rnk
  FROM public.echo_document_chunks c
  WHERE c.tsv @@ v_tsq
     OR c.content ILIKE '%' || v_q || '%'
     OR c.doc_title ILIKE '%' || v_q || '%'
     OR c.section_label ILIKE '%' || v_q || '%'
  ORDER BY rnk DESC, c.updated_at DESC
  LIMIT v_lim;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER STABLE SET search_path = public;

-- Notification bridge for completed Echo actions (honours org notify_on_action setting)
CREATE OR REPLACE FUNCTION public.emit_echo_action_notification(
  p_title TEXT,
  p_subtitle TEXT DEFAULT NULL,
  p_link_url TEXT DEFAULT '/my-work'
)
RETURNS VOID AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_org UUID := public.current_org_id();
  v_notify BOOLEAN := TRUE;
BEGIN
  IF v_uid IS NULL OR v_org IS NULL OR NOT public.is_active_user() THEN RETURN; END IF;
  IF NOT public.is_echo_enabled(v_org) THEN RETURN; END IF;
  SELECT COALESCE(s.notify_on_action, TRUE) INTO v_notify
  FROM public.echo_org_settings s WHERE s.organisation_id = v_org;
  IF NOT COALESCE(v_notify, TRUE) THEN RETURN; END IF;

  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
  VALUES (v_org, v_uid, left(p_title, 250), left(p_subtitle, 400), p_link_url, 'echo_action', FALSE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Admin-only Echo usage, cost, error & feedback analytics RPC
CREATE OR REPLACE FUNCTION public.get_echo_analytics(p_days INT DEFAULT 30)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_since TIMESTAMPTZ := NOW() - make_interval(days => GREATEST(1, LEAST(365, COALESCE(p_days, 30))));
  v_totals JSONB;
  v_daily JSONB;
  v_tools JSONB;
  v_errors JSONB;
  v_feedback JSONB;
BEGIN
  IF NOT public.is_admin_or_super() THEN
    RAISE EXCEPTION 'Only organisation administrators can view Echo analytics.';
  END IF;

  SELECT jsonb_build_object(
    'chats', count(*) FILTER (WHERE event_kind = 'chat'),
    'tool_calls', count(*) FILTER (WHERE event_kind = 'tool_call'),
    'actions_confirmed', count(*) FILTER (WHERE event_kind = 'action_confirmed'),
    'actions_cancelled', count(*) FILTER (WHERE event_kind = 'action_cancelled'),
    'errors', count(*) FILTER (WHERE event_kind = 'error'),
    'total_tokens', COALESCE(sum(tokens_used) FILTER (WHERE event_kind = 'chat'), 0),
    'total_cost_usd', ROUND(COALESCE(sum(estimated_cost_usd) FILTER (WHERE event_kind = 'chat'), 0), 6),
    'avg_latency_ms', COALESCE(ROUND(avg(latency_ms) FILTER (WHERE event_kind = 'chat' AND latency_ms IS NOT NULL)), 0),
    'unique_users', count(DISTINCT user_id),
    'today_tokens', COALESCE(sum(tokens_used) FILTER (WHERE event_kind = 'chat' AND created_at::date = CURRENT_DATE), 0),
    'month_chats', count(*) FILTER (WHERE event_kind = 'chat' AND date_trunc('month', created_at) = date_trunc('month', NOW()))
  ) INTO v_totals
  FROM public.echo_usage_events
  WHERE organisation_id = v_org AND created_at >= v_since;

  SELECT COALESCE(jsonb_agg(row_to_json(d) ORDER BY d.day), '[]'::jsonb) INTO v_daily
  FROM (
    SELECT to_char(created_at::date, 'YYYY-MM-DD') AS day,
           count(*) FILTER (WHERE event_kind = 'chat') AS chats,
           count(*) FILTER (WHERE event_kind = 'error') AS errors,
           COALESCE(sum(tokens_used) FILTER (WHERE event_kind = 'chat'), 0) AS tokens
    FROM public.echo_usage_events
    WHERE organisation_id = v_org AND created_at >= v_since
    GROUP BY created_at::date
  ) d;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_tools
  FROM (
    SELECT tool_name, count(*)::int AS calls
    FROM public.echo_usage_events
    WHERE organisation_id = v_org AND created_at >= v_since AND event_kind = 'tool_call' AND tool_name IS NOT NULL
    GROUP BY tool_name ORDER BY calls DESC LIMIT 10
  ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(e)), '[]'::jsonb) INTO v_errors
  FROM (
    SELECT COALESCE(error_code, 'UNKNOWN') AS error_code,
           left(COALESCE(error_message, 'Unspecified error'), 180) AS error_message,
           created_at
    FROM public.echo_usage_events
    WHERE organisation_id = v_org AND created_at >= v_since AND event_kind = 'error'
    ORDER BY created_at DESC LIMIT 15
  ) e;

  SELECT jsonb_build_object(
    'positive', count(*) FILTER (WHERE rating = 1),
    'negative', count(*) FILTER (WHERE rating = -1),
    'recent', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', f.id, 'rating', f.rating, 'comment', f.comment, 'created_at', f.created_at))
      FROM (
        SELECT id, rating, comment, created_at
        FROM public.echo_feedback
        WHERE organisation_id = v_org AND created_at >= v_since
        ORDER BY created_at DESC LIMIT 20
      ) f
    ), '[]'::jsonb)
  ) INTO v_feedback
  FROM public.echo_feedback
  WHERE organisation_id = v_org AND created_at >= v_since;

  RETURN jsonb_build_object(
    'days', p_days,
    'totals', v_totals,
    'daily', v_daily,
    'top_tools', v_tools,
    'recent_errors', v_errors,
    'feedback', v_feedback
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- Seed default settings + v1 baseline prompt for all existing organisations
INSERT INTO public.echo_org_settings (organisation_id)
SELECT id FROM public.organisations
ON CONFLICT (organisation_id) DO NOTHING;

INSERT INTO public.echo_prompt_versions (organisation_id, version, label, prompt_text, is_active)
SELECT id, 1, 'Atlas Echo Default v1',
  'Be clear, factual, and role-aware. Format comparisons as compact Markdown tables, keep bullets concise, and never invent employee, leave, project, or payroll numbers.',
  TRUE
FROM public.organisations
ON CONFLICT (organisation_id, version) DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
