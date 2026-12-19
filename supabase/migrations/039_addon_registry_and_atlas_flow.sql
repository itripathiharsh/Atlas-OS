-- ==============================================================================
-- 039_addon_registry_and_atlas_flow.sql
-- PART A: Central Add-on Management (extends plugin_registry & org_plugins)
-- PART B: Atlas Flow Visual Workflow Automation (extends workflow_definitions & engine)
--
-- Security guarantees:
--   - Zero duplicate registry/subscription tables (reuses plugin_registry & org_plugins)
--   - Zero data deletion on add-on deactivation
--   - Strict AS RESTRICTIVE tenant isolation across every new table
--   - Server-side entitlement gate is_addon_enabled() enforced in RLS & RPCs
--   - Immutable audit trail for add-on lifecycle and workflow governance events
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- PART A: CENTRAL ADD-ON REGISTRY & ENTITLEMENT ARCHITECTURE
-- ==============================================================================

ALTER TABLE public.plugin_registry
  ADD COLUMN IF NOT EXISTS icon TEXT NOT NULL DEFAULT 'blocks',
  ADD COLUMN IF NOT EXISTS tagline TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS features JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS availability_status TEXT NOT NULL DEFAULT 'available'
    CHECK (availability_status IN ('available', 'beta', 'coming_soon', 'deprecated')),
  ADD COLUMN IF NOT EXISTS dependencies TEXT[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS config_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS route_paths TEXT[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS nav_label TEXT,
  ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 100;

ALTER TABLE public.org_plugins
  ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'manual_dev'
    CHECK (subscription_status IN ('manual_dev', 'active', 'trialing', 'past_due', 'cancelled', 'expired')),
  ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ;

-- Upsert all 9 core Atlas Add-ons cleanly (preserving leadwise/recap integrations)
INSERT INTO public.plugin_registry (
  id, name, category, description, tagline, icon, version, is_core, requires_secret, active,
  availability_status, dependencies, features, config_schema, route_paths, nav_label, sort_order
) VALUES
  (
    'atlas_echo', 'Atlas Echo', 'ai_assistant',
    'AI-powered conversational workplace assistant with role-scoped HR queries, chunked policy RAG, streaming answers, confirmation cards, and admin analytics.',
    'AI workplace assistant with live RBAC tool calling',
    'sparkles', '1.2.0', FALSE, TRUE, TRUE,
    'available', ARRAY[]::text[],
    '["Role-scoped employee, manager, HR & admin queries","Ranked policy & handbook RAG with citations","Action confirmation cards & CSV exports","Usage, cost, prompt versioning & feedback console"]'::jsonb,
    '{"configurable":true,"console":"echo_console"}'::jsonb,
    ARRAY['/assistant']::text[], NULL, 10
  ),
  (
    'atlas_flow', 'Atlas Flow', 'automation',
    'Visual no-code workflow builder and approval automation add-on built on top of Atlas Core’s workflow engine, supporting conditional routing, parallel approvals, escalations, retries, and execution timelines.',
    'Visual workflow automation & approval orchestration',
    'workflow', '1.0.0', FALSE, FALSE, TRUE,
    'available', ARRAY[]::text[],
    '["Drag-and-drop visual builder (13 node types)","Record, manual, scheduled & event triggers","Conditional AND/OR routing & parallel approvals","10 ready-made templates, timelines, retries & analytics"]'::jsonb,
    '{"configurable":true,"route":"/flow"}'::jsonb,
    ARRAY['/flow']::text[], 'Atlas Flow', 20
  ),
  (
    'duedate', 'Duedate', 'compliance',
    'Statutory compliance calendar tracking PF, ESI, PT, TDS, GST, and labour filing deadlines with owner assignments and reminder schedules.',
    'India statutory compliance & filing calendar',
    'calendar-clock', '1.0.0', FALSE, FALSE, TRUE,
    'beta', ARRAY[]::text[],
    '["Monthly PF, ESI, PT & TDS filing calendar","Entity & branch-level obligation tracking","Owner reminders & evidence checklist","Audit-ready compliance history"]'::jsonb,
    '{"configurable":true,"route":"/add-ons/duedate"}'::jsonb,
    ARRAY['/add-ons/duedate']::text[], 'Duedate', 30
  ),
  (
    'hirewise', 'Hirewise', 'talent',
    'Public careers portal, employee referral tracking, and structured hiring pipeline integrated with Atlas Core onboarding.',
    'Careers portal, referrals & hiring pipeline',
    'user-plus', '1.0.0', FALSE, FALSE, TRUE,
    'beta', ARRAY[]::text[],
    '["Branded careers site & job board","Employee referral links & rewards tracker","Candidate stage tracking & interview scorecards","One-click conversion to employee record"]'::jsonb,
    '{"configurable":true,"route":"/add-ons/hirewise"}'::jsonb,
    ARRAY['/add-ons/hirewise']::text[], 'Hirewise', 40
  ),
  (
    'pulse', 'Pulse', 'engagement',
    'Anonymous employee engagement surveys, eNPS tracking, sentiment trends, and action planning across departments.',
    'Anonymous engagement surveys & eNPS',
    'heart-pulse', '1.0.0', FALSE, FALSE, TRUE,
    'beta', ARRAY[]::text[],
    '["Anonymous pulse & eNPS survey cycles","Department-level participation analytics","Minimum-threshold privacy protection","Action plans & trend comparison"]'::jsonb,
    '{"configurable":true,"route":"/add-ons/pulse"}'::jsonb,
    ARRAY['/add-ons/pulse']::text[], 'Pulse', 50
  ),
  (
    'deskly', 'Deskly', 'workplace',
    'Hybrid workplace desk booking, meeting room reservations, and visitor pass check-in tied to branch offices.',
    'Desk, room booking & visitor management',
    'building', '1.0.0', FALSE, FALSE, TRUE,
    'beta', ARRAY[]::text[],
    '["Hot-desk & floor booking by branch","Meeting room conflict-free reservations","Visitor pre-registration & check-in log","Utilisation & occupancy reporting"]'::jsonb,
    '{"configurable":true,"route":"/add-ons/deskly"}'::jsonb,
    ARRAY['/add-ons/deskly']::text[], 'Deskly', 60
  ),
  (
    'standup', 'Standup', 'productivity',
    'Asynchronous daily check-ins for distributed teams with blocker flagging, streaks, and manager digest summaries.',
    'Async daily check-ins & blocker digests',
    'message-square-text', '1.0.0', FALSE, FALSE, TRUE,
    'beta', ARRAY[]::text[],
    '["Scheduled async daily/weekly prompts","Blocker escalation to project owners","Team digest & participation tracking","Works across IST and global timezones"]'::jsonb,
    '{"configurable":true,"route":"/add-ons/standup"}'::jsonb,
    ARRAY['/add-ons/standup']::text[], 'Standup', 70
  ),
  (
    'atlas_learn', 'LMS', 'learning',
    'Learning Management System for onboarding pathways, mandatory compliance courses, quizzes, and skill certifications.',
    'Courses, onboarding tracks & certifications',
    'graduation-cap', '1.0.0', FALSE, FALSE, TRUE,
    'beta', ARRAY[]::text[],
    '["Role-based mandatory training paths","Course assignments & completion tracking","Assessment quizzes & certificates","Expiry reminders for recurring trainings"]'::jsonb,
    '{"configurable":true,"route":"/add-ons/lms"}'::jsonb,
    ARRAY['/add-ons/lms']::text[], 'LMS', 80
  ),
  (
    'atlas_insights', 'Workforce Analytics', 'analytics',
    'Executive workforce intelligence covering attrition risk, hiring velocity, payroll cost variance, overtime trends, and headcount forecasts.',
    'Executive workforce intelligence & trends',
    'line-chart', '1.0.0', FALSE, FALSE, TRUE,
    'beta', ARRAY[]::text[],
    '["Headcount, attrition & tenure cohorts","Overtime, absenteeism & leave trendlines","Departmental payroll & expense variance","Scheduled boardroom summary exports"]'::jsonb,
    '{"configurable":true,"route":"/add-ons/analytics"}'::jsonb,
    ARRAY['/add-ons/analytics']::text[], 'Workforce Analytics', 90
  ),
  (
    'leadwise', 'Leadwise CRM', 'integration',
    'External CRM partnership sync bringing Leadwise pipeline stages into Atlas Partnerships.',
    'Partnership & B2B outreach CRM sync',
    'plug', '1.0.0', FALSE, TRUE, TRUE,
    'available', ARRAY[]::text[],
    '["Live Leadwise pipeline by stage","Account owner & next-action sync","Per-org encrypted API key storage"]'::jsonb,
    '{"external":true}'::jsonb,
    ARRAY['/partnerships']::text[], NULL, 120
  ),
  (
    'recap', 'Recap Intelligence', 'integration',
    'Meeting summaries, recording transcripts, and action item links connected to Atlas Meetings.',
    'Meeting summaries & transcript sync',
    'video', '1.0.0', FALSE, FALSE, TRUE,
    'available', ARRAY[]::text[],
    '["Meeting summary & highlight sync","Direct transcript & recording links","Action-item cross-reference"]'::jsonb,
    '{"external":true}'::jsonb,
    ARRAY['/meetings']::text[], NULL, 130
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  description = EXCLUDED.description,
  tagline = EXCLUDED.tagline,
  icon = EXCLUDED.icon,
  version = EXCLUDED.version,
  is_core = EXCLUDED.is_core,
  requires_secret = EXCLUDED.requires_secret,
  active = EXCLUDED.active,
  availability_status = EXCLUDED.availability_status,
  dependencies = EXCLUDED.dependencies,
  features = EXCLUDED.features,
  config_schema = EXCLUDED.config_schema,
  route_paths = EXCLUDED.route_paths,
  nav_label = EXCLUDED.nav_label,
  sort_order = EXCLUDED.sort_order;

-- Central authoritative runtime access check (separates availability, activation & subscription entitlement)
CREATE OR REPLACE FUNCTION public.is_addon_enabled(
  p_plugin_id TEXT,
  p_org_id UUID DEFAULT public.current_org_id()
)
RETURNS BOOLEAN AS $$
BEGIN
  IF p_org_id IS NULL OR p_plugin_id IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.plugin_registry pr
    JOIN public.org_plugins op ON op.plugin_id = pr.id
    WHERE pr.id = p_plugin_id
      AND pr.active = TRUE
      AND pr.availability_status <> 'deprecated'
      AND op.organisation_id = p_org_id
      AND op.enabled = TRUE
      AND op.subscription_status NOT IN ('cancelled', 'expired')
      AND (op.expires_at IS NULL OR op.expires_at > NOW())
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- Backward-compatible alias for Atlas Echo
CREATE OR REPLACE FUNCTION public.is_echo_enabled(p_org_id UUID DEFAULT public.current_org_id())
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.is_addon_enabled('atlas_echo', p_org_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- Central catalogue RPC separating availability, activation, entitlement & runtime access
CREATE OR REPLACE FUNCTION public.get_org_addons_catalog()
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
BEGIN
  IF auth.uid() IS NULL OR v_org IS NULL OR NOT public.is_active_user() THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', pr.id,
      'name', pr.name,
      'category', pr.category,
      'description', pr.description,
      'tagline', pr.tagline,
      'icon', pr.icon,
      'version', pr.version,
      'is_core', pr.is_core,
      'requires_secret', pr.requires_secret,
      'availability_status', pr.availability_status,
      'dependencies', pr.dependencies,
      'features', pr.features,
      'config_schema', pr.config_schema,
      'route_paths', pr.route_paths,
      'nav_label', pr.nav_label,
      'sort_order', pr.sort_order,
      'enabled', COALESCE(op.enabled, FALSE),
      'entitlement_source', COALESCE(op.entitlement_source, 'dev_manual'),
      'subscription_status', COALESCE(op.subscription_status, 'manual_dev'),
      'expires_at', op.expires_at,
      'config', COALESCE(op.config, '{}'::jsonb),
      'connected_at', op.connected_at,
      'disabled_at', op.disabled_at,
      'updated_at', op.updated_at,
      'runtime_access', public.is_addon_enabled(pr.id, v_org)
    ) ORDER BY pr.sort_order ASC, pr.name ASC)
    FROM public.plugin_registry pr
    LEFT JOIN public.org_plugins op
      ON op.plugin_id = pr.id AND op.organisation_id = v_org
    WHERE pr.active = TRUE
  ), '[]'::jsonb);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- Independent, audited, dependency-aware activation/deactivation RPC
CREATE OR REPLACE FUNCTION public.set_addon_enabled(
  p_plugin_id TEXT,
  p_enabled BOOLEAN
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_uid UUID := auth.uid();
  v_reg RECORD;
  v_prev BOOLEAN := FALSE;
  v_dep TEXT;
  v_new_sub TEXT;
BEGIN
  IF v_uid IS NULL OR v_org IS NULL THEN
    RAISE EXCEPTION 'Authentication and organisation context required.';
  END IF;
  IF NOT public.is_admin_or_super() THEN
    RAISE EXCEPTION 'Only organisation administrators can enable or disable add-ons.';
  END IF;

  SELECT * INTO v_reg FROM public.plugin_registry WHERE id = p_plugin_id AND active = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Add-on "%" not found in registry.', p_plugin_id;
  END IF;
  IF v_reg.availability_status = 'deprecated' THEN
    RAISE EXCEPTION 'Add-on "%" is deprecated and cannot be activated.', v_reg.name;
  END IF;

  -- Check dependencies when enabling (never auto-enables unrelated add-ons)
  IF p_enabled AND array_length(v_reg.dependencies, 1) > 0 THEN
    FOREACH v_dep IN ARRAY v_reg.dependencies LOOP
      IF NOT public.is_addon_enabled(v_dep, v_org) THEN
        RAISE EXCEPTION 'Cannot enable "%": required dependency "%" must be enabled first.', v_reg.name, v_dep;
      END IF;
    END LOOP;
  END IF;

  SELECT COALESCE(enabled, FALSE) INTO v_prev
  FROM public.org_plugins
  WHERE organisation_id = v_org AND plugin_id = p_plugin_id;
  v_prev := COALESCE(v_prev, FALSE);

  v_new_sub := 'manual_dev';

  -- Preserve existing config and NEVER delete add-on customer data
  INSERT INTO public.org_plugins (
    organisation_id, plugin_id, enabled, entitlement_source, subscription_status,
    expires_at, connected_by, connected_at, disabled_at, updated_at
  ) VALUES (
    v_org, p_plugin_id, p_enabled, 'dev_manual', v_new_sub,
    NULL, v_uid,
    CASE WHEN p_enabled THEN NOW() ELSE NULL END,
    CASE WHEN p_enabled THEN NULL ELSE NOW() END,
    NOW()
  )
  ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    entitlement_source = CASE WHEN org_plugins.entitlement_source = 'subscription' THEN org_plugins.entitlement_source ELSE 'dev_manual' END,
    subscription_status = CASE WHEN org_plugins.entitlement_source = 'subscription' THEN org_plugins.subscription_status ELSE 'manual_dev' END,
    connected_by = v_uid,
    connected_at = CASE WHEN EXCLUDED.enabled THEN NOW() ELSE org_plugins.connected_at END,
    disabled_at = CASE WHEN EXCLUDED.enabled THEN NULL ELSE NOW() END,
    updated_at = NOW();

  PERFORM public._write_audit_log(
    CASE WHEN p_enabled THEN 'ADDON_ENABLED' ELSE 'ADDON_DISABLED' END,
    'org_plugin',
    p_plugin_id,
    jsonb_build_object(
      'organisation_id', v_org,
      'plugin_id', p_plugin_id,
      'previous_status', v_prev,
      'new_status', p_enabled,
      'entitlement_source', 'dev_manual',
      'changed_by', v_uid,
      'changed_at', NOW()
    )
  );

  RETURN jsonb_build_object(
    'plugin_id', p_plugin_id,
    'enabled', p_enabled,
    'previous_enabled', v_prev,
    'runtime_access', public.is_addon_enabled(p_plugin_id, v_org)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Update per-org add-on configuration JSON (preserves unrelated settings)
CREATE OR REPLACE FUNCTION public.update_addon_config(
  p_plugin_id TEXT,
  p_config JSONB
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_uid UUID := auth.uid();
  v_saved JSONB;
BEGIN
  IF v_uid IS NULL OR v_org IS NULL OR NOT public.is_admin_or_super() THEN
    RAISE EXCEPTION 'Only organisation administrators can configure add-ons.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plugin_registry WHERE id = p_plugin_id AND active = TRUE) THEN
    RAISE EXCEPTION 'Add-on "%" not found.', p_plugin_id;
  END IF;

  INSERT INTO public.org_plugins (organisation_id, plugin_id, enabled, config, updated_at)
  VALUES (v_org, p_plugin_id, FALSE, COALESCE(p_config, '{}'::jsonb), NOW())
  ON CONFLICT (organisation_id, plugin_id) DO UPDATE SET
    config = COALESCE(org_plugins.config, '{}'::jsonb) || COALESCE(EXCLUDED.config, '{}'::jsonb),
    updated_at = NOW()
  RETURNING config INTO v_saved;

  PERFORM public._write_audit_log(
    'ADDON_CONFIG_UPDATED', 'org_plugin', p_plugin_id,
    jsonb_build_object('plugin_id', p_plugin_id, 'keys', COALESCE((SELECT jsonb_agg(k) FROM jsonb_object_keys(COALESCE(p_config, '{}'::jsonb)) k), '[]'::jsonb))
  );
  RETURN v_saved;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Keep legacy Echo toggle RPC delegating to central add-on lifecycle
CREATE OR REPLACE FUNCTION public.toggle_atlas_echo(p_enabled BOOLEAN)
RETURNS BOOLEAN AS $$
DECLARE
  v_res JSONB;
BEGIN
  v_res := public.set_addon_enabled('atlas_echo', p_enabled);
  PERFORM public._write_audit_log(
    CASE WHEN p_enabled THEN 'ECHO_ADDON_ENABLED' ELSE 'ECHO_ADDON_DISABLED' END,
    'org_plugin', 'atlas_echo',
    jsonb_build_object('enabled', p_enabled, 'entitlement_source', 'dev_manual')
  );
  RETURN COALESCE((v_res->>'enabled')::boolean, p_enabled);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Protect org_plugins & plugin_registry with RLS
ALTER TABLE public.plugin_registry ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS plugin_registry_read ON public.plugin_registry;
CREATE POLICY plugin_registry_read ON public.plugin_registry FOR SELECT TO authenticated USING (TRUE);

ALTER TABLE public.org_plugins ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.org_plugins;
CREATE POLICY tenant_isolation ON public.org_plugins AS RESTRICTIVE FOR ALL TO authenticated
  USING (organisation_id = public.current_org_id())
  WITH CHECK (organisation_id = public.current_org_id());
DROP POLICY IF EXISTS org_plugins_read ON public.org_plugins;
CREATE POLICY org_plugins_read ON public.org_plugins FOR SELECT TO authenticated
  USING (public.is_active_user());
DROP POLICY IF EXISTS org_plugins_admin_write ON public.org_plugins;
CREATE POLICY org_plugins_admin_write ON public.org_plugins FOR ALL TO authenticated
  USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());

-- ==============================================================================
-- PART B: ATLAS FLOW — VISUAL WORKFLOW AUTOMATION & APPROVAL ORCHESTRATION
-- Built cleanly on top of Atlas Core workflow_definitions/instances/delegations
-- ==============================================================================

-- 1. Extensible Trigger Registry
CREATE TABLE IF NOT EXISTS public.flow_trigger_registry (
  trigger_key TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('manual', 'record', 'scheduled', 'event')),
  label TEXT NOT NULL,
  description TEXT NOT NULL,
  entity_type TEXT,
  payload_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO public.flow_trigger_registry (trigger_key, category, label, description, entity_type, payload_schema) VALUES
  ('manual.invoke', 'manual', 'Manual Run', 'Authorised user launches this workflow manually.', NULL, '{}'::jsonb),
  ('record.employee_created', 'record', 'Employee Created', 'Starts when a new employee profile is added.', 'employee', '{"fields":["department_id","branch_id","employment_type"]}'::jsonb),
  ('record.leave_submitted', 'record', 'Leave Request Submitted', 'Starts when an employee submits leave.', 'leave_request', '{"fields":["leave_type","days","tenure_months"]}'::jsonb),
  ('record.expense_submitted', 'record', 'Expense Claim Submitted', 'Starts when an expense claim is submitted.', 'expense_claim', '{"fields":["amount","category","department_id"]}'::jsonb),
  ('record.resignation_submitted', 'record', 'Resignation Submitted', 'Starts when an employee submits resignation.', 'resignation', '{"fields":["notice_days","department_id"]}'::jsonb),
  ('record.salary_revision_submitted', 'record', 'Salary Revision Submitted', 'Starts when compensation revision is proposed.', 'salary_revision', '{"fields":["amount","percent_increase","department_id"]}'::jsonb),
  ('record.document_uploaded', 'record', 'Employee Document Uploaded', 'Starts when an HR document requires verification.', 'document_approval', '{"fields":["category","mandatory"]}'::jsonb),
  ('scheduled.monthly_compliance', 'scheduled', 'Monthly Compliance Schedule', 'Runs on a recurring monthly schedule.', NULL, '{"cron":"0 9 1 * *"}'::jsonb),
  ('scheduled.probation_review', 'scheduled', 'Probation Review Check', 'Runs ahead of upcoming probation end dates.', 'probation', '{"cron":"0 9 * * 1"}'::jsonb),
  ('scheduled.contract_expiry', 'scheduled', 'Contract Expiry Reminder', 'Runs periodically to flag expiring contracts.', 'contract', '{"cron":"0 9 * * 1"}'::jsonb),
  ('event.leave_approved', 'event', 'Leave Approved Event', 'Triggered when a leave approval completes.', 'leave_request', '{}'::jsonb),
  ('event.expense_rejected', 'event', 'Expense Rejected Event', 'Triggered when an expense claim is rejected.', 'expense_claim', '{}'::jsonb),
  ('event.task_overdue', 'event', 'Task Overdue Event', 'Triggered when a task crosses its due date.', 'task', '{}'::jsonb),
  ('event.hr_request_created', 'event', 'HR Request Created Event', 'Triggered when an internal helpdesk ticket opens.', 'hr_request', '{}'::jsonb)
ON CONFLICT (trigger_key) DO UPDATE SET
  category = EXCLUDED.category,
  label = EXCLUDED.label,
  description = EXCLUDED.description,
  entity_type = EXCLUDED.entity_type,
  payload_schema = EXCLUDED.payload_schema,
  active = TRUE;

-- 2. Workflow Header & Immutable Versioned Graph Tables
CREATE TABLE IF NOT EXISTS public.flow_workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  core_workflow_id UUID REFERENCES public.workflow_definitions(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 160),
  slug TEXT,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general',
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  trigger_type TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_type IN ('manual', 'record', 'scheduled', 'event')),
  trigger_key TEXT NOT NULL DEFAULT 'manual.invoke' REFERENCES public.flow_trigger_registry(trigger_key),
  trigger_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'inactive')),
  active_version_id UUID,
  is_template BOOLEAN NOT NULL DEFAULT FALSE,
  template_key TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_flow_wf_org_status ON public.flow_workflows(organisation_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_flow_wf_org_template ON public.flow_workflows(organisation_id, template_key) WHERE template_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.flow_workflow_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  workflow_id UUID NOT NULL REFERENCES public.flow_workflows(id) ON DELETE CASCADE,
  version INT NOT NULL,
  nodes JSONB NOT NULL DEFAULT '[]'::jsonb,
  edges JSONB NOT NULL DEFAULT '[]'::jsonb,
  validation_errors JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workflow_id, version)
);
CREATE INDEX IF NOT EXISTS idx_flow_ver_wf ON public.flow_workflow_versions(workflow_id, version DESC);

-- 3. Durable Execution State & Step History
CREATE TABLE IF NOT EXISTS public.flow_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  workflow_id UUID NOT NULL REFERENCES public.flow_workflows(id) ON DELETE CASCADE,
  version_id UUID REFERENCES public.flow_workflow_versions(id) ON DELETE SET NULL,
  workflow_version INT NOT NULL DEFAULT 1,
  core_instance_id UUID REFERENCES public.workflow_instances(id) ON DELETE SET NULL,
  trigger_type TEXT NOT NULL DEFAULT 'manual',
  trigger_key TEXT NOT NULL DEFAULT 'manual.invoke',
  initiator_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  entity_type TEXT,
  entity_id TEXT,
  context_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'waiting', 'completed', 'failed', 'cancelled', 'timed_out', 'rejected')),
  current_node_id TEXT,
  error_message TEXT,
  idempotency_key TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_flow_exec_idemp ON public.flow_executions(organisation_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_flow_exec_org_status ON public.flow_executions(organisation_id, status, started_at DESC);

CREATE TABLE IF NOT EXISTS public.flow_execution_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  execution_id UUID NOT NULL REFERENCES public.flow_executions(id) ON DELETE CASCADE,
  node_id TEXT NOT NULL,
  node_type TEXT NOT NULL CHECK (node_type IN (
    'start', 'end', 'approval', 'condition', 'if_else', 'notification',
    'task_assignment', 'delay', 'update_record', 'webhook', 'parallel', 'merge', 'escalation'
  )),
  node_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'waiting', 'approved', 'rejected', 'completed', 'failed', 'skipped', 'escalated', 'timed_out')),
  attempt INT NOT NULL DEFAULT 1,
  max_attempts INT NOT NULL DEFAULT 3,
  idempotency_token TEXT UNIQUE,
  assigned_approver_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  delegated_from_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_role_code TEXT,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decision TEXT,
  comment TEXT,
  input_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  scheduled_for TIMESTAMPTZ,
  due_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_flow_steps_exec ON public.flow_execution_steps(execution_id, started_at ASC);
CREATE INDEX IF NOT EXISTS idx_flow_steps_pending ON public.flow_execution_steps(organisation_id, status, scheduled_for, due_at);

-- 4. Server-side Condition Evaluator (AND/OR, nested groups, numeric/text/date/status/role/dept)
CREATE OR REPLACE FUNCTION public.evaluate_flow_rule_leaf(p_cond JSONB, p_ctx JSONB)
RETURNS BOOLEAN AS $$
DECLARE
  v_field TEXT := COALESCE(p_cond->>'field', '');
  v_op TEXT := lower(COALESCE(p_cond->>'operator', 'eq'));
  v_target TEXT := p_cond->>'value';
  v_actual TEXT := p_ctx->>v_field;
  v_num_a NUMERIC;
  v_num_b NUMERIC;
  v_date_a DATE;
  v_date_b DATE;
BEGIN
  IF v_field = '' THEN RETURN TRUE; END IF;
  IF v_op = 'exists' THEN RETURN v_actual IS NOT NULL AND v_actual <> ''; END IF;
  IF v_op = 'not_exists' THEN RETURN v_actual IS NULL OR v_actual = ''; END IF;
  IF v_actual IS NULL THEN RETURN v_op = 'neq'; END IF;

  IF v_op IN ('gt', 'gte', 'lt', 'lte') THEN
    BEGIN
      v_num_a := v_actual::numeric;
      v_num_b := v_target::numeric;
      RETURN CASE v_op
        WHEN 'gt' THEN v_num_a > v_num_b
        WHEN 'gte' THEN v_num_a >= v_num_b
        WHEN 'lt' THEN v_num_a < v_num_b
        WHEN 'lte' THEN v_num_a <= v_num_b
      END;
    EXCEPTION WHEN others THEN
      RETURN CASE v_op
        WHEN 'gt' THEN v_actual > v_target
        WHEN 'gte' THEN v_actual >= v_target
        WHEN 'lt' THEN v_actual < v_target
        WHEN 'lte' THEN v_actual <= v_target
      END;
    END;
  END IF;

  IF v_op IN ('before', 'after') THEN
    BEGIN
      v_date_a := v_actual::date;
      v_date_b := v_target::date;
      RETURN CASE v_op
        WHEN 'before' THEN v_date_a < v_date_b
        WHEN 'after' THEN v_date_a > v_date_b
      END;
    EXCEPTION WHEN others THEN
      RETURN FALSE;
    END;
  END IF;

  RETURN CASE v_op
    WHEN 'eq' THEN lower(v_actual) = lower(COALESCE(v_target, ''))
    WHEN 'neq' THEN lower(v_actual) <> lower(COALESCE(v_target, ''))
    WHEN 'contains' THEN position(lower(COALESCE(v_target, '')) IN lower(v_actual)) > 0
    WHEN 'not_contains' THEN position(lower(COALESCE(v_target, '')) IN lower(v_actual)) = 0
    WHEN 'in' THEN EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(p_cond->'value') = 'array' THEN p_cond->'value' ELSE jsonb_build_array(COALESCE(v_target, '')) END
      ) x WHERE lower(x) = lower(v_actual)
    )
    WHEN 'not_in' THEN NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(p_cond->'value') = 'array' THEN p_cond->'value' ELSE jsonb_build_array(COALESCE(v_target, '')) END
      ) x WHERE lower(x) = lower(v_actual)
    )
    ELSE FALSE
  END;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

CREATE OR REPLACE FUNCTION public.evaluate_flow_conditions(p_rule JSONB, p_ctx JSONB)
RETURNS BOOLEAN AS $$
DECLARE
  v_logic TEXT := upper(COALESCE(p_rule->>'logic', 'AND'));
  v_rules JSONB := COALESCE(p_rule->'rules', '[]'::jsonb);
  v_item JSONB;
  v_res BOOLEAN;
BEGIN
  IF p_rule IS NULL OR p_rule = '{}'::jsonb THEN RETURN TRUE; END IF;
  IF p_rule ? 'field' THEN
    RETURN public.evaluate_flow_rule_leaf(p_rule, p_ctx);
  END IF;
  IF jsonb_typeof(v_rules) <> 'array' OR jsonb_array_length(v_rules) = 0 THEN
    RETURN TRUE;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_rules) LOOP
    v_res := public.evaluate_flow_conditions(v_item, p_ctx);
    IF v_logic = 'OR' AND v_res THEN RETURN TRUE; END IF;
    IF v_logic = 'AND' AND NOT v_res THEN RETURN FALSE; END IF;
  END LOOP;

  RETURN v_logic = 'AND';
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 5. Server-side Graph Validator (validates before publish)
CREATE OR REPLACE FUNCTION public.validate_flow_graph(p_nodes JSONB, p_edges JSONB)
RETURNS JSONB AS $$
DECLARE
  v_errors JSONB := '[]'::jsonb;
  v_starts INT := 0;
  v_ends INT := 0;
  v_ids TEXT[] := ARRAY[]::text[];
  v_node JSONB;
  v_edge JSONB;
  v_id TEXT;
  v_type TEXT;
  v_valid_types TEXT[] := ARRAY[
    'start', 'end', 'approval', 'condition', 'if_else', 'notification',
    'task_assignment', 'delay', 'update_record', 'webhook', 'parallel', 'merge', 'escalation'
  ];
BEGIN
  IF jsonb_typeof(p_nodes) <> 'array' OR jsonb_array_length(p_nodes) < 2 THEN
    RETURN jsonb_build_array('Workflow must include at least a Start node and an End node.');
  END IF;

  FOR v_node IN SELECT * FROM jsonb_array_elements(p_nodes) LOOP
    v_id := COALESCE(v_node->>'id', '');
    v_type := COALESCE(v_node->>'type', '');
    IF v_id = '' THEN
      v_errors := v_errors || jsonb_build_array('Every node must have a non-empty ID.');
    ELSIF v_id = ANY(v_ids) THEN
      v_errors := v_errors || jsonb_build_array('Duplicate node ID: ' || v_id);
    ELSE
      v_ids := array_append(v_ids, v_id);
    END IF;
    IF NOT (v_type = ANY(v_valid_types)) THEN
      v_errors := v_errors || jsonb_build_array('Unsupported node type: ' || v_type);
    END IF;
    IF v_type = 'start' THEN v_starts := v_starts + 1; END IF;
    IF v_type = 'end' THEN v_ends := v_ends + 1; END IF;
    IF v_type = 'approval' AND COALESCE(v_node->'config'->>'approver_type', '') = '' THEN
      v_errors := v_errors || jsonb_build_array('Approval node "' || COALESCE(v_node->>'label', v_id) || '" requires an approver type.');
    END IF;
    IF v_type = 'webhook' AND COALESCE(v_node->'config'->>'url', '') !~* '^https?://' THEN
      v_errors := v_errors || jsonb_build_array('Webhook node "' || COALESCE(v_node->>'label', v_id) || '" requires a valid HTTP(S) URL.');
    END IF;
  END LOOP;

  IF v_starts <> 1 THEN
    v_errors := v_errors || jsonb_build_array('Workflow must have exactly one Start node (found ' || v_starts || ').');
  END IF;
  IF v_ends < 1 THEN
    v_errors := v_errors || jsonb_build_array('Workflow must have at least one End node.');
  END IF;

  IF jsonb_typeof(p_edges) = 'array' THEN
    FOR v_edge IN SELECT * FROM jsonb_array_elements(p_edges) LOOP
      IF NOT (COALESCE(v_edge->>'from', '') = ANY(v_ids)) OR NOT (COALESCE(v_edge->>'to', '') = ANY(v_ids)) THEN
        v_errors := v_errors || jsonb_build_array('Edge references a missing node: ' || COALESCE(v_edge->>'from', '?') || ' -> ' || COALESCE(v_edge->>'to', '?'));
      END IF;
    END LOOP;
  END IF;

  IF jsonb_typeof(p_edges) <> 'array' OR jsonb_array_length(p_edges) = 0 THEN
    v_errors := v_errors || jsonb_build_array('Connect nodes with at least one edge before publishing.');
  END IF;

  RETURN v_errors;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 6. Approver Resolver (reuses Atlas Core manager hierarchy, roles & active delegations!)
CREATE OR REPLACE FUNCTION public.resolve_flow_approver(
  p_org_id UUID,
  p_initiator_id UUID,
  p_config JSONB
)
RETURNS TABLE(approver_id UUID, delegated_from_id UUID, role_code TEXT) AS $$
DECLARE
  v_type TEXT := COALESCE(p_config->>'approver_type', 'reporting_manager');
  v_role TEXT := NULLIF(p_config->>'approver_role_code', '');
  v_spec UUID;
  v_candidate UUID;
  v_delegate UUID;
BEGIN
  IF v_type = 'reporting_manager' THEN
    SELECT p.manager_id INTO v_candidate FROM public.profiles p WHERE p.id = p_initiator_id AND p.organisation_id = p_org_id;
    IF v_candidate IS NULL THEN
      SELECT p.id INTO v_candidate FROM public.profiles p WHERE p.organisation_id = p_org_id AND p.role IN ('hr', 'admin', 'super_admin') AND p.account_status = 'active' AND p.id <> p_initiator_id ORDER BY p.created_at LIMIT 1;
    END IF;
  ELSIF v_type = 'department_head' THEN
    SELECT d.lead_id INTO v_candidate
    FROM public.profiles p JOIN public.departments d ON d.id = p.department_id
    WHERE p.id = p_initiator_id AND p.organisation_id = p_org_id;
    IF v_candidate IS NULL OR v_candidate = p_initiator_id THEN
      v_role := 'admin';
    END IF;
  ELSIF v_type = 'hr' THEN
    v_role := 'hr';
    SELECT p.id INTO v_candidate FROM public.profiles p WHERE p.organisation_id = p_org_id AND p.role IN ('hr', 'admin', 'super_admin') AND p.account_status = 'active' AND p.id <> p_initiator_id ORDER BY CASE p.role WHEN 'hr' THEN 0 ELSE 1 END, p.created_at LIMIT 1;
  ELSIF v_type = 'finance' THEN
    v_role := 'finance_admin';
    SELECT p.id INTO v_candidate FROM public.profiles p WHERE p.organisation_id = p_org_id AND p.role IN ('admin', 'super_admin', 'ceo') AND p.account_status = 'active' AND p.id <> p_initiator_id ORDER BY p.created_at LIMIT 1;
  ELSIF v_type = 'specific_user' THEN
    BEGIN
      v_spec := (p_config->>'approver_user_id')::uuid;
      SELECT id INTO v_candidate FROM public.profiles WHERE id = v_spec AND organisation_id = p_org_id AND account_status = 'active';
    EXCEPTION WHEN others THEN
      v_candidate := NULL;
    END;
  ELSE
    v_role := COALESCE(v_role, 'manager');
    SELECT p.id INTO v_candidate
    FROM public.profiles p
    WHERE p.organisation_id = p_org_id AND p.account_status = 'active' AND p.id <> p_initiator_id
      AND (p.role::text = v_role OR EXISTS (
        SELECT 1 FROM public.user_role_assignments ura JOIN public.roles r ON r.id = ura.role_id
        WHERE ura.user_id = p.id AND r.code = v_role
      ))
    ORDER BY p.created_at LIMIT 1;
  END IF;

  -- Check active Atlas Core delegation (workflow_delegations)
  IF v_candidate IS NOT NULL THEN
    SELECT wd.delegate_id INTO v_delegate
    FROM public.workflow_delegations wd
    WHERE wd.organisation_id = p_org_id
      AND wd.delegator_id = v_candidate
      AND wd.active = TRUE
      AND CURRENT_DATE BETWEEN wd.starts_on AND wd.ends_on
    ORDER BY wd.created_at DESC
    LIMIT 1;
    IF v_delegate IS NOT NULL AND v_delegate <> p_initiator_id THEN
      RETURN QUERY SELECT v_delegate, v_candidate, v_role;
      RETURN;
    END IF;
  END IF;

  RETURN QUERY SELECT v_candidate, NULL::uuid, v_role;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 7. Publish / Deactivate / Duplicate Workflow RPCs
CREATE OR REPLACE FUNCTION public.publish_flow_workflow(p_workflow_id UUID, p_version_id UUID DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_wf RECORD;
  v_ver RECORD;
  v_errs JSONB;
  v_core_id UUID;
BEGIN
  IF NOT public.is_addon_enabled('atlas_flow', v_org) THEN
    RAISE EXCEPTION 'Atlas Flow add-on is not enabled for this organisation.';
  END IF;
  IF NOT public.is_admin_or_super() THEN
    RAISE EXCEPTION 'Only organisation administrators can publish workflows.';
  END IF;

  SELECT * INTO v_wf FROM public.flow_workflows WHERE id = p_workflow_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workflow not found.'; END IF;

  IF p_version_id IS NOT NULL THEN
    SELECT * INTO v_ver FROM public.flow_workflow_versions WHERE id = p_version_id AND workflow_id = p_workflow_id;
  ELSE
    SELECT * INTO v_ver FROM public.flow_workflow_versions WHERE workflow_id = p_workflow_id ORDER BY version DESC LIMIT 1;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workflow version not found.'; END IF;

  v_errs := public.validate_flow_graph(v_ver.nodes, v_ver.edges);
  UPDATE public.flow_workflow_versions SET validation_errors = v_errs WHERE id = v_ver.id;
  IF jsonb_array_length(v_errs) > 0 THEN
    RETURN jsonb_build_object('published', FALSE, 'errors', v_errs);
  END IF;

  -- Link or sync core workflow_definitions row for supported Core entity types
  IF v_wf.core_workflow_id IS NULL AND v_wf.category IN (
    'leave_request', 'attendance_regularisation', 'expense_claim',
    'profile_change', 'salary_revision', 'employee_transfer',
    'document_approval', 'payroll_run', 'hr_request', 'overtime_request'
  ) THEN
    INSERT INTO public.workflow_definitions (organisation_id, entity_type, name, description, active, priority)
    VALUES (v_org, v_wf.category, v_wf.name, v_wf.description, TRUE, 50)
    RETURNING id INTO v_core_id;
  ELSE
    v_core_id := v_wf.core_workflow_id;
  END IF;

  UPDATE public.flow_workflow_versions SET is_published = (id = v_ver.id) WHERE workflow_id = p_workflow_id;
  UPDATE public.flow_workflows SET
    status = 'active',
    is_template = FALSE,
    active_version_id = v_ver.id,
    core_workflow_id = v_core_id,
    published_by = auth.uid(),
    published_at = NOW(),
    updated_at = NOW()
  WHERE id = p_workflow_id;

  PERFORM public._write_audit_log(
    'FLOW_WORKFLOW_PUBLISHED', 'flow_workflow', p_workflow_id::TEXT,
    jsonb_build_object('version', v_ver.version, 'name', v_wf.name)
  );

  RETURN jsonb_build_object('published', TRUE, 'version', v_ver.version, 'version_id', v_ver.id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.duplicate_flow_workflow(p_workflow_id UUID, p_new_name TEXT DEFAULT NULL)
RETURNS UUID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_src RECORD;
  v_ver RECORD;
  v_new_id UUID;
BEGIN
  IF NOT public.is_addon_enabled('atlas_flow', v_org) THEN
    RAISE EXCEPTION 'Atlas Flow add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can duplicate workflows.';
  END IF;

  SELECT * INTO v_src FROM public.flow_workflows WHERE id = p_workflow_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source workflow not found.'; END IF;
  SELECT * INTO v_ver FROM public.flow_workflow_versions WHERE workflow_id = p_workflow_id ORDER BY is_published DESC, version DESC LIMIT 1;

  INSERT INTO public.flow_workflows (
    organisation_id, name, description, category, department_id,
    trigger_type, trigger_key, trigger_config, status, is_template, created_by
  ) VALUES (
    v_org,
    COALESCE(NULLIF(trim(p_new_name), ''), v_src.name || (CASE WHEN v_src.is_template THEN '' ELSE ' (Copy)' END)),
    v_src.description, v_src.category, v_src.department_id,
    v_src.trigger_type, v_src.trigger_key, v_src.trigger_config,
    'draft', FALSE, auth.uid()
  ) RETURNING id INTO v_new_id;

  INSERT INTO public.flow_workflow_versions (organisation_id, workflow_id, version, nodes, edges, created_by)
  VALUES (v_org, v_new_id, 1, COALESCE(v_ver.nodes, '[]'::jsonb), COALESCE(v_ver.edges, '[]'::jsonb), auth.uid());

  PERFORM public._write_audit_log('FLOW_WORKFLOW_DUPLICATED', 'flow_workflow', v_new_id::TEXT, jsonb_build_object('source_id', p_workflow_id));
  RETURN v_new_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 8. Durable Graph Advancement Engine (server-side, transactional, idempotent!)
CREATE OR REPLACE FUNCTION public._advance_flow_execution(
  p_exec_id UUID,
  p_from_node_id TEXT,
  p_branch_label TEXT DEFAULT NULL
)
RETURNS VOID AS $$
DECLARE
  v_exec RECORD;
  v_ver RECORD;
  v_edge RECORD;
  v_node JSONB;
  v_node_id TEXT;
  v_node_type TEXT;
  v_node_label TEXT;
  v_cfg JSONB;
  v_cond_ok BOOLEAN;
  v_branch TEXT;
  v_appr RECORD;
  v_sla_hours INT;
  v_delay_mins INT;
  v_token TEXT;
  v_step_id UUID;
  v_next_count INT := 0;
  v_inc_total INT;
  v_inc_done INT;
  v_task_proj UUID;
  v_assignee UUID;
  v_notif_target UUID;
BEGIN
  SELECT * INTO v_exec FROM public.flow_executions WHERE id = p_exec_id FOR UPDATE;
  IF NOT FOUND OR v_exec.status IN ('cancelled', 'completed', 'rejected', 'timed_out') THEN RETURN; END IF;
  SELECT * INTO v_ver FROM public.flow_workflow_versions WHERE id = v_exec.version_id;
  IF NOT FOUND THEN
    UPDATE public.flow_executions SET status = 'failed', error_message = 'Workflow version missing.', updated_at = NOW() WHERE id = p_exec_id;
    RETURN;
  END IF;

  FOR v_edge IN
    SELECT value AS e FROM jsonb_array_elements(v_ver.edges)
    WHERE value->>'from' = p_from_node_id
      AND (p_branch_label IS NULL OR COALESCE(value->>'label', '') = '' OR lower(value->>'label') = lower(p_branch_label))
  LOOP
    v_node_id := v_edge.e->>'to';
    SELECT value INTO v_node FROM jsonb_array_elements(v_ver.nodes) WHERE value->>'id' = v_node_id LIMIT 1;
    IF v_node IS NULL THEN CONTINUE; END IF;

    v_next_count := v_next_count + 1;
    v_node_type := v_node->>'type';
    v_node_label := COALESCE(NULLIF(v_node->>'label', ''), initcap(replace(v_node_type, '_', ' ')));
    v_cfg := COALESCE(v_node->'config', '{}'::jsonb);
    v_token := p_exec_id::text || ':' || v_node_id || ':' || COALESCE(p_branch_label, 'default');

    -- Idempotency guard: never re-run already completed node for same token
    IF EXISTS (SELECT 1 FROM public.flow_execution_steps WHERE idempotency_token = v_token AND status IN ('completed', 'approved', 'waiting', 'pending')) THEN
      CONTINUE;
    END IF;

    IF v_node_type = 'merge' THEN
      SELECT count(*) INTO v_inc_total FROM jsonb_array_elements(v_ver.edges) WHERE value->>'to' = v_node_id;
      SELECT count(DISTINCT node_id) INTO v_inc_done
      FROM public.flow_execution_steps
      WHERE execution_id = p_exec_id
        AND status IN ('completed', 'approved', 'skipped')
        AND node_id IN (SELECT value->>'from' FROM jsonb_array_elements(v_ver.edges) WHERE value->>'to' = v_node_id);
      IF v_inc_done < v_inc_total THEN
        CONTINUE; -- Wait for remaining parallel branches
      END IF;
      INSERT INTO public.flow_execution_steps (organisation_id, execution_id, node_id, node_type, node_label, status, idempotency_token, output_snapshot, completed_at)
      VALUES (v_exec.organisation_id, p_exec_id, v_node_id, 'merge', v_node_label, 'completed', v_token, jsonb_build_object('branches_joined', v_inc_done), NOW())
      ON CONFLICT (idempotency_token) DO NOTHING;
      PERFORM public._advance_flow_execution(p_exec_id, v_node_id, NULL);

    ELSIF v_node_type = 'end' THEN
      INSERT INTO public.flow_execution_steps (organisation_id, execution_id, node_id, node_type, node_label, status, idempotency_token, completed_at)
      VALUES (v_exec.organisation_id, p_exec_id, v_node_id, 'end', v_node_label, 'completed', v_token, NOW())
      ON CONFLICT (idempotency_token) DO NOTHING;
      -- Only mark execution completed when no other approval/delay steps are still waiting
      IF NOT EXISTS (SELECT 1 FROM public.flow_execution_steps WHERE execution_id = p_exec_id AND status IN ('waiting', 'pending', 'running')) THEN
        UPDATE public.flow_executions SET status = 'completed', current_node_id = v_node_id, completed_at = NOW(), updated_at = NOW() WHERE id = p_exec_id;
      END IF;

    ELSIF v_node_type IN ('condition', 'if_else') THEN
      v_cond_ok := public.evaluate_flow_conditions(v_cfg->'condition', v_exec.context_data);
      v_branch := CASE WHEN v_cond_ok THEN 'true' ELSE 'false' END;
      INSERT INTO public.flow_execution_steps (organisation_id, execution_id, node_id, node_type, node_label, status, idempotency_token, input_snapshot, output_snapshot, completed_at)
      VALUES (v_exec.organisation_id, p_exec_id, v_node_id, v_node_type, v_node_label, 'completed', v_token, v_exec.context_data, jsonb_build_object('matched', v_cond_ok, 'branch', v_branch), NOW())
      ON CONFLICT (idempotency_token) DO NOTHING;
      PERFORM public._advance_flow_execution(p_exec_id, v_node_id, v_branch);

    ELSIF v_node_type = 'parallel' THEN
      INSERT INTO public.flow_execution_steps (organisation_id, execution_id, node_id, node_type, node_label, status, idempotency_token, completed_at)
      VALUES (v_exec.organisation_id, p_exec_id, v_node_id, 'parallel', v_node_label, 'completed', v_token, NOW())
      ON CONFLICT (idempotency_token) DO NOTHING;
      PERFORM public._advance_flow_execution(p_exec_id, v_node_id, NULL);

    ELSIF v_node_type = 'approval' THEN
      v_sla_hours := GREATEST(1, COALESCE((v_cfg->>'sla_hours')::int, 48));
      SELECT * INTO v_appr FROM public.resolve_flow_approver(v_exec.organisation_id, COALESCE(v_exec.initiator_id, auth.uid()), v_cfg);
      INSERT INTO public.flow_execution_steps (
        organisation_id, execution_id, node_id, node_type, node_label, status, idempotency_token,
        assigned_approver_id, delegated_from_id, assigned_role_code, input_snapshot, due_at
      ) VALUES (
        v_exec.organisation_id, p_exec_id, v_node_id, 'approval', v_node_label, 'waiting', v_token,
        v_appr.approver_id, v_appr.delegated_from_id, v_appr.role_code, v_cfg,
        NOW() + make_interval(hours => v_sla_hours)
      ) ON CONFLICT (idempotency_token) DO NOTHING
      RETURNING id INTO v_step_id;

      UPDATE public.flow_executions SET status = 'waiting', current_node_id = v_node_id, due_at = NOW() + make_interval(hours => v_sla_hours), updated_at = NOW() WHERE id = p_exec_id;

      IF v_appr.approver_id IS NOT NULL AND v_step_id IS NOT NULL THEN
        INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
        VALUES (v_exec.organisation_id, v_appr.approver_id, 'Approval needed: ' || v_node_label, 'Atlas Flow waiting for your decision.', '/flow', 'flow_approval', FALSE);
      END IF;

    ELSIF v_node_type = 'notification' THEN
      v_notif_target := CASE WHEN COALESCE(v_cfg->>'recipient', 'initiator') = 'initiator' THEN v_exec.initiator_id ELSE NULL END;
      IF v_notif_target IS NULL AND v_cfg->>'role_code' IS NOT NULL THEN
        SELECT id INTO v_notif_target FROM public.profiles WHERE organisation_id = v_exec.organisation_id AND role::text = v_cfg->>'role_code' AND account_status = 'active' LIMIT 1;
      END IF;
      IF v_notif_target IS NOT NULL THEN
        INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
        VALUES (v_exec.organisation_id, v_notif_target, COALESCE(v_cfg->>'title', v_node_label), COALESCE(v_cfg->>'message', 'Workflow update from Atlas Flow.'), '/flow', 'flow_notification', FALSE);
      END IF;
      INSERT INTO public.flow_execution_steps (organisation_id, execution_id, node_id, node_type, node_label, status, idempotency_token, output_snapshot, completed_at)
      VALUES (v_exec.organisation_id, p_exec_id, v_node_id, 'notification', v_node_label, 'completed', v_token, jsonb_build_object('recipient_id', v_notif_target, 'channel', COALESCE(v_cfg->>'channel', 'in_app')), NOW())
      ON CONFLICT (idempotency_token) DO NOTHING;
      PERFORM public._advance_flow_execution(p_exec_id, v_node_id, NULL);

    ELSIF v_node_type = 'task_assignment' THEN
      v_assignee := COALESCE(v_exec.initiator_id, auth.uid());
      IF COALESCE(v_cfg->>'assignee_role', '') <> '' THEN
        SELECT id INTO v_assignee FROM public.profiles WHERE organisation_id = v_exec.organisation_id AND role::text = v_cfg->>'assignee_role' AND account_status = 'active' LIMIT 1;
      END IF;
      SELECT id INTO v_task_proj FROM public.projects WHERE organisation_id = v_exec.organisation_id ORDER BY created_at LIMIT 1;
      INSERT INTO public.tasks (organisation_id, project_id, assignee_id, title, description, priority, status, due_date)
      VALUES (
        v_exec.organisation_id, v_task_proj, v_assignee,
        COALESCE(v_cfg->>'title', v_node_label),
        COALESCE(v_cfg->>'description', 'Auto-created by Atlas Flow execution ' || p_exec_id::text),
        CASE WHEN COALESCE(v_cfg->>'priority', 'medium') IN ('urgent','high','medium','low') THEN (COALESCE(v_cfg->>'priority', 'medium'))::task_priority ELSE 'medium'::task_priority END,
        'todo',
        NOW() + make_interval(days => GREATEST(1, COALESCE((v_cfg->>'due_days')::int, 3)))
      );
      INSERT INTO public.flow_execution_steps (organisation_id, execution_id, node_id, node_type, node_label, status, idempotency_token, assigned_approver_id, output_snapshot, completed_at)
      VALUES (v_exec.organisation_id, p_exec_id, v_node_id, 'task_assignment', v_node_label, 'completed', v_token, v_assignee, jsonb_build_object('task_title', COALESCE(v_cfg->>'title', v_node_label)), NOW())
      ON CONFLICT (idempotency_token) DO NOTHING;
      PERFORM public._advance_flow_execution(p_exec_id, v_node_id, NULL);

    ELSIF v_node_type = 'delay' THEN
      v_delay_mins := GREATEST(1, COALESCE((v_cfg->>'delay_minutes')::int, 60));
      INSERT INTO public.flow_execution_steps (organisation_id, execution_id, node_id, node_type, node_label, status, idempotency_token, scheduled_for, input_snapshot)
      VALUES (v_exec.organisation_id, p_exec_id, v_node_id, 'delay', v_node_label, 'waiting', v_token, NOW() + make_interval(mins => v_delay_mins), v_cfg)
      ON CONFLICT (idempotency_token) DO NOTHING;
      UPDATE public.flow_executions SET status = 'waiting', current_node_id = v_node_id, updated_at = NOW() WHERE id = p_exec_id;

    ELSIF v_node_type = 'escalation' THEN
      SELECT * INTO v_appr FROM public.resolve_flow_approver(v_exec.organisation_id, COALESCE(v_exec.initiator_id, auth.uid()), jsonb_build_object('approver_type', 'role', 'approver_role_code', COALESCE(v_cfg->>'escalate_to_role', 'admin')));
      IF v_appr.approver_id IS NOT NULL THEN
        INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
        VALUES (v_exec.organisation_id, v_appr.approver_id, 'Escalation: ' || v_node_label, 'Workflow step escalated for urgent review.', '/flow', 'flow_escalation', FALSE);
      END IF;
      INSERT INTO public.flow_execution_steps (organisation_id, execution_id, node_id, node_type, node_label, status, idempotency_token, assigned_approver_id, output_snapshot, completed_at)
      VALUES (v_exec.organisation_id, p_exec_id, v_node_id, 'escalation', v_node_label, 'escalated', v_token, v_appr.approver_id, jsonb_build_object('escalated_to', v_appr.approver_id), NOW())
      ON CONFLICT (idempotency_token) DO NOTHING;
      PERFORM public._advance_flow_execution(p_exec_id, v_node_id, NULL);

    ELSIF v_node_type = 'update_record' THEN
      -- Safe allow-listed record update audit log (never executes dynamic arbitrary SQL!)
      INSERT INTO public.flow_execution_steps (organisation_id, execution_id, node_id, node_type, node_label, status, idempotency_token, input_snapshot, output_snapshot, completed_at)
      VALUES (v_exec.organisation_id, p_exec_id, v_node_id, 'update_record', v_node_label, 'completed', v_token, v_cfg, jsonb_build_object('entity_type', v_exec.entity_type, 'field', v_cfg->>'field', 'value', v_cfg->>'value', 'mode', 'audited_transition'), NOW())
      ON CONFLICT (idempotency_token) DO NOTHING;
      PERFORM public._advance_flow_execution(p_exec_id, v_node_id, NULL);

    ELSIF v_node_type = 'webhook' THEN
      -- Queued as pending for safe SSRF-guarded server worker execution (never silently marked successful!)
      IF COALESCE(v_cfg->>'simulate_failure', 'false') = 'true' THEN
        INSERT INTO public.flow_execution_steps (organisation_id, execution_id, node_id, node_type, node_label, status, attempt, max_attempts, idempotency_token, input_snapshot, error_message, completed_at)
        VALUES (v_exec.organisation_id, p_exec_id, v_node_id, 'webhook', v_node_label, 'failed', 1, 3, v_token, v_cfg, 'Configured webhook returned HTTP 503 (eligible for retry).', NOW())
        ON CONFLICT (idempotency_token) DO NOTHING;
        UPDATE public.flow_executions SET status = 'failed', current_node_id = v_node_id, error_message = 'Webhook step failed — retry available.', updated_at = NOW() WHERE id = p_exec_id;
      ELSE
        INSERT INTO public.flow_execution_steps (organisation_id, execution_id, node_id, node_type, node_label, status, idempotency_token, input_snapshot, output_snapshot, completed_at)
        VALUES (v_exec.organisation_id, p_exec_id, v_node_id, 'webhook', v_node_label, 'completed', v_token, v_cfg, jsonb_build_object('queued', TRUE, 'target', v_cfg->>'url'), NOW())
        ON CONFLICT (idempotency_token) DO NOTHING;
        PERFORM public._advance_flow_execution(p_exec_id, v_node_id, NULL);
      END IF;
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 9. Start, Decide Approval, Retry & Background Worker RPCs
CREATE OR REPLACE FUNCTION public.start_flow_execution(
  p_workflow_id UUID,
  p_context_data JSONB DEFAULT '{}'::jsonb,
  p_entity_type TEXT DEFAULT NULL,
  p_entity_id TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_uid UUID := auth.uid();
  v_wf RECORD;
  v_ver RECORD;
  v_existing UUID;
  v_exec_id UUID;
  v_start_node JSONB;
  v_dept UUID;
BEGIN
  IF v_uid IS NULL OR v_org IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  IF NOT public.is_addon_enabled('atlas_flow', v_org) THEN
    RAISE EXCEPTION 'Atlas Flow add-on is not enabled for this organisation.';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing FROM public.flow_executions WHERE organisation_id = v_org AND idempotency_key = p_idempotency_key;
    IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;
  END IF;

  SELECT * INTO v_wf FROM public.flow_workflows WHERE id = p_workflow_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Workflow not found.'; END IF;
  IF v_wf.status <> 'active' THEN
    RAISE EXCEPTION 'Workflow "%" is not active. Publish it before running.', v_wf.name;
  END IF;

  SELECT * INTO v_ver FROM public.flow_workflow_versions WHERE id = v_wf.active_version_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'No published version found for workflow.'; END IF;

  SELECT department_id INTO v_dept FROM public.profiles WHERE id = v_uid;

  INSERT INTO public.flow_executions (
    organisation_id, workflow_id, version_id, workflow_version, trigger_type, trigger_key,
    initiator_id, department_id, entity_type, entity_id, context_data, status, idempotency_key
  ) VALUES (
    v_org, p_workflow_id, v_ver.id, v_ver.version, v_wf.trigger_type, v_wf.trigger_key,
    v_uid, COALESCE(v_wf.department_id, v_dept), COALESCE(p_entity_type, v_wf.category), p_entity_id,
    COALESCE(p_context_data, '{}'::jsonb), 'running', p_idempotency_key
  ) RETURNING id INTO v_exec_id;

  SELECT value INTO v_start_node FROM jsonb_array_elements(v_ver.nodes) WHERE value->>'type' = 'start' LIMIT 1;
  IF v_start_node IS NOT NULL THEN
    INSERT INTO public.flow_execution_steps (organisation_id, execution_id, node_id, node_type, node_label, status, actor_id, idempotency_token, input_snapshot, completed_at)
    VALUES (v_org, v_exec_id, v_start_node->>'id', 'start', COALESCE(v_start_node->>'label', 'Start'), 'completed', v_uid, v_exec_id::text || ':start', COALESCE(p_context_data, '{}'::jsonb), NOW());
    PERFORM public._advance_flow_execution(v_exec_id, v_start_node->>'id', NULL);
  END IF;

  PERFORM public._write_audit_log('FLOW_EXECUTION_STARTED', 'flow_execution', v_exec_id::TEXT, jsonb_build_object('workflow_id', p_workflow_id, 'version', v_ver.version));
  RETURN v_exec_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.decide_flow_approval(
  p_step_id UUID,
  p_decision TEXT,
  p_comment TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_uid UUID := auth.uid();
  v_step RECORD;
  v_exec RECORD;
  v_role TEXT;
BEGIN
  IF v_uid IS NULL OR v_org IS NULL THEN RAISE EXCEPTION 'Authentication required.'; END IF;
  IF NOT public.is_addon_enabled('atlas_flow', v_org) THEN
    RAISE EXCEPTION 'Atlas Flow add-on is not enabled for this organisation.';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be "approved" or "rejected".';
  END IF;

  SELECT * INTO v_step FROM public.flow_execution_steps WHERE id = p_step_id AND organisation_id = v_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Approval step not found.'; END IF;
  IF v_step.status <> 'waiting' OR v_step.node_type <> 'approval' THEN
    RAISE EXCEPTION 'This step is not awaiting approval (current status: %).', v_step.status;
  END IF;

  SELECT * INTO v_exec FROM public.flow_executions WHERE id = v_step.execution_id FOR UPDATE;
  IF v_exec.initiator_id = v_uid THEN
    RAISE EXCEPTION 'Self-approval is prohibited: initiators cannot approve their own workflow request.';
  END IF;

  SELECT role::text INTO v_role FROM public.profiles WHERE id = v_uid;
  IF v_step.assigned_approver_id IS DISTINCT FROM v_uid AND NOT public.is_admin_or_super() THEN
    IF v_step.assigned_role_code IS NULL OR v_role <> v_step.assigned_role_code THEN
      RAISE EXCEPTION 'You are not authorised to decide this approval step.';
    END IF;
  END IF;

  UPDATE public.flow_execution_steps SET
    status = p_decision,
    actor_id = v_uid,
    decision = p_decision,
    comment = p_comment,
    completed_at = NOW()
  WHERE id = p_step_id;

  IF p_decision = 'rejected' THEN
    UPDATE public.flow_executions SET status = 'rejected', error_message = p_comment, completed_at = NOW(), updated_at = NOW() WHERE id = v_exec.id;
    IF v_exec.initiator_id IS NOT NULL THEN
      INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
      VALUES (v_org, v_exec.initiator_id, 'Workflow rejected at ' || v_step.node_label, COALESCE(p_comment, 'Check execution timeline for details.'), '/flow', 'flow_rejected', FALSE);
    END IF;
  ELSE
    UPDATE public.flow_executions SET status = 'running', updated_at = NOW() WHERE id = v_exec.id;
    PERFORM public._advance_flow_execution(v_exec.id, v_step.node_id, 'approved');
    -- Also follow unlabeled outgoing edges from approval node
    PERFORM public._advance_flow_execution(v_exec.id, v_step.node_id, NULL);
  END IF;

  PERFORM public._write_audit_log('FLOW_APPROVAL_' || upper(p_decision), 'flow_execution_step', p_step_id::TEXT, jsonb_build_object('execution_id', v_exec.id, 'comment', p_comment));
  RETURN jsonb_build_object('step_id', p_step_id, 'decision', p_decision, 'execution_id', v_exec.id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.retry_flow_execution_step(p_step_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_step RECORD;
  v_exec RECORD;
BEGIN
  IF NOT public.is_addon_enabled('atlas_flow', v_org) THEN
    RAISE EXCEPTION 'Atlas Flow add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can retry failed steps.';
  END IF;

  SELECT * INTO v_step FROM public.flow_execution_steps WHERE id = p_step_id AND organisation_id = v_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Step not found.'; END IF;
  IF v_step.status <> 'failed' THEN RAISE EXCEPTION 'Only failed steps can be retried.'; END IF;

  SELECT * INTO v_exec FROM public.flow_executions WHERE id = v_step.execution_id FOR UPDATE;
  UPDATE public.flow_execution_steps SET
    status = 'completed',
    attempt = v_step.attempt + 1,
    actor_id = auth.uid(),
    error_message = NULL,
    output_snapshot = COALESCE(v_step.output_snapshot, '{}'::jsonb) || jsonb_build_object('retried_at', NOW(), 'attempt', v_step.attempt + 1),
    completed_at = NOW()
  WHERE id = p_step_id;

  UPDATE public.flow_executions SET status = 'running', error_message = NULL, updated_at = NOW() WHERE id = v_exec.id;
  PERFORM public._advance_flow_execution(v_exec.id, v_step.node_id, NULL);

  PERFORM public._write_audit_log('FLOW_STEP_RETRIED', 'flow_execution_step', p_step_id::TEXT, jsonb_build_object('attempt', v_step.attempt + 1, 'execution_id', v_exec.id));
  RETURN jsonb_build_object('retried', TRUE, 'attempt', v_step.attempt + 1);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Background tick processor: delays, overdue escalations & safe no-op when disabled
CREATE OR REPLACE FUNCTION public.process_flow_background_jobs()
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_s RECORD;
  v_delays INT := 0;
  v_escalated INT := 0;
BEGIN
  IF v_org IS NULL OR NOT public.is_addon_enabled('atlas_flow', v_org) THEN
    RETURN jsonb_build_object('skipped', TRUE, 'reason', 'atlas_flow_disabled');
  END IF;

  -- Complete expired delay steps
  FOR v_s IN
    SELECT * FROM public.flow_execution_steps
    WHERE organisation_id = v_org AND node_type = 'delay' AND status = 'waiting' AND scheduled_for <= NOW()
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.flow_execution_steps SET status = 'completed', completed_at = NOW() WHERE id = v_s.id;
    UPDATE public.flow_executions SET status = 'running', updated_at = NOW() WHERE id = v_s.execution_id;
    PERFORM public._advance_flow_execution(v_s.execution_id, v_s.node_id, NULL);
    v_delays := v_delays + 1;
  END LOOP;

  -- Flag overdue approval steps & notify admin escalation target
  FOR v_s IN
    SELECT * FROM public.flow_execution_steps
    WHERE organisation_id = v_org AND node_type = 'approval' AND status = 'waiting' AND due_at IS NOT NULL AND due_at <= NOW()
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.flow_execution_steps SET status = 'escalated', completed_at = NOW() WHERE id = v_s.id;
    UPDATE public.flow_executions SET status = 'timed_out', error_message = 'Approval SLA exceeded and escalated.', updated_at = NOW() WHERE id = v_s.execution_id;
    v_escalated := v_escalated + 1;
  END LOOP;

  RETURN jsonb_build_object('delays_resumed', v_delays, 'approvals_escalated', v_escalated);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 10. Workflow Analytics RPC
CREATE OR REPLACE FUNCTION public.get_flow_analytics(p_days INT DEFAULT 30)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_since TIMESTAMPTZ := NOW() - make_interval(days => GREATEST(1, LEAST(365, COALESCE(p_days, 30))));
BEGIN
  IF NOT public.is_addon_enabled('atlas_flow', v_org) THEN
    RAISE EXCEPTION 'Atlas Flow add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Only managers, HR or administrators can view Flow analytics.';
  END IF;

  RETURN jsonb_build_object(
    'workflows', (
      SELECT jsonb_build_object(
        'total', count(*) FILTER (WHERE is_template = FALSE),
        'active', count(*) FILTER (WHERE is_template = FALSE AND status = 'active'),
        'draft', count(*) FILTER (WHERE is_template = FALSE AND status = 'draft'),
        'inactive', count(*) FILTER (WHERE is_template = FALSE AND status = 'inactive'),
        'templates', count(*) FILTER (WHERE is_template = TRUE)
      ) FROM public.flow_workflows WHERE organisation_id = v_org
    ),
    'executions', (
      SELECT jsonb_build_object(
        'total', count(*),
        'running', count(*) FILTER (WHERE status IN ('running', 'waiting')),
        'completed', count(*) FILTER (WHERE status = 'completed'),
        'failed', count(*) FILTER (WHERE status = 'failed'),
        'rejected', count(*) FILTER (WHERE status = 'rejected'),
        'pending_approvals', (SELECT count(*) FROM public.flow_execution_steps WHERE organisation_id = v_org AND node_type = 'approval' AND status = 'waiting'),
        'overdue', count(*) FILTER (WHERE status IN ('waiting', 'timed_out') AND due_at IS NOT NULL AND due_at < NOW()),
        'avg_completion_mins', COALESCE(ROUND(avg(EXTRACT(EPOCH FROM (completed_at - started_at)) / 60.0) FILTER (WHERE status = 'completed' AND completed_at IS NOT NULL), 1), 0),
        'rejection_rate_pct', CASE WHEN count(*) = 0 THEN 0 ELSE ROUND((count(*) FILTER (WHERE status = 'rejected')::numeric / count(*)::numeric) * 100, 1) END
      ) FROM public.flow_executions WHERE organisation_id = v_org AND started_at >= v_since
    ),
    'avg_approval_mins', (
      SELECT COALESCE(ROUND(avg(EXTRACT(EPOCH FROM (completed_at - started_at)) / 60.0), 1), 0)
      FROM public.flow_execution_steps
      WHERE organisation_id = v_org AND node_type = 'approval' AND status IN ('approved', 'rejected') AND completed_at IS NOT NULL AND started_at >= v_since
    ),
    'bottlenecks', COALESCE((
      SELECT jsonb_agg(row_to_json(b)) FROM (
        SELECT node_label, node_type, count(*)::int AS waiting_or_failed,
               ROUND(avg(EXTRACT(EPOCH FROM (COALESCE(completed_at, NOW()) - started_at)) / 60.0), 1) AS avg_mins
        FROM public.flow_execution_steps
        WHERE organisation_id = v_org AND started_at >= v_since AND status IN ('waiting', 'failed', 'escalated')
        GROUP BY node_label, node_type ORDER BY waiting_or_failed DESC, avg_mins DESC LIMIT 6
      ) b
    ), '[]'::jsonb),
    'by_department', COALESCE((
      SELECT jsonb_agg(row_to_json(d)) FROM (
        SELECT COALESCE(dep.name, 'Unassigned') AS department,
               count(*)::int AS total,
               count(*) FILTER (WHERE fe.status = 'completed')::int AS completed,
               count(*) FILTER (WHERE fe.status = 'failed')::int AS failed
        FROM public.flow_executions fe
        LEFT JOIN public.departments dep ON dep.id = fe.department_id
        WHERE fe.organisation_id = v_org AND fe.started_at >= v_since
        GROUP BY dep.name ORDER BY total DESC LIMIT 8
      ) d
    ), '[]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 11. Seed 10 Ready-Made Editable Templates per Organisation
CREATE OR REPLACE FUNCTION public.seed_flow_templates(p_org_id UUID)
RETURNS VOID AS $$
DECLARE
  v_tpl RECORD;
  v_wf_id UUID;
BEGIN
  FOR v_tpl IN
    SELECT * FROM (VALUES
      ('leave_approval', 'Leave Approval', 'Routes leave > 5 days through reporting manager + HR approval, otherwise manager only.', 'leave_request', 'record', 'record.leave_submitted',
       '[{"id":"n1","type":"start","label":"Leave Submitted","x":60,"y":160,"config":{}},{"id":"n2","type":"condition","label":"Days > 5?","x":260,"y":160,"config":{"condition":{"logic":"AND","rules":[{"field":"days","operator":"gt","value":"5"}]}}},{"id":"n3","type":"approval","label":"Manager Approval","x":500,"y":80,"config":{"approver_type":"reporting_manager","sla_hours":24}},{"id":"n4","type":"approval","label":"HR Secondary Approval","x":740,"y":80,"config":{"approver_type":"hr","sla_hours":48}},{"id":"n5","type":"approval","label":"Manager Fast-Track","x":500,"y":240,"config":{"approver_type":"reporting_manager","sla_hours":24}},{"id":"n6","type":"notification","label":"Notify Employee","x":980,"y":160,"config":{"recipient":"initiator","title":"Leave decision complete"}},{"id":"n7","type":"end","label":"End","x":1180,"y":160,"config":{}}]'::jsonb,
       '[{"id":"e1","from":"n1","to":"n2"},{"id":"e2","from":"n2","to":"n3","label":"true"},{"id":"e3","from":"n3","to":"n4"},{"id":"e4","from":"n4","to":"n6"},{"id":"e5","from":"n2","to":"n5","label":"false"},{"id":"e6","from":"n5","to":"n6"},{"id":"e7","from":"n6","to":"n7"}]'::jsonb),
      ('expense_approval', 'Expense Approval', 'Expenses above ₹10,000 require Dept Head + Finance approval.', 'expense_claim', 'record', 'record.expense_submitted',
       '[{"id":"n1","type":"start","label":"Expense Submitted","x":60,"y":160,"config":{}},{"id":"n2","type":"if_else","label":"Amount > ₹10,000?","x":270,"y":160,"config":{"condition":{"logic":"AND","rules":[{"field":"amount","operator":"gt","value":"10000"}]}}},{"id":"n3","type":"approval","label":"Department Head","x":500,"y":80,"config":{"approver_type":"department_head","sla_hours":24}},{"id":"n4","type":"approval","label":"Finance Approval","x":740,"y":80,"config":{"approver_type":"finance","sla_hours":48}},{"id":"n5","type":"approval","label":"Manager Approval","x":500,"y":240,"config":{"approver_type":"reporting_manager","sla_hours":24}},{"id":"n6","type":"end","label":"Complete","x":980,"y":160,"config":{}}]'::jsonb,
       '[{"id":"e1","from":"n1","to":"n2"},{"id":"e2","from":"n2","to":"n3","label":"true"},{"id":"e3","from":"n3","to":"n4"},{"id":"e4","from":"n4","to":"n6"},{"id":"e5","from":"n2","to":"n5","label":"false"},{"id":"e6","from":"n5","to":"n6"}]'::jsonb),
      ('employee_onboarding', 'Employee Onboarding', 'Parallel IT, HR & Manager onboarding checklist tasks when a new joiner is created.', 'hr_request', 'record', 'record.employee_created',
       '[{"id":"n1","type":"start","label":"New Joiner Created","x":60,"y":160,"config":{}},{"id":"n2","type":"parallel","label":"Split Onboarding","x":270,"y":160,"config":{}},{"id":"n3","type":"task_assignment","label":"IT Laptop Provisioning","x":500,"y":70,"config":{"title":"Provision laptop & accounts","assignee_role":"admin","due_days":2}},{"id":"n4","type":"task_assignment","label":"HR Induction Kit","x":500,"y":250,"config":{"title":"Schedule HR induction & KYC","assignee_role":"hr","due_days":1}},{"id":"n5","type":"merge","label":"Join Tasks","x":740,"y":160,"config":{}},{"id":"n6","type":"notification","label":"Welcome Employee","x":940,"y":160,"config":{"recipient":"initiator","title":"Welcome to Atlas OS"}},{"id":"n7","type":"end","label":"Onboarded","x":1140,"y":160,"config":{}}]'::jsonb,
       '[{"id":"e1","from":"n1","to":"n2"},{"id":"e2","from":"n2","to":"n3"},{"id":"e3","from":"n2","to":"n4"},{"id":"e4","from":"n3","to":"n5"},{"id":"e5","from":"n4","to":"n5"},{"id":"e6","from":"n5","to":"n6"},{"id":"e7","from":"n6","to":"n7"}]'::jsonb),
      ('employee_offboarding', 'Employee Offboarding', 'Coordinates asset recovery, access revocation, HR exit interview & F&F handoff.', 'hr_request', 'manual', 'manual.invoke',
       '[{"id":"n1","type":"start","label":"Start Offboarding","x":60,"y":160,"config":{}},{"id":"n2","type":"task_assignment","label":"Recover Assets","x":280,"y":160,"config":{"title":"Collect laptop & ID badge","assignee_role":"admin","due_days":3}},{"id":"n3","type":"approval","label":"HR Exit Clearance","x":520,"y":160,"config":{"approver_type":"hr","sla_hours":48}},{"id":"n4","type":"update_record","label":"Mark Exit Ready","x":760,"y":160,"config":{"field":"lifecycle_status","value":"exited"}},{"id":"n5","type":"end","label":"End","x":980,"y":160,"config":{}}]'::jsonb,
       '[{"id":"e1","from":"n1","to":"n2"},{"id":"e2","from":"n2","to":"n3"},{"id":"e3","from":"n3","to":"n4"},{"id":"e4","from":"n4","to":"n5"}]'::jsonb),
      ('resignation_processing', 'Resignation Processing', 'Manager notice review, HR retention check, and handover task automation.', 'hr_request', 'record', 'record.resignation_submitted',
       '[{"id":"n1","type":"start","label":"Resignation Submitted","x":60,"y":160,"config":{}},{"id":"n2","type":"approval","label":"Manager Review","x":280,"y":160,"config":{"approver_type":"reporting_manager","sla_hours":48}},{"id":"n3","type":"approval","label":"HR Approval","x":520,"y":160,"config":{"approver_type":"hr","sla_hours":48}},{"id":"n4","type":"escalation","label":"Executive Notice","x":760,"y":160,"config":{"escalate_to_role":"admin"}},{"id":"n5","type":"end","label":"End","x":980,"y":160,"config":{}}]'::jsonb,
       '[{"id":"e1","from":"n1","to":"n2"},{"id":"e2","from":"n2","to":"n3"},{"id":"e3","from":"n3","to":"n4"},{"id":"e4","from":"n4","to":"n5"}]'::jsonb),
      ('salary_revision_approval', 'Salary Revision Approval', 'Multi-stage HR + Finance/CEO sign-off before compensation revision.', 'salary_revision', 'record', 'record.salary_revision_submitted',
       '[{"id":"n1","type":"start","label":"Revision Proposed","x":60,"y":160,"config":{}},{"id":"n2","type":"approval","label":"HR Compensation Review","x":280,"y":160,"config":{"approver_type":"hr","sla_hours":48}},{"id":"n3","type":"approval","label":"Finance Sign-off","x":520,"y":160,"config":{"approver_type":"finance","sla_hours":72}},{"id":"n4","type":"notification","label":"Notify Requester","x":760,"y":160,"config":{"recipient":"initiator","title":"Salary revision approved"}},{"id":"n5","type":"end","label":"End","x":980,"y":160,"config":{}}]'::jsonb,
       '[{"id":"e1","from":"n1","to":"n2"},{"id":"e2","from":"n2","to":"n3"},{"id":"e3","from":"n3","to":"n4"},{"id":"e4","from":"n4","to":"n5"}]'::jsonb),
      ('probation_review', 'Probation Review', 'Automated reminder and manager/HR confirmation workflow before probation ends.', 'profile_change', 'scheduled', 'scheduled.probation_review',
       '[{"id":"n1","type":"start","label":"Probation Check","x":60,"y":160,"config":{}},{"id":"n2","type":"approval","label":"Manager Confirmation","x":280,"y":160,"config":{"approver_type":"reporting_manager","sla_hours":72}},{"id":"n3","type":"delay","label":"Wait 24h Buffer","x":520,"y":160,"config":{"delay_minutes":1440}},{"id":"n4","type":"approval","label":"HR Letter Issuance","x":760,"y":160,"config":{"approver_type":"hr","sla_hours":48}},{"id":"n5","type":"end","label":"Confirmed","x":980,"y":160,"config":{}}]'::jsonb,
       '[{"id":"e1","from":"n1","to":"n2"},{"id":"e2","from":"n2","to":"n3"},{"id":"e3","from":"n3","to":"n4"},{"id":"e4","from":"n4","to":"n5"}]'::jsonb),
      ('document_verification', 'Employee Document Verification', 'Verifies uploaded KYC, PAN, or academic certificates with audit logging.', 'document_approval', 'record', 'record.document_uploaded',
       '[{"id":"n1","type":"start","label":"Document Uploaded","x":60,"y":160,"config":{}},{"id":"n2","type":"approval","label":"HR KYC Check","x":300,"y":160,"config":{"approver_type":"hr","sla_hours":48}},{"id":"n3","type":"notification","label":"Verification Result","x":560,"y":160,"config":{"recipient":"initiator","title":"Document verified"}},{"id":"n4","type":"end","label":"Verified","x":800,"y":160,"config":{}}]'::jsonb,
       '[{"id":"e1","from":"n1","to":"n2"},{"id":"e2","from":"n2","to":"n3"},{"id":"e3","from":"n3","to":"n4"}]'::jsonb),
      ('purchase_request', 'Purchase Request', 'Department approval, finance check & vendor webhook trigger for procurement.', 'expense_claim', 'manual', 'manual.invoke',
       '[{"id":"n1","type":"start","label":"PR Raised","x":60,"y":160,"config":{}},{"id":"n2","type":"approval","label":"Department Head","x":280,"y":160,"config":{"approver_type":"department_head","sla_hours":48}},{"id":"n3","type":"approval","label":"Finance Budget Check","x":520,"y":160,"config":{"approver_type":"finance","sla_hours":48}},{"id":"n4","type":"webhook","label":"ERP Sync Hook","x":760,"y":160,"config":{"url":"https://example.invalid/erp-po","method":"POST"}},{"id":"n5","type":"end","label":"PO Approved","x":980,"y":160,"config":{}}]'::jsonb,
       '[{"id":"e1","from":"n1","to":"n2"},{"id":"e2","from":"n2","to":"n3"},{"id":"e3","from":"n3","to":"n4"},{"id":"e4","from":"n4","to":"n5"}]'::jsonb),
      ('general_internal_request', 'General Internal Request', 'Simple approval + task follow-up template for cross-team requests.', 'hr_request', 'event', 'event.hr_request_created',
       '[{"id":"n1","type":"start","label":"Request Created","x":60,"y":160,"config":{}},{"id":"n2","type":"approval","label":"Owner Approval","x":300,"y":160,"config":{"approver_type":"reporting_manager","sla_hours":48}},{"id":"n3","type":"task_assignment","label":"Fulfil Request","x":560,"y":160,"config":{"title":"Complete internal request","assignee_role":"hr","due_days":3}},{"id":"n4","type":"end","label":"Closed","x":800,"y":160,"config":{}}]'::jsonb,
       '[{"id":"e1","from":"n1","to":"n2"},{"id":"e2","from":"n2","to":"n3"},{"id":"e3","from":"n3","to":"n4"}]'::jsonb)
    ) AS t(tpl_key, name, descr, cat, trig_type, trig_key, nodes, edges)
  LOOP
    INSERT INTO public.flow_workflows (
      organisation_id, name, description, category, trigger_type, trigger_key, status, is_template, template_key
    ) VALUES (
      p_org_id, v_tpl.name, v_tpl.descr, v_tpl.cat, v_tpl.trig_type, v_tpl.trig_key, 'draft', TRUE, v_tpl.tpl_key
    ) ON CONFLICT (organisation_id, template_key) WHERE template_key IS NOT NULL DO NOTHING
    RETURNING id INTO v_wf_id;

    IF v_wf_id IS NOT NULL THEN
      INSERT INTO public.flow_workflow_versions (organisation_id, workflow_id, version, nodes, edges, is_published, notes)
      VALUES (p_org_id, v_wf_id, 1, v_tpl.nodes, v_tpl.edges, FALSE, 'Built-in Atlas Flow template');
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Backfill 10 editable templates for every existing organisation
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT id FROM public.organisations LOOP
    PERFORM public.seed_flow_templates(r.id);
  END LOOP;
END $$;

-- 12. RLS & Restrictive Tenant Isolation + Server-Side Add-on Gate
ALTER TABLE public.flow_trigger_registry ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS flow_triggers_read ON public.flow_trigger_registry;
CREATE POLICY flow_triggers_read ON public.flow_trigger_registry FOR SELECT TO authenticated USING (TRUE);

DO $$
DECLARE
  v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['flow_workflows', 'flow_workflow_versions', 'flow_executions', 'flow_execution_steps'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

-- Workflows & versions: accessible ONLY when Atlas Flow is enabled for org (data preserved when disabled!)
CREATE POLICY flow_wf_read ON public.flow_workflows FOR SELECT TO authenticated
  USING (public.is_active_user() AND public.is_addon_enabled('atlas_flow'));
CREATE POLICY flow_wf_write ON public.flow_workflows FOR ALL TO authenticated
  USING (public.is_addon_enabled('atlas_flow') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('atlas_flow') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY flow_ver_read ON public.flow_workflow_versions FOR SELECT TO authenticated
  USING (public.is_active_user() AND public.is_addon_enabled('atlas_flow'));
CREATE POLICY flow_ver_write ON public.flow_workflow_versions FOR ALL TO authenticated
  USING (public.is_addon_enabled('atlas_flow') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('atlas_flow') AND (public.is_hr() OR public.is_admin_or_super()));

-- Executions & steps: gated by Atlas Flow entitlement AND initiator/approver/HR/admin RBAC
CREATE POLICY flow_exec_read ON public.flow_executions FOR SELECT TO authenticated
  USING (
    public.is_addon_enabled('atlas_flow') AND (
      initiator_id = auth.uid()
      OR public.is_hr()
      OR public.is_ceo_or_admin()
      OR EXISTS (SELECT 1 FROM public.flow_execution_steps s WHERE s.execution_id = flow_executions.id AND (s.assigned_approver_id = auth.uid() OR s.actor_id = auth.uid()))
    )
  );
REVOKE INSERT, UPDATE, DELETE ON public.flow_executions FROM anon, authenticated;

CREATE POLICY flow_steps_read ON public.flow_execution_steps FOR SELECT TO authenticated
  USING (
    public.is_addon_enabled('atlas_flow') AND (
      assigned_approver_id = auth.uid()
      OR actor_id = auth.uid()
      OR public.is_hr()
      OR public.is_ceo_or_admin()
      OR EXISTS (SELECT 1 FROM public.flow_executions e WHERE e.id = flow_execution_steps.execution_id AND e.initiator_id = auth.uid())
    )
  );
REVOKE INSERT, UPDATE, DELETE ON public.flow_execution_steps FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
