-- ==============================================================================
-- 032_phase0_critical_fixes.sql
-- Phase 0: Critical Security, RBAC, Schema & Integrity Remediation
-- Fixes: BUG-03, BUG-05, BUG-06, BUG-07, BUG-09, BUG-10, BUG-11, BUG-12,
--        BUG-13, BUG-17 (DB parts), BUG-18 (hardcoded bootstrap emails)
-- ==============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Canonical Role Helpers (Fixes BUG-05 & BUG-06)
--    SECURITY: Never derive HR or executive privileges from free-text
--    department names or job titles.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND account_status = 'active'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_admin_or_super()
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('admin', 'super_admin')
      AND account_status = 'active'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_ceo_or_admin()
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('ceo', 'admin', 'super_admin')
      AND account_status = 'active'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_manager_or_above()
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('manager', 'ceo', 'admin', 'super_admin')
      AND account_status = 'active'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_team_lead_or_above()
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('team_lead', 'manager', 'ceo', 'admin', 'super_admin')
      AND account_status = 'active'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- Strict role-based HR check — removes BUG-05 department-name escalation.
CREATE OR REPLACE FUNCTION public.is_hr()
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('super_admin', 'admin', 'hr')
      AND account_status = 'active'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- CEO read policies (BUG-06)
DROP POLICY IF EXISTS "Admins and Super Admins only can read audit logs" ON public.audit_logs;
CREATE POLICY "Admins and CEO can read audit logs"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (public.is_ceo_or_admin());

DROP POLICY IF EXISTS "Scoped select projects" ON public.projects;
CREATE POLICY "Scoped select projects"
  ON public.projects FOR SELECT TO authenticated
  USING (
    public.is_ceo_or_admin()
    OR (
      public.is_active_user() AND (
        owner_id = auth.uid()
        OR public.is_project_member(id)
        OR id IN (SELECT project_id FROM public.tasks WHERE assignee_id = auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS "Scoped select tasks" ON public.tasks;
CREATE POLICY "Scoped select tasks"
  ON public.tasks FOR SELECT TO authenticated
  USING (
    public.is_ceo_or_admin()
    OR (
      public.is_active_user() AND (
        assignee_id = auth.uid()
        OR public.is_project_member(project_id)
        OR public.is_project_owner(project_id)
      )
    )
  );

DROP POLICY IF EXISTS payroll_runs_ceo_read ON public.payroll_runs;
CREATE POLICY payroll_runs_ceo_read
  ON public.payroll_runs FOR SELECT TO authenticated
  USING (public.is_ceo_or_admin() OR public.is_hr());

-- --------------------------------------------------------------------------
-- 2. Immutable Audit Logs (Fixes BUG-13)
--    Revoke direct client INSERT/UPDATE/DELETE; append-only server writes.
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Any authenticated user/system can insert audit log" ON public.audit_logs;
DROP POLICY IF EXISTS "Authenticated users can append audit logs as themselves" ON public.audit_logs;
DROP POLICY IF EXISTS "System can append audit logs" ON public.audit_logs;
REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- Helper strictly for SECURITY DEFINER triggers/functions to record audit events.
CREATE OR REPLACE FUNCTION public._write_audit_log(
  p_action TEXT,
  p_entity_type TEXT,
  p_entity_id TEXT,
  p_details JSONB DEFAULT NULL
)
RETURNS VOID AS $$
BEGIN
  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, details, ip_address)
  VALUES (
    auth.uid(),
    left(p_action, 120),
    left(p_entity_type, 80),
    left(coalesce(p_entity_id, ''), 120),
    p_details,
    NULLIF(current_setting('request.headers', true)::jsonb->>'x-forwarded-for', '')
  );
EXCEPTION WHEN OTHERS THEN
  -- Do not fail if request.headers is absent/non-JSON
  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, details)
  VALUES (
    auth.uid(),
    left(p_action, 120),
    left(p_entity_type, 80),
    left(coalesce(p_entity_id, ''), 120),
    p_details
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public._write_audit_log(TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;

-- --------------------------------------------------------------------------
-- 3. Remove Hardcoded Bootstrap Emails (Fixes BUG-18)
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (
    id, email, name, role, account_status, timezone, location, status, status_text
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    'employee',
    'pending',
    COALESCE(NEW.raw_user_meta_data->>'timezone', 'Asia/Kolkata'),
    'Remote',
    'available',
    'Available'
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- --------------------------------------------------------------------------
-- 4. Guard ALL Privileged & HR Fields on profiles + Cycle Check (Fixes BUG-07 & BUG-16)
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_profile_privilege_rules()
RETURNS TRIGGER AS $$
DECLARE
  acting_uid    UUID := auth.uid();
  is_admin      BOOLEAN := FALSE;
  is_hr_actor   BOOLEAN := FALSE;
  v_cursor      UUID;
  v_depth       INT := 0;
BEGIN
  -- Trusted server-side / migration / service-role context
  IF acting_uid IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = acting_uid
      AND role IN ('admin', 'super_admin')
      AND account_status = 'active'
  ) INTO is_admin;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = acting_uid
      AND role IN ('hr', 'admin', 'super_admin')
      AND account_status = 'active'
  ) INTO is_hr_actor;

  IF TG_OP = 'INSERT' THEN
    IF NOT is_admin THEN
      NEW.role := 'employee';
      NEW.account_status := 'pending';
      NEW.department_id := NULL;
      NEW.team_id := NULL;
      NEW.manager_id := NULL;
      NEW.lifecycle_status := 'joined';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE guards
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Profile id is immutable.';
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
    ) THEN
      RAISE EXCEPTION 'Only a super administrator can grant the super_admin role.';
    END IF;

    PERFORM public._write_audit_log(
      'PROFILE_PRIVILEGE_CHANGED',
      'profile',
      OLD.id::text,
      jsonb_build_object(
        'from_role', OLD.role, 'to_role', NEW.role,
        'from_status', OLD.account_status, 'to_status', NEW.account_status
      )
    );
  END IF;

  -- HR-controlled fields (blocked for self-edit by normal employees)
  IF NEW.department_id IS DISTINCT FROM OLD.department_id
     OR NEW.team_id IS DISTINCT FROM OLD.team_id
     OR NEW.manager_id IS DISTINCT FROM OLD.manager_id
     OR NEW.lifecycle_status IS DISTINCT FROM OLD.lifecycle_status
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.joined_date IS DISTINCT FROM OLD.joined_date
     OR NEW.work_hours IS DISTINCT FROM OLD.work_hours THEN
    IF NOT is_hr_actor THEN
      RAISE EXCEPTION 'Insufficient privileges: organisational and employment fields may only be updated by HR or an administrator.';
    END IF;

    -- Prevent manager self-loop or reporting cycle
    IF NEW.manager_id IS NOT NULL THEN
      IF NEW.manager_id = NEW.id THEN
        RAISE EXCEPTION 'An employee cannot report to themselves.';
      END IF;
      v_cursor := NEW.manager_id;
      WHILE v_cursor IS NOT NULL AND v_depth < 30 LOOP
        SELECT manager_id INTO v_cursor FROM public.profiles WHERE id = v_cursor;
        IF v_cursor = NEW.id THEN
          RAISE EXCEPTION 'Reporting hierarchy cycle detected.';
        END IF;
        v_depth := v_depth + 1;
      END LOOP;
    END IF;

    PERFORM public._write_audit_log(
      'HR_PROFILE_UPDATED',
      'profile',
      OLD.id::text,
      jsonb_build_object(
        'from_department_id', OLD.department_id, 'to_department_id', NEW.department_id,
        'from_team_id', OLD.team_id, 'to_team_id', NEW.team_id,
        'from_manager_id', OLD.manager_id, 'to_manager_id', NEW.manager_id,
        'from_lifecycle', OLD.lifecycle_status, 'to_lifecycle', NEW.lifecycle_status,
        'from_title', OLD.title, 'to_title', NEW.title,
        'from_joined_date', OLD.joined_date, 'to_joined_date', NEW.joined_date
      )
    );
  END IF;

  IF NEW.email IS DISTINCT FROM OLD.email AND NOT is_admin THEN
    NEW.email := OLD.email;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP POLICY IF EXISTS "Users can update own basic profile" ON public.profiles;
CREATE POLICY "Users can update own basic profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id OR public.is_hr())
  WITH CHECK (auth.uid() = id OR public.is_hr());

-- --------------------------------------------------------------------------
-- 5. Holidays Schema + RLS Fix (Fixes BUG-03)
-- --------------------------------------------------------------------------
ALTER TABLE public.holidays ADD COLUMN IF NOT EXISTS region VARCHAR(80) NOT NULL DEFAULT 'Global';

DROP POLICY IF EXISTS "Admins manage holidays" ON public.holidays;
CREATE POLICY "HR and Admins manage holidays"
  ON public.holidays FOR ALL TO authenticated
  USING (public.is_hr())
  WITH CHECK (public.is_hr());

-- --------------------------------------------------------------------------
-- 6. Attendance Log Tamper Protection + Server Timestamps (Fixes BUG-09)
-- --------------------------------------------------------------------------
ALTER TABLE public.attendance_logs
  ADD COLUMN IF NOT EXISTS clock_in_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS clock_out_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.enforce_attendance_rules()
RETURNS TRIGGER AS $$
DECLARE
  acting_uid UUID := auth.uid();
  is_hr_actor BOOLEAN;
BEGIN
  IF acting_uid IS NULL THEN RETURN NEW; END IF;

  is_hr_actor := public.is_hr();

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

  -- UPDATE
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

    -- Allowed employee transitions:
    -- 1. Switch work_mode while clocked_in
    -- 2. Clock out from clocked_in (server timestamps clock_out & computes hours)
    -- 3. Resume today's completed shift
    IF OLD.status = 'clocked_in' AND NEW.status = 'completed' THEN
      NEW.clock_out_at := NOW();
      NEW.clock_out := to_char(NOW() AT TIME ZONE 'Asia/Kolkata', 'HH24:MI');
      NEW.hours_worked := LEAST(24.0, GREATEST(0.0, round((EXTRACT(EPOCH FROM (NOW() - COALESCE(OLD.clock_in_at, (OLD.work_date::timestamp + OLD.clock_in::time) AT TIME ZONE 'Asia/Kolkata'))) / 3600.0)::numeric, 1)));
    ELSIF OLD.status = 'completed' AND NEW.status = 'clocked_in' THEN
      IF OLD.work_date <> (NOW() AT TIME ZONE 'Asia/Kolkata')::date THEN
        RAISE EXCEPTION 'Past completed attendance records cannot be reopened.';
      END IF;
      NEW.clock_out := NULL;
      NEW.clock_out_at := NULL;
    ELSIF OLD.status = 'completed' AND NEW.status = 'completed' THEN
      IF NEW.hours_worked IS DISTINCT FROM OLD.hours_worked OR NEW.clock_out IS DISTINCT FROM OLD.clock_out THEN
        RAISE EXCEPTION 'Completed attendance hours cannot be edited directly.';
      END IF;
    END IF;
  ELSE
    -- HR correction audited
    PERFORM public._write_audit_log(
      'ATTENDANCE_CORRECTED',
      'attendance_log',
      OLD.id::text,
      jsonb_build_object(
        'user_id', OLD.user_id, 'work_date', OLD.work_date,
        'from_in', OLD.clock_in, 'to_in', NEW.clock_in,
        'from_out', OLD.clock_out, 'to_out', NEW.clock_out,
        'from_hours', OLD.hours_worked, 'to_hours', NEW.hours_worked
      )
    );
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_enforce_attendance_rules ON public.attendance_logs;
CREATE TRIGGER trg_enforce_attendance_rules
  BEFORE INSERT OR UPDATE ON public.attendance_logs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_attendance_rules();

-- --------------------------------------------------------------------------
-- 7. Expense Claims Workflow Integrity (Fixes BUG-10)
-- --------------------------------------------------------------------------
ALTER TABLE public.expense_claims
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS review_comment TEXT;

DROP POLICY IF EXISTS expenses_decide ON public.expense_claims;
CREATE POLICY expenses_decide
  ON public.expense_claims FOR UPDATE TO authenticated
  USING (public.is_manager_or_above() OR public.is_hr())
  WITH CHECK (public.is_manager_or_above() OR public.is_hr());

CREATE OR REPLACE FUNCTION public.enforce_expense_claim_rules()
RETURNS TRIGGER AS $$
DECLARE
  acting_uid UUID := auth.uid();
  can_decide BOOLEAN;
BEGIN
  IF acting_uid IS NULL THEN RETURN NEW; END IF;

  can_decide := public.is_manager_or_above() OR public.is_hr();

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id <> acting_uid THEN
      RAISE EXCEPTION 'You can only submit expense claims for yourself.';
    END IF;
    NEW.status := 'pending';
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Expense claim owner cannot be changed.';
  END IF;
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'Decided expense claims (%) cannot be modified or re-decided.', OLD.status;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status NOT IN ('approved', 'rejected') THEN
      RAISE EXCEPTION 'Invalid expense claim status transition.';
    END IF;
    IF NOT can_decide THEN
      RAISE EXCEPTION 'Only managers, HR, or administrators can decide expense claims.';
    END IF;
    IF acting_uid = OLD.user_id THEN
      RAISE EXCEPTION 'You cannot approve or reject your own expense claim.';
    END IF;
    NEW.reviewed_by := acting_uid;
    NEW.reviewed_at := NOW();

    PERFORM public._write_audit_log(
      CASE WHEN NEW.status = 'approved' THEN 'EXPENSE_APPROVED' ELSE 'EXPENSE_REJECTED' END,
      'expense_claim',
      OLD.id::text,
      jsonb_build_object('claimant_id', OLD.user_id, 'amount', OLD.amount, 'comment', NEW.review_comment)
    );
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_enforce_expense_claim_rules ON public.expense_claims;
CREATE TRIGGER trg_enforce_expense_claim_rules
  BEFORE INSERT OR UPDATE ON public.expense_claims
  FOR EACH ROW EXECUTE FUNCTION public.enforce_expense_claim_rules();

-- --------------------------------------------------------------------------
-- 8. HR Documents Acknowledgement Guard (Fixes BUG-11)
-- --------------------------------------------------------------------------
ALTER TABLE public.hr_documents
  ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.enforce_hr_document_rules()
RETURNS TRIGGER AS $$
DECLARE
  acting_uid UUID := auth.uid();
BEGIN
  IF acting_uid IS NULL THEN RETURN NEW; END IF;
  IF public.is_hr() THEN
    RETURN NEW;
  END IF;
  IF OLD.user_id <> acting_uid THEN
    RAISE EXCEPTION 'Not authorized to update this HR document.';
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.title IS DISTINCT FROM OLD.title
     OR NEW.category IS DISTINCT FROM OLD.category
     OR NEW.mandatory IS DISTINCT FROM OLD.mandatory
     OR NEW.updated_at IS DISTINCT FROM OLD.updated_at THEN
    RAISE EXCEPTION 'Employees may only acknowledge their own HR documents.';
  END IF;
  IF NEW.status <> 'acknowledged' THEN
    RAISE EXCEPTION 'Invalid HR document status change.';
  END IF;
  NEW.acknowledged_at := NOW();
  PERFORM public._write_audit_log('HR_DOCUMENT_ACKNOWLEDGED', 'hr_document', OLD.id::text, jsonb_build_object('title', OLD.title));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_enforce_hr_document_rules ON public.hr_documents;
CREATE TRIGGER trg_enforce_hr_document_rules
  BEFORE UPDATE ON public.hr_documents
  FOR EACH ROW EXECUTE FUNCTION public.enforce_hr_document_rules();

-- --------------------------------------------------------------------------
-- 9. Payroll FK, Lock & Audit (Fixes BUG-17 payroll items)
-- --------------------------------------------------------------------------
ALTER TABLE public.payslips
  ADD COLUMN IF NOT EXISTS payroll_run_id UUID REFERENCES public.payroll_runs(id) ON DELETE SET NULL;

UPDATE public.payslips ps
SET payroll_run_id = pr.id
FROM public.payroll_runs pr
WHERE ps.payroll_run_id IS NULL AND ps.period = pr.period;

ALTER TABLE public.payroll_runs
  ADD COLUMN IF NOT EXISTS approved_by_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.enforce_payroll_run_rules()
RETURNS TRIGGER AS $$
DECLARE
  acting_uid UUID := auth.uid();
BEGIN
  IF acting_uid IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'disbursed' THEN
      RAISE EXCEPTION 'Disbursed payroll runs are locked and cannot be modified.';
    END IF;
    IF NEW.status = 'disbursed' AND OLD.status <> 'disbursed' THEN
      NEW.approved_by_id := acting_uid;
      NEW.approved_at := NOW();
      NEW.locked_at := NOW();
      PERFORM public._write_audit_log(
        'PAYROLL_RUN_DISBURSED',
        'payroll_run',
        OLD.id::text,
        jsonb_build_object('period', OLD.period, 'employees_count', OLD.employees_count, 'net_total', OLD.net_total)
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_enforce_payroll_run_rules ON public.payroll_runs;
CREATE TRIGGER trg_enforce_payroll_run_rules
  BEFORE UPDATE ON public.payroll_runs
  FOR EACH ROW EXECUTE FUNCTION public.enforce_payroll_run_rules();

-- --------------------------------------------------------------------------
-- 10. Performance Reviews & Onboarding Read Fix (Fixes BUG-17)
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS reviews_hr_write ON public.performance_reviews;
CREATE POLICY reviews_hr_write
  ON public.performance_reviews FOR ALL TO authenticated
  USING (public.is_hr())
  WITH CHECK (public.is_hr());

DROP POLICY IF EXISTS reviews_reviewer_update ON public.performance_reviews;
CREATE POLICY reviews_reviewer_update
  ON public.performance_reviews FOR UPDATE TO authenticated
  USING (reviewer_id = auth.uid() OR employee_id = auth.uid())
  WITH CHECK (reviewer_id = auth.uid() OR employee_id = auth.uid());

DROP POLICY IF EXISTS "Employees view own onboarding" ON public.hr_onboarding;
CREATE POLICY "Employees view own onboarding"
  ON public.hr_onboarding FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_hr());

DROP POLICY IF EXISTS "Employees view own onboarding items" ON public.hr_onboarding_items;
CREATE POLICY "Employees view own onboarding items"
  ON public.hr_onboarding_items FOR SELECT TO authenticated
  USING (
    public.is_hr() OR EXISTS (
      SELECT 1 FROM public.hr_onboarding o WHERE o.id = onboarding_id AND o.user_id = auth.uid()
    )
  );

-- --------------------------------------------------------------------------
-- 11. Close send_notification() Open Generic Bypass (Fixes BUG-12)
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.send_notification(
  p_user_id       uuid,
  p_title         text,
  p_subtitle      text DEFAULT NULL,
  p_link_url      text DEFAULT NULL,
  p_type          text DEFAULT 'general',
  p_context_type  text DEFAULT NULL,
  p_context_id    text DEFAULT NULL,
  p_dedupe_key    text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller      uuid := auth.uid();
  v_target      public.profiles%ROWTYPE;
  v_new_id      uuid := NULL;
BEGIN
  IF v_caller IS NULL AND coalesce(p_context_type, '') <> 'system' THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_caller IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_caller AND account_status = 'active'
  ) THEN
    RAISE EXCEPTION 'Sender account is not active';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Target user id is required';
  END IF;
  IF btrim(coalesce(p_title,'')) = '' THEN
    RAISE EXCEPTION 'Notification title is required';
  END IF;
  IF length(p_title) > 255 THEN
    RAISE EXCEPTION 'Notification title exceeds 255 characters';
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user not found';
  END IF;
  IF v_target.account_status <> 'active' THEN
    RAISE EXCEPTION 'Target user account is not active (%)', v_target.account_status;
  END IF;

  -- Server-side preference enforcement
  IF p_type = 'mention' AND coalesce((v_target.notification_preferences->>'mention_alerts')::boolean, TRUE) = FALSE THEN
    RETURN NULL;
  END IF;
  IF p_type IN ('task_assignment', 'task_assigned') AND coalesce((v_target.notification_preferences->>'task_assigned')::boolean, TRUE) = FALSE THEN
    RETURN NULL;
  END IF;

  -- Strict context authorization (no open NULL bypass)
  IF p_context_type = 'system' THEN
    IF v_caller IS NOT NULL THEN
      RAISE EXCEPTION 'Only server processes may send system notifications';
    END IF;

  ELSIF p_context_type = 'meeting' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.meetings m
      WHERE m.id::text = p_context_id
        AND (m.lead_id = v_caller OR public.is_manager_or_above())
    ) THEN
      RAISE EXCEPTION 'Not authorized to send notifications for this meeting';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.meeting_participants mp
      WHERE mp.meeting_id::text = p_context_id AND mp.user_id = p_user_id
    ) THEN
      RAISE EXCEPTION 'Recipient is not a participant of this meeting';
    END IF;

  ELSIF p_context_type = 'task' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id::text = p_context_id
        AND (
          public.is_admin_or_super()
          OR t.assignee_id = v_caller
          OR public.is_project_member(t.project_id)
          OR public.is_project_owner(t.project_id)
        )
    ) THEN
      RAISE EXCEPTION 'Not authorized to notify about this task';
    END IF;

  ELSIF p_context_type = 'project' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.projects pr
      WHERE pr.id::text = p_context_id
        AND (pr.owner_id = v_caller OR public.is_team_lead_or_above() OR public.is_project_member(pr.id))
    ) THEN
      RAISE EXCEPTION 'Not authorized to send notifications for this project';
    END IF;

  ELSIF p_context_type = 'leave' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.leave_requests lr
      WHERE lr.id::text = p_context_id
        AND lr.user_id = p_user_id
        AND lr.reviewed_by = v_caller
        AND lr.status IN ('approved', 'rejected')
    ) THEN
      RAISE EXCEPTION 'Not authorized to send this leave decision notification';
    END IF;

  ELSIF p_context_type = 'leave_requested' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.leave_requests lr
      WHERE lr.id::text = p_context_id
        AND lr.user_id = v_caller
        AND lr.status = 'pending'
    ) THEN
      RAISE EXCEPTION 'Not authorized to send leave submission notification';
    END IF;
    IF p_user_id = v_caller OR v_target.role NOT IN ('manager', 'hr', 'admin', 'super_admin', 'ceo') THEN
      RAISE EXCEPTION 'Target is not an authorized leave reviewer';
    END IF;

  ELSIF p_context_type = 'expense' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.expense_claims ec
      WHERE ec.id::text = p_context_id
        AND (
          (ec.user_id = v_caller AND v_target.role IN ('manager', 'hr', 'admin', 'super_admin'))
          OR (ec.reviewed_by = v_caller AND ec.user_id = p_user_id)
        )
    ) THEN
      RAISE EXCEPTION 'Not authorized to send notification for this expense claim';
    END IF;

  ELSIF p_context_type = 'hr' THEN
    IF NOT public.is_hr() THEN
      RAISE EXCEPTION 'Only HR or administrators may send HR notifications';
    END IF;

  ELSIF p_context_type = 'announcement' THEN
    IF NOT public.is_team_lead_or_above() THEN
      RAISE EXCEPTION 'Not authorized to broadcast announcements';
    END IF;

  ELSE
    RAISE EXCEPTION 'Explicit authorized notification context required (got: %)', coalesce(p_context_type, 'NULL');
  END IF;

  IF nullif(btrim(p_dedupe_key), '') IS NOT NULL THEN
    INSERT INTO public.notifications
      (user_id, title, subtitle, link_url, type, is_read, dedupe_key)
    VALUES
      (p_user_id, left(p_title, 255), left(coalesce(p_subtitle,''), 500), coalesce(left(p_link_url,500), ''),
       left(coalesce(nullif(btrim(p_type),''),'general'), 60), FALSE, btrim(p_dedupe_key))
    ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
    RETURNING id INTO v_new_id;

    IF v_new_id IS NULL THEN
      SELECT n.id INTO v_new_id
      FROM public.notifications n
      WHERE n.user_id = p_user_id AND n.dedupe_key = btrim(p_dedupe_key)
      LIMIT 1;
    END IF;
  ELSE
    INSERT INTO public.notifications
      (user_id, title, subtitle, link_url, type, is_read, dedupe_key)
    VALUES
      (p_user_id, left(p_title, 255), left(coalesce(p_subtitle,''), 500), coalesce(left(p_link_url,500), ''),
       left(coalesce(nullif(btrim(p_type),''),'general'), 60), FALSE, NULL)
    RETURNING id INTO v_new_id;
  END IF;

  RETURN v_new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.send_notification(uuid,text,text,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_notification(uuid,text,text,text,text,text,text,text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
