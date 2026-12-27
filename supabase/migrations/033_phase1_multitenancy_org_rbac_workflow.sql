-- ==============================================================================
-- 033_phase1_multitenancy_org_rbac_workflow.sql
-- Phase 1: Multi-Tenancy, Organisation Structure, Canonical RBAC & Custom Roles,
--          Common Workflow & Approval Engine, Transactional Outbox & Notifications
-- ==============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Organisations, Settings & Memberships (MTN-19.1-01..02, ORG-2.1-01..09)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organisations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  logo_url TEXT,
  industry TEXT,
  size_band TEXT,
  country CHAR(2) NOT NULL DEFAULT 'IN',
  state TEXT,
  city TEXT,
  address TEXT,
  postal_code TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  locale TEXT NOT NULL DEFAULT 'en-IN',
  phone TEXT,
  email TEXT,
  website TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'trial', 'suspended')),
  plan_tier TEXT NOT NULL DEFAULT 'core',
  max_employees INT NOT NULL DEFAULT 500,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.org_settings (
  organisation_id UUID PRIMARY KEY REFERENCES public.organisations(id) ON DELETE CASCADE,
  financial_year_start_month SMALLINT NOT NULL DEFAULT 4 CHECK (financial_year_start_month BETWEEN 1 AND 12),
  weekly_off_days SMALLINT[] NOT NULL DEFAULT ARRAY[0, 6]::smallint[],
  working_days_per_week SMALLINT NOT NULL DEFAULT 5 CHECK (working_days_per_week BETWEEN 1 AND 7),
  default_work_start TIME NOT NULL DEFAULT '09:30',
  default_work_end TIME NOT NULL DEFAULT '18:30',
  default_working_hours NUMERIC(4,2) NOT NULL DEFAULT 9.00,
  date_format TEXT NOT NULL DEFAULT 'DD MMM YYYY',
  branding JSONB NOT NULL DEFAULT '{}'::jsonb,
  notification_defaults JSONB NOT NULL DEFAULT '{"in_app":true,"email":true,"push":false,"daily_digest":false}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.org_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role user_role NOT NULL DEFAULT 'employee',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
  is_default BOOLEAN NOT NULL DEFAULT TRUE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_org_memberships_user ON public.org_memberships(user_id, status);
CREATE INDEX IF NOT EXISTS idx_org_memberships_org ON public.org_memberships(organisation_id, status);

-- Seed canonical default organisation for backward-compatible backfill of legacy data
INSERT INTO public.organisations (id, name, slug, country, timezone, currency, locale, status)
VALUES ('00000000-0000-4000-8000-000000000001', 'Atlas Default Organisation', 'default', 'IN', 'Asia/Kolkata', 'INR', 'en-IN', 'active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.org_settings (organisation_id)
VALUES ('00000000-0000-4000-8000-000000000001')
ON CONFLICT (organisation_id) DO NOTHING;

-- --------------------------------------------------------------------------
-- 2. Add organisation_id to profiles first (needed for membership backfill)
-- --------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS organisation_id UUID REFERENCES public.organisations(id);

UPDATE public.profiles
SET organisation_id = '00000000-0000-4000-8000-000000000001'
WHERE organisation_id IS NULL;

ALTER TABLE public.profiles
  ALTER COLUMN organisation_id SET DEFAULT '00000000-0000-4000-8000-000000000001'::uuid,
  ALTER COLUMN organisation_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_org ON public.profiles(organisation_id, account_status);

-- Backfill org_memberships from existing profiles
INSERT INTO public.org_memberships (organisation_id, user_id, role, status, is_default)
SELECT
  p.organisation_id,
  p.id,
  p.role,
  CASE WHEN p.account_status = 'active' THEN 'active' ELSE 'invited' END,
  TRUE
FROM public.profiles p
ON CONFLICT (organisation_id, user_id) DO NOTHING;

-- --------------------------------------------------------------------------
-- 3. Tenant Context Helpers (SECURITY DEFINER to avoid RLS recursion)
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_org_id()
RETURNS UUID AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_claim TEXT;
  v_claim_uuid UUID;
  v_org UUID;
BEGIN
  IF v_uid IS NULL THEN
    -- Trusted server/service context may set explicit org setting
    v_claim := NULLIF(current_setting('request.jwt.claim.org_id', true), '');
    IF v_claim IS NOT NULL THEN
      BEGIN
        RETURN v_claim::uuid;
      EXCEPTION WHEN OTHERS THEN
        RETURN NULL;
      END;
    END IF;
    RETURN NULL;
  END IF;

  -- If caller passes an org claim, verify actual membership before honoring it
  v_claim := NULLIF(current_setting('request.jwt.claim.org_id', true), '');
  IF v_claim IS NOT NULL THEN
    BEGIN
      v_claim_uuid := v_claim::uuid;
      SELECT m.organisation_id INTO v_org
      FROM public.org_memberships m
      WHERE m.user_id = v_uid
        AND m.organisation_id = v_claim_uuid
        AND m.status IN ('active', 'invited')
      LIMIT 1;
      IF v_org IS NOT NULL THEN
        RETURN v_org;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  -- Default active membership
  SELECT m.organisation_id INTO v_org
  FROM public.org_memberships m
  WHERE m.user_id = v_uid
  ORDER BY m.is_default DESC, (m.status = 'active') DESC, m.joined_at ASC
  LIMIT 1;

  IF v_org IS NOT NULL THEN
    RETURN v_org;
  END IF;

  -- Fallback to profiles.organisation_id (e.g. newly inserted profile before membership)
  SELECT p.organisation_id INTO v_org
  FROM public.profiles p
  WHERE p.id = v_uid
  LIMIT 1;

  RETURN v_org;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.current_org_id_or_default()
RETURNS UUID AS $$
  SELECT COALESCE(public.current_org_id(), '00000000-0000-4000-8000-000000000001'::uuid);
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- Re-scope all role helper functions strictly to current_org_id()
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.account_status = 'active'
      AND p.organisation_id = public.current_org_id()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_admin_or_super()
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('admin', 'super_admin')
      AND p.account_status = 'active'
      AND p.organisation_id = public.current_org_id()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_ceo_or_admin()
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('ceo', 'admin', 'super_admin')
      AND p.account_status = 'active'
      AND p.organisation_id = public.current_org_id()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_manager_or_above()
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('manager', 'ceo', 'admin', 'super_admin')
      AND p.account_status = 'active'
      AND p.organisation_id = public.current_org_id()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_team_lead_or_above()
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('team_lead', 'manager', 'ceo', 'admin', 'super_admin')
      AND p.account_status = 'active'
      AND p.organisation_id = public.current_org_id()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_hr()
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('super_admin', 'admin', 'hr')
      AND p.account_status = 'active'
      AND p.organisation_id = public.current_org_id()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- Update _write_audit_log to always record organisation_id
CREATE OR REPLACE FUNCTION public._write_audit_log(
  p_action TEXT,
  p_entity_type TEXT,
  p_entity_id TEXT,
  p_details JSONB DEFAULT NULL
)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id_or_default();
  v_ip TEXT := NULL;
BEGIN
  BEGIN
    v_ip := NULLIF(current_setting('request.headers', true)::jsonb->>'x-forwarded-for', '');
  EXCEPTION WHEN OTHERS THEN
    v_ip := NULL;
  END;

  INSERT INTO public.audit_logs (organisation_id, actor_id, action, entity_type, entity_id, details, ip_address)
  VALUES (
    v_org,
    auth.uid(),
    left(p_action, 120),
    left(p_entity_type, 80),
    left(coalesce(p_entity_id, ''), 120),
    p_details,
    v_ip
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public._write_audit_log(TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

-- Sync new profile inserts with org_memberships automatically
CREATE OR REPLACE FUNCTION public.sync_profile_org_membership()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.org_memberships (organisation_id, user_id, role, status, is_default)
  VALUES (
    NEW.organisation_id,
    NEW.id,
    NEW.role,
    CASE WHEN NEW.account_status = 'active' THEN 'active' ELSE 'invited' END,
    TRUE
  )
  ON CONFLICT (organisation_id, user_id)
  DO UPDATE SET
    role = EXCLUDED.role,
    status = CASE WHEN NEW.account_status = 'active' THEN 'active'
                  WHEN NEW.account_status = 'deactivated' THEN 'suspended'
                  ELSE 'invited' END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_profiles_sync_membership ON public.profiles;
CREATE TRIGGER trg_profiles_sync_membership
  AFTER INSERT OR UPDATE OF organisation_id, role, account_status ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_org_membership();

-- --------------------------------------------------------------------------
-- 4. Multi-Tenancy Rollout on ALL Existing Tenant-Owned Tables
-- --------------------------------------------------------------------------
DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'departments', 'teams', 'projects', 'project_members', 'project_milestones',
    'meetings', 'meeting_participants', 'decisions', 'partners', 'partner_contacts',
    'tasks', 'task_checklists', 'task_comments', 'knowledge_categories',
    'knowledge_documents', 'files', 'announcements', 'notifications', 'audit_logs',
    'project_doubts', 'channels', 'messages', 'calendar_events', 'leave_requests',
    'holidays', 'google_oauth_tokens', 'knowledge_document_versions',
    'task_dependencies', 'hr_onboarding', 'hr_onboarding_items',
    'hr_offboarding', 'hr_offboarding_items', 'attendance_logs',
    'leave_balances', 'payroll_runs', 'payslips', 'performance_goals',
    'performance_reviews', 'kudos', 'job_openings', 'candidates',
    'expense_claims', 'it_assets', 'hr_documents', 'org_extensions', 'extension_secrets'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = v_table) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS organisation_id UUID REFERENCES public.organisations(id)',
        v_table
      );
      -- Old rows are only being given their company. The rules for people changing a row (leave, claims) would refuse this.
      EXECUTE format('ALTER TABLE public.%I DISABLE TRIGGER USER', v_table);
      EXECUTE format(
        'UPDATE public.%I SET organisation_id = %L::uuid WHERE organisation_id IS NULL',
        v_table, '00000000-0000-4000-8000-000000000001'
      );
      EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER USER', v_table);
      EXECUTE format(
        'ALTER TABLE public.%I ALTER COLUMN organisation_id SET DEFAULT public.current_org_id_or_default()',
        v_table
      );
      EXECUTE format(
        'ALTER TABLE public.%I ALTER COLUMN organisation_id SET NOT NULL',
        v_table
      );
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS %I ON public.%I(organisation_id)',
        'idx_' || v_table || '_org', v_table
      );
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_table);
      -- RESTRICTIVE policy is ANDed with every permissive policy so no table can leak across orgs
      EXECUTE format(
        'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
        v_table
      );
    END IF;
  END LOOP;
END $$;

-- Also apply restrictive tenant isolation on profiles itself
DROP POLICY IF EXISTS tenant_isolation ON public.profiles;
CREATE POLICY tenant_isolation ON public.profiles
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (organisation_id = public.current_org_id())
  WITH CHECK (organisation_id = public.current_org_id());

-- Policies for organisations, org_settings, org_memberships
ALTER TABLE public.organisations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_memberships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS organisations_member_read ON public.organisations;
CREATE POLICY organisations_member_read ON public.organisations
  FOR SELECT TO authenticated
  USING (id = public.current_org_id() OR EXISTS (
    SELECT 1 FROM public.org_memberships m WHERE m.organisation_id = organisations.id AND m.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS organisations_admin_update ON public.organisations;
CREATE POLICY organisations_admin_update ON public.organisations
  FOR UPDATE TO authenticated
  USING (id = public.current_org_id() AND public.is_admin_or_super())
  WITH CHECK (id = public.current_org_id() AND public.is_admin_or_super());

DROP POLICY IF EXISTS org_settings_read ON public.org_settings;
CREATE POLICY org_settings_read ON public.org_settings
  FOR SELECT TO authenticated
  USING (organisation_id = public.current_org_id());

DROP POLICY IF EXISTS org_settings_admin_write ON public.org_settings;
CREATE POLICY org_settings_admin_write ON public.org_settings
  FOR ALL TO authenticated
  USING (organisation_id = public.current_org_id() AND public.is_admin_or_super())
  WITH CHECK (organisation_id = public.current_org_id() AND public.is_admin_or_super());

DROP POLICY IF EXISTS org_memberships_read ON public.org_memberships;
CREATE POLICY org_memberships_read ON public.org_memberships
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR (organisation_id = public.current_org_id() AND public.is_hr()));

DROP POLICY IF EXISTS org_memberships_admin_write ON public.org_memberships;
CREATE POLICY org_memberships_admin_write ON public.org_memberships
  FOR ALL TO authenticated
  USING (organisation_id = public.current_org_id() AND public.is_admin_or_super())
  WITH CHECK (organisation_id = public.current_org_id() AND public.is_admin_or_super());

-- Storage tenant-prefix restrictive policy (allows legacy root paths only for default org)
DROP POLICY IF EXISTS storage_tenant_isolation ON storage.objects;
CREATE POLICY storage_tenant_isolation ON storage.objects
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (
    split_part(name, '/', 1) = public.current_org_id()::text
    OR (
      public.current_org_id() = '00000000-0000-4000-8000-000000000001'::uuid
      AND split_part(name, '/', 1) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
  )
  WITH CHECK (
    split_part(name, '/', 1) = public.current_org_id()::text
    OR (
      public.current_org_id() = '00000000-0000-4000-8000-000000000001'::uuid
      AND split_part(name, '/', 1) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
  );

-- Note: Replace global unique constraints that break multi-tenancy (payroll_runs.period, it_assets.tag, knowledge_categories.slug)
ALTER TABLE public.payroll_runs DROP CONSTRAINT IF EXISTS payroll_runs_period_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payroll_runs_org_period ON public.payroll_runs(organisation_id, period);

ALTER TABLE public.it_assets DROP CONSTRAINT IF EXISTS it_assets_tag_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_it_assets_org_tag ON public.it_assets(organisation_id, tag);

-- Composite query performance indexes
CREATE INDEX IF NOT EXISTS idx_tasks_org_status_due ON public.tasks(organisation_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_leave_org_status_dates ON public.leave_requests(organisation_id, status, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_attendance_org_date ON public.attendance_logs(organisation_id, work_date);
CREATE INDEX IF NOT EXISTS idx_notifications_org_user_read ON public.notifications(organisation_id, user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created ON public.audit_logs(organisation_id, created_at DESC);

-- --------------------------------------------------------------------------
-- 5. Organisation Structure Masters (ORG-2.2..2.6)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.legal_entities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  legal_name TEXT NOT NULL,
  code TEXT NOT NULL,
  cin TEXT,
  tan TEXT,
  pan TEXT,
  gstin TEXT,
  pf_code TEXT,
  esic_code TEXT,
  address TEXT,
  country CHAR(2) NOT NULL DEFAULT 'IN',
  state TEXT,
  city TEXT,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  payroll_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  policy_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, code)
);

CREATE TABLE IF NOT EXISTS public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  legal_entity_id UUID REFERENCES public.legal_entities(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  address TEXT,
  country CHAR(2) NOT NULL DEFAULT 'IN',
  state TEXT,
  city TEXT,
  postal_code TEXT,
  latitude NUMERIC(10,7),
  longitude NUMERIC(10,7),
  geofence_radius_m INT DEFAULT 250,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  admin_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  working_hours_start TIME,
  working_hours_end TIME,
  weekly_off_days SMALLINT[],
  attendance_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, code)
);

-- Extend existing departments & teams non-destructively
ALTER TABLE public.departments
  ADD COLUMN IF NOT EXISTS code TEXT,
  ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS legal_entity_id UUID REFERENCES public.legal_entities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS code TEXT,
  ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS public.job_grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  level_rank INT NOT NULL DEFAULT 1,
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, code)
);

CREATE TABLE IF NOT EXISTS public.designations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  job_category TEXT,
  employment_classification TEXT,
  grade_id UUID REFERENCES public.job_grades(id) ON DELETE SET NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, code)
);

CREATE TABLE IF NOT EXISTS public.salary_bands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  grade_id UUID REFERENCES public.job_grades(id) ON DELETE CASCADE,
  designation_id UUID REFERENCES public.designations(id) ON DELETE SET NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  min_annual NUMERIC(14,2) NOT NULL CHECK (min_annual >= 0),
  mid_annual NUMERIC(14,2) NOT NULL CHECK (mid_annual >= min_annual),
  max_annual NUMERIC(14,2) NOT NULL CHECK (max_annual >= mid_annual),
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.positions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  legal_entity_id UUID REFERENCES public.legal_entities(id) ON DELETE SET NULL,
  designation_id UUID REFERENCES public.designations(id) ON DELETE SET NULL,
  reports_to_position_id UUID REFERENCES public.positions(id) ON DELETE SET NULL,
  incumbent_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'filled', 'frozen', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, code)
);

CREATE TABLE IF NOT EXISTS public.reporting_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  manager_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  line_type TEXT NOT NULL DEFAULT 'primary' CHECK (line_type IN ('primary', 'dotted', 'temporary')),
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  reason TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (employee_id <> manager_id),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

-- Link profiles to new org structure masters
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS legal_entity_id UUID REFERENCES public.legal_entities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS designation_id UUID REFERENCES public.designations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS job_grade_id UUID REFERENCES public.job_grades(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS position_id UUID REFERENCES public.positions(id) ON DELETE SET NULL;

-- Extend privilege guard so employees cannot self-edit new org assignment FKs either
CREATE OR REPLACE FUNCTION public.enforce_profile_privilege_rules()
RETURNS TRIGGER AS $$
DECLARE
  acting_uid    UUID := auth.uid();
  is_admin      BOOLEAN := FALSE;
  is_hr_actor   BOOLEAN := FALSE;
  v_cursor      UUID;
  v_depth       INT := 0;
BEGIN
  IF acting_uid IS NULL THEN
    RETURN NEW;
  END IF;

  is_admin := public.is_admin_or_super();
  is_hr_actor := public.is_hr();

  IF TG_OP = 'INSERT' THEN
    IF NOT is_admin THEN
      NEW.organisation_id := public.current_org_id_or_default();
      NEW.role := 'employee';
      NEW.account_status := 'pending';
      NEW.department_id := NULL;
      NEW.team_id := NULL;
      NEW.manager_id := NULL;
      NEW.branch_id := NULL;
      NEW.legal_entity_id := NULL;
      NEW.designation_id := NULL;
      NEW.job_grade_id := NULL;
      NEW.position_id := NULL;
      NEW.lifecycle_status := 'joined';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Profile id is immutable.';
  END IF;

  IF NEW.organisation_id IS DISTINCT FROM OLD.organisation_id THEN
    RAISE EXCEPTION 'Profile organisation cannot be reassigned by clients.';
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.account_status IS DISTINCT FROM OLD.account_status THEN
    IF NOT is_admin THEN
      RAISE EXCEPTION 'Insufficient privileges: role and account_status may only be changed by an administrator.';
    END IF;
    IF acting_uid = OLD.id THEN
      RAISE EXCEPTION 'Administrators cannot change their own role or account status.';
    END IF;
    IF NEW.role = 'super_admin' AND NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = acting_uid AND role = 'super_admin' AND account_status = 'active'
        AND organisation_id = public.current_org_id()
    ) THEN
      RAISE EXCEPTION 'Only a super administrator can grant the super_admin role.';
    END IF;

    PERFORM public._write_audit_log(
      'PROFILE_PRIVILEGE_CHANGED', 'profile', OLD.id::text,
      jsonb_build_object('from_role', OLD.role, 'to_role', NEW.role, 'from_status', OLD.account_status, 'to_status', NEW.account_status)
    );
  END IF;

  IF NEW.department_id IS DISTINCT FROM OLD.department_id
     OR NEW.team_id IS DISTINCT FROM OLD.team_id
     OR NEW.manager_id IS DISTINCT FROM OLD.manager_id
     OR NEW.branch_id IS DISTINCT FROM OLD.branch_id
     OR NEW.legal_entity_id IS DISTINCT FROM OLD.legal_entity_id
     OR NEW.designation_id IS DISTINCT FROM OLD.designation_id
     OR NEW.job_grade_id IS DISTINCT FROM OLD.job_grade_id
     OR NEW.position_id IS DISTINCT FROM OLD.position_id
     OR NEW.lifecycle_status IS DISTINCT FROM OLD.lifecycle_status
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.joined_date IS DISTINCT FROM OLD.joined_date
     OR NEW.work_hours IS DISTINCT FROM OLD.work_hours THEN
    IF NOT is_hr_actor THEN
      RAISE EXCEPTION 'Insufficient privileges: organisational and employment fields may only be updated by HR or an administrator.';
    END IF;

    IF NEW.manager_id IS NOT NULL THEN
      IF NEW.manager_id = NEW.id THEN
        RAISE EXCEPTION 'An employee cannot report to themselves.';
      END IF;
      v_cursor := NEW.manager_id;
      WHILE v_cursor IS NOT NULL AND v_depth < 30 LOOP
        SELECT manager_id INTO v_cursor FROM public.profiles WHERE id = v_cursor AND organisation_id = OLD.organisation_id;
        IF v_cursor = NEW.id THEN
          RAISE EXCEPTION 'Reporting hierarchy cycle detected.';
        END IF;
        v_depth := v_depth + 1;
      END LOOP;
    END IF;

    PERFORM public._write_audit_log(
      'HR_PROFILE_UPDATED', 'profile', OLD.id::text,
      jsonb_build_object(
        'from_department_id', OLD.department_id, 'to_department_id', NEW.department_id,
        'from_team_id', OLD.team_id, 'to_team_id', NEW.team_id,
        'from_branch_id', OLD.branch_id, 'to_branch_id', NEW.branch_id,
        'from_legal_entity_id', OLD.legal_entity_id, 'to_legal_entity_id', NEW.legal_entity_id,
        'from_manager_id', OLD.manager_id, 'to_manager_id', NEW.manager_id,
        'from_designation_id', OLD.designation_id, 'to_designation_id', NEW.designation_id,
        'from_lifecycle', OLD.lifecycle_status, 'to_lifecycle', NEW.lifecycle_status
      )
    );
  END IF;

  IF NEW.email IS DISTINCT FROM OLD.email AND NOT is_admin THEN
    NEW.email := OLD.email;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Recursive reporting subtree RPC (ORG-2.6-02)
CREATE OR REPLACE FUNCTION public.get_reporting_subtree(p_root_user_id UUID DEFAULT auth.uid())
RETURNS TABLE (user_id UUID, manager_id UUID, depth INT) AS $$
  WITH RECURSIVE tree AS (
    SELECT p.id AS user_id, p.manager_id, 0 AS depth
    FROM public.profiles p
    WHERE p.id = p_root_user_id
      AND p.organisation_id = public.current_org_id()
    UNION ALL
    SELECT c.id, c.manager_id, t.depth + 1
    FROM public.profiles c
    JOIN tree t ON c.manager_id = t.user_id
    WHERE c.organisation_id = public.current_org_id()
      AND t.depth < 20
  )
  SELECT user_id, manager_id, depth FROM tree;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_in_reporting_subtree(p_manager_id UUID, p_target_user_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.get_reporting_subtree(p_manager_id) s
    WHERE s.user_id = p_target_user_id AND s.depth > 0
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- RLS for Org structure tables
DO $$
DECLARE
  v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['legal_entities', 'branches', 'job_grades', 'designations', 'salary_bands', 'positions', 'reporting_lines'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(organisation_id)', 'idx_' || v_t || '_org', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_t || '_read', v_t);
    IF v_t = 'salary_bands' THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_hr() OR public.is_ceo_or_admin())',
        v_t || '_read', v_t
      );
    ELSE
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_active_user())',
        v_t || '_read', v_t
      );
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_t || '_admin_write', v_t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr())',
      v_t || '_admin_write', v_t
    );
  END LOOP;
END $$;

-- --------------------------------------------------------------------------
-- 6. Canonical RBAC & Custom Roles (SEC-14.1-01, SEC-14.2-01, SEC-14.3-01)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.permissions (
  code TEXT PRIMARY KEY,
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, code)
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_code TEXT NOT NULL REFERENCES public.permissions(code) ON DELETE CASCADE,
  data_scope TEXT NOT NULL DEFAULT 'org' CHECK (data_scope IN ('own', 'direct_reports', 'team', 'department', 'branch', 'entity', 'org', 'confidential')),
  UNIQUE (role_id, permission_code)
);

CREATE TABLE IF NOT EXISTS public.user_role_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  scope_type TEXT NOT NULL DEFAULT 'org' CHECK (scope_type IN ('own', 'direct_reports', 'team', 'department', 'branch', 'entity', 'org')),
  scope_entity_id UUID,
  granted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_role_assignments_user ON public.user_role_assignments(organisation_id, user_id);

-- Global permission catalog
INSERT INTO public.permissions (code, module, action, description) VALUES
  ('org.read', 'org', 'read', 'View organisation structure, entities, branches, departments, designations'),
  ('org.manage', 'org', 'manage', 'Configure organisation settings, entities, branches, departments, designations'),
  ('people.read', 'people', 'read', 'View employee directory and profiles'),
  ('people.manage', 'people', 'manage', 'Create and update employee profiles and lifecycle'),
  ('people.confidential.read', 'people', 'confidential_read', 'View unmasked bank, tax, and statutory identifiers'),
  ('people.export', 'people', 'export', 'Export employee directory and HR reports'),
  ('attendance.read', 'attendance', 'read', 'View attendance records'),
  ('attendance.write', 'attendance', 'write', 'Clock in/out and submit regularisation'),
  ('attendance.manage', 'attendance', 'manage', 'Configure shifts, policies, OT rules, approve regularisations'),
  ('leave.read', 'leave', 'read', 'View leave requests, balances, and holidays'),
  ('leave.apply', 'leave', 'apply', 'Apply and cancel own leave'),
  ('leave.approve', 'leave', 'approve', 'Approve or reject leave requests'),
  ('leave.manage', 'leave', 'manage', 'Configure leave types, policies, balances, and holidays'),
  ('payroll.read', 'payroll', 'read', 'View own payslips or org payroll runs per scope'),
  ('payroll.process', 'payroll', 'process', 'Create, calculate, and review payroll runs'),
  ('payroll.approve', 'payroll', 'approve', 'Approve, lock, and disburse payroll runs'),
  ('payroll.configure', 'payroll', 'configure', 'Manage salary structures and statutory rule versions'),
  ('expenses.submit', 'expenses', 'submit', 'Submit expense claims and receipts'),
  ('expenses.approve', 'expenses', 'approve', 'Approve or reject expense claims'),
  ('expenses.reimburse', 'expenses', 'reimburse', 'Mark reimbursements paid and export finance files'),
  ('documents.read', 'documents', 'read', 'Access permitted HR and company documents'),
  ('documents.manage', 'documents', 'manage', 'Upload, version, categorize, and track document compliance'),
  ('requests.create', 'requests', 'create', 'Raise HR helpdesk service requests'),
  ('requests.manage', 'requests', 'manage', 'Assign, resolve, and configure HR helpdesk SLAs'),
  ('workflows.approve', 'workflows', 'approve', 'Act on assigned approval workflow steps'),
  ('workflows.manage', 'workflows', 'manage', 'Configure multi-step approval workflows and delegations'),
  ('reports.read', 'reports', 'read', 'View operational HR reports'),
  ('reports.export', 'reports', 'export', 'Export CSV, Excel, or PDF reports'),
  ('admin.users', 'admin', 'users', 'Approve, suspend, and assign user accounts'),
  ('admin.roles', 'admin', 'roles', 'Create custom roles and modify permission grants'),
  ('admin.audit', 'admin', 'audit', 'View immutable audit logs'),
  ('integrations.manage', 'integrations', 'manage', 'Manage API keys, webhooks, and plugin connectors')
ON CONFLICT (code) DO NOTHING;

-- --------------------------------------------------------------------------
-- 7. Workflow & Approval Engine (WFL-10.1-01..05, WFL-10.2-01)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workflow_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN (
    'leave_request', 'attendance_regularisation', 'expense_claim',
    'profile_change', 'salary_revision', 'employee_transfer',
    'document_approval', 'payroll_run', 'hr_request', 'overtime_request'
  )),
  name TEXT NOT NULL,
  description TEXT,
  conditions JSONB NOT NULL DEFAULT '{}'::jsonb,
  priority INT NOT NULL DEFAULT 100,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.workflow_steps_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  workflow_id UUID NOT NULL REFERENCES public.workflow_definitions(id) ON DELETE CASCADE,
  step_order INT NOT NULL CHECK (step_order >= 1),
  label TEXT NOT NULL DEFAULT 'Approval Step',
  approver_type TEXT NOT NULL CHECK (approver_type IN ('reporting_manager', 'department_head', 'role', 'hr', 'finance', 'specific_user')),
  approver_role_code TEXT,
  approver_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  sla_hours INT NOT NULL DEFAULT 48,
  escalate_to_role_code TEXT,
  require_comment_on_reject BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (workflow_id, step_order)
);

CREATE TABLE IF NOT EXISTS public.workflow_delegations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  delegator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  delegate_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  entity_types TEXT[] NOT NULL DEFAULT ARRAY['leave_request', 'expense_claim', 'attendance_regularisation']::text[],
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  reason TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (delegator_id <> delegate_id),
  CHECK (ends_on >= starts_on)
);

CREATE TABLE IF NOT EXISTS public.workflow_instances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  workflow_id UUID NOT NULL REFERENCES public.workflow_definitions(id),
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  requester_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  current_step_order INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'escalated')),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_wf_instances_org_entity ON public.workflow_instances(organisation_id, entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_wf_instances_requester ON public.workflow_instances(organisation_id, requester_id, status);

CREATE TABLE IF NOT EXISTS public.workflow_step_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  instance_id UUID NOT NULL REFERENCES public.workflow_instances(id) ON DELETE CASCADE,
  step_order INT NOT NULL,
  label TEXT NOT NULL DEFAULT 'Approval Step',
  assigned_approver_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_role_code TEXT,
  delegated_from_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  decision TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending', 'approved', 'rejected', 'escalated', 'skipped')),
  comment TEXT,
  due_at TIMESTAMPTZ,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wf_step_actions_pending ON public.workflow_step_actions(organisation_id, decision, assigned_approver_id);

-- --------------------------------------------------------------------------
-- 8. Transactional Outbox & Reliable Notifications (NTF-12.1-03, 12.3-01..02)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.domain_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'processed', 'failed')),
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_domain_events_queue ON public.domain_events(status, next_attempt_at) WHERE status IN ('pending', 'failed');

CREATE TABLE IF NOT EXISTS public.notification_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email', 'push', 'sms', 'whatsapp')),
  subject_template TEXT NOT NULL,
  body_template TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, event_type, channel)
);

CREATE TABLE IF NOT EXISTS public.notification_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  event_id UUID REFERENCES public.domain_events(id) ON DELETE SET NULL,
  notification_id UUID REFERENCES public.notifications(id) ON DELETE SET NULL,
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email', 'push', 'sms', 'whatsapp')),
  destination TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'delivered', 'failed', 'suppressed')),
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 5,
  next_retry_at TIMESTAMPTZ,
  last_error TEXT,
  provider_message_id TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notif_deliveries_org_status ON public.notification_deliveries(organisation_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth_secret TEXT NOT NULL,
  user_agent TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, endpoint)
);

-- Seed helper: initializes canonical roles, role grants, default workflows & notification templates for any org
CREATE OR REPLACE FUNCTION public.seed_org_defaults(p_org_id UUID)
RETURNS VOID AS $$
DECLARE
  v_role_id UUID;
  v_wf_id UUID;
  v_r RECORD;
  v_p RECORD;
BEGIN
  INSERT INTO public.org_settings (organisation_id) VALUES (p_org_id) ON CONFLICT (organisation_id) DO NOTHING;

  -- Canonical roles
  FOR v_r IN
    SELECT * FROM (VALUES
      ('super_admin', 'Super Admin', 'Full system and multi-entity administration', TRUE),
      ('org_admin', 'Organisation Admin', 'Organisation setup, user management, and access control', TRUE),
      ('ceo', 'CEO / Executive', 'Executive oversight across organisation operations', TRUE),
      ('hr_admin', 'HR Admin', 'Full employee lifecycle, leave, attendance, and document control', TRUE),
      ('hr_manager', 'HR Manager', 'Day-to-day HR operations, onboarding, and approvals', TRUE),
      ('finance_admin', 'Finance Admin', 'Payroll processing, expenses, reimbursements, and finance exports', TRUE),
      ('department_head', 'Department Head', 'Department-scoped visibility and approvals', TRUE),
      ('manager', 'Manager', 'Direct-report attendance, leave, and approvals', TRUE),
      ('team_lead', 'Team Lead', 'Team task coordination and peer visibility', TRUE),
      ('employee', 'Employee', 'Standard self-service access to own records', TRUE),
      ('intern', 'Intern', 'Scoped intern workspace access', TRUE),
      ('guest', 'Guest', 'Restricted external partner visibility', TRUE)
    ) AS t(code, name, description, is_system)
  LOOP
    INSERT INTO public.roles (organisation_id, code, name, description, is_system)
    VALUES (p_org_id, v_r.code, v_r.name, v_r.description, v_r.is_system)
    ON CONFLICT (organisation_id, code) DO NOTHING;
  END LOOP;

  -- Grant all permissions to super_admin & org_admin (org scope)
  FOR v_r IN SELECT id, code FROM public.roles WHERE organisation_id = p_org_id LOOP
    IF v_r.code IN ('super_admin', 'org_admin') THEN
      INSERT INTO public.role_permissions (organisation_id, role_id, permission_code, data_scope)
      SELECT p_org_id, v_r.id, p.code, CASE WHEN p.code = 'people.confidential.read' THEN 'confidential' ELSE 'org' END
      FROM public.permissions p
      ON CONFLICT (role_id, permission_code) DO NOTHING;
    ELSIF v_r.code = 'ceo' THEN
      INSERT INTO public.role_permissions (organisation_id, role_id, permission_code, data_scope)
      SELECT p_org_id, v_r.id, p.code, 'org'
      FROM public.permissions p
      WHERE p.code IN ('org.read','people.read','attendance.read','leave.read','payroll.read','reports.read','reports.export','admin.audit','workflows.approve')
      ON CONFLICT (role_id, permission_code) DO NOTHING;
    ELSIF v_r.code IN ('hr_admin', 'hr_manager') THEN
      INSERT INTO public.role_permissions (organisation_id, role_id, permission_code, data_scope)
      SELECT p_org_id, v_r.id, p.code, CASE WHEN p.code = 'people.confidential.read' THEN 'confidential' ELSE 'org' END
      FROM public.permissions p
      WHERE p.code IN (
        'org.read','org.manage','people.read','people.manage','people.confidential.read','people.export',
        'attendance.read','attendance.write','attendance.manage','leave.read','leave.apply','leave.approve','leave.manage',
        'documents.read','documents.manage','requests.create','requests.manage','workflows.approve','reports.read','reports.export'
      )
      ON CONFLICT (role_id, permission_code) DO NOTHING;
    ELSIF v_r.code = 'finance_admin' THEN
      INSERT INTO public.role_permissions (organisation_id, role_id, permission_code, data_scope)
      SELECT p_org_id, v_r.id, p.code, CASE WHEN p.code = 'people.confidential.read' THEN 'confidential' ELSE 'org' END
      FROM public.permissions p
      WHERE p.code IN (
        'org.read','people.read','people.confidential.read','payroll.read','payroll.process','payroll.approve','payroll.configure',
        'expenses.submit','expenses.approve','expenses.reimburse','workflows.approve','reports.read','reports.export','leave.read','attendance.read'
      )
      ON CONFLICT (role_id, permission_code) DO NOTHING;
    ELSIF v_r.code = 'department_head' THEN
      INSERT INTO public.role_permissions (organisation_id, role_id, permission_code, data_scope)
      SELECT p_org_id, v_r.id, p.code, 'department'
      FROM public.permissions p
      WHERE p.code IN ('org.read','people.read','attendance.read','attendance.write','leave.read','leave.apply','leave.approve','expenses.submit','expenses.approve','workflows.approve','reports.read','requests.create','documents.read')
      ON CONFLICT (role_id, permission_code) DO NOTHING;
    ELSIF v_r.code = 'manager' THEN
      INSERT INTO public.role_permissions (organisation_id, role_id, permission_code, data_scope)
      SELECT p_org_id, v_r.id, p.code, 'direct_reports'
      FROM public.permissions p
      WHERE p.code IN ('org.read','people.read','attendance.read','attendance.write','leave.read','leave.apply','leave.approve','expenses.submit','expenses.approve','workflows.approve','requests.create','documents.read','payroll.read')
      ON CONFLICT (role_id, permission_code) DO NOTHING;
    ELSIF v_r.code IN ('employee', 'team_lead', 'intern') THEN
      INSERT INTO public.role_permissions (organisation_id, role_id, permission_code, data_scope)
      SELECT p_org_id, v_r.id, p.code, 'own'
      FROM public.permissions p
      WHERE p.code IN ('org.read','people.read','attendance.read','attendance.write','leave.read','leave.apply','payroll.read','expenses.submit','documents.read','requests.create')
      ON CONFLICT (role_id, permission_code) DO NOTHING;
    END IF;
  END LOOP;

  -- Default approval workflows
  IF NOT EXISTS (SELECT 1 FROM public.workflow_definitions WHERE organisation_id = p_org_id AND entity_type = 'leave_request' AND is_default = TRUE) THEN
    INSERT INTO public.workflow_definitions (organisation_id, entity_type, name, description, is_default)
    VALUES (p_org_id, 'leave_request', 'Default Leave Approval', 'Reporting manager approval for leave requests', TRUE)
    RETURNING id INTO v_wf_id;
    INSERT INTO public.workflow_steps_config (organisation_id, workflow_id, step_order, label, approver_type, sla_hours, escalate_to_role_code)
    VALUES (p_org_id, v_wf_id, 1, 'Manager Review', 'reporting_manager', 48, 'hr_admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.workflow_definitions WHERE organisation_id = p_org_id AND entity_type = 'expense_claim' AND is_default = TRUE) THEN
    INSERT INTO public.workflow_definitions (organisation_id, entity_type, name, description, is_default)
    VALUES (p_org_id, 'expense_claim', 'Default Expense Approval', 'Manager review followed by Finance reimbursement approval', TRUE)
    RETURNING id INTO v_wf_id;
    INSERT INTO public.workflow_steps_config (organisation_id, workflow_id, step_order, label, approver_type, sla_hours, escalate_to_role_code)
    VALUES
      (p_org_id, v_wf_id, 1, 'Manager Approval', 'reporting_manager', 48, 'hr_admin'),
      (p_org_id, v_wf_id, 2, 'Finance Approval', 'finance', 72, 'org_admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.workflow_definitions WHERE organisation_id = p_org_id AND entity_type = 'attendance_regularisation' AND is_default = TRUE) THEN
    INSERT INTO public.workflow_definitions (organisation_id, entity_type, name, description, is_default)
    VALUES (p_org_id, 'attendance_regularisation', 'Default Attendance Regularisation', 'Manager approval for punch corrections', TRUE)
    RETURNING id INTO v_wf_id;
    INSERT INTO public.workflow_steps_config (organisation_id, workflow_id, step_order, label, approver_type, sla_hours, escalate_to_role_code)
    VALUES (p_org_id, v_wf_id, 1, 'Manager Verification', 'reporting_manager', 48, 'hr_admin');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.workflow_definitions WHERE organisation_id = p_org_id AND entity_type = 'payroll_run' AND is_default = TRUE) THEN
    INSERT INTO public.workflow_definitions (organisation_id, entity_type, name, description, is_default)
    VALUES (p_org_id, 'payroll_run', 'Default Payroll Approval', 'Finance and Executive sign-off before disbursement', TRUE)
    RETURNING id INTO v_wf_id;
    INSERT INTO public.workflow_steps_config (organisation_id, workflow_id, step_order, label, approver_type, approver_role_code, sla_hours)
    VALUES
      (p_org_id, v_wf_id, 1, 'HR / Finance Check', 'hr', NULL, 48),
      (p_org_id, v_wf_id, 2, 'Executive Approval', 'role', 'org_admin', 48);
  END IF;

  -- Default notification templates
  INSERT INTO public.notification_templates (organisation_id, event_type, channel, subject_template, body_template) VALUES
    (p_org_id, 'workflow.pending_approval', 'in_app', 'Approval needed: {{entity_type}}', '{{requester_name}} submitted a {{entity_type}} awaiting your decision.'),
    (p_org_id, 'workflow.pending_approval', 'email', '[Atlas] Approval required: {{entity_type}}', 'Hello {{recipient_name}},\n\n{{requester_name}} submitted a {{entity_type}} that requires your approval.\n\nSign in to Atlas OS to review.'),
    (p_org_id, 'workflow.approved', 'in_app', 'Approved: {{entity_type}}', 'Your {{entity_type}} request has been approved.'),
    (p_org_id, 'workflow.approved', 'email', '[Atlas] Your {{entity_type}} was approved', 'Hello {{recipient_name}},\n\nYour {{entity_type}} request has been approved.'),
    (p_org_id, 'workflow.rejected', 'in_app', 'Rejected: {{entity_type}}', 'Your {{entity_type}} request was rejected. {{comment}}'),
    (p_org_id, 'payroll.published', 'email', '[Atlas] Payslip available for {{period}}', 'Hello {{recipient_name}},\n\nYour payslip for {{period}} is now available in Atlas OS.'),
    (p_org_id, 'document.expiring', 'email', '[Atlas] Document expiring soon: {{title}}', 'Hello {{recipient_name}},\n\nYour document "{{title}}" expires on {{expiry_date}}. Please upload an updated copy.')
  ON CONFLICT (organisation_id, event_type, channel) DO NOTHING;

  -- Backfill primary role assignment for existing users if missing
  FOR v_p IN SELECT id, role FROM public.profiles WHERE organisation_id = p_org_id LOOP
    SELECT id INTO v_role_id FROM public.roles
    WHERE organisation_id = p_org_id
      AND code = CASE v_p.role
        WHEN 'admin' THEN 'org_admin'
        WHEN 'hr' THEN 'hr_admin'
        ELSE v_p.role::text
      END
    LIMIT 1;
    IF v_role_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.user_role_assignments WHERE organisation_id = p_org_id AND user_id = v_p.id AND role_id = v_role_id
    ) THEN
      INSERT INTO public.user_role_assignments (organisation_id, user_id, role_id, scope_type)
      VALUES (p_org_id, v_p.id, v_role_id,
        CASE v_p.role
          WHEN 'super_admin' THEN 'org'
          WHEN 'admin' THEN 'org'
          WHEN 'ceo' THEN 'org'
          WHEN 'hr' THEN 'org'
          WHEN 'manager' THEN 'direct_reports'
          ELSE 'own'
        END);
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.seed_org_defaults(UUID) FROM PUBLIC, anon, authenticated;

-- Seed defaults for the default org
SELECT public.seed_org_defaults('00000000-0000-4000-8000-000000000001');

-- --------------------------------------------------------------------------
-- 9. Dynamic Permission Evaluator RPCs
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.has_permission(
  p_perm_code TEXT,
  p_target_user_id UUID DEFAULT NULL,
  p_branch_id UUID DEFAULT NULL,
  p_dept_id UUID DEFAULT NULL,
  p_entity_id UUID DEFAULT NULL
)
RETURNS BOOLEAN AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_org UUID := public.current_org_id();
  v_target RECORD;
  v_grant RECORD;
BEGIN
  IF v_uid IS NULL OR v_org IS NULL THEN RETURN FALSE; END IF;

  -- Legacy super_admin fast path within same org
  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_uid AND organisation_id = v_org AND role = 'super_admin' AND account_status = 'active'
  ) THEN
    RETURN TRUE;
  END IF;

  IF p_target_user_id IS NOT NULL THEN
    SELECT id, organisation_id, branch_id, department_id, team_id, legal_entity_id
    INTO v_target
    FROM public.profiles
    WHERE id = p_target_user_id;
    IF NOT FOUND OR v_target.organisation_id <> v_org THEN
      RETURN FALSE;
    END IF;
  END IF;

  FOR v_grant IN
    SELECT rp.data_scope, ura.scope_type, ura.scope_entity_id
    FROM public.user_role_assignments ura
    JOIN public.role_permissions rp ON rp.role_id = ura.role_id
    JOIN public.profiles me ON me.id = ura.user_id
    WHERE ura.user_id = v_uid
      AND ura.organisation_id = v_org
      AND me.account_status = 'active'
      AND rp.permission_code = p_perm_code
  LOOP
    -- Effective scope is the narrower of role permission data_scope and assignment scope_type
    IF v_grant.data_scope IN ('org', 'confidential') AND v_grant.scope_type = 'org' THEN
      RETURN TRUE;
    END IF;

    IF p_target_user_id = v_uid THEN
      RETURN TRUE;
    END IF;

    IF v_grant.scope_type = 'own' OR v_grant.data_scope = 'own' THEN
      IF p_target_user_id IS NULL THEN RETURN TRUE; END IF;
      CONTINUE;
    END IF;

    IF (v_grant.scope_type = 'direct_reports' OR v_grant.data_scope = 'direct_reports') AND p_target_user_id IS NOT NULL THEN
      IF public.is_in_reporting_subtree(v_uid, p_target_user_id) THEN RETURN TRUE; END IF;
    END IF;

    IF v_grant.scope_type = 'department' THEN
      IF (p_dept_id IS NOT NULL AND p_dept_id = v_grant.scope_entity_id)
         OR (v_target.department_id IS NOT NULL AND v_target.department_id = v_grant.scope_entity_id)
         OR (v_grant.scope_entity_id IS NULL AND v_target.department_id = (SELECT department_id FROM public.profiles WHERE id = v_uid)) THEN
        RETURN TRUE;
      END IF;
    END IF;

    IF v_grant.scope_type = 'branch' THEN
      IF (p_branch_id IS NOT NULL AND p_branch_id = v_grant.scope_entity_id)
         OR (v_target.branch_id IS NOT NULL AND v_target.branch_id = v_grant.scope_entity_id) THEN
        RETURN TRUE;
      END IF;
    END IF;

    IF v_grant.scope_type = 'entity' THEN
      IF (p_entity_id IS NOT NULL AND p_entity_id = v_grant.scope_entity_id)
         OR (v_target.legal_entity_id IS NOT NULL AND v_target.legal_entity_id = v_grant.scope_entity_id) THEN
        RETURN TRUE;
      END IF;
    END IF;

    IF v_grant.scope_type = 'team' AND v_target.team_id IS NOT NULL THEN
      IF v_target.team_id = COALESCE(v_grant.scope_entity_id, (SELECT team_id FROM public.profiles WHERE id = v_uid)) THEN
        RETURN TRUE;
      END IF;
    END IF;
  END LOOP;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_my_effective_permissions()
RETURNS TABLE (permission_code TEXT, data_scope TEXT, scope_type TEXT, scope_entity_id UUID) AS $$
  SELECT DISTINCT rp.permission_code, rp.data_scope, ura.scope_type, ura.scope_entity_id
  FROM public.user_role_assignments ura
  JOIN public.role_permissions rp ON rp.role_id = ura.role_id
  WHERE ura.user_id = auth.uid()
    AND ura.organisation_id = public.current_org_id();
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- --------------------------------------------------------------------------
-- 10. Workflow Engine Atomic RPCs & Outbox Helper
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enqueue_domain_event(
  p_org_id UUID,
  p_event_type TEXT,
  p_entity_type TEXT,
  p_entity_id TEXT,
  p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO public.domain_events (organisation_id, event_type, entity_type, entity_id, actor_id, payload)
  VALUES (p_org_id, p_event_type, p_entity_type, p_entity_id, auth.uid(), COALESCE(p_payload, '{}'::jsonb))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.enqueue_domain_event(UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.start_workflow(
  p_entity_type TEXT,
  p_entity_id TEXT,
  p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_org UUID := public.current_org_id();
  v_wf RECORD;
  v_step RECORD;
  v_instance_id UUID;
  v_requester RECORD;
  v_approver_id UUID;
  v_delegate_id UUID;
  v_delegated_from UUID;
  v_amount NUMERIC;
  v_min_amt NUMERIC;
  v_max_amt NUMERIC;
BEGIN
  IF v_uid IS NULL OR v_org IS NULL THEN
    RAISE EXCEPTION 'Authentication and organisation context required.';
  END IF;

  SELECT id, manager_id, department_id, name INTO v_requester
  FROM public.profiles WHERE id = v_uid AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Requester profile not found in current organisation.'; END IF;

  v_amount := NULLIF(p_payload->>'amount', '')::numeric;

  -- Pick highest-priority matching workflow definition (conditions check) else default
  SELECT * INTO v_wf
  FROM public.workflow_definitions wd
  WHERE wd.organisation_id = v_org
    AND wd.entity_type = p_entity_type
    AND wd.active = TRUE
    AND (
      (
        (wd.conditions->>'min_amount' IS NULL OR (v_amount IS NOT NULL AND v_amount >= (wd.conditions->>'min_amount')::numeric))
        AND (wd.conditions->>'max_amount' IS NULL OR (v_amount IS NOT NULL AND v_amount <= (wd.conditions->>'max_amount')::numeric))
        AND (wd.conditions->>'department_id' IS NULL OR wd.conditions->>'department_id' = v_requester.department_id::text)
        AND wd.conditions <> '{}'::jsonb
      )
      OR wd.is_default = TRUE
    )
  ORDER BY (wd.conditions <> '{}'::jsonb) DESC, wd.priority ASC, wd.is_default DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active workflow definition found for %', p_entity_type;
  END IF;

  INSERT INTO public.workflow_instances (organisation_id, workflow_id, entity_type, entity_id, requester_id, current_step_order, status, payload)
  VALUES (v_org, v_wf.id, p_entity_type, p_entity_id, v_uid, 1, 'pending', COALESCE(p_payload, '{}'::jsonb))
  RETURNING id INTO v_instance_id;

  FOR v_step IN
    SELECT * FROM public.workflow_steps_config
    WHERE workflow_id = v_wf.id
    ORDER BY step_order ASC
  LOOP
    v_approver_id := NULL;
    v_delegated_from := NULL;

    IF v_step.approver_type = 'reporting_manager' THEN
      v_approver_id := v_requester.manager_id;
    ELSIF v_step.approver_type = 'department_head' AND v_requester.department_id IS NOT NULL THEN
      SELECT lead_id INTO v_approver_id FROM public.departments WHERE id = v_requester.department_id AND organisation_id = v_org;
    ELSIF v_step.approver_type = 'specific_user' THEN
      v_approver_id := v_step.approver_user_id;
    ELSIF v_step.approver_type = 'hr' THEN
      SELECT id INTO v_approver_id FROM public.profiles
      WHERE organisation_id = v_org AND role IN ('hr', 'admin', 'super_admin') AND account_status = 'active' AND id <> v_uid
      ORDER BY (role = 'hr') DESC, created_at ASC LIMIT 1;
    ELSIF v_step.approver_type = 'finance' THEN
      SELECT ura.user_id INTO v_approver_id
      FROM public.user_role_assignments ura
      JOIN public.roles r ON r.id = ura.role_id
      WHERE ura.organisation_id = v_org AND r.code = 'finance_admin' AND ura.user_id <> v_uid
      LIMIT 1;
      IF v_approver_id IS NULL THEN
        SELECT id INTO v_approver_id FROM public.profiles
        WHERE organisation_id = v_org AND role IN ('admin', 'super_admin') AND account_status = 'active' AND id <> v_uid
        LIMIT 1;
      END IF;
    ELSIF v_step.approver_type = 'role' AND v_step.approver_role_code IS NOT NULL THEN
      SELECT ura.user_id INTO v_approver_id
      FROM public.user_role_assignments ura
      JOIN public.roles r ON r.id = ura.role_id
      WHERE ura.organisation_id = v_org AND r.code = v_step.approver_role_code AND ura.user_id <> v_uid
      LIMIT 1;
    END IF;

    -- Fall back to HR/Org Admin if primary approver is NULL or is requester themselves
    IF v_approver_id IS NULL OR v_approver_id = v_uid THEN
      SELECT id INTO v_approver_id FROM public.profiles
      WHERE organisation_id = v_org AND role IN ('hr', 'admin', 'super_admin') AND account_status = 'active' AND id <> v_uid
      ORDER BY (role = 'hr') DESC, (role = 'admin') DESC, created_at ASC LIMIT 1;
    END IF;

    -- Apply active delegation if configured
    IF v_approver_id IS NOT NULL THEN
      SELECT d.delegate_id INTO v_delegate_id
      FROM public.workflow_delegations d
      WHERE d.organisation_id = v_org
        AND d.delegator_id = v_approver_id
        AND d.active = TRUE
        AND CURRENT_DATE BETWEEN d.starts_on AND d.ends_on
        AND p_entity_type = ANY(d.entity_types)
        AND d.delegate_id <> v_uid
      ORDER BY d.created_at DESC LIMIT 1;

      IF v_delegate_id IS NOT NULL THEN
        v_delegated_from := v_approver_id;
        v_approver_id := v_delegate_id;
      END IF;
    END IF;

    INSERT INTO public.workflow_step_actions (
      organisation_id, instance_id, step_order, label, assigned_approver_id,
      assigned_role_code, delegated_from_id, decision, due_at
    ) VALUES (
      v_org, v_instance_id, v_step.step_order, v_step.label, v_approver_id,
      COALESCE(v_step.approver_role_code, v_step.approver_type), v_delegated_from, 'pending',
      NOW() + make_interval(hours => GREATEST(v_step.sla_hours, 1))
    );
  END LOOP;

  PERFORM public.enqueue_domain_event(
    v_org, 'workflow.pending_approval', p_entity_type, p_entity_id,
    jsonb_build_object('instance_id', v_instance_id, 'requester_id', v_uid, 'requester_name', v_requester.name, 'entity_type', p_entity_type)
  );
  PERFORM public._write_audit_log('WORKFLOW_STARTED', p_entity_type, p_entity_id, jsonb_build_object('instance_id', v_instance_id, 'workflow_id', v_wf.id));

  RETURN v_instance_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.decide_workflow_step(
  p_instance_id UUID,
  p_decision TEXT,
  p_comment TEXT DEFAULT NULL
)
RETURNS TEXT AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_org UUID := public.current_org_id();
  v_inst RECORD;
  v_step RECORD;
  v_cfg RECORD;
  v_next_step_order INT;
  v_is_admin BOOLEAN;
BEGIN
  IF v_uid IS NULL OR v_org IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Decision must be approved or rejected.';
  END IF;

  SELECT * INTO v_inst
  FROM public.workflow_instances
  WHERE id = p_instance_id AND organisation_id = v_org
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Workflow instance not found.'; END IF;
  IF v_inst.status NOT IN ('pending', 'escalated') THEN
    RAISE EXCEPTION 'Workflow instance is already % and cannot be modified.', v_inst.status;
  END IF;
  IF v_inst.requester_id = v_uid THEN
    RAISE EXCEPTION 'Self-approval is forbidden: you cannot decide your own request.';
  END IF;

  SELECT * INTO v_step
  FROM public.workflow_step_actions
  WHERE instance_id = p_instance_id AND step_order = v_inst.current_step_order
  FOR UPDATE;

  IF NOT FOUND OR v_step.decision <> 'pending' THEN
    RAISE EXCEPTION 'Current approval step is no longer pending.';
  END IF;

  v_is_admin := public.is_admin_or_super();
  IF v_step.assigned_approver_id IS DISTINCT FROM v_uid
     AND NOT v_is_admin
     AND NOT (v_step.assigned_role_code = 'hr' AND public.is_hr())
     AND NOT (v_step.assigned_role_code = 'finance' AND public.has_permission('expenses.reimburse')) THEN
    RAISE EXCEPTION 'You are not authorized to decide this approval step.';
  END IF;

  SELECT * INTO v_cfg
  FROM public.workflow_steps_config
  WHERE workflow_id = v_inst.workflow_id AND step_order = v_inst.current_step_order;

  IF p_decision = 'rejected' AND COALESCE(v_cfg.require_comment_on_reject, TRUE) AND COALESCE(trim(p_comment), '') = '' THEN
    RAISE EXCEPTION 'A reason comment is required when rejecting this request.';
  END IF;

  UPDATE public.workflow_step_actions
  SET decision = p_decision, actor_id = v_uid, comment = p_comment, decided_at = NOW()
  WHERE id = v_step.id;

  IF p_decision = 'rejected' THEN
    UPDATE public.workflow_instances
    SET status = 'rejected', completed_at = NOW()
    WHERE id = p_instance_id;

    PERFORM public.enqueue_domain_event(
      v_org, 'workflow.rejected', v_inst.entity_type, v_inst.entity_id,
      jsonb_build_object('instance_id', p_instance_id, 'requester_id', v_inst.requester_id, 'comment', COALESCE(p_comment, ''), 'entity_type', v_inst.entity_type)
    );
    PERFORM public._write_audit_log('WORKFLOW_REJECTED', v_inst.entity_type, v_inst.entity_id, jsonb_build_object('instance_id', p_instance_id, 'step', v_step.step_order, 'comment', p_comment));
    RETURN 'rejected';
  END IF;

  -- Check for next pending step
  SELECT MIN(step_order) INTO v_next_step_order
  FROM public.workflow_step_actions
  WHERE instance_id = p_instance_id AND step_order > v_inst.current_step_order AND decision = 'pending';

  IF v_next_step_order IS NOT NULL THEN
    UPDATE public.workflow_instances
    SET current_step_order = v_next_step_order, status = 'pending'
    WHERE id = p_instance_id;

    PERFORM public.enqueue_domain_event(
      v_org, 'workflow.pending_approval', v_inst.entity_type, v_inst.entity_id,
      jsonb_build_object('instance_id', p_instance_id, 'requester_id', v_inst.requester_id, 'step_order', v_next_step_order, 'entity_type', v_inst.entity_type)
    );
    PERFORM public._write_audit_log('WORKFLOW_STEP_APPROVED', v_inst.entity_type, v_inst.entity_id, jsonb_build_object('instance_id', p_instance_id, 'step', v_step.step_order, 'next_step', v_next_step_order));
    RETURN 'pending';
  END IF;

  UPDATE public.workflow_instances
  SET status = 'approved', completed_at = NOW()
  WHERE id = p_instance_id;

  PERFORM public.enqueue_domain_event(
    v_org, 'workflow.approved', v_inst.entity_type, v_inst.entity_id,
    jsonb_build_object('instance_id', p_instance_id, 'requester_id', v_inst.requester_id, 'entity_type', v_inst.entity_type)
  );
  PERFORM public._write_audit_log('WORKFLOW_APPROVED', v_inst.entity_type, v_inst.entity_id, jsonb_build_object('instance_id', p_instance_id));
  RETURN 'approved';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.escalate_overdue_workflow_steps()
RETURNS INT AS $$
DECLARE
  v_count INT := 0;
  v_row RECORD;
  v_esc_user UUID;
BEGIN
  FOR v_row IN
    SELECT sa.id, sa.instance_id, sa.organisation_id, sa.step_order, wi.workflow_id, wi.requester_id, wi.entity_type, wi.entity_id, cfg.escalate_to_role_code
    FROM public.workflow_step_actions sa
    JOIN public.workflow_instances wi ON wi.id = sa.instance_id
    LEFT JOIN public.workflow_steps_config cfg ON cfg.workflow_id = wi.workflow_id AND cfg.step_order = sa.step_order
    WHERE sa.decision = 'pending' AND sa.due_at IS NOT NULL AND sa.due_at < NOW()
      AND wi.status = 'pending' AND wi.current_step_order = sa.step_order
  LOOP
    SELECT ura.user_id INTO v_esc_user
    FROM public.user_role_assignments ura
    JOIN public.roles r ON r.id = ura.role_id
    WHERE ura.organisation_id = v_row.organisation_id
      AND r.code = COALESCE(v_row.escalate_to_role_code, 'org_admin')
      AND ura.user_id <> v_row.requester_id
    LIMIT 1;

    IF v_esc_user IS NOT NULL THEN
      UPDATE public.workflow_step_actions SET assigned_approver_id = v_esc_user, due_at = NOW() + INTERVAL '24 hours' WHERE id = v_row.id;
      UPDATE public.workflow_instances SET status = 'escalated' WHERE id = v_row.instance_id;
      PERFORM public.enqueue_domain_event(v_row.organisation_id, 'workflow.escalated', v_row.entity_type, v_row.entity_id, jsonb_build_object('instance_id', v_row.instance_id, 'escalated_to', v_esc_user));
      v_count := v_count + 1;
    END IF;
  END LOOP;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.escalate_overdue_workflow_steps() FROM PUBLIC, anon, authenticated;

-- RLS for RBAC, Workflow & Outbox tables
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS permissions_read ON public.permissions;
CREATE POLICY permissions_read ON public.permissions FOR SELECT TO authenticated USING (TRUE);

DO $$
DECLARE
  v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY[
    'roles', 'role_permissions', 'user_role_assignments',
    'workflow_definitions', 'workflow_steps_config', 'workflow_delegations',
    'workflow_instances', 'workflow_step_actions',
    'domain_events', 'notification_templates', 'notification_deliveries', 'push_subscriptions'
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

-- Specific permissive policies
CREATE POLICY roles_read ON public.roles FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY roles_admin_write ON public.roles FOR ALL TO authenticated USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());

CREATE POLICY role_permissions_read ON public.role_permissions FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY role_permissions_admin_write ON public.role_permissions FOR ALL TO authenticated USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());

CREATE POLICY user_role_assignments_read ON public.user_role_assignments FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin_or_super() OR public.is_hr());
CREATE POLICY user_role_assignments_admin_write ON public.user_role_assignments FOR ALL TO authenticated USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());

CREATE POLICY wf_defs_read ON public.workflow_definitions FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY wf_defs_write ON public.workflow_definitions FOR ALL TO authenticated USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());

CREATE POLICY wf_steps_read ON public.workflow_steps_config FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY wf_steps_write ON public.workflow_steps_config FOR ALL TO authenticated USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());

CREATE POLICY wf_delegations_read ON public.workflow_delegations FOR SELECT TO authenticated USING (delegator_id = auth.uid() OR delegate_id = auth.uid() OR public.is_hr());
CREATE POLICY wf_delegations_write ON public.workflow_delegations FOR ALL TO authenticated USING (delegator_id = auth.uid() OR public.is_admin_or_super()) WITH CHECK (delegator_id = auth.uid() OR public.is_admin_or_super());

CREATE POLICY wf_instances_read ON public.workflow_instances FOR SELECT TO authenticated
  USING (
    requester_id = auth.uid()
    OR public.is_hr()
    OR public.is_ceo_or_admin()
    OR EXISTS (SELECT 1 FROM public.workflow_step_actions sa WHERE sa.instance_id = workflow_instances.id AND (sa.assigned_approver_id = auth.uid() OR sa.actor_id = auth.uid()))
  );
-- Mutations on instances/step_actions go through SECURITY DEFINER RPCs only
REVOKE INSERT, UPDATE, DELETE ON public.workflow_instances FROM authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.workflow_step_actions FROM authenticated;

CREATE POLICY wf_step_actions_read ON public.workflow_step_actions FOR SELECT TO authenticated
  USING (
    assigned_approver_id = auth.uid()
    OR actor_id = auth.uid()
    OR public.is_hr()
    OR public.is_ceo_or_admin()
    OR EXISTS (SELECT 1 FROM public.workflow_instances wi WHERE wi.id = workflow_step_actions.instance_id AND wi.requester_id = auth.uid())
  );

-- Outbox & delivery logs: read-only for admins; written by server/Edge Function worker
CREATE POLICY domain_events_admin_read ON public.domain_events FOR SELECT TO authenticated USING (public.is_admin_or_super());
REVOKE INSERT, UPDATE, DELETE ON public.domain_events FROM anon, authenticated;

CREATE POLICY notif_templates_read ON public.notification_templates FOR SELECT TO authenticated USING (public.is_hr());
CREATE POLICY notif_templates_admin_write ON public.notification_templates FOR ALL TO authenticated USING (public.is_admin_or_super()) WITH CHECK (public.is_admin_or_super());

CREATE POLICY notif_deliveries_read ON public.notification_deliveries FOR SELECT TO authenticated USING (recipient_id = auth.uid() OR public.is_admin_or_super());
REVOKE INSERT, UPDATE, DELETE ON public.notification_deliveries FROM anon, authenticated;

CREATE POLICY push_subs_own ON public.push_subscriptions FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Enforce revokes properly for client-protected audit/extensions tables
REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
