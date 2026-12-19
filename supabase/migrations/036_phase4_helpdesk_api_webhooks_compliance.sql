-- ==============================================================================
-- 036_phase4_helpdesk_api_webhooks_compliance.sql
-- Phase 4: HR Helpdesk, Import Jobs, Data-Driven Plugin Registry, API Keys,
--          Outbound Webhooks, Standalone Tasks, Retention & DPDP Compliance
-- ==============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Standalone HR Tasks (WFL-10.3-01)
-- --------------------------------------------------------------------------
ALTER TABLE public.tasks ALTER COLUMN project_id DROP NOT NULL;

DROP POLICY IF EXISTS "HR standalone tasks manage" ON public.tasks;
CREATE POLICY "HR standalone tasks manage"
  ON public.tasks FOR ALL TO authenticated
  USING (project_id IS NULL AND (public.is_hr() OR public.is_manager_or_above() OR assignee_id = auth.uid()))
  WITH CHECK (project_id IS NULL AND (public.is_hr() OR public.is_manager_or_above()));

-- --------------------------------------------------------------------------
-- 2. HR Helpdesk & Service Requests (HLP-11.1-01..04)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hr_request_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  sla_hours INT NOT NULL DEFAULT 48,
  default_owner_role TEXT NOT NULL DEFAULT 'hr_admin',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (organisation_id, code)
);

CREATE TABLE IF NOT EXISTS public.hr_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  ticket_code TEXT NOT NULL,
  requester_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.hr_request_categories(id) ON DELETE SET NULL,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'waiting_on_employee', 'resolved', 'closed', 'escalated')),
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  resolution_note TEXT,
  workflow_instance_id UUID REFERENCES public.workflow_instances(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, ticket_code)
);

CREATE TABLE IF NOT EXISTS public.hr_request_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES public.hr_requests(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  is_internal BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.hr_ticket_counters (
  organisation_id UUID PRIMARY KEY REFERENCES public.organisations(id) ON DELETE CASCADE,
  next_seq INT NOT NULL DEFAULT 1
);

CREATE OR REPLACE FUNCTION public.assign_hr_ticket_code()
RETURNS TRIGGER AS $$
DECLARE
  v_seq INT;
  v_sla INT := 48;
BEGIN
  INSERT INTO public.hr_ticket_counters (organisation_id, next_seq) VALUES (NEW.organisation_id, 1) ON CONFLICT (organisation_id) DO NOTHING;
  UPDATE public.hr_ticket_counters SET next_seq = next_seq + 1 WHERE organisation_id = NEW.organisation_id RETURNING next_seq - 1 INTO v_seq;
  IF NEW.ticket_code IS NULL OR trim(NEW.ticket_code) = '' THEN
    NEW.ticket_code := 'HRQ-' || lpad(v_seq::text, 4, '0');
  END IF;
  IF NEW.due_at IS NULL THEN
    IF NEW.category_id IS NOT NULL THEN
      SELECT COALESCE(sla_hours, 48) INTO v_sla FROM public.hr_request_categories WHERE id = NEW.category_id;
    END IF;
    NEW.due_at := NOW() + make_interval(hours => GREATEST(v_sla, 4));
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_hr_request_code ON public.hr_requests;
CREATE TRIGGER trg_hr_request_code
  BEFORE INSERT ON public.hr_requests
  FOR EACH ROW EXECUTE FUNCTION public.assign_hr_ticket_code();

CREATE OR REPLACE FUNCTION public.escalate_overdue_hr_requests()
RETURNS INT AS $$
DECLARE
  v_count INT;
BEGIN
  WITH upd AS (
    UPDATE public.hr_requests
    SET status = 'escalated', updated_at = NOW()
    WHERE status IN ('open', 'in_progress') AND due_at IS NOT NULL AND due_at < NOW()
    RETURNING id
  )
  SELECT count(*) INTO v_count FROM upd;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.escalate_overdue_hr_requests() FROM PUBLIC, anon, authenticated;

INSERT INTO public.hr_request_categories (organisation_id, code, name, sla_hours) VALUES
  ('00000000-0000-4000-8000-000000000001', 'employment_letter', 'Employment Verification Letter', 48),
  ('00000000-0000-4000-8000-000000000001', 'salary_certificate', 'Salary Certificate', 72),
  ('00000000-0000-4000-8000-000000000001', 'profile_correction', 'Employee Information Correction', 24),
  ('00000000-0000-4000-8000-000000000001', 'asset_allocation', 'IT Asset Allocation', 72),
  ('00000000-0000-4000-8000-000000000001', 'general_hr_query', 'General HR Query', 48)
ON CONFLICT (organisation_id, code) DO NOTHING;

-- --------------------------------------------------------------------------
-- 3. Bulk Import / Export Jobs (IMP-17.1-01..03, EMP-3.1-03..04)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL CHECK (job_type IN ('employees', 'holidays', 'departments', 'attendance')),
  filename TEXT NOT NULL,
  total_rows INT NOT NULL DEFAULT 0,
  valid_rows INT NOT NULL DEFAULT 0,
  error_rows INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'validated' CHECK (status IN ('validated', 'committed', 'failed')),
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.import_job_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES public.import_jobs(id) ON DELETE CASCADE,
  row_number INT NOT NULL,
  raw_data JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('valid', 'error', 'imported')),
  error_message TEXT
);

-- --------------------------------------------------------------------------
-- 4. Data-Driven Plugin Registry (MTN-19.1-03, INT-18.1-04)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plugin_registry (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '1.0.0',
  is_core BOOLEAN NOT NULL DEFAULT FALSE,
  requires_secret BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.org_plugins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  plugin_id TEXT NOT NULL REFERENCES public.plugin_registry(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  connected_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  connected_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, plugin_id)
);

INSERT INTO public.plugin_registry (id, name, category, description, is_core, requires_secret) VALUES
  ('leadwise', 'Leadwise CRM', 'integration', 'External CRM partnership sync', FALSE, TRUE),
  ('recap', 'Recap Intelligence', 'integration', 'Meeting summaries and transcript links', FALSE, FALSE),
  ('atlas_hiring', 'Atlas Hiring', 'optional_plugin', 'Advanced ATS and recruitment workflows', FALSE, FALSE),
  ('hirewise', 'Hirewise', 'optional_plugin', 'Public careers portal and referrals', FALSE, FALSE),
  ('pulse', 'Pulse', 'optional_plugin', 'Anonymous employee engagement surveys', FALSE, FALSE),
  ('standup', 'Standup', 'optional_plugin', 'Async daily check-ins', FALSE, FALSE),
  ('duedate', 'Duedate', 'optional_plugin', 'Advanced statutory compliance calendar', FALSE, FALSE),
  ('deskly', 'Deskly', 'optional_plugin', 'Desk, meeting room and visitor management', FALSE, FALSE),
  ('atlas_ai', 'Atlas AI', 'optional_plugin', 'Advanced HR AI assistant', FALSE, TRUE),
  ('atlas_flow', 'Atlas Flow', 'optional_plugin', 'Visual workflow automation builder', FALSE, FALSE),
  ('atlas_learn', 'Atlas Learn', 'optional_plugin', 'Learning management system', FALSE, FALSE),
  ('atlas_insights', 'Atlas Insights', 'optional_plugin', 'Executive workforce intelligence', FALSE, FALSE)
ON CONFLICT (id) DO NOTHING;

-- Backfill org_plugins from legacy org_extensions
INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled, connected_by, connected_at, config)
SELECT e.organisation_id, e.extension_id, e.enabled, e.connected_by, e.connected_at,
  jsonb_build_object('workspace_url', e.workspace_url, 'last_sync_at', e.last_sync_at)
FROM public.org_extensions e
ON CONFLICT (organisation_id, plugin_id) DO NOTHING;

-- --------------------------------------------------------------------------
-- 5. API Keys (Hashed!), Webhooks & External Refs (INT-18.1-01..03)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  scopes TEXT[] NOT NULL DEFAULT ARRAY['employees:read']::text[],
  rate_limit_per_min INT NOT NULL DEFAULT 60,
  expires_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.webhook_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  events TEXT[] NOT NULL,
  signing_secret_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES public.webhook_subscriptions(id) ON DELETE CASCADE,
  event_id UUID REFERENCES public.domain_events(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'delivered', 'failed')),
  http_status INT,
  attempts INT NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ,
  last_error TEXT,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.external_refs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  external_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, provider, entity_type, external_id)
);

-- --------------------------------------------------------------------------
-- 6. DPDP Privacy, Consent, Retention & DSAR Requests (NFR-22.1-06)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.retention_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  data_category TEXT NOT NULL,
  retention_days INT NOT NULL CHECK (retention_days >= 30),
  action TEXT NOT NULL DEFAULT 'archive' CHECK (action IN ('archive', 'anonymise', 'delete')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (organisation_id, data_category)
);

CREATE TABLE IF NOT EXISTS public.privacy_consents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL,
  granted BOOLEAN NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.dsar_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  request_type TEXT NOT NULL CHECK (request_type IN ('export', 'erasure', 'correction')),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'rejected')),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- --------------------------------------------------------------------------
-- 7. RLS & Restrictive Tenant Isolation for All Phase 4 Tables
-- --------------------------------------------------------------------------
ALTER TABLE public.plugin_registry ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS plugin_registry_read ON public.plugin_registry;
CREATE POLICY plugin_registry_read ON public.plugin_registry FOR SELECT TO authenticated USING (TRUE);

DO $$
DECLARE
  v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY[
    'hr_request_categories', 'hr_requests', 'hr_request_comments',
    'import_jobs', 'import_job_rows', 'org_plugins',
    'api_keys', 'webhook_subscriptions', 'webhook_deliveries', 'external_refs',
    'retention_policies', 'privacy_consents', 'dsar_requests'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(organisation_id)', 'idx_' || v_t || '_org', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

CREATE POLICY hr_req_cats_read ON public.hr_request_categories FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY hr_req_cats_write ON public.hr_request_categories FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());

CREATE POLICY hr_requests_read ON public.hr_requests FOR SELECT TO authenticated USING (requester_id = auth.uid() OR assigned_to = auth.uid() OR public.is_hr());
CREATE POLICY hr_requests_insert ON public.hr_requests FOR INSERT TO authenticated WITH CHECK (requester_id = auth.uid() AND public.is_active_user());
CREATE POLICY hr_requests_update ON public.hr_requests FOR UPDATE TO authenticated USING (requester_id = auth.uid() OR assigned_to = auth.uid() OR public.is_hr()) WITH CHECK (requester_id = auth.uid() OR assigned_to = auth.uid() OR public.is_hr());

CREATE POLICY hr_req_comments_read ON public.hr_request_comments FOR SELECT TO authenticated
  USING ((NOT is_internal AND EXISTS (SELECT 1 FROM public.hr_requests r WHERE r.id = hr_request_comments.request_id AND r.requester_id = auth.uid())) OR public.is_hr());
CREATE POLICY hr_req_comments_insert ON public.hr_request_comments FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid() AND (public.is_hr() OR (NOT is_internal AND EXISTS (SELECT 1 FROM public.hr_requests r WHERE r.id = hr_request_comments.request_id AND r.requester_id = auth.uid()))));

CREATE POLICY import_jobs_hr ON public.import_jobs FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());
CREATE POLICY import_rows_hr ON public.import_job_rows FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());

CREATE POLICY org_plugins_read ON public.org_plugins FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY org_plugins_admin_write ON public.org_plugins FOR ALL TO authenticated USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());

CREATE POLICY api_keys_admin ON public.api_keys FOR ALL TO authenticated USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());
CREATE POLICY webhook_subs_admin ON public.webhook_subscriptions FOR ALL TO authenticated USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());
CREATE POLICY webhook_deliv_admin_read ON public.webhook_deliveries FOR SELECT TO authenticated USING (public.is_admin_or_super());
REVOKE INSERT, UPDATE, DELETE ON public.webhook_deliveries FROM anon, authenticated;
CREATE POLICY external_refs_admin ON public.external_refs FOR ALL TO authenticated USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());

CREATE POLICY retention_admin ON public.retention_policies FOR ALL TO authenticated USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());
CREATE POLICY consents_own ON public.privacy_consents FOR ALL TO authenticated USING (user_id = auth.uid() OR public.is_admin_or_super()) WITH CHECK (user_id = auth.uid() OR public.is_admin_or_super());
CREATE POLICY dsar_own_or_admin ON public.dsar_requests FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin_or_super());
CREATE POLICY dsar_insert ON public.dsar_requests FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND public.is_active_user());
CREATE POLICY dsar_admin_update ON public.dsar_requests FOR UPDATE TO authenticated USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());

NOTIFY pgrst, 'reload schema';

COMMIT;
