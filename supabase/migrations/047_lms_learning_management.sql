-- ==============================================================================
-- 047_lms_learning_management.sql
-- Phase D: Learning Management System Add-on (upgrades existing `atlas_learn`)
--
-- Reuses plugin_registry entry `atlas_learn` (zero duplicate add-on entry!).
-- Integrates cleanly with:
--   - Performance & OKRs (`perf_competencies` / `perf_competency_assessments`
--     drive explainable course recommendations via `competency_code`)
--   - Employee Onboarding (mandatory joining learning paths)
--   - Server-side assessment grading (client NEVER submits trusted scores!)
--   - Internal completion certificates (never claims unverified accreditation)
-- ==============================================================================

BEGIN;

-- 1. Upgrade existing `atlas_learn` registry row to full LMS route `/lms`
UPDATE public.plugin_registry SET
  name = 'Learning Management (LMS)',
  description = 'Full course catalog, modules & lessons, role/onboarding learning paths, server-graded assessments, retake policies, completion certificates, and competency-gap recommendations.',
  tagline = 'Courses, learning paths, quizzes & certificates',
  icon = 'graduation-cap',
  version = '1.0.0',
  active = TRUE,
  availability_status = 'available',
  features = '["Courses, modules & multi-format lessons (video/PDF/text/link)","Mandatory & optional learning paths for onboarding & roles","Server-graded assessments, attempt limits & retakes","Completion certificates & Performance skill-gap links"]'::jsonb,
  config_schema = '{"configurable":true,"route":"/lms"}'::jsonb,
  route_paths = ARRAY['/lms']::text[],
  nav_label = 'LMS'
WHERE id = 'atlas_learn';

-- 2. Course catalog, modules, lessons & learning paths
CREATE TABLE IF NOT EXISTS public.lms_courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'General',
  competency_code TEXT, -- links cleanly to perf_competencies.code
  instructor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  duration_mins INT NOT NULL DEFAULT 30,
  visibility TEXT NOT NULL DEFAULT 'organisation' CHECK (visibility IN ('organisation', 'department', 'assigned_only')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  passing_score INT NOT NULL DEFAULT 70 CHECK (passing_score BETWEEN 0 AND 100),
  is_mandatory_onboarding BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.lms_modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.lms_courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  position INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.lms_lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.lms_courses(id) ON DELETE CASCADE,
  module_id UUID REFERENCES public.lms_modules(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('video', 'pdf', 'presentation', 'text', 'external_link')),
  content_url TEXT,
  content_body TEXT,
  duration_mins INT NOT NULL DEFAULT 10,
  position INT NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.lms_learning_paths (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'new_hire', 'department', 'manager', 'compliance', 'technical')),
  is_mandatory BOOLEAN NOT NULL DEFAULT FALSE,
  course_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Enrollments & Lesson Progress
CREATE TABLE IF NOT EXISTS public.lms_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.lms_courses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assignment_type TEXT NOT NULL DEFAULT 'optional' CHECK (assignment_type IN ('mandatory', 'optional', 'onboarding')),
  due_date DATE,
  progress_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'enrolled' CHECK (status IN ('enrolled', 'in_progress', 'completed')),
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (course_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.lms_lesson_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  enrollment_id UUID NOT NULL REFERENCES public.lms_enrollments(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lms_lessons(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (enrollment_id, lesson_id)
);

-- 4. Assessments, Question Bank & Server-Graded Attempts
CREATE TABLE IF NOT EXISTS public.lms_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.lms_courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  passing_score INT NOT NULL DEFAULT 70 CHECK (passing_score BETWEEN 0 AND 100),
  max_attempts INT NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 20),
  time_limit_mins INT,
  randomize_questions BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- correct_option hidden from ordinary learners via RPC (never exposed to browser during quiz!)
CREATE TABLE IF NOT EXISTS public.lms_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  assessment_id UUID NOT NULL REFERENCES public.lms_assessments(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL CHECK (question_type IN ('mcq', 'true_false')),
  prompt TEXT NOT NULL,
  options JSONB NOT NULL, -- ["A", "B", "C", "D"]
  correct_option TEXT NOT NULL,
  points INT NOT NULL DEFAULT 1 CHECK (points > 0)
);

CREATE TABLE IF NOT EXISTS public.lms_assessment_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  assessment_id UUID NOT NULL REFERENCES public.lms_assessments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempt_number INT NOT NULL,
  answers JSONB NOT NULL,
  score_pct NUMERIC(5,2) NOT NULL,
  passed BOOLEAN NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Internal Completion Certificates
CREATE TABLE IF NOT EXISTS public.lms_certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.lms_courses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  certificate_code TEXT NOT NULL UNIQUE,
  course_title TEXT NOT NULL,
  issued_at DATE NOT NULL DEFAULT CURRENT_DATE,
  expires_at DATE,
  accreditation_note TEXT NOT NULL DEFAULT 'Internal Atlas OS course completion certificate (not an external accreditation).',
  UNIQUE (organisation_id, course_id, user_id)
);

-- 6. RPC: Issue certificate helper
CREATE OR REPLACE FUNCTION public._maybe_issue_lms_certificate(p_org UUID, p_course_id UUID, p_user_id UUID)
RETURNS VOID AS $$
DECLARE
  v_title TEXT;
BEGIN
  SELECT title INTO v_title FROM public.lms_courses WHERE id = p_course_id AND organisation_id = p_org;
  IF v_title IS NULL THEN RETURN; END IF;
  INSERT INTO public.lms_certificates (organisation_id, course_id, user_id, certificate_code, course_title, issued_at)
  VALUES (p_org, p_course_id, p_user_id, 'ATLAS-' || upper(substr(md5(p_course_id::text || p_user_id::text || now()::text), 1, 8)), v_title, CURRENT_DATE)
  ON CONFLICT (organisation_id, course_id, user_id) DO NOTHING;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 7. RPC: Complete lesson & auto-update enrollment progress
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

-- 8. RPC: Fetch quiz questions WITHOUT leaking correct_option!
CREATE OR REPLACE FUNCTION public.get_lms_quiz_questions(p_assessment_id UUID)
RETURNS JSONB AS $$
DECLARE v_org UUID := public.current_org_id();
BEGIN
  IF NOT public.is_addon_enabled('atlas_learn', v_org) THEN
    RAISE EXCEPTION 'LMS add-on is not enabled for this organisation.';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', q.id, 'question_type', q.question_type, 'prompt', q.prompt, 'options', q.options, 'points', q.points))
    FROM public.lms_questions q
    WHERE q.assessment_id = p_assessment_id AND q.organisation_id = v_org
  ), '[]'::jsonb);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 9. RPC: Server-side Assessment Grading (enforces max_attempts & issues certificate on pass)
CREATE OR REPLACE FUNCTION public.submit_lms_assessment(p_assessment_id UUID, p_answers JSONB)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_asmt RECORD;
  v_attempts INT;
  v_total_pts INT := 0;
  v_earned_pts INT := 0;
  v_score NUMERIC := 0;
  v_passed BOOLEAN := FALSE;
  q RECORD;
BEGIN
  IF NOT public.is_addon_enabled('atlas_learn', v_org) THEN
    RAISE EXCEPTION 'LMS add-on is not enabled for this organisation.';
  END IF;
  SELECT * INTO v_asmt FROM public.lms_assessments WHERE id = p_assessment_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assessment not found.'; END IF;

  SELECT count(*)::int INTO v_attempts FROM public.lms_assessment_attempts
  WHERE assessment_id = p_assessment_id AND user_id = auth.uid();
  IF v_attempts >= v_asmt.max_attempts THEN
    RAISE EXCEPTION 'Maximum assessment attempts (%) reached.', v_asmt.max_attempts;
  END IF;

  FOR q IN SELECT id, correct_option, points FROM public.lms_questions WHERE assessment_id = p_assessment_id LOOP
    v_total_pts := v_total_pts + q.points;
    IF lower(trim(COALESCE(p_answers->>q.id::text, ''))) = lower(trim(q.correct_option)) THEN
      v_earned_pts := v_earned_pts + q.points;
    END IF;
  END LOOP;

  v_score := CASE WHEN v_total_pts = 0 THEN 0 ELSE ROUND((v_earned_pts::numeric / v_total_pts::numeric) * 100, 1) END;
  v_passed := v_score >= v_asmt.passing_score;

  INSERT INTO public.lms_assessment_attempts (organisation_id, assessment_id, user_id, attempt_number, answers, score_pct, passed)
  VALUES (v_org, p_assessment_id, auth.uid(), v_attempts + 1, COALESCE(p_answers, '{}'::jsonb), v_score, v_passed);

  IF v_passed THEN
    INSERT INTO public.lms_enrollments (organisation_id, course_id, user_id, assignment_type, progress_pct, status, completed_at)
    VALUES (v_org, v_asmt.course_id, auth.uid(), 'optional', 100, 'completed', NOW())
    ON CONFLICT (course_id, user_id) DO UPDATE SET progress_pct = 100, status = 'completed', completed_at = COALESCE(lms_enrollments.completed_at, NOW());
    PERFORM public._maybe_issue_lms_certificate(v_org, v_asmt.course_id, auth.uid());
  END IF;

  RETURN jsonb_build_object('attempt', v_attempts + 1, 'score_pct', v_score, 'passed', v_passed, 'passing_score', v_asmt.passing_score);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 10. RPC: Unified LMS Dashboard + explainable Competency-Gap recommendations
CREATE OR REPLACE FUNCTION public.get_lms_dashboard()
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_is_hr BOOLEAN := (public.is_hr() OR public.is_admin_or_super());
  v_perf_on BOOLEAN := public.is_addon_enabled('performance_okrs', v_org);
  v_recs JSONB := '[]'::jsonb;
BEGIN
  IF NOT public.is_addon_enabled('atlas_learn', v_org) THEN
    RAISE EXCEPTION 'LMS add-on is not enabled for this organisation.';
  END IF;

  IF v_perf_on THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'course_id', c.id, 'course_title', c.title,
      'competency_code', comp.code, 'competency_name', comp.name,
      'reason', 'Recommended because your assessed ' || comp.name || ' level (' || a.current_level || ') is below target (' || a.expected_level || ').'
    )), '[]'::jsonb) INTO v_recs
    FROM public.perf_competency_assessments a
    JOIN public.perf_competencies comp ON comp.id = a.competency_id
    JOIN public.lms_courses c ON c.organisation_id = v_org AND c.status = 'published' AND lower(c.competency_code) = lower(comp.code)
    WHERE a.organisation_id = v_org AND a.user_id = auth.uid() AND a.current_level < a.expected_level;
  END IF;

  RETURN jsonb_build_object(
    'courses', COALESCE((
      SELECT jsonb_agg(row_to_json(x) ORDER BY x.created_at DESC) FROM (
        SELECT c.*,
               (SELECT COALESCE(jsonb_agg(row_to_json(l) ORDER BY l.position), '[]'::jsonb) FROM public.lms_lessons l WHERE l.course_id = c.id) AS lessons,
               (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'passing_score', a.passing_score, 'max_attempts', a.max_attempts)), '[]'::jsonb) FROM public.lms_assessments a WHERE a.course_id = c.id) AS assessments,
               (SELECT count(*)::int FROM public.lms_enrollments e WHERE e.course_id = c.id) AS enrolled_count,
               (SELECT row_to_json(me) FROM (SELECT progress_pct, status, assignment_type, due_date FROM public.lms_enrollments WHERE course_id = c.id AND user_id = auth.uid()) me) AS my_enrollment
        FROM public.lms_courses c
        WHERE c.organisation_id = v_org AND (v_is_hr OR c.status = 'published')
      ) x
    ), '[]'::jsonb),
    'paths', COALESCE((SELECT jsonb_agg(row_to_json(lp) ORDER BY lp.created_at DESC) FROM public.lms_learning_paths lp WHERE lp.organisation_id = v_org), '[]'::jsonb),
    'my_certificates', COALESCE((SELECT jsonb_agg(row_to_json(ct) ORDER BY ct.issued_at DESC) FROM public.lms_certificates ct WHERE ct.organisation_id = v_org AND (ct.user_id = auth.uid() OR v_is_hr)), '[]'::jsonb),
    'recommendations', v_recs,
    'performance_okrs_enabled', v_perf_on,
    'stats', jsonb_build_object(
      'total_courses', (SELECT count(*)::int FROM public.lms_courses WHERE organisation_id = v_org),
      'published_courses', (SELECT count(*)::int FROM public.lms_courses WHERE organisation_id = v_org AND status = 'published'),
      'my_enrolled', (SELECT count(*)::int FROM public.lms_enrollments WHERE organisation_id = v_org AND user_id = auth.uid()),
      'my_completed', (SELECT count(*)::int FROM public.lms_enrollments WHERE organisation_id = v_org AND user_id = auth.uid() AND status = 'completed'),
      'total_certificates', (SELECT count(*)::int FROM public.lms_certificates WHERE organisation_id = v_org AND (v_is_hr OR user_id = auth.uid()))
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 11. RLS & AS RESTRICTIVE tenant isolation
DO $$
DECLARE v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY[
    'lms_courses', 'lms_modules', 'lms_lessons', 'lms_learning_paths',
    'lms_enrollments', 'lms_lesson_progress', 'lms_assessments', 'lms_questions',
    'lms_assessment_attempts', 'lms_certificates'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

CREATE POLICY lms_courses_read ON public.lms_courses FOR SELECT TO authenticated
  USING (public.is_addon_enabled('atlas_learn') AND (status = 'published' OR public.is_hr() OR public.is_admin_or_super()));
CREATE POLICY lms_courses_write ON public.lms_courses FOR ALL TO authenticated
  USING (public.is_addon_enabled('atlas_learn') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('atlas_learn') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY lms_modules_read ON public.lms_modules FOR SELECT TO authenticated USING (public.is_addon_enabled('atlas_learn'));
CREATE POLICY lms_modules_write ON public.lms_modules FOR ALL TO authenticated
  USING (public.is_addon_enabled('atlas_learn') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('atlas_learn') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY lms_lessons_read ON public.lms_lessons FOR SELECT TO authenticated USING (public.is_addon_enabled('atlas_learn'));
CREATE POLICY lms_lessons_write ON public.lms_lessons FOR ALL TO authenticated
  USING (public.is_addon_enabled('atlas_learn') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('atlas_learn') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY lms_paths_read ON public.lms_learning_paths FOR SELECT TO authenticated USING (public.is_addon_enabled('atlas_learn'));
CREATE POLICY lms_paths_write ON public.lms_learning_paths FOR ALL TO authenticated
  USING (public.is_addon_enabled('atlas_learn') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('atlas_learn') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY lms_enr_read ON public.lms_enrollments FOR SELECT TO authenticated
  USING (public.is_addon_enabled('atlas_learn') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()));
CREATE POLICY lms_enr_write ON public.lms_enrollments FOR INSERT TO authenticated
  WITH CHECK (public.is_addon_enabled('atlas_learn') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY lms_lp_read ON public.lms_lesson_progress FOR SELECT TO authenticated
  USING (public.is_addon_enabled('atlas_learn') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY lms_asmt_read ON public.lms_assessments FOR SELECT TO authenticated USING (public.is_addon_enabled('atlas_learn'));
CREATE POLICY lms_asmt_write ON public.lms_assessments FOR ALL TO authenticated
  USING (public.is_addon_enabled('atlas_learn') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('atlas_learn') AND (public.is_hr() OR public.is_admin_or_super()));

-- Answer key protected: learners MUST use get_lms_quiz_questions() (strips correct_option!)
CREATE POLICY lms_q_hr_only ON public.lms_questions FOR ALL TO authenticated
  USING (public.is_addon_enabled('atlas_learn') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('atlas_learn') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY lms_att_read ON public.lms_assessment_attempts FOR SELECT TO authenticated
  USING (public.is_addon_enabled('atlas_learn') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()));
REVOKE INSERT, UPDATE, DELETE ON public.lms_assessment_attempts FROM anon, authenticated;

CREATE POLICY lms_cert_read ON public.lms_certificates FOR SELECT TO authenticated
  USING (public.is_addon_enabled('atlas_learn') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()));
REVOKE INSERT, UPDATE, DELETE ON public.lms_certificates FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
