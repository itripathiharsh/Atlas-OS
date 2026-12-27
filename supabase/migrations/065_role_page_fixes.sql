-- ==============================================================================
-- 065_role_page_fixes.sql
-- Problems found by opening every page as every role on the real database.
-- Hiding a page only hides it; these rules decide what each person can actually read.
-- ==============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Who counts as staff, and who reports to me
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role <> 'guest' AND p.account_status = 'active' AND p.organisation_id = public.current_org_id()
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- Me and everyone below me in the reporting line. Used as "user_id IN (SELECT my_people())",
-- which Postgres works out once per query rather than once per row.
CREATE OR REPLACE FUNCTION public.my_people()
RETURNS SETOF UUID AS $$
  SELECT s.user_id FROM public.get_reporting_subtree(auth.uid()) s;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- Company-wide view of people's records: HR, admins and the CEO.
CREATE OR REPLACE FUNCTION public.sees_everyone()
RETURNS BOOLEAN AS $$
  SELECT public.is_hr() OR public.is_ceo_or_admin();
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- The people an outside guest works with: same project or same meeting.
CREATE OR REPLACE FUNCTION public.my_collaborators()
RETURNS SETOF UUID AS $$
  WITH mine AS (
    SELECT project_id FROM public.project_members WHERE user_id = auth.uid()
    UNION SELECT id FROM public.projects WHERE owner_id = auth.uid()
  ), meets AS (
    SELECT meeting_id FROM public.meeting_participants WHERE user_id = auth.uid()
    UNION SELECT id FROM public.meetings WHERE lead_id = auth.uid()
  )
  SELECT user_id FROM public.project_members WHERE project_id IN (SELECT project_id FROM mine)
  UNION SELECT owner_id FROM public.projects WHERE id IN (SELECT project_id FROM mine) AND owner_id IS NOT NULL
  UNION SELECT user_id FROM public.meeting_participants WHERE meeting_id IN (SELECT meeting_id FROM meets)
  UNION SELECT lead_id FROM public.meetings WHERE id IN (SELECT meeting_id FROM meets) AND lead_id IS NOT NULL;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

DO $$
DECLARE v_f TEXT;
BEGIN
  FOREACH v_f IN ARRAY ARRAY['is_staff()', 'my_people()', 'sees_everyone()', 'my_collaborators()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', v_f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', v_f);
  END LOOP;
END $$;

-- --------------------------------------------------------------------------
-- 2. Guests are outside partners. They could read the staff directory, chat, policies,
--    goals and files through the API even though the pages were hidden.
-- --------------------------------------------------------------------------
DO $$
DECLARE v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY[
    'announcements', 'attendance_logs', 'attendance_policies', 'attendance_regularisations', 'overtime_requests', 'overtime_rules', 'shifts',
    'channels', 'messages', 'company_documents', 'document_categories', 'expense_claims', 'expense_categories', 'employees',
    'hr_documents', 'hr_requests', 'hr_request_categories', 'it_assets', 'job_openings', 'job_grades', 'positions',
    'knowledge_documents', 'knowledge_categories', 'kudos', 'leave_requests', 'leave_types', 'leave_policies',
    'performance_goals', 'performance_reviews', 'lms_courses', 'lms_lessons', 'perf_competencies', 'perf_cycles', 'perf_key_results',
    'partners', 'partner_contacts', 'perf_continuous_feedback', 'perf_review_templates', 'onboarding_templates', 'onboarding_template_items'
  ] LOOP
    IF to_regclass('public.' || v_t) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS staff_only ON public.%I', v_t);
      EXECUTE format('CREATE POLICY staff_only ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()))', v_t);
    END IF;
  END LOOP;
END $$;

DROP POLICY IF EXISTS guests_see_collaborators ON public.profiles;
CREATE POLICY guests_see_collaborators ON public.profiles AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.is_staff()) OR id = auth.uid() OR id IN (SELECT public.my_collaborators()));

DROP POLICY IF EXISTS guests_see_invited ON public.meetings;
CREATE POLICY guests_see_invited ON public.meetings AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.is_staff()) OR lead_id = auth.uid() OR public.is_meeting_participant(id));

DROP POLICY IF EXISTS guests_see_project_events ON public.calendar_events;
CREATE POLICY guests_see_project_events ON public.calendar_events AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.is_staff()) OR owner_id = auth.uid() OR (project_id IS NOT NULL AND public.is_project_member(project_id)));

DROP POLICY IF EXISTS guests_see_project_files ON public.files;
CREATE POLICY guests_see_project_files ON public.files AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.is_staff()) OR owner_id = auth.uid() OR (project_id IS NOT NULL AND public.is_project_member(project_id)));

-- --------------------------------------------------------------------------
-- 3. People's records: yourself, your reporting line, HR and the CEO.
--    Before, any manager saw the whole company's leave, claims and corrections, and
--    everyone saw everyone's clock-in times, laptops and employment details.
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS attendance_read ON public.attendance_logs;
CREATE POLICY attendance_read ON public.attendance_logs FOR SELECT TO authenticated
  USING (user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()));

DROP POLICY IF EXISTS att_breaks_read ON public.attendance_breaks;
CREATE POLICY att_breaks_read ON public.attendance_breaks FOR SELECT TO authenticated
  USING (user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()));

DROP POLICY IF EXISTS att_reg_read ON public.attendance_regularisations;
CREATE POLICY att_reg_read ON public.attendance_regularisations FOR SELECT TO authenticated
  USING (user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()));
DROP POLICY IF EXISTS att_reg_update ON public.attendance_regularisations;
CREATE POLICY att_reg_update ON public.attendance_regularisations FOR UPDATE TO authenticated
  USING (((SELECT public.is_manager_or_above()) AND user_id IN (SELECT public.my_people())) OR (SELECT public.is_hr()))
  WITH CHECK (((SELECT public.is_manager_or_above()) AND user_id IN (SELECT public.my_people())) OR (SELECT public.is_hr()));

DROP POLICY IF EXISTS ot_req_read ON public.overtime_requests;
CREATE POLICY ot_req_read ON public.overtime_requests FOR SELECT TO authenticated
  USING (user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()));
DROP POLICY IF EXISTS ot_req_update ON public.overtime_requests;
CREATE POLICY ot_req_update ON public.overtime_requests FOR UPDATE TO authenticated
  USING (((SELECT public.is_manager_or_above()) AND user_id IN (SELECT public.my_people())) OR (SELECT public.is_hr()))
  WITH CHECK (((SELECT public.is_manager_or_above()) AND user_id IN (SELECT public.my_people())) OR (SELECT public.is_hr()));

DROP POLICY IF EXISTS "Users view own leave, managers view all" ON public.leave_requests;
DROP POLICY IF EXISTS leave_read ON public.leave_requests;
CREATE POLICY leave_read ON public.leave_requests FOR SELECT TO authenticated
  USING (user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()));
DROP POLICY IF EXISTS "Owner or manager updates leave" ON public.leave_requests;
DROP POLICY IF EXISTS leave_update ON public.leave_requests;
CREATE POLICY leave_update ON public.leave_requests FOR UPDATE TO authenticated
  USING ((SELECT public.is_active_user()) AND (user_id = auth.uid()
    OR ((SELECT public.is_manager_or_above()) AND user_id IN (SELECT public.my_people())) OR (SELECT public.is_hr())));

-- Finance has to be able to open the claims it approves and pays.
DROP POLICY IF EXISTS expenses_read ON public.expense_claims;
CREATE POLICY expenses_read ON public.expense_claims FOR SELECT TO authenticated
  USING (user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()) OR (SELECT public.has_permission('expenses.reimburse')));
DROP POLICY IF EXISTS expenses_decide ON public.expense_claims;
CREATE POLICY expenses_decide ON public.expense_claims FOR UPDATE TO authenticated
  USING (((SELECT public.is_manager_or_above()) AND user_id IN (SELECT public.my_people())) OR (SELECT public.is_hr()))
  WITH CHECK (((SELECT public.is_manager_or_above()) AND user_id IN (SELECT public.my_people())) OR (SELECT public.is_hr()));

DROP POLICY IF EXISTS employees_read ON public.employees;
CREATE POLICY employees_read ON public.employees FOR SELECT TO authenticated
  USING (profile_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()));

DROP POLICY IF EXISTS assets_read ON public.it_assets;
CREATE POLICY assets_read ON public.it_assets FOR SELECT TO authenticated
  USING (assigned_to = auth.uid() OR (SELECT public.is_hr()));

-- --------------------------------------------------------------------------
-- 4. Goals: company, department and team goals are for everyone. A person's own goals
--    and how they are doing are for them, their managers, HR and the CEO.
-- --------------------------------------------------------------------------
-- Shared goals made on the Performance page were all saved as personal ones.
UPDATE public.performance_goals g
SET goal_level = CASE WHEN g.scope ILIKE 'company' THEN 'organisation' ELSE 'department' END
FROM public.profiles p
WHERE p.id = g.owner_id AND g.goal_level = 'individual' AND g.scope IS NOT NULL AND lower(g.scope) NOT IN ('individual', 'personal', '')
  AND p.role IN ('super_admin', 'admin', 'ceo', 'hr', 'manager', 'team_lead');

CREATE OR REPLACE FUNCTION public.can_set_goal(p_owner UUID, p_level TEXT)
RETURNS BOOLEAN AS $$
  SELECT CASE COALESCE(p_level, 'individual')
    WHEN 'individual' THEN p_owner IN (SELECT public.my_people()) OR public.sees_everyone()
    WHEN 'team' THEN public.is_team_lead_or_above() OR public.is_hr()
    ELSE public.is_manager_or_above() OR public.is_hr()
  END;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.can_set_goal(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_set_goal(UUID, TEXT) TO authenticated, service_role;

DROP POLICY IF EXISTS goals_read ON public.performance_goals;
CREATE POLICY goals_read ON public.performance_goals FOR SELECT TO authenticated
  USING (COALESCE(goal_level, 'individual') <> 'individual' OR owner_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()));
DROP POLICY IF EXISTS goals_insert ON public.performance_goals;
CREATE POLICY goals_insert ON public.performance_goals FOR INSERT TO authenticated WITH CHECK (public.can_set_goal(owner_id, goal_level));
DROP POLICY IF EXISTS goals_update ON public.performance_goals;
CREATE POLICY goals_update ON public.performance_goals FOR UPDATE TO authenticated
  USING (owner_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()))
  WITH CHECK (public.can_set_goal(owner_id, goal_level) OR owner_id = auth.uid());

-- Owners may move their shared goal along, but not turn a personal goal into a company one.
CREATE OR REPLACE FUNCTION public.keep_goal_level()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NEW.goal_level IS DISTINCT FROM OLD.goal_level AND NOT public.can_set_goal(NEW.owner_id, NEW.goal_level) THEN
    RAISE EXCEPTION 'Only managers and HR can make a goal shared.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
DROP TRIGGER IF EXISTS trg_keep_goal_level ON public.performance_goals;
CREATE TRIGGER trg_keep_goal_level BEFORE UPDATE ON public.performance_goals FOR EACH ROW EXECUTE FUNCTION public.keep_goal_level();

-- A key result follows its goal: whoever can see the goal can see it.
DROP POLICY IF EXISTS perf_kr_read ON public.perf_key_results;
CREATE POLICY perf_kr_read ON public.perf_key_results FOR SELECT TO authenticated
  USING ((SELECT public.is_addon_enabled('performance_okrs')) AND EXISTS (SELECT 1 FROM public.performance_goals g WHERE g.id = goal_id));
DROP POLICY IF EXISTS perf_kr_write ON public.perf_key_results;
CREATE POLICY perf_kr_write ON public.perf_key_results FOR ALL TO authenticated
  USING ((SELECT public.is_addon_enabled('performance_okrs')) AND ((SELECT public.is_hr()) OR EXISTS (SELECT 1 FROM public.performance_goals g WHERE g.id = goal_id AND g.owner_id IN (SELECT public.my_people()))))
  WITH CHECK ((SELECT public.is_addon_enabled('performance_okrs')) AND ((SELECT public.is_hr()) OR EXISTS (SELECT 1 FROM public.performance_goals g WHERE g.id = goal_id AND g.owner_id IN (SELECT public.my_people()))));

DROP POLICY IF EXISTS perf_comp_ass_read ON public.perf_competency_assessments;
CREATE POLICY perf_comp_ass_read ON public.perf_competency_assessments FOR SELECT TO authenticated
  USING ((SELECT public.is_addon_enabled('performance_okrs')) AND (user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone())));
DROP POLICY IF EXISTS perf_comp_ass_write ON public.perf_competency_assessments;
CREATE POLICY perf_comp_ass_write ON public.perf_competency_assessments FOR ALL TO authenticated
  USING ((SELECT public.is_addon_enabled('performance_okrs')) AND ((SELECT public.is_hr()) OR (user_id <> auth.uid() AND user_id IN (SELECT public.my_people()))))
  WITH CHECK ((SELECT public.is_addon_enabled('performance_okrs')) AND ((SELECT public.is_hr()) OR (user_id <> auth.uid() AND user_id IN (SELECT public.my_people()))));

DROP POLICY IF EXISTS lms_enr_read ON public.lms_enrollments;
CREATE POLICY lms_enr_read ON public.lms_enrollments FOR SELECT TO authenticated
  USING ((SELECT public.is_addon_enabled('atlas_learn')) AND (user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone())));

-- --------------------------------------------------------------------------
-- 5. Attendance
-- --------------------------------------------------------------------------
-- Who is in today, for everyone: where they are working, not when they arrived.
CREATE OR REPLACE FUNCTION public.who_is_in(p_day DATE)
RETURNS TABLE (user_id UUID, work_mode TEXT, on_shift BOOLEAN) AS $$
  SELECT l.user_id, l.work_mode::text, l.status = 'clocked_in'
  FROM public.attendance_logs l
  WHERE l.organisation_id = public.current_org_id() AND l.work_date = p_day AND public.is_staff();
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.who_is_in(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.who_is_in(DATE) TO authenticated;

-- The shift someone works on a day: the one assigned to them, otherwise the general shift.
CREATE OR REPLACE FUNCTION public.shift_on(p_user UUID, p_org UUID, p_day DATE)
RETURNS public.shifts AS $$
  SELECT s FROM public.shifts s
  LEFT JOIN public.shift_assignments a ON a.shift_id = s.id AND a.user_id = p_user
    AND p_day >= a.effective_from AND (a.effective_to IS NULL OR p_day <= a.effective_to)
  WHERE s.organisation_id = p_org AND (a.id IS NOT NULL OR (s.active AND s.code = 'GEN'))
  ORDER BY a.effective_from DESC NULLS LAST LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.shift_on(UUID, UUID, DATE) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.my_shift()
RETURNS SETOF public.shifts AS $$
  SELECT s.* FROM public.shift_on(auth.uid(), public.current_org_id(), (NOW() AT TIME ZONE 'Asia/Kolkata')::date) s WHERE s.id IS NOT NULL AND public.is_staff();
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.my_shift() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_shift() TO authenticated;

-- Lateness was never worked out, so nobody was ever marked late. Runs after enforce_attendance_rules (name order).
-- It also stops people editing the hours or status of their own day through the API.
CREATE OR REPLACE FUNCTION public.mark_attendance_day()
RETURNS TRIGGER AS $$
DECLARE
  v_shift public.shifts;
  v_in INT;
  v_half NUMERIC;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.clock_in IS NOT DISTINCT FROM OLD.clock_in AND NEW.clock_out IS NOT DISTINCT FROM OLD.clock_out THEN
    IF auth.uid() = OLD.user_id AND NOT public.is_hr() THEN
      NEW.hours_worked := OLD.hours_worked;
      NEW.attendance_status := OLD.attendance_status;
      NEW.late_minutes := OLD.late_minutes;
      NEW.overtime_minutes := OLD.overtime_minutes;
      NEW.early_exit_minutes := OLD.early_exit_minutes;
    END IF;
    RETURN NEW;
  END IF;
  IF COALESCE(NEW.attendance_status, 'present') NOT IN ('present', 'late', 'half_day', 'missing_punch') OR NEW.clock_in IS NULL THEN RETURN NEW; END IF;

  -- Days that were imported or typed in by HR have no exact clock-in moment, and clocking out saved them as 0 hours.
  IF NEW.clock_out IS NOT NULL AND NEW.clock_in_at IS NULL AND COALESCE(NEW.hours_worked, 0) = 0 THEN
    NEW.hours_worked := ROUND((MOD((EXTRACT(EPOCH FROM (NEW.clock_out::time - NEW.clock_in::time)) / 60)::int + 1440, 1440) / 60.0)::numeric, 1);
  END IF;

  v_shift := public.shift_on(NEW.user_id, NEW.organisation_id, NEW.work_date);
  IF v_shift.id IS NOT NULL THEN
    v_in := EXTRACT(EPOCH FROM (NEW.clock_in::time - v_shift.start_time)) / 60;
    IF v_shift.crosses_midnight AND v_in < -720 THEN v_in := v_in + 1440; END IF;
    NEW.shift_id := v_shift.id;
    NEW.late_minutes := CASE WHEN v_in > v_shift.grace_minutes THEN v_in - v_shift.grace_minutes ELSE 0 END;
  END IF;
  SELECT half_day_hours INTO v_half FROM public.attendance_policies WHERE organisation_id = NEW.organisation_id ORDER BY is_default DESC LIMIT 1;
  NEW.attendance_status := CASE
    WHEN NEW.clock_out IS NOT NULL AND NEW.hours_worked < COALESCE(v_half, 4.5) THEN 'half_day'
    WHEN COALESCE(NEW.late_minutes, 0) > 0 THEN 'late'
    ELSE 'present' END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
DROP TRIGGER IF EXISTS zz_mark_attendance_day ON public.attendance_logs;
CREATE TRIGGER zz_mark_attendance_day BEFORE INSERT OR UPDATE ON public.attendance_logs FOR EACH ROW EXECUTE FUNCTION public.mark_attendance_day();

-- --------------------------------------------------------------------------
-- 6. Who is away: everyone can plan around approved leave, but the kind of leave
--    (sick, unpaid) and requests still waiting are for the person's managers and HR.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_team_leave_calendar(p_start DATE, p_end DATE)
RETURNS TABLE (user_id UUID, user_name TEXT, start_date DATE, end_date DATE, leave_type_code TEXT, status TEXT) AS $$
  SELECT lr.user_id, p.name, lr.start_date, lr.end_date,
    CASE WHEN x.full_view THEN COALESCE(lr.leave_type_code, lr.leave_type::text) ELSE 'leave' END, lr.status::text
  FROM public.leave_requests lr
  JOIN public.profiles p ON p.id = lr.user_id
  CROSS JOIN LATERAL (SELECT (lr.user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone())) AS full_view) x
  WHERE lr.organisation_id = public.current_org_id()
    AND (lr.status = 'approved' OR (lr.status = 'pending' AND x.full_view))
    AND lr.start_date <= p_end AND lr.end_date >= p_start
    AND (SELECT public.is_staff())
  ORDER BY lr.start_date ASC;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- --------------------------------------------------------------------------
-- 7. Benefits (insurance, allowances) are published as company documents under their own heading,
--    instead of being written into the page, where every company saw the same made-up policy.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.add_benefits_category()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.document_categories (organisation_id, code, name, scope, requires_expiry, requires_acknowledgement)
  VALUES (NEW.id, 'benefits', 'Employee Benefits', 'company', FALSE, FALSE) ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
DROP TRIGGER IF EXISTS trg_add_benefits_category ON public.organisations;
CREATE TRIGGER trg_add_benefits_category AFTER INSERT ON public.organisations FOR EACH ROW EXECUTE FUNCTION public.add_benefits_category();
INSERT INTO public.document_categories (organisation_id, code, name, scope, requires_expiry, requires_acknowledgement)
SELECT id, 'benefits', 'Employee Benefits', 'company', FALSE, FALSE FROM public.organisations ON CONFLICT DO NOTHING;

-- --------------------------------------------------------------------------
-- 8. Word, Excel and PowerPoint file types are longer than 60 characters, so those uploads failed.
-- --------------------------------------------------------------------------
ALTER TABLE public.files ALTER COLUMN file_type TYPE VARCHAR(255);

-- --------------------------------------------------------------------------
-- 9. Add-on dashboards run with full rights, so they need the same limits written in:
--    any manager could read every person's skill gaps and joining checklist, a team goal was
--    hidden from the team, and an employee saw company-wide joining figures.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_perf_okrs_dashboard()
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_all BOOLEAN := public.sees_everyone();
  v_team UUID[] := ARRAY(SELECT public.my_people());
BEGIN
  IF NOT public.is_addon_enabled('performance_okrs', v_org) THEN
    RAISE EXCEPTION 'Performance & OKRs add-on is not enabled for this organisation.';
  END IF;

  RETURN jsonb_build_object(
    'cycles', COALESCE((SELECT jsonb_agg(row_to_json(c) ORDER BY c.start_date DESC) FROM public.perf_cycles c WHERE c.organisation_id = v_org), '[]'::jsonb),
    'goals', COALESCE((
      SELECT jsonb_agg(row_to_json(g) ORDER BY g.updated_at DESC) FROM (
        SELECT pg.id, pg.owner_id, p.name AS owner_name, pg.title, pg.description, pg.goal_level,
               pg.cycle, pg.cycle_id, pg.parent_goal_id, pg.priority, pg.status, pg.approval_status,
               pg.progress, pg.start_date, pg.target_date, pg.updated_at,
               COALESCE((SELECT jsonb_agg(row_to_json(kr) ORDER BY kr.created_at) FROM public.perf_key_results kr WHERE kr.goal_id = pg.id), '[]'::jsonb) AS krs
        FROM public.performance_goals pg
        JOIN public.profiles p ON p.id = pg.owner_id
        WHERE pg.organisation_id = v_org
          AND (v_all OR COALESCE(pg.goal_level, 'individual') <> 'individual' OR pg.owner_id = ANY (v_team))
        LIMIT 100
      ) g
    ), '[]'::jsonb),
    'reviews', COALESCE((
      SELECT jsonb_agg(row_to_json(r)) FROM (
        SELECT pr.id, pr.employee_id, pe.name AS employee_name, pr.reviewer_id, pr.cycle,
               pr.self_status, pr.manager_status, pr.rating, pr.goal_achievement_pct,
               pr.self_assessment, pr.manager_assessment, pr.final_summary, pr.due_date
        FROM public.performance_reviews pr
        JOIN public.profiles pe ON pe.id = pr.employee_id
        WHERE pr.organisation_id = v_org
          AND (v_all OR pr.employee_id = ANY (v_team) OR pr.reviewer_id = auth.uid())
        LIMIT 100
      ) r
    ), '[]'::jsonb),
    'competencies', COALESCE((SELECT jsonb_agg(row_to_json(cp) ORDER BY cp.name) FROM public.perf_competencies cp WHERE cp.organisation_id = v_org), '[]'::jsonb),
    'my_360_pending', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'request_id', r.id, 'subject_name', sp.name, 'reviewer_role', r.reviewer_role,
        'is_anonymous', r.is_anonymous, 'due_date', r.due_date
      ))
      FROM public.perf_feedback_360_assignments a
      JOIN public.perf_feedback_360_requests r ON r.id = a.request_id
      JOIN public.profiles sp ON sp.id = r.subject_user_id
      WHERE a.organisation_id = v_org AND a.reviewer_id = auth.uid() AND a.submitted = FALSE AND r.status = 'open'
    ), '[]'::jsonb),
    'pips', COALESCE((
      SELECT jsonb_agg(row_to_json(pp) ORDER BY pp.created_at DESC) FROM (
        SELECT pip.id, pip.employee_id, pe.name AS employee_name, pip.manager_id, pm.name AS manager_name,
               pip.title, pip.objectives, pip.expected_outcomes, pip.start_date, pip.review_date, pip.status, pip.progress_notes, pip.created_at
        FROM public.perf_pips pip
        JOIN public.profiles pe ON pe.id = pip.employee_id
        JOIN public.profiles pm ON pm.id = pip.manager_id
        WHERE pip.organisation_id = v_org
          AND (v_all OR pip.employee_id = auth.uid() OR pip.manager_id = auth.uid())
      ) pp
    ), '[]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_competency_gaps(p_user_id UUID DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_all BOOLEAN := public.sees_everyone();
BEGIN
  IF NOT public.is_addon_enabled('performance_okrs', v_org) THEN
    RAISE EXCEPTION 'Performance & OKRs add-on is not enabled for this organisation.';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(row_to_json(g)) FROM (
      SELECT a.user_id, p.name AS employee_name, c.id AS competency_id, c.code, c.name AS competency_name,
             c.category, a.current_level, a.expected_level, (a.expected_level - a.current_level) AS gap
      FROM public.perf_competency_assessments a
      JOIN public.perf_competencies c ON c.id = a.competency_id
      JOIN public.profiles p ON p.id = a.user_id
      WHERE a.organisation_id = v_org
        AND a.current_level < a.expected_level
        AND (p_user_id IS NULL OR a.user_id = p_user_id)
        AND (v_all OR a.user_id IN (SELECT public.my_people()))
      ORDER BY (a.expected_level - a.current_level) DESC
      LIMIT 50
    ) g
  ), '[]'::jsonb);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_employee_dev_progress(p_user_id UUID DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_target UUID := COALESCE(p_user_id, auth.uid());
BEGIN
  IF NOT public.is_addon_enabled('performance_okrs', v_org) THEN
    RAISE EXCEPTION 'Performance & OKRs add-on is not enabled.';
  END IF;
  IF NOT (v_target IN (SELECT public.my_people()) OR public.sees_everyone()) THEN
    RAISE EXCEPTION 'Not authorised to view another employee development plan.';
  END IF;

  IF NOT public.is_addon_enabled('atlas_learn', v_org) THEN
    RETURN jsonb_build_object('lms_enabled', FALSE, 'items', '[]'::jsonb);
  END IF;

  RETURN jsonb_build_object(
    'lms_enabled', TRUE,
    'note', 'Completing recommended courses tracks skill development only; it never automatically alters performance ratings.',
    'items', COALESCE((
      SELECT jsonb_agg(row_to_json(it)) FROM (
        SELECT c.code AS competency_code, c.name AS competency_name,
               a.current_level, a.expected_level, (a.expected_level - a.current_level) AS gap,
               lc.id AS course_id, lc.title AS course_title,
               enr.status AS enrollment_status, COALESCE(enr.progress_pct, 0) AS progress_pct
        FROM public.perf_competency_assessments a
        JOIN public.perf_competencies c ON c.id = a.competency_id
        LEFT JOIN public.lms_courses lc ON lc.organisation_id = v_org AND lower(lc.competency_code) = lower(c.code) AND lc.status = 'published'
        LEFT JOIN public.lms_enrollments enr ON enr.course_id = lc.id AND enr.user_id = v_target
        WHERE a.organisation_id = v_org AND a.user_id = v_target AND a.current_level < a.expected_level
        ORDER BY (a.expected_level - a.current_level) DESC
      ) it
    ), '[]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_onboarding_dashboard(
  p_dept_id UUID DEFAULT NULL,
  p_branch_id UUID DEFAULT NULL,
  p_status TEXT DEFAULT NULL,
  p_from_date DATE DEFAULT NULL,
  p_to_date DATE DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_all BOOLEAN := public.sees_everyone();
  v_team UUID[] := ARRAY(SELECT public.my_people());
  v_kpis JSONB;
  v_rows JSONB;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.';
  END IF;

  SELECT jsonb_build_object(
    'total', count(*),
    'upcoming', count(*) FILTER (WHERE ho.status = 'upcoming'),
    'in_progress', count(*) FILTER (WHERE ho.status = 'in_progress'),
    'completed', count(*) FILTER (WHERE ho.status = 'completed'),
    'overdue_tasks', (SELECT count(*) FROM public.hr_onboarding_items hi JOIN public.hr_onboarding o ON o.id = hi.onboarding_id WHERE hi.organisation_id = v_org AND (v_all OR o.user_id = ANY (v_team)) AND hi.completed = FALSE AND hi.due_date < CURRENT_DATE),
    'pending_documents', (SELECT count(*) FROM public.onboarding_documents d JOIN public.hr_onboarding o ON o.id = d.onboarding_id WHERE d.organisation_id = v_org AND (v_all OR o.user_id = ANY (v_team)) AND d.status IN ('pending', 'submitted', 'resubmission_requested')),
    'candidate_invites_open', (SELECT count(*) FROM public.onboarding_candidate_invites ci WHERE ci.organisation_id = v_org AND v_all AND ci.status IN ('invited', 'draft', 'submitted', 'changes_requested')),
    'completion_pct', COALESCE((
      SELECT ROUND((count(*) FILTER (WHERE hi.completed = TRUE)::numeric / NULLIF(count(*), 0)::numeric) * 100, 1)
      FROM public.hr_onboarding_items hi JOIN public.hr_onboarding o ON o.id = hi.onboarding_id WHERE hi.organisation_id = v_org AND (v_all OR o.user_id = ANY (v_team))
    ), 0),
    'atlas_flow_enabled', public.is_addon_enabled('atlas_flow', v_org)
  ) INTO v_kpis
  FROM public.hr_onboarding ho
  WHERE ho.organisation_id = v_org
    AND (v_all OR ho.user_id = ANY (v_team))
    AND (p_dept_id IS NULL OR ho.department_id = p_dept_id)
    AND (p_branch_id IS NULL OR ho.branch_id = p_branch_id)
    AND (p_status IS NULL OR p_status = '' OR ho.status = p_status)
    AND (p_from_date IS NULL OR ho.start_date >= p_from_date)
    AND (p_to_date IS NULL OR ho.start_date <= p_to_date);

  SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.start_date DESC), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT ho.id, ho.user_id, p.name AS employee_name, p.email, p.title,
           d.name AS department_name, b.name AS branch_name, m.name AS manager_name,
           ho.start_date, ho.status, ho.stage,
           ho.probation_start_date, ho.probation_end_date, ho.probation_value, ho.probation_unit, ho.probation_status,
           ho.welcome_message, ho.welcome_sent_at, ho.welcome_resend_count, ho.policy_acknowledged_at,
           ho.orientation_date, ho.orientation_time, ho.orientation_meeting_url, ho.orientation_host_id,
           oh.name AS orientation_host_name, ho.handbook_summary, ho.day_one_agenda,
           (SELECT count(*)::int FROM public.hr_onboarding_items hi WHERE hi.onboarding_id = ho.id) AS total_tasks,
           (SELECT count(*)::int FROM public.hr_onboarding_items hi WHERE hi.onboarding_id = ho.id AND hi.completed = TRUE) AS done_tasks,
           (SELECT count(*)::int FROM public.onboarding_documents od WHERE od.onboarding_id = ho.id AND od.status = 'verified') AS verified_docs,
           (SELECT count(*)::int FROM public.onboarding_documents od WHERE od.onboarding_id = ho.id) AS total_docs
    FROM public.hr_onboarding ho
    JOIN public.profiles p ON p.id = ho.user_id
    LEFT JOIN public.profiles m ON m.id = p.manager_id
    LEFT JOIN public.profiles oh ON oh.id = ho.orientation_host_id
    LEFT JOIN public.departments d ON d.id = ho.department_id
    LEFT JOIN public.branches b ON b.id = ho.branch_id
    WHERE ho.organisation_id = v_org
      AND (v_all OR ho.user_id = ANY (v_team))
      AND (p_dept_id IS NULL OR ho.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR ho.branch_id = p_branch_id)
      AND (p_status IS NULL OR p_status = '' OR ho.status = p_status)
      AND (p_from_date IS NULL OR ho.start_date >= p_from_date)
      AND (p_to_date IS NULL OR ho.start_date <= p_to_date)
  ) x;

  RETURN jsonb_build_object('kpis', v_kpis, 'journeys', v_rows);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- A review is visible up the reporting line and to the CEO, like the rest of a person's record.
DROP POLICY IF EXISTS reviews_line_read ON public.performance_reviews;
CREATE POLICY reviews_line_read ON public.performance_reviews FOR SELECT TO authenticated
  USING (employee_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()));

-- A manager was listed as a task owner on the joining checklist but could not open it.
-- ID and bank proofs stay between the new joiner and HR.
DROP POLICY IF EXISTS onboarding_line_read ON public.hr_onboarding;
CREATE POLICY onboarding_line_read ON public.hr_onboarding FOR SELECT TO authenticated
  USING (user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()));
DROP POLICY IF EXISTS onboarding_items_line_read ON public.hr_onboarding_items;
CREATE POLICY onboarding_items_line_read ON public.hr_onboarding_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.hr_onboarding o WHERE o.id = onboarding_id AND (o.user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone()))));

COMMIT;

-- --------------------------------------------------------------------------
-- 10. Payroll insight told managers their department's total pay, which for a small team is
--     close to telling them a salary. They keep the expense part of the page.
-- --------------------------------------------------------------------------
DO $do$
DECLARE
  v_def TEXT := pg_get_functiondef('public.get_payroll_expense_intel_v2(int, uuid, uuid)'::regprocedure);
BEGIN
  IF position('WHERE v_is_full AND pri.organisation_id' IN v_def) = 0 THEN
    IF position('WHERE pri.organisation_id = v_org' IN v_def) = 0 THEN RAISE EXCEPTION 'get_payroll_expense_intel_v2 is not the version this migration expects.'; END IF;
    EXECUTE replace(v_def, 'WHERE pri.organisation_id = v_org', 'WHERE v_is_full AND pri.organisation_id = v_org');
  END IF;
END $do$;
