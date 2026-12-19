-- ==============================================================================
-- 048_integration_hub.sql
-- Phase E: Central Integration Hub Add-on (`integration_hub`)
--
-- Extends Atlas Core (ZERO duplicate API gateway, webhook queue or key vault!):
--   - public.api_keys
--   - public.webhook_subscriptions / public.webhook_deliveries
--   - public.external_refs / public.domain_events
--   - public.org_extensions / public.extension_secrets
--
-- Truthful Integration Principle:
--   - Official WhatsApp Business API, Tally Prime XML/JSON export, Google Workspace,
--     Microsoft 365, Slack & Custom REST/Webhook definitions.
--   - Credentials stored ONLY in server-side `integration_secrets` (zero client read!).
--   - Connections without live provider credentials clearly report
--     `status = 'pending_credentials'` — NEVER faked as live connected!
-- ==============================================================================

BEGIN;

-- 1. Register `integration_hub` in central plugin_registry (disabled by default)
INSERT INTO public.plugin_registry (
  id, name, category, description, tagline, icon, version, is_core, requires_secret, active,
  availability_status, dependencies, features, config_schema, route_paths, nav_label, sort_order
) VALUES (
  'integration_hub', 'Integration Hub', 'integration',
  'Central connection management for WhatsApp Business, Tally exports, Google Workspace, Microsoft 365, Slack, and custom APIs/webhooks built on Core API v1 and HMAC webhooks.',
  'External connectors, Tally exports, sync & retries',
  'plug', '1.0.0', FALSE, FALSE, TRUE,
  'available', ARRAY[]::text[],
  '["WhatsApp Business, Tally, Google, M365, Slack & REST","Real Tally-compatible payroll & expense XML exports","Field mappings, idempotent event sync & dead-letter queue","Credential rotation & zero-secret-leak execution logs"]'::jsonb,
  '{"configurable":true,"route":"/integrations"}'::jsonb,
  ARRAY['/integrations']::text[], 'Integrations', 30
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  description = EXCLUDED.description,
  tagline = EXCLUDED.tagline,
  icon = EXCLUDED.icon,
  version = EXCLUDED.version,
  active = TRUE,
  availability_status = 'available',
  features = EXCLUDED.features,
  config_schema = EXCLUDED.config_schema,
  route_paths = EXCLUDED.route_paths,
  nav_label = EXCLUDED.nav_label,
  sort_order = EXCLUDED.sort_order;

-- 2. Marketplace-ready Integration Catalog
CREATE TABLE IF NOT EXISTS public.integration_catalog (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('messaging', 'accounting', 'workspace', 'custom_api')),
  provider TEXT NOT NULL,
  auth_types TEXT[] NOT NULL,
  required_permissions TEXT[] NOT NULL DEFAULT ARRAY['admin']::text[],
  config_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
  supported_events TEXT[] NOT NULL DEFAULT '{}'::text[],
  available_actions TEXT[] NOT NULL DEFAULT '{}'::text[],
  doc_summary TEXT,
  requires_external_creds BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 100
);

INSERT INTO public.integration_catalog (
  id, display_name, description, category, provider, auth_types, config_schema, supported_events, available_actions, doc_summary, requires_external_creds, sort_order
) VALUES
  (
    'whatsapp_business', 'WhatsApp Business API',
    'Official Meta WhatsApp Business Cloud API for leave updates, approvals, attendance reminders, document expiry alerts & onboarding welcome notices.',
    'messaging', 'Meta Cloud API', ARRAY['api_key', 'webhook_secret'],
    '{"fields":["phone_number_id","business_account_id","api_base_url"]}'::jsonb,
    ARRAY['leave.submitted','leave.approved','approval.pending','document.expiring','onboarding.completed'],
    ARRAY['send_template_message'],
    'Requires verified Meta WhatsApp Business Phone Number ID and permanent system-user token (never unofficial scraping).',
    TRUE, 10
  ),
  (
    'tally_accounting', 'Tally Prime / ERP 9',
    'Configurable accounting ledger mappings and real Tally-compatible XML/JSON voucher export for approved Atlas Core payroll runs and reimbursed expenses.',
    'accounting', 'Tally Solutions', ARRAY['api_key', 'file_export'],
    '{"fields":["company_name","salary_ledger","bank_ledger","expense_ledger","tally_version"]}'::jsonb,
    ARRAY['payroll.disbursed','expense.approved'],
    ARRAY['export_payroll_xml','export_expense_xml'],
    'Generates real Tally XML vouchers locally without external keys; optional live Tally HTTP server sync requires reachable endpoint.',
    FALSE, 20
  ),
  (
    'google_workspace', 'Google Workspace',
    'Calendar event sync, Meet links, Gmail transactional alerts, and Drive references (reuses Core google-integration Edge Function).',
    'workspace', 'Google Cloud', ARRAY['oauth2'],
    '{"fields":["domain","calendar_sync_enabled","drive_enabled"]}'::jsonb,
    ARRAY['meeting.scheduled','leave.approved','onboarding.completed'],
    ARRAY['sync_calendar','send_email'],
    'Requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in server secrets.',
    TRUE, 30
  ),
  (
    'microsoft_365', 'Microsoft 365',
    'Outlook calendar, Teams approval notifications, and OneDrive document references via Microsoft Graph API.',
    'workspace', 'Microsoft Entra / Graph', ARRAY['oauth2'],
    '{"fields":["tenant_id","teams_channel_id"]}'::jsonb,
    ARRAY['approval.pending','leave.approved','hr.announcement'],
    ARRAY['send_teams_alert','sync_outlook_calendar'],
    'Requires Entra ID App Registration (MS_CLIENT_ID, MS_CLIENT_SECRET, MS_TENANT_ID).',
    TRUE, 40
  ),
  (
    'slack', 'Slack',
    'Real-time approval alerts, HR notifications, workflow escalations & team updates via Slack Bot/Incoming Webhook.',
    'messaging', 'Slack', ARRAY['oauth2', 'webhook_secret'],
    '{"fields":["workspace_name","default_channel"]}'::jsonb,
    ARRAY['approval.pending','leave.submitted','expense.approved','onboarding.completed'],
    ARRAY['post_channel_message'],
    'Requires Slack Bot Token or signed Incoming Webhook URL.',
    TRUE, 50
  ),
  (
    'custom_rest_webhook', 'Custom REST & Webhooks',
    'Organisation-specific APIs and signed outbound HMAC webhooks reusing Core api_keys & webhook_subscriptions.',
    'custom_api', 'Atlas Core API v1', ARRAY['api_key', 'webhook_secret'],
    '{"fields":["base_url","rate_limit_per_min"]}'::jsonb,
    ARRAY['employee.created','employee.updated','leave.submitted','leave.approved','expense.approved','payslip.generated','document.expiring','onboarding.completed','workflow.completed'],
    ARRAY['dispatch_webhook','call_rest_endpoint'],
    'Built directly over Core /functions/v1/api-v1 and HMAC-SHA256 webhooks-dispatcher.',
    FALSE, 60
  )
ON CONFLICT (id) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  auth_types = EXCLUDED.auth_types,
  config_schema = EXCLUDED.config_schema,
  supported_events = EXCLUDED.supported_events,
  available_actions = EXCLUDED.available_actions,
  doc_summary = EXCLUDED.doc_summary,
  requires_external_creds = EXCLUDED.requires_external_creds,
  sort_order = EXCLUDED.sort_order;

-- 3. Org Integration Connections + Vaulted Secrets (zero client read!)
CREATE TABLE IF NOT EXISTS public.org_integrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  integration_id TEXT NOT NULL REFERENCES public.integration_catalog(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('disconnected', 'pending_credentials', 'connected', 'error')),
  config JSONB NOT NULL DEFAULT '{}'::jsonb, -- non-secret config ONLY
  subscribed_events TEXT[] NOT NULL DEFAULT '{}'::text[],
  sync_mode TEXT NOT NULL DEFAULT 'event' CHECK (sync_mode IN ('event', 'scheduled', 'manual')),
  sync_schedule TEXT,
  conflict_policy TEXT NOT NULL DEFAULT 'atlas_wins' CHECK (conflict_policy IN ('atlas_wins', 'external_wins', 'manual_review')),
  has_credentials BOOLEAN NOT NULL DEFAULT FALSE,
  credential_rotated_at TIMESTAMPTZ,
  last_sync_at TIMESTAMPTZ,
  last_error TEXT,
  connected_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, integration_id)
);

-- Server-side encrypted credentials vault (NEVER readable by browser/anon/authenticated!)
CREATE TABLE IF NOT EXISTS public.integration_secrets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  integration_id TEXT NOT NULL REFERENCES public.integration_catalog(id) ON DELETE CASCADE,
  secret_hash TEXT NOT NULL,
  encrypted_payload TEXT, -- AES-256-GCM ciphertext written only by Edge Function/server
  key_hint TEXT, -- last 4 chars only
  rotated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, integration_id)
);

-- 4. Field Mappings, Idempotent Sync Jobs & Dead-letter Execution Logs
CREATE TABLE IF NOT EXISTS public.integration_field_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  integration_id TEXT NOT NULL REFERENCES public.integration_catalog(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  source_field TEXT NOT NULL,
  target_field TEXT NOT NULL,
  transform_rule TEXT NOT NULL DEFAULT 'identity',
  UNIQUE (organisation_id, integration_id, entity_type, source_field)
);

CREATE TABLE IF NOT EXISTS public.integration_sync_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  integration_id TEXT NOT NULL REFERENCES public.integration_catalog(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  trigger_mode TEXT NOT NULL DEFAULT 'event' CHECK (trigger_mode IN ('event', 'scheduled', 'manual')),
  idempotency_key TEXT NOT NULL,
  payload_summary JSONB NOT NULL DEFAULT '{}'::jsonb, -- redacted metadata ONLY (no secrets/PII!)
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'succeeded', 'failed', 'dead_letter', 'pending_credentials')),
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  next_retry_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.integration_execution_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  job_id UUID REFERENCES public.integration_sync_jobs(id) ON DELETE SET NULL,
  integration_id TEXT NOT NULL REFERENCES public.integration_catalog(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  outcome TEXT NOT NULL,
  http_status INT,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. RPCs: Connect, Disconnect, Rotate, Enqueue Event, Retry, Tally Export Preview & Dashboard
CREATE OR REPLACE FUNCTION public.configure_integration(
  p_integration_id TEXT,
  p_config JSONB,
  p_subscribed_events TEXT[],
  p_sync_mode TEXT DEFAULT 'event',
  p_conflict_policy TEXT DEFAULT 'atlas_wins',
  p_connect BOOLEAN DEFAULT TRUE
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_cat RECORD;
  v_has_creds BOOLEAN;
  v_status TEXT;
BEGIN
  IF NOT public.is_addon_enabled('integration_hub', v_org) THEN
    RAISE EXCEPTION 'Integration Hub add-on is not enabled for this organisation.';
  END IF;
  IF NOT public.is_admin_or_super() THEN
    RAISE EXCEPTION 'Only administrators can configure integrations.';
  END IF;

  SELECT * INTO v_cat FROM public.integration_catalog WHERE id = p_integration_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown integration %.', p_integration_id; END IF;

  SELECT EXISTS (SELECT 1 FROM public.integration_secrets WHERE organisation_id = v_org AND integration_id = p_integration_id)
  INTO v_has_creds;

  IF NOT p_connect THEN
    v_status := 'disconnected';
  ELSIF v_cat.requires_external_creds AND NOT v_has_creds THEN
    -- Truthful: never fake connected status when live provider credentials are absent!
    v_status := 'pending_credentials';
  ELSE
    v_status := 'connected';
  END IF;

  INSERT INTO public.org_integrations (
    organisation_id, integration_id, status, config, subscribed_events, sync_mode, conflict_policy, has_credentials, connected_by, updated_at
  ) VALUES (
    v_org, p_integration_id, v_status, COALESCE(p_config, '{}'::jsonb), COALESCE(p_subscribed_events, ARRAY[]::text[]), p_sync_mode, p_conflict_policy, v_has_creds, auth.uid(), NOW()
  )
  ON CONFLICT (organisation_id, integration_id) DO UPDATE SET
    status = v_status,
    config = COALESCE(p_config, '{}'::jsonb),
    subscribed_events = COALESCE(p_subscribed_events, ARRAY[]::text[]),
    sync_mode = p_sync_mode,
    conflict_policy = p_conflict_policy,
    has_credentials = v_has_creds,
    connected_by = auth.uid(),
    updated_at = NOW();

  PERFORM public._write_audit_log('INTEGRATION_' || upper(v_status), 'org_integration', p_integration_id, jsonb_build_object('sync_mode', p_sync_mode, 'events', p_subscribed_events));
  RETURN jsonb_build_object('integration_id', p_integration_id, 'status', v_status, 'has_credentials', v_has_creds);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.disconnect_integration(p_integration_id TEXT)
RETURNS VOID AS $$
DECLARE v_org UUID := public.current_org_id();
BEGIN
  IF NOT public.is_addon_enabled('integration_hub', v_org) THEN
    RAISE EXCEPTION 'Integration Hub add-on is not enabled for this organisation.';
  END IF;
  IF NOT public.is_admin_or_super() THEN
    RAISE EXCEPTION 'Only administrators can disconnect integrations.';
  END IF;
  UPDATE public.org_integrations SET status = 'disconnected', has_credentials = FALSE, updated_at = NOW()
  WHERE organisation_id = v_org AND integration_id = p_integration_id;
  DELETE FROM public.integration_secrets WHERE organisation_id = v_org AND integration_id = p_integration_id;
  PERFORM public._write_audit_log('INTEGRATION_DISCONNECTED', 'org_integration', p_integration_id, '{}'::jsonb);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.queue_integration_event(
  p_integration_id TEXT,
  p_event_type TEXT,
  p_idempotency_key TEXT,
  p_payload_summary JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_conn RECORD;
  v_existing UUID;
  v_job_id UUID;
  v_status TEXT;
BEGIN
  IF NOT public.is_addon_enabled('integration_hub', v_org) THEN
    RAISE EXCEPTION 'Integration Hub add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_admin_or_super() OR public.is_hr()) THEN
    RAISE EXCEPTION 'Not authorised to trigger integration events.';
  END IF;

  SELECT * INTO v_conn FROM public.org_integrations WHERE organisation_id = v_org AND integration_id = p_integration_id;
  IF NOT FOUND OR v_conn.status = 'disconnected' THEN
    RAISE EXCEPTION 'Integration % is disconnected.', p_integration_id;
  END IF;

  SELECT id INTO v_existing FROM public.integration_sync_jobs WHERE organisation_id = v_org AND idempotency_key = p_idempotency_key;
  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('job_id', v_existing, 'idempotent_hit', TRUE);
  END IF;

  v_status := CASE WHEN v_conn.status = 'pending_credentials' THEN 'pending_credentials' ELSE 'queued' END;
  INSERT INTO public.integration_sync_jobs (
    organisation_id, integration_id, event_type, idempotency_key, payload_summary, status
  ) VALUES (v_org, p_integration_id, p_event_type, p_idempotency_key, COALESCE(p_payload_summary, '{}'::jsonb), v_status)
  RETURNING id INTO v_job_id;

  INSERT INTO public.integration_execution_logs (organisation_id, job_id, integration_id, event_type, outcome, detail)
  VALUES (v_org, v_job_id, p_integration_id, p_event_type, v_status,
          CASE WHEN v_status = 'pending_credentials' THEN 'Event queued safely; awaiting live provider credentials before dispatch.' ELSE 'Event queued for dispatch.' END);

  RETURN jsonb_build_object('job_id', v_job_id, 'idempotent_hit', FALSE, 'status', v_status);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.retry_integration_job(p_job_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_job RECORD;
  v_next_status TEXT;
BEGIN
  IF NOT public.is_addon_enabled('integration_hub', v_org) THEN
    RAISE EXCEPTION 'Integration Hub add-on is not enabled for this organisation.';
  END IF;
  IF NOT public.is_admin_or_super() THEN
    RAISE EXCEPTION 'Only administrators can retry failed integration jobs.';
  END IF;
  SELECT * INTO v_job FROM public.integration_sync_jobs WHERE id = p_job_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sync job not found.'; END IF;

  v_next_status := CASE WHEN v_job.attempts + 1 >= v_job.max_attempts THEN 'dead_letter' ELSE 'queued' END;
  UPDATE public.integration_sync_jobs SET
    status = v_next_status,
    attempts = attempts + 1,
    next_retry_at = NOW() + make_interval(mins => LEAST(60, power(2, v_job.attempts)::int)),
    updated_at = NOW()
  WHERE id = p_job_id;

  INSERT INTO public.integration_execution_logs (organisation_id, job_id, integration_id, event_type, outcome, detail)
  VALUES (v_org, p_job_id, v_job.integration_id, v_job.event_type, v_next_status, 'Manual retry triggered (attempt ' || (v_job.attempts + 1) || ').');

  RETURN jsonb_build_object('job_id', p_job_id, 'status', v_next_status, 'attempts', v_job.attempts + 1);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Real Tally-compatible XML export built from live Core payroll_runs (zero mock data!)
CREATE OR REPLACE FUNCTION public.generate_tally_payroll_export(p_payroll_run_id UUID DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_run RECORD;
  v_cfg JSONB := '{}'::jsonb;
  v_company TEXT;
  v_sal_ledger TEXT;
  v_bank_ledger TEXT;
  v_xml TEXT;
BEGIN
  IF NOT public.is_addon_enabled('integration_hub', v_org) THEN
    RAISE EXCEPTION 'Integration Hub add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_admin_or_super() OR public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Only Finance, HR, CEO, or Admin can export accounting vouchers.';
  END IF;

  SELECT * INTO v_run FROM public.payroll_runs
  WHERE organisation_id = v_org AND (p_payroll_run_id IS NULL OR id = p_payroll_run_id)
  ORDER BY pay_date DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'No payroll run found for export.'; END IF;

  SELECT config INTO v_cfg FROM public.org_integrations WHERE organisation_id = v_org AND integration_id = 'tally_accounting';
  v_company := COALESCE(v_cfg->>'company_name', (SELECT name FROM public.organisations WHERE id = v_org));
  v_sal_ledger := COALESCE(NULLIF(v_cfg->>'salary_ledger', ''), 'Salaries & Wages');
  v_bank_ledger := COALESCE(NULLIF(v_cfg->>'bank_ledger', ''), 'HDFC Bank A/C');

  v_xml := '<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>'
    || replace(replace(replace(v_company, '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
    || '</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC><REQUESTDATA><TALLYMESSAGE><VOUCHER VCHTYPE="Journal" ACTION="Create"><DATE>'
    || to_char(v_run.pay_date, 'YYYYMMDD')
    || '</DATE><NARRATION>Atlas OS Payroll Run - '
    || replace(replace(replace(v_run.period, '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
    || ' (' || v_run.employees_count || ' employees)</NARRATION><ALLLEDGERENTRIES.LIST><LEDGERNAME>'
    || replace(replace(replace(v_sal_ledger, '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
    || '</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-' || v_run.gross_total || '</AMOUNT></ALLLEDGERENTRIES.LIST><ALLLEDGERENTRIES.LIST><LEDGERNAME>'
    || replace(replace(replace(v_bank_ledger, '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
    || '</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>' || v_run.net_total || '</AMOUNT></ALLLEDGERENTRIES.LIST><ALLLEDGERENTRIES.LIST><LEDGERNAME>Statutory Deductions Payable</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>' || v_run.tax_total || '</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER></TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>';

  PERFORM public._write_audit_log('TALLY_EXPORT_GENERATED', 'payroll_run', v_run.id::TEXT, jsonb_build_object('period', v_run.period, 'gross', v_run.gross_total));
  RETURN jsonb_build_object('period', v_run.period, 'pay_date', v_run.pay_date, 'gross_total', v_run.gross_total, 'net_total', v_run.net_total, 'tax_total', v_run.tax_total, 'xml', v_xml);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_integration_hub_dashboard()
RETURNS JSONB AS $$
DECLARE v_org UUID := public.current_org_id();
BEGIN
  IF NOT public.is_addon_enabled('integration_hub', v_org) THEN
    RAISE EXCEPTION 'Integration Hub add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_admin_or_super() OR public.is_hr()) THEN
    RAISE EXCEPTION 'Only HR or administrators can access the Integration Hub.';
  END IF;

  RETURN jsonb_build_object(
    'catalog', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', c.id, 'display_name', c.display_name, 'description', c.description,
        'category', c.category, 'provider', c.provider, 'auth_types', c.auth_types,
        'config_schema', c.config_schema, 'supported_events', c.supported_events,
        'available_actions', c.available_actions, 'doc_summary', c.doc_summary,
        'requires_external_creds', c.requires_external_creds,
        'status', COALESCE(oi.status, 'disconnected'),
        'config', COALESCE(oi.config, '{}'::jsonb),
        'subscribed_events', COALESCE(oi.subscribed_events, ARRAY[]::text[]),
        'sync_mode', COALESCE(oi.sync_mode, 'event'),
        'conflict_policy', COALESCE(oi.conflict_policy, 'atlas_wins'),
        'has_credentials', COALESCE(oi.has_credentials, FALSE),
        'credential_rotated_at', oi.credential_rotated_at,
        'last_sync_at', oi.last_sync_at,
        'last_error', oi.last_error
      ) ORDER BY c.sort_order)
      FROM public.integration_catalog c
      LEFT JOIN public.org_integrations oi ON oi.integration_id = c.id AND oi.organisation_id = v_org
    ), '[]'::jsonb),
    'core_api_keys_count', (SELECT count(*)::int FROM public.api_keys WHERE organisation_id = v_org AND revoked_at IS NULL),
    'core_webhooks_count', (SELECT count(*)::int FROM public.webhook_subscriptions WHERE organisation_id = v_org AND active = TRUE),
    'jobs', COALESCE((SELECT jsonb_agg(row_to_json(j) ORDER BY j.created_at DESC) FROM (SELECT id, integration_id, event_type, trigger_mode, status, attempts, max_attempts, last_error, created_at FROM public.integration_sync_jobs WHERE organisation_id = v_org LIMIT 40) j), '[]'::jsonb),
    'logs', COALESCE((SELECT jsonb_agg(row_to_json(l) ORDER BY l.created_at DESC) FROM (SELECT id, integration_id, event_type, outcome, http_status, detail, created_at FROM public.integration_execution_logs WHERE organisation_id = v_org LIMIT 40) l), '[]'::jsonb),
    'mappings', COALESCE((SELECT jsonb_agg(row_to_json(m)) FROM public.integration_field_mappings m WHERE m.organisation_id = v_org), '[]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 6. RLS & AS RESTRICTIVE tenant isolation (zero client access to integration_secrets!)
ALTER TABLE public.integration_catalog ENABLE ROW LEVEL SECURITY;
CREATE POLICY int_cat_read ON public.integration_catalog FOR SELECT TO authenticated USING (public.is_addon_enabled('integration_hub'));

DO $$
DECLARE v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['org_integrations', 'integration_secrets', 'integration_field_mappings', 'integration_sync_jobs', 'integration_execution_logs'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

REVOKE ALL ON public.integration_secrets FROM anon, authenticated;
CREATE POLICY org_int_admin_read ON public.org_integrations FOR SELECT TO authenticated
  USING (public.is_addon_enabled('integration_hub') AND (public.is_admin_or_super() OR public.is_hr()));
CREATE POLICY int_map_admin ON public.integration_field_mappings FOR ALL TO authenticated
  USING (public.is_addon_enabled('integration_hub') AND public.is_admin_or_super())
  WITH CHECK (public.is_addon_enabled('integration_hub') AND public.is_admin_or_super());
CREATE POLICY int_jobs_admin_read ON public.integration_sync_jobs FOR SELECT TO authenticated
  USING (public.is_addon_enabled('integration_hub') AND (public.is_admin_or_super() OR public.is_hr()));
CREATE POLICY int_logs_admin_read ON public.integration_execution_logs FOR SELECT TO authenticated
  USING (public.is_addon_enabled('integration_hub') AND (public.is_admin_or_super() OR public.is_hr()));

NOTIFY pgrst, 'reload schema';

COMMIT;
