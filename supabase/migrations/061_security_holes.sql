-- ==============================================================================
-- 061_security_holes.sql
-- Closes holes that let someone get past the screens by calling the API directly:
--   * approve their own overtime, or fill in the manager part of their own review
--   * put anyone on a performance plan, mark a course complete, forge a certificate
--   * touch people in another company
--   * demote a super admin without being one
-- ==============================================================================

BEGIN;

-- 1. Helpers that only other database functions should call.
REVOKE ALL ON FUNCTION public._maybe_issue_lms_certificate(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._fanout_integration_event(UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._get_intel_rules(UUID) FROM PUBLIC, anon, authenticated;

-- 2. True only while an approval from the Approvals inbox is being applied to its request (see 064).
CREATE OR REPLACE FUNCTION public._is_workflow_decision(p_entity_type TEXT, p_id UUID)
RETURNS BOOLEAN AS $$
  SELECT COALESCE(current_setting('atlas.workflow_entity', true), '') = p_entity_type || ':' || p_id::text;
$$ LANGUAGE sql STABLE SET search_path = public;

-- 3. Overtime: always starts pending, and somebody else decides it.
CREATE OR REPLACE FUNCTION public.enforce_overtime_rules()
RETURNS TRIGGER AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id <> v_uid THEN RAISE EXCEPTION 'You can only request overtime for yourself.'; END IF;
    IF NEW.requested_minutes > 1440 THEN RAISE EXCEPTION 'Overtime for one day cannot be more than 24 hours.'; END IF;
    NEW.status := 'pending';
    NEW.approved_minutes := NULL;
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    RETURN NEW;
  END IF;

  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'This overtime request has already been % and cannot be changed.', OLD.status;
  END IF;
  IF NEW.user_id <> OLD.user_id OR NEW.work_date <> OLD.work_date OR NEW.requested_minutes <> OLD.requested_minutes
     OR NEW.multiplier <> OLD.multiplier THEN
    RAISE EXCEPTION 'The details of an overtime request cannot be changed.';
  END IF;
  IF NEW.status <> OLD.status THEN
    IF v_uid = OLD.user_id THEN RAISE EXCEPTION 'You cannot approve or reject your own overtime.'; END IF;
    IF NOT (public.is_manager_or_above() OR public.is_hr() OR public._is_workflow_decision('overtime_request', OLD.id)) THEN
      RAISE EXCEPTION 'Only managers or HR can decide overtime.';
    END IF;
    NEW.approved_minutes := CASE WHEN NEW.status = 'approved'
      THEN LEAST(COALESCE(NEW.approved_minutes, OLD.requested_minutes), OLD.requested_minutes) END;
    NEW.reviewed_by := v_uid;
    NEW.reviewed_at := NOW();
    PERFORM public._write_audit_log('OVERTIME_' || upper(NEW.status), 'overtime_request', OLD.id::text,
      jsonb_build_object('user_id', OLD.user_id, 'work_date', OLD.work_date, 'approved_minutes', NEW.approved_minutes));
  ELSE
    NEW.approved_minutes := OLD.approved_minutes;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_overtime_rules ON public.overtime_requests;
CREATE TRIGGER trg_overtime_rules
  BEFORE INSERT OR UPDATE ON public.overtime_requests
  FOR EACH ROW EXECUTE FUNCTION public.enforce_overtime_rules();

-- 4. Reviews: each side fills in only its own part.
CREATE OR REPLACE FUNCTION public.enforce_performance_review_rules()
RETURNS TRIGGER AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF;

  IF v_uid = OLD.employee_id AND (NEW.rating IS DISTINCT FROM OLD.rating OR NEW.manager_status IS DISTINCT FROM OLD.manager_status) THEN
    RAISE EXCEPTION 'You cannot fill in the manager part of your own review.';
  END IF;
  IF NOT public.is_hr() THEN
    IF NEW.employee_id IS DISTINCT FROM OLD.employee_id OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id
       OR NEW.cycle IS DISTINCT FROM OLD.cycle OR NEW.due_date IS DISTINCT FROM OLD.due_date THEN
      RAISE EXCEPTION 'Only HR can change who is reviewed, by whom, or when.';
    END IF;
    IF v_uid <> OLD.employee_id AND NEW.self_status IS DISTINCT FROM OLD.self_status THEN
      RAISE EXCEPTION 'Only the employee can submit their self-assessment.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_performance_review_rules ON public.performance_reviews;
CREATE TRIGGER trg_performance_review_rules
  BEFORE UPDATE ON public.performance_reviews
  FOR EACH ROW EXECUTE FUNCTION public.enforce_performance_review_rules();

-- 5. Performance plans: HR, or a manager for someone who reports to them.
DROP POLICY IF EXISTS perf_pips_write ON public.perf_pips;
CREATE POLICY perf_pips_write ON public.perf_pips FOR ALL TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND employee_id <> auth.uid() AND (
    public.is_hr() OR public.is_admin_or_super() OR (manager_id = auth.uid() AND public.is_manager_or_above())
  ))
  WITH CHECK (public.is_addon_enabled('performance_okrs') AND employee_id <> auth.uid() AND (
    public.is_hr() OR public.is_admin_or_super() OR (
      manager_id = auth.uid() AND public.is_manager_or_above()
      AND employee_id IN (SELECT s.user_id FROM public.get_reporting_subtree(auth.uid()) s)
    )
  ));

-- 6. Key results: only someone who may change the goal can add to it. Owners can still update their own.
DROP POLICY IF EXISTS perf_kr_write ON public.perf_key_results;
CREATE POLICY perf_kr_write ON public.perf_key_results FOR ALL TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND (
    public.is_hr() OR public.is_manager_or_above()
    OR EXISTS (SELECT 1 FROM public.performance_goals g WHERE g.id = goal_id AND g.owner_id = auth.uid())
  ))
  WITH CHECK (public.is_addon_enabled('performance_okrs') AND (
    public.is_hr() OR public.is_manager_or_above()
    OR EXISTS (SELECT 1 FROM public.performance_goals g WHERE g.id = goal_id AND g.owner_id = auth.uid())
  ));
DROP POLICY IF EXISTS perf_kr_owner_update ON public.perf_key_results;
CREATE POLICY perf_kr_owner_update ON public.perf_key_results FOR UPDATE TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND owner_id = auth.uid())
  WITH CHECK (public.is_addon_enabled('performance_okrs') AND owner_id = auth.uid());

CREATE OR REPLACE FUNCTION public.keep_key_result_on_goal()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.goal_id IS DISTINCT FROM OLD.goal_id AND auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'A key result cannot be moved to another goal.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
DROP TRIGGER IF EXISTS trg_keep_key_result_on_goal ON public.perf_key_results;
CREATE TRIGGER trg_keep_key_result_on_goal
  BEFORE UPDATE ON public.perf_key_results
  FOR EACH ROW EXECUTE FUNCTION public.keep_key_result_on_goal();

-- 7. Courses: people can enrol themselves, but not as already finished.
DROP POLICY IF EXISTS lms_enr_write ON public.lms_enrollments;
CREATE POLICY lms_enr_write ON public.lms_enrollments FOR INSERT TO authenticated
  WITH CHECK (public.is_addon_enabled('atlas_learn') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super())
    AND status = 'enrolled' AND progress_pct = 0 AND completed_at IS NULL);

-- Opening a finished course again, or adding a lesson to it later, does not un-finish it.
CREATE OR REPLACE FUNCTION public.complete_lms_lesson(p_lesson_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_lesson RECORD;
  v_enr UUID;
  v_total INT;
  v_done INT;
  v_pct NUMERIC;
  v_has_quiz BOOLEAN;
  v_was_done BOOLEAN;
BEGIN
  IF NOT public.is_addon_enabled('atlas_learn', v_org) THEN
    RAISE EXCEPTION 'LMS add-on is not enabled for this organisation.';
  END IF;
  SELECT * INTO v_lesson FROM public.lms_lessons WHERE id = p_lesson_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lesson not found.'; END IF;

  INSERT INTO public.lms_enrollments (organisation_id, course_id, user_id, assignment_type, status)
  VALUES (v_org, v_lesson.course_id, auth.uid(), 'optional', 'in_progress')
  ON CONFLICT (course_id, user_id) DO UPDATE SET status = CASE WHEN lms_enrollments.status = 'completed' THEN 'completed' ELSE 'in_progress' END
  RETURNING id INTO v_enr;

  INSERT INTO public.lms_lesson_progress (organisation_id, enrollment_id, lesson_id, user_id)
  VALUES (v_org, v_enr, p_lesson_id, auth.uid())
  ON CONFLICT (enrollment_id, lesson_id) DO NOTHING;

  SELECT count(*)::int INTO v_total FROM public.lms_lessons WHERE course_id = v_lesson.course_id;
  SELECT count(*)::int INTO v_done FROM public.lms_lesson_progress WHERE enrollment_id = v_enr;
  v_pct := CASE WHEN v_total = 0 THEN 100 ELSE ROUND((v_done::numeric / v_total::numeric) * 100, 1) END;
  SELECT EXISTS (SELECT 1 FROM public.lms_assessments WHERE course_id = v_lesson.course_id) INTO v_has_quiz;
  SELECT status = 'completed' INTO v_was_done FROM public.lms_enrollments WHERE id = v_enr;
  IF v_was_done THEN
    RETURN jsonb_build_object('enrollment_id', v_enr, 'progress_pct', 100, 'completed', TRUE);
  END IF;

  UPDATE public.lms_enrollments
  SET progress_pct = v_pct,
      status = CASE WHEN v_pct >= 100 AND NOT v_has_quiz THEN 'completed' ELSE 'in_progress' END,
      completed_at = CASE WHEN v_pct >= 100 AND NOT v_has_quiz THEN COALESCE(completed_at, NOW()) ELSE completed_at END
  WHERE id = v_enr;

  IF v_pct >= 100 AND NOT v_has_quiz THEN
    PERFORM public._maybe_issue_lms_certificate(v_org, v_lesson.course_id, auth.uid());
  END IF;

  RETURN jsonb_build_object('enrollment_id', v_enr, 'progress_pct', v_pct, 'completed', (v_pct >= 100 AND NOT v_has_quiz));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 8. Nobody can write records for a person in another company, even through a function that skips row rules.
CREATE OR REPLACE FUNCTION public.enforce_same_org_user()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = NEW.user_id AND p.organisation_id = NEW.organisation_id
  ) AND NOT EXISTS (
    SELECT 1 FROM public.org_memberships m WHERE m.user_id = NEW.user_id AND m.organisation_id = NEW.organisation_id AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'That person is not in your organisation.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DO $$
DECLARE v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['leave_balances', 'leave_balance_ledger', 'lms_enrollments'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_same_org_user ON public.%I', v_t);
    EXECUTE format('CREATE TRIGGER trg_same_org_user BEFORE INSERT OR UPDATE OF user_id, organisation_id ON public.%I FOR EACH ROW EXECUTE FUNCTION public.enforce_same_org_user()', v_t);
  END LOOP;
END $$;

-- 9. New candidates start at the beginning of the hiring process.
CREATE OR REPLACE FUNCTION public.enforce_candidate_first_stage()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.stage NOT IN ('applied', 'screening') THEN
    RAISE EXCEPTION 'New candidates start at Applied or Screening.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
DROP TRIGGER IF EXISTS trg_candidate_first_stage ON public.candidates;
CREATE TRIGGER trg_candidate_first_stage
  BEFORE INSERT ON public.candidates
  FOR EACH ROW EXECUTE FUNCTION public.enforce_candidate_first_stage();

-- 10. Super admins can only be changed by a super admin. HR can close the account of someone who has left.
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
    IF NOT is_admin AND NOT (
      is_hr_actor AND NEW.role = OLD.role AND OLD.role NOT IN ('super_admin', 'admin')
      AND NEW.account_status = 'deactivated' AND NEW.lifecycle_status = 'exited'
    ) THEN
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

    IF OLD.role = 'super_admin' AND NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = acting_uid AND role = 'super_admin' AND account_status = 'active'
        AND organisation_id = public.current_org_id()
    ) THEN
      RAISE EXCEPTION 'Only a super administrator can change another super administrator.';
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

NOTIFY pgrst, 'reload schema';

COMMIT;
