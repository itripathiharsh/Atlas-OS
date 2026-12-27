-- 081: Giving a course to people.
--
--  1. Team leads and managers can give a course to the people who report to them, directly or further down.
--     HR, admins and the CEO can give one to anyone on staff. Before, a team lead was refused, and a manager
--     could give a course to anyone in the company.
--  2. One function does it for a whole list of people, for the Assign button on the Learning page.
--     The button in Performance uses the same rules.
--  3. A course given by mistake can be taken back.
--  4. "Required for new joiners" now means it: they get those courses when their onboarding starts.
--
--  Writing courses stays with HR and admins.

BEGIN;

/* May I give this person a course? */
CREATE OR REPLACE FUNCTION public.can_assign_course_to(p_user UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_user AND p.organisation_id = public.current_org_id() AND p.account_status = 'active' AND p.role <> 'guest'
  ) AND (
    public.sees_everyone()
    OR (public.is_team_lead_or_above() AND p_user <> auth.uid() AND p_user IN (SELECT public.my_people()))
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.can_assign_course_to(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_assign_course_to(UUID) TO authenticated;

/* Everyone I may give this course to, and how far they are with it. Empty for people who may not give courses. */
CREATE OR REPLACE FUNCTION public.people_for_course(p_course UUID)
RETURNS TABLE (id UUID, name TEXT, title TEXT, avatar_url TEXT, department TEXT,
               status TEXT, progress_pct NUMERIC, assignment_type TEXT, due_date DATE) AS $$
DECLARE v_org UUID := public.current_org_id(); v_all BOOLEAN := public.sees_everyone();
BEGIN
  IF NOT public.is_addon_enabled('atlas_learn', v_org) OR NOT (v_all OR public.is_team_lead_or_above()) THEN RETURN; END IF;
  RETURN QUERY
    SELECT p.id, p.name::text, p.title::text, p.avatar_url::text, d.name::text,
           e.status, e.progress_pct, e.assignment_type, e.due_date
    FROM public.profiles p
    LEFT JOIN public.departments d ON d.id = p.department_id
    LEFT JOIN public.lms_enrollments e ON e.course_id = p_course AND e.user_id = p.id AND e.organisation_id = v_org
    WHERE p.organisation_id = v_org AND p.account_status = 'active' AND p.role <> 'guest'
      AND (v_all OR (p.id <> auth.uid() AND p.id IN (SELECT public.my_people())))
    ORDER BY 2;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.people_for_course(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.people_for_course(UUID) TO authenticated;

/* Gives one course to several people. All or nothing: one person you may not give it to stops the whole list.
   People who finished it are left alone, and nobody is told twice about the same thing. */
CREATE OR REPLACE FUNCTION public.assign_lms_course(
  p_course_id UUID,
  p_user_ids UUID[],
  p_due_date DATE DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_course RECORD;
  v_user UUID;
  v_old RECORD;
  v_enr UUID;
  v_due DATE;
  v_me TEXT;
  v_given INT := 0; v_changed INT := 0; v_finished INT := 0; v_same INT := 0;
BEGIN
  IF NOT public.is_addon_enabled('atlas_learn', v_org) THEN
    RAISE EXCEPTION 'LMS add-on is not enabled.';
  END IF;
  IF NOT (public.sees_everyone() OR public.is_team_lead_or_above()) THEN
    RAISE EXCEPTION 'Only HR, admins, managers and team leads can assign courses.';
  END IF;
  SELECT id, title, status INTO v_course FROM public.lms_courses WHERE id = p_course_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Course not found.'; END IF;
  IF v_course.status <> 'published' THEN RAISE EXCEPTION 'Publish this course before you assign it.'; END IF;
  IF COALESCE(cardinality(p_user_ids), 0) = 0 THEN RAISE EXCEPTION 'Choose at least one person.'; END IF;
  IF p_due_date < CURRENT_DATE THEN RAISE EXCEPTION 'The due date has already passed.'; END IF;

  FOR v_user IN SELECT DISTINCT u FROM unnest(p_user_ids) u LOOP
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_user AND organisation_id = v_org) THEN
      RAISE EXCEPTION 'That person is not in your organisation.';
    END IF;
    IF NOT public.can_assign_course_to(v_user) THEN
      RAISE EXCEPTION 'You cannot assign a course to %. Team leads and managers can assign to people who report to them.',
        (SELECT name FROM public.profiles WHERE id = v_user);
    END IF;
  END LOOP;

  SELECT name INTO v_me FROM public.profiles WHERE id = auth.uid();

  FOR v_user IN SELECT DISTINCT u FROM unnest(p_user_ids) u LOOP
    SELECT id, status, assignment_type, due_date INTO v_old
    FROM public.lms_enrollments WHERE course_id = p_course_id AND user_id = v_user FOR UPDATE;

    IF FOUND THEN
      IF v_old.status = 'completed' THEN v_finished := v_finished + 1; CONTINUE; END IF;
      v_due := COALESCE(p_due_date, v_old.due_date);
      IF v_old.assignment_type <> 'optional' AND v_due IS NOT DISTINCT FROM v_old.due_date THEN v_same := v_same + 1; CONTINUE; END IF;
      UPDATE public.lms_enrollments
      SET due_date = v_due, assigned_by = auth.uid(),
          assignment_type = CASE WHEN assignment_type = 'optional' THEN 'mandatory' ELSE assignment_type END
      WHERE id = v_old.id;
      v_enr := v_old.id;
      IF v_old.assignment_type = 'optional' THEN v_given := v_given + 1; ELSE v_changed := v_changed + 1; END IF;
    ELSE
      v_due := p_due_date;
      INSERT INTO public.lms_enrollments (organisation_id, course_id, user_id, assignment_type, due_date, status, assigned_by)
      VALUES (v_org, p_course_id, v_user, 'mandatory', v_due, 'enrolled', auth.uid())
      RETURNING id INTO v_enr;
      v_given := v_given + 1;
    END IF;

    IF v_user <> auth.uid() THEN
      INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
      VALUES (v_org, v_user, 'Course to finish: ' || v_course.title,
        COALESCE(v_me, 'Your company') || ' asked you to do this course'
          || COALESCE(' by ' || to_char(v_due, 'FMDD Mon YYYY'), '') || '.' || COALESCE(' ' || NULLIF(trim(p_reason), ''), ''),
        '/lms', 'lms_course_assigned', FALSE);
    END IF;
    PERFORM public._fanout_integration_event(v_org, 'course.assigned', 'lms_assign:' || v_enr || ':' || CURRENT_DATE::text,
      jsonb_build_object('course_title', v_course.title, 'due_date', v_due));
    PERFORM public._write_audit_log('LMS_COURSE_ASSIGNED', 'lms_enrollment', v_enr::TEXT,
      jsonb_build_object('user_id', v_user, 'course_id', p_course_id, 'due_date', v_due));
  END LOOP;

  RETURN jsonb_build_object('course_title', v_course.title, 'given', v_given, 'date_changed', v_changed,
    'already_finished', v_finished, 'already_had', v_same);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.assign_lms_course(UUID, UUID[], DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_lms_course(UUID, UUID[], DATE, TEXT) TO authenticated;

/* The button next to a skill gap in Performance. Same rules, one person. */
CREATE OR REPLACE FUNCTION public.assign_lms_course_for_gap(
  p_user_id UUID,
  p_course_id UUID,
  p_due_date DATE DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE v_done JSONB;
BEGIN
  v_done := public.assign_lms_course(p_course_id, ARRAY[p_user_id], p_due_date, p_reason);
  IF (v_done->>'already_finished')::int > 0 THEN RAISE EXCEPTION 'They have already finished this course.'; END IF;
  RETURN jsonb_build_object('course_title', v_done->>'course_title',
    'enrollment_id', (SELECT id FROM public.lms_enrollments WHERE course_id = p_course_id AND user_id = p_user_id));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.assign_lms_course_for_gap(UUID, UUID, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_lms_course_for_gap(UUID, UUID, DATE, TEXT) TO authenticated;

/* Given by mistake. Someone who already started keeps their progress; the course is just no longer required. */
CREATE OR REPLACE FUNCTION public.unassign_lms_course(p_course_id UUID, p_user_id UUID)
RETURNS VOID AS $$
DECLARE v_old RECORD;
BEGIN
  IF NOT public.can_assign_course_to(p_user_id) THEN RAISE EXCEPTION 'You cannot change this person’s courses.'; END IF;
  SELECT id, status, assignment_type INTO v_old FROM public.lms_enrollments
  WHERE course_id = p_course_id AND user_id = p_user_id AND organisation_id = public.current_org_id() FOR UPDATE;
  IF NOT FOUND OR v_old.assignment_type = 'optional' THEN RAISE EXCEPTION 'This course is not assigned to them.'; END IF;
  IF v_old.status = 'completed' THEN RAISE EXCEPTION 'They have already finished this course.'; END IF;

  IF v_old.status = 'enrolled' THEN DELETE FROM public.lms_enrollments WHERE id = v_old.id;
  ELSE UPDATE public.lms_enrollments SET assignment_type = 'optional', due_date = NULL, assigned_by = NULL WHERE id = v_old.id;
  END IF;
  -- An unread "Course to finish" would send them to something that is no longer asked of them.
  DELETE FROM public.notifications n USING public.lms_courses c
  WHERE c.id = p_course_id AND n.user_id = p_user_id AND n.organisation_id = c.organisation_id AND n.type = 'lms_course_assigned'
    AND n.is_read = FALSE AND n.title = 'Course to finish: ' || c.title;
  PERFORM public._write_audit_log('LMS_COURSE_UNASSIGNED', 'lms_enrollment', v_old.id::TEXT,
    jsonb_build_object('user_id', p_user_id, 'course_id', p_course_id));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.unassign_lms_course(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unassign_lms_course(UUID, UUID) TO authenticated;

/* Courses marked "Required for new joiners", for people whose onboarding is open.
   Due 30 days after the first day, and never sooner than a week from now. */
CREATE OR REPLACE FUNCTION public._give_joining_courses(p_org UUID, p_user UUID DEFAULT NULL, p_course UUID DEFAULT NULL)
RETURNS VOID AS $$
BEGIN
  IF NOT public.is_addon_enabled('atlas_learn', p_org) THEN RETURN; END IF;
  WITH given AS (
    INSERT INTO public.lms_enrollments (organisation_id, course_id, user_id, assignment_type, due_date, status, assigned_by)
    SELECT DISTINCT ON (c.id, o.user_id) p_org, c.id, o.user_id, 'onboarding', GREATEST(o.start_date + 30, CURRENT_DATE + 7), 'enrolled', o.created_by
    FROM public.hr_onboarding o
    JOIN public.profiles p ON p.id = o.user_id AND p.organisation_id = p_org AND p.role <> 'guest'
    JOIN public.lms_courses c ON c.organisation_id = p_org AND c.status = 'published' AND c.is_mandatory_onboarding
    WHERE o.organisation_id = p_org AND o.status <> 'completed'
      AND (p_user IS NULL OR o.user_id = p_user) AND (p_course IS NULL OR c.id = p_course)
    ORDER BY c.id, o.user_id, o.start_date DESC
    ON CONFLICT (course_id, user_id) DO NOTHING
    RETURNING course_id, user_id, due_date
  )
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
  SELECT p_org, g.user_id, 'Course to finish: ' || c.title,
    'Everyone who joins does this course. Finish it by ' || to_char(g.due_date, 'FMDD Mon YYYY') || '.', '/lms', 'lms_course_assigned', FALSE
  FROM given g JOIN public.lms_courses c ON c.id = g.course_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public._give_joining_courses(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.joining_courses_on_onboarding()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM public._give_joining_courses(NEW.organisation_id, NEW.user_id, NULL);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.joining_courses_on_onboarding() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS joining_courses ON public.hr_onboarding;
CREATE TRIGGER joining_courses AFTER INSERT ON public.hr_onboarding
  FOR EACH ROW WHEN (NEW.status <> 'completed') EXECUTE FUNCTION public.joining_courses_on_onboarding();

-- A course that becomes required also reaches the people who are joining right now.
CREATE OR REPLACE FUNCTION public.joining_courses_on_course()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM public._give_joining_courses(NEW.organisation_id, NULL, NEW.id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.joining_courses_on_course() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS joining_courses ON public.lms_courses;
CREATE TRIGGER joining_courses AFTER INSERT OR UPDATE OF status, is_mandatory_onboarding ON public.lms_courses
  FOR EACH ROW WHEN (NEW.status = 'published' AND NEW.is_mandatory_onboarding) EXECUTE FUNCTION public.joining_courses_on_course();

-- People who are joining today, before this update.
SELECT public._give_joining_courses(id) FROM public.organisations;

NOTIFY pgrst, 'reload schema';
COMMIT;
