-- ==============================================================================
-- 046_performance_okrs.sql
-- Phase C: Performance & OKRs Add-on (`performance_okrs`)
--
-- Extends Atlas Core tables (zero duplicates):
--   - public.performance_goals (org/dept/team/individual hierarchy, dates, approval)
--   - public.performance_reviews (cycles, self/manager assessments, competency scores)
--   - public.kudos (reused directly for recognition)
--
-- Privacy & Security:
--   - True 360 anonymity: anonymous responses store NO respondent_id column value
--     (participation tracked separately without linking to answer text/rating)
--   - PIPs strictly restricted to subject employee, assigned manager, HR & Admin
--   - Accurate KR progress calculation across percentage, numeric, milestone, binary
-- ==============================================================================

BEGIN;

-- 1. Register `performance_okrs` in central plugin_registry (disabled by default)
INSERT INTO public.plugin_registry (
  id, name, category, description, tagline, icon, version, is_core, requires_secret, active,
  availability_status, dependencies, features, config_schema, route_paths, nav_label, sort_order
) VALUES (
  'performance_okrs', 'Performance & OKRs', 'performance',
  'Full goal alignment, multi-type OKRs (%, numeric, milestone, binary), review cycles, truly anonymous 360 feedback, competency frameworks linked to LMS, and audited PIP management.',
  'OKRs, reviews, anonymous 360, competencies & PIPs',
  'target', '1.0.0', FALSE, FALSE, TRUE,
  'available', ARRAY[]::text[],
  '["Org/dept/team/individual OKRs with 4 KR calculation modes","Quarterly, half-yearly & annual review cycles","Truly anonymous 360 feedback & continuous recognition","Competency gap matrix linked to LMS & private PIPs"]'::jsonb,
  '{"configurable":true,"route":"/performance-okrs"}'::jsonb,
  ARRAY['/performance-okrs']::text[], 'OKRs & Perf', 24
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

-- 2. Cycles & Review Templates
CREATE TABLE IF NOT EXISTS public.perf_cycles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cadence TEXT NOT NULL CHECK (cadence IN ('quarterly', 'half_yearly', 'annual', 'custom')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'closed')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date),
  UNIQUE (organisation_id, name)
);

CREATE TABLE IF NOT EXISTS public.perf_review_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sections JSONB NOT NULL DEFAULT '["Goal Achievement","Core Competencies","Strengths & Growth","Next Cycle Priorities"]'::jsonb,
  rating_scale JSONB NOT NULL DEFAULT '["1 - Needs Improvement","2 - Developing","3 - Meets Expectations","4 - Exceeds Expectations","5 - Outstanding"]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Extend Core performance_goals & performance_reviews
ALTER TABLE public.performance_goals
  ADD COLUMN IF NOT EXISTS organisation_id UUID DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS cycle_id UUID REFERENCES public.perf_cycles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS parent_goal_id UUID REFERENCES public.performance_goals(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS start_date DATE,
  ADD COLUMN IF NOT EXISTS target_date DATE,
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS goal_level TEXT NOT NULL DEFAULT 'individual' CHECK (goal_level IN ('organisation', 'department', 'team', 'individual')),
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending', 'approved', 'rejected'));

UPDATE public.performance_goals pg SET organisation_id = p.organisation_id
FROM public.profiles p WHERE p.id = pg.owner_id AND pg.organisation_id IS NULL;

ALTER TABLE public.performance_reviews
  ADD COLUMN IF NOT EXISTS organisation_id UUID DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS cycle_id UUID REFERENCES public.perf_cycles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS template_id UUID REFERENCES public.perf_review_templates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS self_assessment TEXT,
  ADD COLUMN IF NOT EXISTS manager_assessment TEXT,
  ADD COLUMN IF NOT EXISTS goal_achievement_pct NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS competency_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS final_summary TEXT,
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

UPDATE public.performance_reviews pr SET organisation_id = p.organisation_id
FROM public.profiles p WHERE p.id = pr.employee_id AND pr.organisation_id IS NULL;

-- 4. Measurable Key Results (4 accurate progress calculation modes)
CREATE TABLE IF NOT EXISTS public.perf_key_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  goal_id UUID NOT NULL REFERENCES public.performance_goals(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  measurement_type TEXT NOT NULL CHECK (measurement_type IN ('percentage', 'numeric', 'milestone', 'binary')),
  start_value NUMERIC(14,2) NOT NULL DEFAULT 0,
  target_value NUMERIC(14,2) NOT NULL DEFAULT 100,
  current_value NUMERIC(14,2) NOT NULL DEFAULT 0,
  unit TEXT,
  milestones JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ "label": "...", "done": true/false }]
  binary_completed BOOLEAN NOT NULL DEFAULT FALSE,
  progress_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_perf_krs_goal ON public.perf_key_results(organisation_id, goal_id);

CREATE OR REPLACE FUNCTION public.compute_kr_progress_trigger()
RETURNS TRIGGER AS $$
DECLARE
  v_total INT;
  v_done INT;
  v_span NUMERIC;
BEGIN
  IF NEW.measurement_type = 'percentage' THEN
    NEW.progress_pct := LEAST(100, GREATEST(0, ROUND(COALESCE(NEW.current_value, 0), 2)));
  ELSIF NEW.measurement_type = 'numeric' THEN
    v_span := NEW.target_value - NEW.start_value;
    IF v_span = 0 THEN
      NEW.progress_pct := CASE WHEN NEW.current_value >= NEW.target_value THEN 100 ELSE 0 END;
    ELSE
      NEW.progress_pct := LEAST(100, GREATEST(0, ROUND(((NEW.current_value - NEW.start_value) / v_span) * 100, 2)));
    END IF;
  ELSIF NEW.measurement_type = 'milestone' THEN
    SELECT count(*)::int, count(*) FILTER (WHERE COALESCE((m->>'done')::boolean, FALSE))::int
    INTO v_total, v_done
    FROM jsonb_array_elements(COALESCE(NEW.milestones, '[]'::jsonb)) m;
    NEW.progress_pct := CASE WHEN COALESCE(v_total, 0) = 0 THEN 0 ELSE ROUND((v_done::numeric / v_total::numeric) * 100, 2) END;
  ELSIF NEW.measurement_type = 'binary' THEN
    NEW.progress_pct := CASE WHEN NEW.binary_completed THEN 100 ELSE 0 END;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_perf_kr_progress ON public.perf_key_results;
CREATE TRIGGER trg_perf_kr_progress
  BEFORE INSERT OR UPDATE ON public.perf_key_results
  FOR EACH ROW EXECUTE FUNCTION public.compute_kr_progress_trigger();

CREATE OR REPLACE FUNCTION public.sync_goal_progress_from_krs()
RETURNS TRIGGER AS $$
DECLARE
  v_goal UUID := COALESCE(NEW.goal_id, OLD.goal_id);
  v_avg INT;
BEGIN
  SELECT ROUND(COALESCE(avg(progress_pct), 0))::int INTO v_avg FROM public.perf_key_results WHERE goal_id = v_goal;
  UPDATE public.performance_goals
  SET progress = LEAST(100, GREATEST(0, v_avg)),
      status = CASE WHEN v_avg >= 100 THEN 'completed' WHEN v_avg < 40 THEN 'at_risk' ELSE 'on_track' END,
      updated_at = NOW()
  WHERE id = v_goal;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_perf_goal_rollup ON public.perf_key_results;
CREATE TRIGGER trg_perf_goal_rollup
  AFTER INSERT OR UPDATE OR DELETE ON public.perf_key_results
  FOR EACH ROW EXECUTE FUNCTION public.sync_goal_progress_from_krs();

-- 5. Truly Anonymous 360-Degree Feedback
CREATE TABLE IF NOT EXISTS public.perf_feedback_360_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  cycle_id UUID REFERENCES public.perf_cycles(id) ON DELETE SET NULL,
  subject_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reviewer_role TEXT NOT NULL CHECK (reviewer_role IN ('manager', 'peer', 'direct_report', 'cross_functional')),
  is_anonymous BOOLEAN NOT NULL DEFAULT TRUE,
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Participation tracker (NO link to response row — cannot correlate reviewer with anonymous payload!)
CREATE TABLE IF NOT EXISTS public.perf_feedback_360_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES public.perf_feedback_360_requests(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  submitted BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_at TIMESTAMPTZ,
  UNIQUE (request_id, reviewer_id)
);

-- Responses table: `respondent_id` is ALWAYS NULL when request.is_anonymous = TRUE!
CREATE TABLE IF NOT EXISTS public.perf_feedback_360_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES public.perf_feedback_360_requests(id) ON DELETE CASCADE,
  respondent_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewer_role TEXT NOT NULL,
  rating INT CHECK (rating BETWEEN 1 AND 5),
  strengths TEXT,
  improvements TEXT,
  submitted_day DATE NOT NULL DEFAULT CURRENT_DATE -- coarse date prevents timestamp correlation
);

-- 6. Competency Framework & LMS Gap Linkage
CREATE TABLE IF NOT EXISTS public.perf_competencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Core',
  description TEXT,
  expected_level INT NOT NULL DEFAULT 3 CHECK (expected_level BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, code)
);

CREATE TABLE IF NOT EXISTS public.perf_competency_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  competency_id UUID NOT NULL REFERENCES public.perf_competencies(id) ON DELETE CASCADE,
  cycle_id UUID REFERENCES public.perf_cycles(id) ON DELETE SET NULL,
  assessor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  current_level INT NOT NULL CHECK (current_level BETWEEN 1 AND 5),
  expected_level INT NOT NULL CHECK (expected_level BETWEEN 1 AND 5),
  notes TEXT,
  assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Restricted Performance Improvement Plans (PIPs)
CREATE TABLE IF NOT EXISTS public.perf_pips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  manager_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  objectives TEXT NOT NULL,
  expected_outcomes TEXT NOT NULL,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  review_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_track', 'completed', 'closed', 'extended')),
  progress_notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. RPC: Submit 360 Feedback (guarantees anonymity at database write boundary)
CREATE OR REPLACE FUNCTION public.submit_360_feedback(
  p_request_id UUID,
  p_rating INT,
  p_strengths TEXT,
  p_improvements TEXT
)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_req RECORD;
  v_asgn RECORD;
BEGIN
  IF NOT public.is_addon_enabled('performance_okrs', v_org) THEN
    RAISE EXCEPTION 'Performance & OKRs add-on is not enabled for this organisation.';
  END IF;
  SELECT * INTO v_req FROM public.perf_feedback_360_requests WHERE id = p_request_id AND organisation_id = v_org;
  IF NOT FOUND OR v_req.status <> 'open' THEN RAISE EXCEPTION 'Feedback request not found or closed.'; END IF;

  SELECT * INTO v_asgn FROM public.perf_feedback_360_assignments
  WHERE request_id = p_request_id AND reviewer_id = auth.uid() AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'You are not assigned as a reviewer for this 360 request.'; END IF;
  IF v_asgn.submitted THEN RAISE EXCEPTION 'Feedback already submitted for this request.'; END IF;

  INSERT INTO public.perf_feedback_360_responses (
    organisation_id, request_id, respondent_id, reviewer_role, rating, strengths, improvements, submitted_day
  ) VALUES (
    v_org, p_request_id,
    CASE WHEN v_req.is_anonymous THEN NULL ELSE auth.uid() END,
    v_req.reviewer_role, p_rating, p_strengths, p_improvements, CURRENT_DATE
  );

  UPDATE public.perf_feedback_360_assignments SET submitted = TRUE, submitted_at = NOW() WHERE id = v_asgn.id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 9. RPC: Aggregated 360 Feedback (strips respondent identity for anonymous requests)
CREATE OR REPLACE FUNCTION public.get_360_aggregated_feedback(p_subject_user_id UUID DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_target UUID := COALESCE(p_subject_user_id, auth.uid());
BEGIN
  IF NOT public.is_addon_enabled('performance_okrs', v_org) THEN
    RAISE EXCEPTION 'Performance & OKRs add-on is not enabled for this organisation.';
  END IF;
  IF v_target <> auth.uid() AND NOT (public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()) THEN
    RAISE EXCEPTION 'Not authorised to view this feedback summary.';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'request_id', r.id,
      'reviewer_role', r.reviewer_role,
      'is_anonymous', r.is_anonymous,
      'responses_count', (SELECT count(*)::int FROM public.perf_feedback_360_responses fr WHERE fr.request_id = r.id),
      'avg_rating', (SELECT ROUND(avg(fr.rating)::numeric, 2) FROM public.perf_feedback_360_responses fr WHERE fr.request_id = r.id),
      'items', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'rating', fr.rating,
          'strengths', fr.strengths,
          'improvements', fr.improvements,
          'submitted_day', fr.submitted_day,
          'respondent_name', CASE WHEN r.is_anonymous THEN 'Anonymous' ELSE COALESCE((SELECT name FROM public.profiles WHERE id = fr.respondent_id), 'Reviewer') END
        ))
        FROM public.perf_feedback_360_responses fr WHERE fr.request_id = r.id
      ), '[]'::jsonb)
    ))
    FROM public.perf_feedback_360_requests r
    WHERE r.organisation_id = v_org AND r.subject_user_id = v_target
  ), '[]'::jsonb);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 10. RPC: Competency gaps (consumed by LMS for explainable course recommendations)
CREATE OR REPLACE FUNCTION public.get_competency_gaps(p_user_id UUID DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_is_hr BOOLEAN := (public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above());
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
        AND ((p_user_id IS NULL AND (v_is_hr OR a.user_id = auth.uid())) OR (a.user_id = p_user_id AND (v_is_hr OR p_user_id = auth.uid())))
      ORDER BY (a.expected_level - a.current_level) DESC
      LIMIT 50
    ) g
  ), '[]'::jsonb);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 11. RPC: Unified Performance & OKRs Dashboard (Employee / Manager / HR scoped)
CREATE OR REPLACE FUNCTION public.get_perf_okrs_dashboard()
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_is_hr BOOLEAN := (public.is_hr() OR public.is_admin_or_super());
  v_is_mgr BOOLEAN := public.is_manager_or_above();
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
               pg.progress, pg.start_date, pg.target_date,
               COALESCE((SELECT jsonb_agg(row_to_json(kr) ORDER BY kr.created_at) FROM public.perf_key_results kr WHERE kr.goal_id = pg.id), '[]'::jsonb) AS krs
        FROM public.performance_goals pg
        JOIN public.profiles p ON p.id = pg.owner_id
        WHERE pg.organisation_id = v_org
          AND (v_is_hr OR pg.goal_level IN ('organisation', 'department') OR pg.owner_id = auth.uid() OR (v_is_mgr AND p.manager_id = auth.uid()))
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
          AND (v_is_hr OR pr.employee_id = auth.uid() OR pr.reviewer_id = auth.uid())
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
               pip.title, pip.objectives, pip.expected_outcomes, pip.start_date, pip.review_date, pip.status, pip.progress_notes
        FROM public.perf_pips pip
        JOIN public.profiles pe ON pe.id = pip.employee_id
        JOIN public.profiles pm ON pm.id = pip.manager_id
        WHERE pip.organisation_id = v_org
          AND (v_is_hr OR pip.employee_id = auth.uid() OR pip.manager_id = auth.uid())
      ) pp
    ), '[]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 12. RLS & AS RESTRICTIVE tenant isolation
DO $$
DECLARE v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY[
    'perf_cycles', 'perf_review_templates', 'perf_key_results',
    'perf_feedback_360_requests', 'perf_feedback_360_assignments', 'perf_feedback_360_responses',
    'perf_competencies', 'perf_competency_assessments', 'perf_pips'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

CREATE POLICY perf_cycles_read ON public.perf_cycles FOR SELECT TO authenticated USING (public.is_addon_enabled('performance_okrs'));
CREATE POLICY perf_cycles_write ON public.perf_cycles FOR ALL TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('performance_okrs') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY perf_tpl_read ON public.perf_review_templates FOR SELECT TO authenticated USING (public.is_addon_enabled('performance_okrs'));
CREATE POLICY perf_tpl_write ON public.perf_review_templates FOR ALL TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('performance_okrs') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY perf_kr_read ON public.perf_key_results FOR SELECT TO authenticated USING (public.is_addon_enabled('performance_okrs'));
CREATE POLICY perf_kr_write ON public.perf_key_results FOR ALL TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND (
    owner_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()
    OR EXISTS (SELECT 1 FROM public.performance_goals g WHERE g.id = goal_id AND g.owner_id = auth.uid())
  ))
  WITH CHECK (public.is_addon_enabled('performance_okrs') AND (
    owner_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()
    OR EXISTS (SELECT 1 FROM public.performance_goals g WHERE g.id = goal_id AND g.owner_id = auth.uid())
  ));

CREATE POLICY perf_360_req_read ON public.perf_feedback_360_requests FOR SELECT TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND (subject_user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()
    OR EXISTS (SELECT 1 FROM public.perf_feedback_360_assignments a WHERE a.request_id = id AND a.reviewer_id = auth.uid())));
CREATE POLICY perf_360_req_write ON public.perf_feedback_360_requests FOR ALL TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND (public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()))
  WITH CHECK (public.is_addon_enabled('performance_okrs') AND (public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()));

-- Assignments: HR sees completion rate; reviewers see only their own row; subject CANNOT see who reviewed!
CREATE POLICY perf_360_asgn_read ON public.perf_feedback_360_assignments FOR SELECT TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND (reviewer_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()));
CREATE POLICY perf_360_asgn_write ON public.perf_feedback_360_assignments FOR INSERT TO authenticated
  WITH CHECK (public.is_addon_enabled('performance_okrs') AND (public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()));

-- Responses: direct SELECT/INSERT/UPDATE/DELETE revoked — reads go strictly through get_360_aggregated_feedback()!
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.perf_feedback_360_responses FROM anon, authenticated;

CREATE POLICY perf_comp_read ON public.perf_competencies FOR SELECT TO authenticated USING (public.is_addon_enabled('performance_okrs'));
CREATE POLICY perf_comp_write ON public.perf_competencies FOR ALL TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('performance_okrs') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY perf_comp_ass_read ON public.perf_competency_assessments FOR SELECT TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()));
CREATE POLICY perf_comp_ass_write ON public.perf_competency_assessments FOR ALL TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND (public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()))
  WITH CHECK (public.is_addon_enabled('performance_okrs') AND (public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()));

-- PIPs strictly restricted: subject employee, assigned manager, HR, or Admin ONLY
CREATE POLICY perf_pips_select ON public.perf_pips FOR SELECT TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND (employee_id = auth.uid() OR manager_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()));
CREATE POLICY perf_pips_write ON public.perf_pips FOR ALL TO authenticated
  USING (public.is_addon_enabled('performance_okrs') AND (manager_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('performance_okrs') AND (manager_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()));

NOTIFY pgrst, 'reload schema';

COMMIT;
