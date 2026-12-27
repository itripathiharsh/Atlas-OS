-- 085: Managers and the CEO can add courses, not only HR.
--
--  They change only the courses they made themselves. "Required for new joiners" stays with HR, because it gives the
--  course to people outside the manager's team. The database notes who made a course; the browser cannot choose it.

BEGIN;

CREATE OR REPLACE FUNCTION public.lms_course_maker()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN NEW.created_by := auth.uid(); END IF;
  -- It may be emptied when that person's record is removed, but never handed to someone else.
  ELSIF NEW.created_by IS NOT NULL THEN NEW.created_by := OLD.created_by;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
REVOKE ALL ON FUNCTION public.lms_course_maker() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS lms_course_maker ON public.lms_courses;
CREATE TRIGGER lms_course_maker BEFORE INSERT OR UPDATE ON public.lms_courses FOR EACH ROW EXECUTE FUNCTION public.lms_course_maker();

/* May I change this course, its lessons and its quiz? HR: every course. A manager or the CEO: the ones they made. */
CREATE OR REPLACE FUNCTION public.can_edit_course(p_course UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.lms_courses c
    WHERE c.id = p_course AND c.organisation_id = public.current_org_id() AND public.is_addon_enabled('atlas_learn')
      AND (public.is_hr() OR public.is_admin_or_super() OR (c.created_by = auth.uid() AND public.is_manager_or_above()))
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.can_edit_course(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_course(UUID) TO authenticated;

-- These add to HR's own rules from 047, which stay as they are.
DROP POLICY IF EXISTS lms_courses_read_own ON public.lms_courses;
CREATE POLICY lms_courses_read_own ON public.lms_courses FOR SELECT TO authenticated
  USING ((SELECT public.is_addon_enabled('atlas_learn')) AND created_by = auth.uid() AND (SELECT public.is_manager_or_above()));
DROP POLICY IF EXISTS lms_courses_manager_add ON public.lms_courses;
CREATE POLICY lms_courses_manager_add ON public.lms_courses FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_addon_enabled('atlas_learn')) AND created_by = auth.uid() AND (SELECT public.is_manager_or_above()) AND NOT is_mandatory_onboarding);
DROP POLICY IF EXISTS lms_courses_manager_change ON public.lms_courses;
CREATE POLICY lms_courses_manager_change ON public.lms_courses FOR UPDATE TO authenticated
  USING ((SELECT public.is_addon_enabled('atlas_learn')) AND created_by = auth.uid() AND (SELECT public.is_manager_or_above()) AND NOT is_mandatory_onboarding)
  WITH CHECK (created_by = auth.uid() AND (SELECT public.is_manager_or_above()) AND NOT is_mandatory_onboarding);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['lms_modules', 'lms_lessons', 'lms_assessments'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS course_maker_write ON public.%I', t);
    EXECUTE format('CREATE POLICY course_maker_write ON public.%I FOR ALL TO authenticated USING (public.can_edit_course(course_id)) WITH CHECK (public.can_edit_course(course_id))', t);
  END LOOP;
END $$;
DROP POLICY IF EXISTS course_maker_write ON public.lms_questions;
CREATE POLICY course_maker_write ON public.lms_questions FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.lms_assessments a WHERE a.id = assessment_id AND public.can_edit_course(a.course_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.lms_assessments a WHERE a.id = assessment_id AND public.can_edit_course(a.course_id)));

NOTIFY pgrst, 'reload schema';
COMMIT;
