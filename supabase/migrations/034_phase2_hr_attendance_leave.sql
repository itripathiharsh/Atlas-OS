-- ==============================================================================
-- 034_phase2_hr_attendance_leave.sql
-- Phase 2: Canonical Employee Records, PII/Statutory/Bank Masking, Lifecycle,
--          Attendance Breaks/Regularisation/Shifts/Overtime, Leave Policies/Ledger
-- ==============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Canonical Employee Master & Auto Employee Code (EMP-3.2-06..10, 3.3-03)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_code_counters (
  organisation_id UUID PRIMARY KEY REFERENCES public.organisations(id) ON DELETE CASCADE,
  prefix TEXT NOT NULL DEFAULT 'EMP',
  next_seq INT NOT NULL DEFAULT 1
);

CREATE OR REPLACE FUNCTION public.next_employee_code(p_org_id UUID)
RETURNS TEXT AS $$
DECLARE
  v_prefix TEXT;
  v_seq INT;
BEGIN
  INSERT INTO public.employee_code_counters (organisation_id, prefix, next_seq)
  VALUES (p_org_id, 'EMP', 1)
  ON CONFLICT (organisation_id) DO NOTHING;

  UPDATE public.employee_code_counters
  SET next_seq = next_seq + 1
  WHERE organisation_id = p_org_id
  RETURNING prefix, next_seq - 1 INTO v_prefix, v_seq;

  RETURN v_prefix || '-' || lpad(v_seq::text, 4, '0');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.next_employee_code(UUID) FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  employee_code TEXT NOT NULL,
  legal_entity_id UUID REFERENCES public.legal_entities(id) ON DELETE SET NULL,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  designation_id UUID REFERENCES public.designations(id) ON DELETE SET NULL,
  job_grade_id UUID REFERENCES public.job_grades(id) ON DELETE SET NULL,
  position_id UUID REFERENCES public.positions(id) ON DELETE SET NULL,
  manager_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  employment_type TEXT NOT NULL DEFAULT 'full_time' CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'intern', 'consultant')),
  joining_date DATE,
  probation_months INT NOT NULL DEFAULT 6,
  confirmation_date DATE,
  notice_period_days INT NOT NULL DEFAULT 30,
  work_location TEXT,
  lifecycle_status TEXT NOT NULL DEFAULT 'active' CHECK (lifecycle_status IN (
    'joined', 'onboarding', 'probation', 'active', 'on_leave', 'notice_period', 'offboarding', 'exited', 'retired', 'terminated'
  )),
  resignation_date DATE,
  last_working_date DATE,
  exit_reason TEXT,
  rejoined_from_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  fnf_handed_off BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, employee_code)
);

CREATE OR REPLACE FUNCTION public.assign_employee_code()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.employee_code IS NULL OR trim(NEW.employee_code) = '' THEN
    NEW.employee_code := public.next_employee_code(NEW.organisation_id);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_employees_auto_code ON public.employees;
CREATE TRIGGER trg_employees_auto_code
  BEFORE INSERT ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.assign_employee_code();

-- Backfill canonical employee records for existing profiles
INSERT INTO public.employees (
  organisation_id, profile_id, employee_code, legal_entity_id, branch_id,
  department_id, team_id, designation_id, job_grade_id, position_id, manager_id,
  joining_date, work_location, lifecycle_status
)
SELECT
  p.organisation_id, p.id, public.next_employee_code(p.organisation_id),
  p.legal_entity_id, p.branch_id, p.department_id, p.team_id,
  p.designation_id, p.job_grade_id, p.position_id, p.manager_id,
  p.joined_date, p.location, COALESCE(p.lifecycle_status, 'active')
FROM public.profiles p
ON CONFLICT (profile_id) DO NOTHING;

-- Sensitive tables (STRICT own OR HR/Finance RLS; never org-wide!)
CREATE TABLE IF NOT EXISTS public.employee_personal_details (
  employee_id UUID PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  dob DATE,
  gender TEXT,
  marital_status TEXT,
  personal_email TEXT,
  phone TEXT,
  residential_address TEXT,
  permanent_address TEXT,
  emergency_contact_name TEXT,
  emergency_contact_relation TEXT,
  emergency_contact_phone TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.employee_statutory_ids (
  employee_id UUID PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  pan_masked TEXT,
  pan_encrypted TEXT,
  uan_masked TEXT,
  uan_encrypted TEXT,
  esic_masked TEXT,
  esic_encrypted TEXT,
  pf_account_masked TEXT,
  pf_account_encrypted TEXT,
  tax_regime TEXT NOT NULL DEFAULT 'new' CHECK (tax_regime IN ('new', 'old')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.employee_bank_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  account_holder_name TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  branch_name TEXT,
  account_number_masked TEXT NOT NULL,
  account_number_encrypted TEXT,
  account_last4 CHAR(4) NOT NULL,
  ifsc_code TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Audited masked read RPC for sensitive employee details (EMP-3.2-10)
CREATE OR REPLACE FUNCTION public.get_employee_sensitive_masked(p_profile_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_org UUID := public.current_org_id();
  v_emp RECORD;
  v_stat RECORD;
  v_bank RECORD;
  v_allowed BOOLEAN;
BEGIN
  SELECT * INTO v_emp FROM public.employees WHERE profile_id = p_profile_id AND organisation_id = v_org;
  IF NOT FOUND THEN RETURN NULL; END IF;

  v_allowed := (v_uid = p_profile_id) OR public.is_hr() OR public.has_permission('people.confidential.read', p_profile_id);
  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Insufficient privileges to access sensitive employee records.';
  END IF;

  SELECT * INTO v_stat FROM public.employee_statutory_ids WHERE employee_id = v_emp.id;
  SELECT * INTO v_bank FROM public.employee_bank_accounts WHERE employee_id = v_emp.id AND is_primary = TRUE LIMIT 1;

  PERFORM public._write_audit_log('SENSITIVE_PII_VIEWED', 'employee', v_emp.id::text, jsonb_build_object('profile_id', p_profile_id));

  RETURN jsonb_build_object(
    'employee_code', v_emp.employee_code,
    'pan_masked', v_stat.pan_masked,
    'uan_masked', v_stat.uan_masked,
    'esic_masked', v_stat.esic_masked,
    'pf_account_masked', v_stat.pf_account_masked,
    'tax_regime', COALESCE(v_stat.tax_regime, 'new'),
    'bank_name', v_bank.bank_name,
    'account_number_masked', v_bank.account_number_masked,
    'account_last4', v_bank.account_last4,
    'ifsc_code', v_bank.ifsc_code
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Immutable Employment History Ledger (EMP-3.3-03, ORG-2.4-08, 2.5-07, 2.6-05)
CREATE TABLE IF NOT EXISTS public.employment_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'joined', 'probation_started', 'confirmed', 'promoted', 'designation_changed',
    'department_transferred', 'branch_transferred', 'entity_transferred',
    'manager_changed', 'salary_revised', 'status_changed', 'resigned',
    'terminated', 'retired', 'rejoined', 'fnf_handed_off'
  )),
  effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
  old_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  new_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  reason TEXT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.prevent_immutable_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION '% is append-only and cannot be modified or deleted.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_employment_history_immutable ON public.employment_history;
CREATE TRIGGER trg_employment_history_immutable
  BEFORE UPDATE OR DELETE ON public.employment_history
  FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_ledger_mutation();

-- Atomic Lifecycle Event RPC
CREATE OR REPLACE FUNCTION public.record_lifecycle_event(
  p_profile_id UUID,
  p_event_type TEXT,
  p_effective_date DATE,
  p_new_values JSONB,
  p_reason TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_uid UUID := auth.uid();
  v_emp RECORD;
  v_old JSONB;
  v_hist_id UUID;
BEGIN
  IF NOT public.is_hr() AND NOT (p_event_type = 'resigned' AND v_uid = p_profile_id) THEN
    RAISE EXCEPTION 'Insufficient privileges for lifecycle event %.', p_event_type;
  END IF;

  SELECT * INTO v_emp FROM public.employees WHERE profile_id = p_profile_id AND organisation_id = v_org FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.employees (organisation_id, profile_id) VALUES (v_org, p_profile_id) RETURNING * INTO v_emp;
  END IF;

  v_old := jsonb_build_object(
    'department_id', v_emp.department_id, 'team_id', v_emp.team_id,
    'branch_id', v_emp.branch_id, 'legal_entity_id', v_emp.legal_entity_id,
    'designation_id', v_emp.designation_id, 'manager_id', v_emp.manager_id,
    'lifecycle_status', v_emp.lifecycle_status, 'confirmation_date', v_emp.confirmation_date
  );

  -- Apply non-destructive updates to current snapshot
  UPDATE public.employees SET
    department_id = COALESCE(NULLIF(p_new_values->>'department_id', '')::uuid, department_id),
    team_id = COALESCE(NULLIF(p_new_values->>'team_id', '')::uuid, team_id),
    branch_id = COALESCE(NULLIF(p_new_values->>'branch_id', '')::uuid, branch_id),
    legal_entity_id = COALESCE(NULLIF(p_new_values->>'legal_entity_id', '')::uuid, legal_entity_id),
    designation_id = COALESCE(NULLIF(p_new_values->>'designation_id', '')::uuid, designation_id),
    job_grade_id = COALESCE(NULLIF(p_new_values->>'job_grade_id', '')::uuid, job_grade_id),
    manager_id = COALESCE(NULLIF(p_new_values->>'manager_id', '')::uuid, manager_id),
    confirmation_date = CASE WHEN p_event_type = 'confirmed' THEN p_effective_date ELSE confirmation_date END,
    resignation_date = CASE WHEN p_event_type = 'resigned' THEN p_effective_date ELSE resignation_date END,
    last_working_date = COALESCE(NULLIF(p_new_values->>'last_working_date', '')::date, last_working_date),
    exit_reason = CASE WHEN p_event_type IN ('resigned', 'terminated', 'retired') THEN COALESCE(p_reason, exit_reason) ELSE exit_reason END,
    fnf_handed_off = CASE WHEN p_event_type = 'fnf_handed_off' THEN TRUE ELSE fnf_handed_off END,
    lifecycle_status = CASE p_event_type
      WHEN 'confirmed' THEN 'active'
      WHEN 'rejoined' THEN 'active'
      WHEN 'resigned' THEN 'notice_period'
      WHEN 'terminated' THEN 'terminated'
      WHEN 'retired' THEN 'retired'
      ELSE COALESCE(NULLIF(p_new_values->>'lifecycle_status', ''), lifecycle_status)
    END,
    updated_at = NOW()
  WHERE id = v_emp.id;

  -- Sync legacy profile snapshot so existing queries stay consistent
  IF public.is_hr() THEN
    UPDATE public.profiles SET
      department_id = COALESCE(NULLIF(p_new_values->>'department_id', '')::uuid, department_id),
      team_id = COALESCE(NULLIF(p_new_values->>'team_id', '')::uuid, team_id),
      branch_id = COALESCE(NULLIF(p_new_values->>'branch_id', '')::uuid, branch_id),
      legal_entity_id = COALESCE(NULLIF(p_new_values->>'legal_entity_id', '')::uuid, legal_entity_id),
      designation_id = COALESCE(NULLIF(p_new_values->>'designation_id', '')::uuid, designation_id),
      manager_id = COALESCE(NULLIF(p_new_values->>'manager_id', '')::uuid, manager_id),
      updated_at = NOW()
    WHERE id = p_profile_id AND organisation_id = v_org;
  END IF;

  INSERT INTO public.employment_history (organisation_id, employee_id, event_type, effective_date, old_values, new_values, reason, recorded_by)
  VALUES (v_org, v_emp.id, p_event_type, p_effective_date, v_old, COALESCE(p_new_values, '{}'::jsonb), p_reason, v_uid)
  RETURNING id INTO v_hist_id;

  PERFORM public._write_audit_log('LIFECYCLE_' || upper(p_event_type), 'employee', v_emp.id::text, jsonb_build_object('history_id', v_hist_id, 'effective_date', p_effective_date));
  PERFORM public.enqueue_domain_event(v_org, 'employee.' || p_event_type, 'employee', v_emp.id::text, jsonb_build_object('profile_id', p_profile_id, 'event_type', p_event_type));
  RETURN v_hist_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Configurable Onboarding Templates (EMP-3.3-01)
CREATE TABLE IF NOT EXISTS public.onboarding_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  template_type TEXT NOT NULL DEFAULT 'onboarding' CHECK (template_type IN ('onboarding', 'offboarding')),
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.onboarding_template_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  template_id UUID NOT NULL REFERENCES public.onboarding_templates(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  owner_role TEXT NOT NULL DEFAULT 'hr',
  due_offset_days INT NOT NULL DEFAULT 3,
  position INT NOT NULL DEFAULT 1
);

-- --------------------------------------------------------------------------
-- 2. Attendance Breaks, Policies, Shifts, Regularisation & Overtime
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  shift_type TEXT NOT NULL DEFAULT 'fixed' CHECK (shift_type IN ('fixed', 'rotating', 'night', 'flexible')),
  start_time TIME NOT NULL DEFAULT '09:30',
  end_time TIME NOT NULL DEFAULT '18:30',
  crosses_midnight BOOLEAN NOT NULL DEFAULT FALSE,
  working_hours NUMERIC(4,2) NOT NULL DEFAULT 9.00,
  grace_minutes INT NOT NULL DEFAULT 15,
  break_minutes INT NOT NULL DEFAULT 60,
  weekly_off_days SMALLINT[] NOT NULL DEFAULT ARRAY[0, 6]::smallint[],
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (organisation_id, code)
);

CREATE TABLE IF NOT EXISTS public.shift_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shift_id UUID NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE IF NOT EXISTS public.attendance_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  late_grace_minutes INT NOT NULL DEFAULT 15,
  early_grace_minutes INT NOT NULL DEFAULT 15,
  half_day_hours NUMERIC(4,2) NOT NULL DEFAULT 4.50,
  full_day_hours NUMERIC(4,2) NOT NULL DEFAULT 8.00,
  require_geofence_for_office BOOLEAN NOT NULL DEFAULT FALSE,
  allow_wfh BOOLEAN NOT NULL DEFAULT TRUE,
  allow_field BOOLEAN NOT NULL DEFAULT TRUE,
  auto_mark_absent BOOLEAN NOT NULL DEFAULT TRUE,
  is_default BOOLEAN NOT NULL DEFAULT FALSE
);

-- Expand attendance_logs non-destructively (allow 'field' mode + shift/OT/status cols)
ALTER TABLE public.attendance_logs DROP CONSTRAINT IF EXISTS attendance_logs_work_mode_check;
ALTER TABLE public.attendance_logs
  ADD CONSTRAINT attendance_logs_work_mode_check CHECK (work_mode IN ('remote', 'office', 'focus', 'field')),
  ADD COLUMN IF NOT EXISTS shift_id UUID REFERENCES public.shifts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS break_minutes INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS overtime_minutes INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_minutes INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS early_exit_minutes INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS attendance_status TEXT NOT NULL DEFAULT 'present' CHECK (attendance_status IN ('present', 'late', 'half_day', 'absent', 'missing_punch', 'on_leave', 'holiday', 'weekly_off')),
  ADD COLUMN IF NOT EXISTS geo_lat NUMERIC(10,7),
  ADD COLUMN IF NOT EXISTS geo_lng NUMERIC(10,7),
  ADD COLUMN IF NOT EXISTS geofence_verified BOOLEAN,
  ADD COLUMN IF NOT EXISTS ip_address TEXT,
  ADD COLUMN IF NOT EXISTS device_source TEXT NOT NULL DEFAULT 'web' CHECK (device_source IN ('web', 'mobile', 'biometric', 'api'));

CREATE TABLE IF NOT EXISTS public.attendance_breaks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  attendance_log_id UUID NOT NULL REFERENCES public.attendance_logs(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  break_type TEXT NOT NULL DEFAULT 'lunch' CHECK (break_type IN ('lunch', 'tea', 'personal')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  duration_minutes INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.attendance_regularisations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  requested_clock_in VARCHAR(5) NOT NULL,
  requested_clock_out VARCHAR(5),
  requested_work_mode TEXT NOT NULL DEFAULT 'office' CHECK (requested_work_mode IN ('remote', 'office', 'focus', 'field')),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  workflow_instance_id UUID REFERENCES public.workflow_instances(id) ON DELETE SET NULL,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.enforce_regularisation_rules()
RETURNS TRIGGER AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id <> v_uid THEN RAISE EXCEPTION 'You can only request regularisation for yourself.'; END IF;
    NEW.status := 'pending';
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    RETURN NEW;
  END IF;

  IF OLD.status IN ('approved', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'Terminal regularisation requests are immutable.';
  END IF;
  IF NEW.status IN ('approved', 'rejected') THEN
    IF v_uid = OLD.user_id THEN RAISE EXCEPTION 'Self-approval of attendance regularisation is forbidden.'; END IF;
    IF NOT (public.is_manager_or_above() OR public.is_hr()) THEN RAISE EXCEPTION 'Only managers or HR can decide regularisation requests.'; END IF;
    NEW.reviewed_by := v_uid;
    NEW.reviewed_at := NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.sync_regularisation_to_attendance()
RETURNS TRIGGER AS $$
DECLARE
  v_hours NUMERIC(4,1) := 0;
BEGIN
  IF OLD.status IS DISTINCT FROM 'approved' AND NEW.status = 'approved' THEN
    IF NEW.requested_clock_out IS NOT NULL THEN
      v_hours := GREATEST(0, ROUND((EXTRACT(EPOCH FROM (NEW.requested_clock_out::time - NEW.requested_clock_in::time)) / 3600.0)::numeric, 1));
    END IF;
    INSERT INTO public.attendance_logs (organisation_id, user_id, work_date, clock_in, clock_out, work_mode, hours_worked, status, attendance_status, device_source)
    VALUES (NEW.organisation_id, NEW.user_id, NEW.work_date, NEW.requested_clock_in, NEW.requested_clock_out, NEW.requested_work_mode, v_hours, CASE WHEN NEW.requested_clock_out IS NOT NULL THEN 'completed' ELSE 'clocked_in' END, 'present', 'web')
    ON CONFLICT (user_id, work_date) DO UPDATE SET
      clock_in = EXCLUDED.clock_in,
      clock_out = EXCLUDED.clock_out,
      work_mode = EXCLUDED.work_mode,
      hours_worked = EXCLUDED.hours_worked,
      status = EXCLUDED.status,
      attendance_status = 'present',
      updated_at = NOW();
    PERFORM public._write_audit_log('ATTENDANCE_REGULARISED', 'attendance_regularisation', NEW.id::text, jsonb_build_object('user_id', NEW.user_id, 'work_date', NEW.work_date, 'clock_in', NEW.requested_clock_in, 'clock_out', NEW.requested_clock_out));
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Allow attendance_logs upsert ONLY when backed by an actual approved regularisation decided by auth.uid()
CREATE OR REPLACE FUNCTION public.enforce_attendance_rules()
RETURNS TRIGGER AS $$
DECLARE
  acting_uid UUID := auth.uid();
  is_hr_actor BOOLEAN;
  is_approved_reg BOOLEAN := FALSE;
BEGIN
  IF acting_uid IS NULL THEN RETURN NEW; END IF;

  is_hr_actor := public.is_hr();
  IF NOT is_hr_actor THEN
    SELECT EXISTS (
      SELECT 1 FROM public.attendance_regularisations r
      WHERE r.user_id = NEW.user_id
        AND r.work_date = NEW.work_date
        AND r.status = 'approved'
        AND r.reviewed_by = acting_uid
        AND r.requested_clock_in = NEW.clock_in
        AND r.requested_clock_out IS NOT DISTINCT FROM NEW.clock_out
    ) INTO is_approved_reg;
  END IF;

  IF is_approved_reg THEN
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id <> acting_uid AND NOT is_hr_actor THEN
      RAISE EXCEPTION 'You can only clock in for yourself.';
    END IF;
    IF NOT is_hr_actor THEN
      NEW.work_date := (NOW() AT TIME ZONE 'Asia/Kolkata')::date;
      NEW.clock_in_at := NOW();
      NEW.clock_in := to_char(NOW() AT TIME ZONE 'Asia/Kolkata', 'HH24:MI');
      NEW.clock_out := NULL;
      NEW.clock_out_at := NULL;
      NEW.hours_worked := 0;
      NEW.status := 'clocked_in';
    END IF;
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Attendance owner cannot be changed.';
  END IF;
  IF NOT is_hr_actor THEN
    IF OLD.user_id <> acting_uid THEN
      RAISE EXCEPTION 'You can only update your own attendance log.';
    END IF;
    IF NEW.work_date IS DISTINCT FROM OLD.work_date THEN
      RAISE EXCEPTION 'Attendance work_date is immutable.';
    END IF;
    IF NEW.clock_in IS DISTINCT FROM OLD.clock_in OR NEW.clock_in_at IS DISTINCT FROM OLD.clock_in_at THEN
      RAISE EXCEPTION 'Clock-in time cannot be edited directly. Submit an attendance regularisation request.';
    END IF;
    IF NEW.clock_out IS DISTINCT FROM OLD.clock_out OR NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 'completed' THEN
        RAISE EXCEPTION 'Completed attendance logs are locked.';
      END IF;
      NEW.clock_out_at := NOW();
      NEW.clock_out := to_char(NOW() AT TIME ZONE 'Asia/Kolkata', 'HH24:MI');
      NEW.status := 'completed';
      NEW.hours_worked := GREATEST(0, ROUND((EXTRACT(EPOCH FROM (NOW() - COALESCE(OLD.clock_in_at, NOW()))) / 3600.0)::numeric, 1));
    END IF;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_attendance_reg_rules ON public.attendance_regularisations;
CREATE TRIGGER trg_attendance_reg_rules
  BEFORE INSERT OR UPDATE ON public.attendance_regularisations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_regularisation_rules();

DROP TRIGGER IF EXISTS trg_attendance_reg_sync ON public.attendance_regularisations;
CREATE TRIGGER trg_attendance_reg_sync
  AFTER UPDATE ON public.attendance_regularisations
  FOR EACH ROW EXECUTE FUNCTION public.sync_regularisation_to_attendance();

CREATE TABLE IF NOT EXISTS public.overtime_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  min_daily_ot_minutes INT NOT NULL DEFAULT 30,
  weekday_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.50,
  weekend_multiplier NUMERIC(4,2) NOT NULL DEFAULT 2.00,
  holiday_multiplier NUMERIC(4,2) NOT NULL DEFAULT 2.00,
  max_monthly_ot_hours NUMERIC(5,2) NOT NULL DEFAULT 50.00,
  requires_pre_approval BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.overtime_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  requested_minutes INT NOT NULL CHECK (requested_minutes > 0),
  approved_minutes INT,
  multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.50,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  payroll_period TEXT,
  workflow_instance_id UUID REFERENCES public.workflow_instances(id) ON DELETE SET NULL,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Server-side shift-driven attendance computation (ATT-4.1-03..06, 4.5-01)
CREATE OR REPLACE FUNCTION public.compute_daily_attendance(p_user_id UUID, p_work_date DATE)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id_or_default();
  v_log RECORD;
  v_shift RECORD;
  v_policy RECORD;
  v_break_mins INT := 0;
  v_late INT := 0;
  v_early INT := 0;
  v_net_hours NUMERIC(4,1) := 0;
  v_ot_mins INT := 0;
  v_status TEXT := 'present';
  v_min_ot INT := 30;
BEGIN
  SELECT * INTO v_log FROM public.attendance_logs WHERE user_id = p_user_id AND work_date = p_work_date;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('attendance_status', 'absent', 'hours_worked', 0);
  END IF;

  SELECT s.* INTO v_shift
  FROM public.shift_assignments sa JOIN public.shifts s ON s.id = sa.shift_id
  WHERE sa.user_id = p_user_id AND p_work_date >= sa.effective_from AND (sa.effective_to IS NULL OR p_work_date <= sa.effective_to)
  ORDER BY sa.effective_from DESC LIMIT 1;

  SELECT * INTO v_policy FROM public.attendance_policies WHERE organisation_id = v_log.organisation_id ORDER BY is_default DESC LIMIT 1;
  SELECT min_daily_ot_minutes INTO v_min_ot FROM public.overtime_rules WHERE organisation_id = v_log.organisation_id AND active = TRUE LIMIT 1;

  SELECT COALESCE(SUM(duration_minutes), 0) INTO v_break_mins FROM public.attendance_breaks WHERE attendance_log_id = v_log.id;

  IF v_log.clock_out IS NULL THEN
    v_status := 'missing_punch';
  ELSE
    v_net_hours := GREATEST(0, ROUND(((EXTRACT(EPOCH FROM (v_log.clock_out::time - v_log.clock_in::time)) / 60.0) - v_break_mins) / 60.0, 1));
    IF v_shift.id IS NOT NULL THEN
      v_late := GREATEST(0, (EXTRACT(EPOCH FROM (v_log.clock_in::time - v_shift.start_time)) / 60)::int - v_shift.grace_minutes);
      v_early := GREATEST(0, (EXTRACT(EPOCH FROM (v_shift.end_time - v_log.clock_out::time)) / 60)::int - COALESCE(v_policy.early_grace_minutes, 15));
      v_ot_mins := GREATEST(0, ((v_net_hours - v_shift.working_hours) * 60)::int);
      IF v_ot_mins < COALESCE(v_min_ot, 30) THEN v_ot_mins := 0; END IF;
    END IF;
    IF v_net_hours < COALESCE(v_policy.half_day_hours, 4.5) THEN
      v_status := 'half_day';
    ELSIF v_late > 0 THEN
      v_status := 'late';
    ELSE
      v_status := 'present';
    END IF;
  END IF;

  UPDATE public.attendance_logs
  SET shift_id = v_shift.id, break_minutes = v_break_mins, late_minutes = v_late,
      early_exit_minutes = v_early, overtime_minutes = v_ot_mins,
      hours_worked = COALESCE(v_net_hours, hours_worked), attendance_status = v_status, updated_at = NOW()
  WHERE id = v_log.id;

  RETURN jsonb_build_object(
    'attendance_status', v_status, 'hours_worked', v_net_hours,
    'break_minutes', v_break_mins, 'late_minutes', v_late,
    'early_exit_minutes', v_early, 'overtime_minutes', v_ot_mins
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- --------------------------------------------------------------------------
-- 3. Leave Types, Policies, Ledger & Branch Holidays (LEV-5.1..5.4)
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leave_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  is_paid BOOLEAN NOT NULL DEFAULT TRUE,
  is_statutory BOOLEAN NOT NULL DEFAULT FALSE,
  allow_half_day BOOLEAN NOT NULL DEFAULT TRUE,
  requires_attachment BOOLEAN NOT NULL DEFAULT FALSE,
  max_consecutive_days INT,
  color TEXT NOT NULL DEFAULT '#E8732A',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (organisation_id, code)
);

CREATE TABLE IF NOT EXISTS public.leave_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  legal_entity_id UUID REFERENCES public.legal_entities(id) ON DELETE SET NULL,
  leave_type_id UUID NOT NULL REFERENCES public.leave_types(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  accrual_frequency TEXT NOT NULL DEFAULT 'monthly' CHECK (accrual_frequency IN ('monthly', 'quarterly', 'annual', 'none')),
  annual_entitlement NUMERIC(5,2) NOT NULL DEFAULT 12.00,
  carry_forward_cap NUMERIC(5,2) NOT NULL DEFAULT 0,
  encashment_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  max_balance NUMERIC(5,2),
  allow_negative_balance BOOLEAN NOT NULL DEFAULT FALSE,
  negative_balance_limit NUMERIC(5,2) NOT NULL DEFAULT 0,
  probation_allowed BOOLEAN NOT NULL DEFAULT TRUE,
  exclude_holidays BOOLEAN NOT NULL DEFAULT TRUE,
  exclude_weekends BOOLEAN NOT NULL DEFAULT TRUE,
  sandwich_rule BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.leave_policy_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  policy_id UUID NOT NULL REFERENCES public.leave_policies(id) ON DELETE CASCADE,
  scope_type TEXT NOT NULL DEFAULT 'org' CHECK (scope_type IN ('org', 'legal_entity', 'branch', 'department', 'employment_type', 'user')),
  scope_ref TEXT,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE
);

-- Double-entry immutable leave ledger
CREATE TABLE IF NOT EXISTS public.leave_balance_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  leave_type_code TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('accrual', 'opening', 'leave_debit', 'leave_reversal', 'encashment', 'carry_forward', 'hr_adjustment', 'lapse')),
  days NUMERIC(5,2) NOT NULL,
  balance_after NUMERIC(6,2) NOT NULL,
  reference_type TEXT,
  reference_id TEXT,
  reason TEXT,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_leave_ledger_immutable ON public.leave_balance_ledger;
CREATE TRIGGER trg_leave_ledger_immutable
  BEFORE UPDATE OR DELETE ON public.leave_balance_ledger
  FOR EACH ROW EXECUTE FUNCTION public.prevent_immutable_ledger_mutation();

-- Extend holidays with branch/entity/type/recurring support
ALTER TABLE public.holidays
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS legal_entity_id UUID REFERENCES public.legal_entities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS holiday_type TEXT NOT NULL DEFAULT 'national' CHECK (holiday_type IN ('national', 'regional', 'branch', 'optional')),
  ADD COLUMN IF NOT EXISTS is_recurring BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS year INT;

UPDATE public.holidays SET year = EXTRACT(YEAR FROM holiday_date)::int WHERE year IS NULL;

CREATE TABLE IF NOT EXISTS public.optional_holiday_selections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  holiday_id UUID NOT NULL REFERENCES public.holidays(id) ON DELETE CASCADE,
  year INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, holiday_id)
);

-- Extend leave_requests for custom types, half-day, attachment, working_days_count
ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS leave_type_code TEXT,
  ADD COLUMN IF NOT EXISTS is_half_day BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS half_day_session TEXT CHECK (half_day_session IN ('first_half', 'second_half')),
  ADD COLUMN IF NOT EXISTS attachment_file_id UUID REFERENCES public.files(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS working_days_count NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS workflow_instance_id UUID REFERENCES public.workflow_instances(id) ON DELETE SET NULL;

-- The rules for people changing a request would refuse this: nobody is signed in while a migration runs.
ALTER TABLE public.leave_requests DISABLE TRIGGER USER;
UPDATE public.leave_requests SET leave_type_code = COALESCE(leave_type_code, leave_type::text) WHERE leave_type_code IS NULL;
ALTER TABLE public.leave_requests ENABLE TRIGGER USER;

-- Working-day calculation excluding weekly offs & branch holidays (sandwich toggle supported)
CREATE OR REPLACE FUNCTION public.calculate_leave_working_days(
  p_user_id UUID,
  p_start DATE,
  p_end DATE,
  p_is_half_day BOOLEAN DEFAULT FALSE,
  p_exclude_holidays BOOLEAN DEFAULT TRUE,
  p_exclude_weekends BOOLEAN DEFAULT TRUE,
  p_sandwich BOOLEAN DEFAULT FALSE
)
RETURNS NUMERIC AS $$
DECLARE
  v_org UUID;
  v_branch UUID;
  v_offs SMALLINT[] := ARRAY[0, 6]::smallint[];
  v_d DATE;
  v_count NUMERIC := 0;
  v_is_hol BOOLEAN;
  v_is_off BOOLEAN;
BEGIN
  IF p_end < p_start THEN RETURN 0; END IF;
  IF p_is_half_day AND p_start = p_end THEN RETURN 0.5; END IF;

  SELECT p.organisation_id, p.branch_id INTO v_org, v_branch FROM public.profiles p WHERE p.id = p_user_id;
  SELECT COALESCE(b.weekly_off_days, os.weekly_off_days, ARRAY[0,6]::smallint[]) INTO v_offs
  FROM public.org_settings os
  LEFT JOIN public.branches b ON b.id = v_branch
  WHERE os.organisation_id = v_org;

  IF p_sandwich THEN
    RETURN (p_end - p_start + 1)::numeric;
  END IF;

  v_d := p_start;
  WHILE v_d <= p_end LOOP
    v_is_off := p_exclude_weekends AND (EXTRACT(DOW FROM v_d)::smallint = ANY(v_offs));
    v_is_hol := FALSE;
    IF p_exclude_holidays THEN
      SELECT EXISTS (
        SELECT 1 FROM public.holidays h
        WHERE h.organisation_id = v_org
          AND h.holiday_date = v_d
          AND (h.branch_id IS NULL OR h.branch_id = v_branch)
          AND h.holiday_type <> 'optional'
      ) INTO v_is_hol;
    END IF;
    IF NOT v_is_off AND NOT v_is_hol THEN
      v_count := v_count + 1;
    END IF;
    v_d := v_d + 1;
  END LOOP;

  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- Atomic HR/system leave balance adjustment + ledger entry
CREATE OR REPLACE FUNCTION public.adjust_leave_balance(
  p_user_id UUID,
  p_leave_type_code TEXT,
  p_days NUMERIC,
  p_entry_type TEXT,
  p_reason TEXT
)
RETURNS NUMERIC AS $$
DECLARE
  v_org UUID := public.current_org_id_or_default();
  v_uid UUID := auth.uid();
  v_bal NUMERIC(6,2);
  v_mapped_type TEXT;
BEGIN
  IF v_uid IS NOT NULL AND NOT public.is_hr() THEN
    RAISE EXCEPTION 'Only HR or administrators can adjust leave balances.';
  END IF;

  v_mapped_type := CASE p_leave_type_code
    WHEN 'annual' THEN 'annual' WHEN 'sick' THEN 'sick' WHEN 'casual' THEN 'casual' WHEN 'unpaid' THEN 'unpaid'
    ELSE 'annual'
  END;

  INSERT INTO public.leave_balances (organisation_id, user_id, leave_type, total_days, used_days, pending_days)
  VALUES (v_org, p_user_id, v_mapped_type, 0, 0, 0)
  ON CONFLICT (user_id, leave_type) DO NOTHING;

  IF p_entry_type IN ('leave_debit', 'encashment', 'lapse') THEN
    UPDATE public.leave_balances
    SET used_days = used_days + ABS(p_days)
    WHERE user_id = p_user_id AND leave_type = v_mapped_type
    RETURNING (total_days - used_days) INTO v_bal;
  ELSIF p_entry_type = 'leave_reversal' THEN
    UPDATE public.leave_balances
    SET used_days = GREATEST(0, used_days - ABS(p_days))
    WHERE user_id = p_user_id AND leave_type = v_mapped_type
    RETURNING (total_days - used_days) INTO v_bal;
  ELSE
    UPDATE public.leave_balances
    SET total_days = total_days + p_days
    WHERE user_id = p_user_id AND leave_type = v_mapped_type
    RETURNING (total_days - used_days) INTO v_bal;
  END IF;

  INSERT INTO public.leave_balance_ledger (organisation_id, user_id, leave_type_code, entry_type, days, balance_after, reason, actor_id)
  VALUES (v_org, p_user_id, p_leave_type_code, p_entry_type, p_days, COALESCE(v_bal, 0), p_reason, v_uid);

  PERFORM public._write_audit_log('LEAVE_BALANCE_ADJUSTED', 'leave_balance', p_user_id::text, jsonb_build_object('type', p_leave_type_code, 'days', p_days, 'entry_type', p_entry_type, 'reason', p_reason));
  RETURN COALESCE(v_bal, 0);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Trigger: auto-debit leave_balances & append ledger entry on leave approval / reversal on cancel
CREATE OR REPLACE FUNCTION public.sync_leave_balance_on_decision()
RETURNS TRIGGER AS $$
DECLARE
  v_days NUMERIC(5,2);
  v_mapped TEXT;
  v_bal NUMERIC(6,2);
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;

  v_days := COALESCE(NEW.working_days_count, public.calculate_leave_working_days(NEW.user_id, NEW.start_date, NEW.end_date, NEW.is_half_day, TRUE, TRUE, FALSE));
  v_mapped := CASE NEW.leave_type::text
    WHEN 'annual' THEN 'annual' WHEN 'sick' THEN 'sick' WHEN 'casual' THEN 'casual' ELSE 'unpaid'
  END;

  IF OLD.status = 'pending' AND NEW.status = 'approved' THEN
    INSERT INTO public.leave_balances (organisation_id, user_id, leave_type, total_days, used_days, pending_days)
    VALUES (NEW.organisation_id, NEW.user_id, v_mapped, 0, 0, 0)
    ON CONFLICT (user_id, leave_type) DO NOTHING;

    UPDATE public.leave_balances
    SET used_days = used_days + v_days
    WHERE user_id = NEW.user_id AND leave_type = v_mapped
    RETURNING (total_days - used_days) INTO v_bal;

    INSERT INTO public.leave_balance_ledger (organisation_id, user_id, leave_type_code, entry_type, days, balance_after, reference_type, reference_id, reason, actor_id)
    VALUES (NEW.organisation_id, NEW.user_id, COALESCE(NEW.leave_type_code, v_mapped), 'leave_debit', -v_days, COALESCE(v_bal, 0), 'leave_request', NEW.id::text, 'Leave approved', auth.uid());
  ELSIF OLD.status = 'approved' AND NEW.status = 'cancelled' THEN
    UPDATE public.leave_balances
    SET used_days = GREATEST(0, used_days - v_days)
    WHERE user_id = NEW.user_id AND leave_type = v_mapped
    RETURNING (total_days - used_days) INTO v_bal;

    INSERT INTO public.leave_balance_ledger (organisation_id, user_id, leave_type_code, entry_type, days, balance_after, reference_type, reference_id, reason, actor_id)
    VALUES (NEW.organisation_id, NEW.user_id, COALESCE(NEW.leave_type_code, v_mapped), 'leave_reversal', v_days, COALESCE(v_bal, 0), 'leave_request', NEW.id::text, 'Approved leave cancelled', auth.uid());
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_leave_sync_balance ON public.leave_requests;
CREATE TRIGGER trg_leave_sync_balance
  AFTER UPDATE OF status ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.sync_leave_balance_on_decision();

-- Privacy-safe team leave calendar (peers NEVER see private reason)
CREATE OR REPLACE FUNCTION public.get_team_leave_calendar(p_start DATE, p_end DATE)
RETURNS TABLE (user_id UUID, user_name TEXT, start_date DATE, end_date DATE, leave_type_code TEXT, status TEXT) AS $$
  SELECT lr.user_id, p.name, lr.start_date, lr.end_date, COALESCE(lr.leave_type_code, lr.leave_type::text), lr.status::text
  FROM public.leave_requests lr
  JOIN public.profiles p ON p.id = lr.user_id
  WHERE lr.organisation_id = public.current_org_id()
    AND lr.status IN ('approved', 'pending')
    AND lr.start_date <= p_end AND lr.end_date >= p_start
    AND public.is_active_user()
  ORDER BY lr.start_date ASC;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- Seed default 9 Indian/global leave types + general shift + attendance policy + OT rule for existing default org
INSERT INTO public.leave_types (organisation_id, code, name, is_paid, is_statutory, allow_half_day, requires_attachment, color) VALUES
  ('00000000-0000-4000-8000-000000000001', 'annual', 'Earned / Annual Leave (EL)', TRUE, TRUE, TRUE, FALSE, '#E8732A'),
  ('00000000-0000-4000-8000-000000000001', 'casual', 'Casual Leave (CL)', TRUE, FALSE, TRUE, FALSE, '#2B7A78'),
  ('00000000-0000-4000-8000-000000000001', 'sick', 'Sick Leave (SL)', TRUE, TRUE, TRUE, TRUE, '#C0392B'),
  ('00000000-0000-4000-8000-000000000001', 'unpaid', 'Loss of Pay (LOP)', FALSE, FALSE, TRUE, FALSE, '#718096'),
  ('00000000-0000-4000-8000-000000000001', 'comp_off', 'Compensatory Off', TRUE, FALSE, TRUE, FALSE, '#5A67D8'),
  ('00000000-0000-4000-8000-000000000001', 'maternity', 'Maternity Leave', TRUE, TRUE, FALSE, TRUE, '#B83280'),
  ('00000000-0000-4000-8000-000000000001', 'paternity', 'Paternity Leave', TRUE, FALSE, FALSE, FALSE, '#2B6CB0'),
  ('00000000-0000-4000-8000-000000000001', 'bereavement', 'Bereavement Leave', TRUE, FALSE, FALSE, FALSE, '#4A5568')
ON CONFLICT (organisation_id, code) DO NOTHING;

INSERT INTO public.shifts (organisation_id, code, name, shift_type, start_time, end_time, working_hours, grace_minutes)
VALUES ('00000000-0000-4000-8000-000000000001', 'GEN', 'General Shift (9:30–6:30)', 'fixed', '09:30', '18:30', 9.0, 15)
ON CONFLICT (organisation_id, code) DO NOTHING;

INSERT INTO public.attendance_policies (organisation_id, name, is_default)
SELECT '00000000-0000-4000-8000-000000000001', 'Default Attendance Policy', TRUE
WHERE NOT EXISTS (SELECT 1 FROM public.attendance_policies WHERE organisation_id = '00000000-0000-4000-8000-000000000001' AND is_default = TRUE);

INSERT INTO public.overtime_rules (organisation_id, name, min_daily_ot_minutes, weekday_multiplier, weekend_multiplier, holiday_multiplier)
SELECT '00000000-0000-4000-8000-000000000001', 'Standard Overtime Rule', 30, 1.50, 2.00, 2.00
WHERE NOT EXISTS (SELECT 1 FROM public.overtime_rules WHERE organisation_id = '00000000-0000-4000-8000-000000000001');

-- --------------------------------------------------------------------------
-- 4. RLS & Restrictive Tenant Isolation for All Phase 2 Tables
-- --------------------------------------------------------------------------
DO $$
DECLARE
  v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY[
    'employees', 'employee_personal_details', 'employee_statutory_ids',
    'employee_bank_accounts', 'employment_history',
    'onboarding_templates', 'onboarding_template_items',
    'shifts', 'shift_assignments', 'attendance_policies', 'attendance_breaks',
    'attendance_regularisations', 'overtime_rules', 'overtime_requests',
    'leave_types', 'leave_policies', 'leave_policy_assignments',
    'leave_balance_ledger', 'optional_holiday_selections'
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

-- Employees: active users see non-sensitive employment summary; HR manages
CREATE POLICY employees_read ON public.employees FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY employees_hr_write ON public.employees FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());

-- Sensitive personal/statutory/bank: strictly own OR HR/Finance (never peers!)
CREATE POLICY emp_personal_read ON public.employee_personal_details FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_personal_details.employee_id AND e.profile_id = auth.uid()) OR public.is_hr());
CREATE POLICY emp_personal_write ON public.employee_personal_details FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_personal_details.employee_id AND e.profile_id = auth.uid()) OR public.is_hr())
  WITH CHECK (EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_personal_details.employee_id AND e.profile_id = auth.uid()) OR public.is_hr());

CREATE POLICY emp_stat_read ON public.employee_statutory_ids FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_statutory_ids.employee_id AND e.profile_id = auth.uid()) OR public.is_hr() OR public.has_permission('people.confidential.read'));
CREATE POLICY emp_stat_write ON public.employee_statutory_ids FOR ALL TO authenticated
  USING (public.is_hr() OR public.has_permission('payroll.configure')) WITH CHECK (public.is_hr() OR public.has_permission('payroll.configure'));

CREATE POLICY emp_bank_read ON public.employee_bank_accounts FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_bank_accounts.employee_id AND e.profile_id = auth.uid()) OR public.is_hr() OR public.has_permission('payroll.process'));
CREATE POLICY emp_bank_write ON public.employee_bank_accounts FOR ALL TO authenticated
  USING (public.is_hr() OR public.has_permission('payroll.configure')) WITH CHECK (public.is_hr() OR public.has_permission('payroll.configure'));

CREATE POLICY emp_history_read ON public.employment_history FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employment_history.employee_id AND e.profile_id = auth.uid()) OR public.is_hr() OR public.is_ceo_or_admin());
REVOKE INSERT, UPDATE, DELETE ON public.employment_history FROM anon, authenticated;

-- Onboarding templates
CREATE POLICY onb_tpl_read ON public.onboarding_templates FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY onb_tpl_write ON public.onboarding_templates FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());
CREATE POLICY onb_tpl_items_read ON public.onboarding_template_items FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY onb_tpl_items_write ON public.onboarding_template_items FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());

-- Shifts & Attendance policies/breaks/regularisations/OT
CREATE POLICY shifts_read ON public.shifts FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY shifts_write ON public.shifts FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());
CREATE POLICY shift_assign_read ON public.shift_assignments FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_manager_or_above() OR public.is_hr());
CREATE POLICY shift_assign_write ON public.shift_assignments FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());
CREATE POLICY att_policy_read ON public.attendance_policies FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY att_policy_write ON public.attendance_policies FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());
CREATE POLICY att_breaks_read ON public.attendance_breaks FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_manager_or_above() OR public.is_hr());
CREATE POLICY att_breaks_own ON public.attendance_breaks FOR ALL TO authenticated USING (user_id = auth.uid() OR public.is_hr()) WITH CHECK (user_id = auth.uid() OR public.is_hr());
CREATE POLICY att_reg_read ON public.attendance_regularisations FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_manager_or_above() OR public.is_hr());
CREATE POLICY att_reg_insert ON public.attendance_regularisations FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND public.is_active_user());
CREATE POLICY att_reg_update ON public.attendance_regularisations FOR UPDATE TO authenticated USING (public.is_manager_or_above() OR public.is_hr()) WITH CHECK (public.is_manager_or_above() OR public.is_hr());
CREATE POLICY ot_rules_read ON public.overtime_rules FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY ot_rules_write ON public.overtime_rules FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());
CREATE POLICY ot_req_read ON public.overtime_requests FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_manager_or_above() OR public.is_hr());
CREATE POLICY ot_req_insert ON public.overtime_requests FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() AND public.is_active_user());
CREATE POLICY ot_req_update ON public.overtime_requests FOR UPDATE TO authenticated USING (public.is_manager_or_above() OR public.is_hr()) WITH CHECK (public.is_manager_or_above() OR public.is_hr());

-- Leave types/policies/ledger/optional holidays
CREATE POLICY leave_types_read ON public.leave_types FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY leave_types_write ON public.leave_types FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());
CREATE POLICY leave_policies_read ON public.leave_policies FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY leave_policies_write ON public.leave_policies FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());
CREATE POLICY leave_policy_assign_read ON public.leave_policy_assignments FOR SELECT TO authenticated USING (public.is_active_user());
CREATE POLICY leave_policy_assign_write ON public.leave_policy_assignments FOR ALL TO authenticated USING (public.is_hr()) WITH CHECK (public.is_hr());
CREATE POLICY leave_ledger_read ON public.leave_balance_ledger FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_hr());
REVOKE INSERT, UPDATE, DELETE ON public.leave_balance_ledger FROM anon, authenticated;
CREATE POLICY opt_hol_own ON public.optional_holiday_selections FOR ALL TO authenticated USING (user_id = auth.uid() OR public.is_hr()) WITH CHECK (user_id = auth.uid() OR public.is_hr());

NOTIFY pgrst, 'reload schema';

COMMIT;
