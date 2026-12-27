-- 073: Performance page. Goals agree with their results, and every tab can be used:
-- HR can start reviews, feedback can be asked for, and a skill level can be recorded.
BEGIN;

-- --------------------------------------------------------------------------
-- 1. A goal with measured results always shows what the results add up to. The slider on the
--    other Performance page could set it to 100% while nothing on its list was done.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.progress_from_results(p_goal UUID)
RETURNS INT AS $$
  -- No results at all gives NULL, not 0.
  SELECT CASE WHEN count(*) > 0 THEN LEAST(100, GREATEST(0, ROUND(avg(progress_pct))))::int END FROM public.perf_key_results WHERE goal_id = p_goal;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.progress_from_results(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.goal_follows_results()
RETURNS TRIGGER AS $$
DECLARE
  v_real INT := public.progress_from_results(NEW.id);
BEGIN
  -- Without the add-on nobody can open the results, so the goal is moved by hand.
  IF v_real IS NULL OR NOT public.is_addon_enabled('performance_okrs', NEW.organisation_id) THEN RETURN NEW; END IF;
  IF auth.uid() IS NOT NULL AND NEW.progress IS DISTINCT FROM v_real AND NEW.progress IS DISTINCT FROM OLD.progress THEN
    RAISE EXCEPTION 'This goal is measured by its results. Update the results and its progress follows.';
  END IF;
  NEW.progress := v_real;
  NEW.status := CASE WHEN v_real >= 100 THEN 'completed' WHEN v_real < 40 THEN 'at_risk' ELSE 'on_track' END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.goal_follows_results() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_goal_follows_results ON public.performance_goals;
CREATE TRIGGER trg_goal_follows_results BEFORE UPDATE ON public.performance_goals
  FOR EACH ROW EXECUTE FUNCTION public.goal_follows_results();

-- Put right the ones that already disagree.
UPDATE public.performance_goals g
SET progress = r.pct, status = CASE WHEN r.pct >= 100 THEN 'completed' WHEN r.pct < 40 THEN 'at_risk' ELSE 'on_track' END
FROM (SELECT goal_id, LEAST(100, GREATEST(0, ROUND(avg(progress_pct))))::int AS pct FROM public.perf_key_results GROUP BY goal_id) r
WHERE r.goal_id = g.id AND g.progress IS DISTINCT FROM r.pct;

-- A goal added by mistake could never be removed. Its owner can while nothing is done on it; after that, HR.
DROP POLICY IF EXISTS goals_delete ON public.performance_goals;
CREATE POLICY goals_delete ON public.performance_goals FOR DELETE TO authenticated
  USING ((SELECT public.is_hr()) OR (owner_id = auth.uid() AND progress = 0));

-- --------------------------------------------------------------------------
-- 2. Review rounds. "Create cycle" only saved a name: no review was ever started by it.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.start_review_round(p_name TEXT, p_start DATE, p_end DATE, p_due DATE)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_name TEXT := btrim(COALESCE(p_name, ''));
  v_cycle UUID;
  v_days INT := p_end - p_start;
  v_started INT;
  v_skipped INT;
BEGIN
  IF NOT public.is_addon_enabled('performance_okrs', v_org) THEN RAISE EXCEPTION 'Performance & OKRs add-on is not enabled for this organisation.'; END IF;
  IF NOT public.is_hr() THEN RAISE EXCEPTION 'Only HR can start reviews.'; END IF;
  IF v_name = '' THEN RAISE EXCEPTION 'Give the review round a name.'; END IF;
  IF p_start IS NULL OR p_end IS NULL OR p_due IS NULL OR p_end < p_start THEN RAISE EXCEPTION 'The period must end after it starts.'; END IF;
  IF p_due < CURRENT_DATE - 1 THEN RAISE EXCEPTION 'The due date has already passed.'; END IF;
  IF EXISTS (SELECT 1 FROM public.perf_cycles WHERE organisation_id = v_org AND lower(name) = lower(v_name))
     OR EXISTS (SELECT 1 FROM public.performance_reviews WHERE organisation_id = v_org AND lower(cycle) = lower(v_name)) THEN
    RAISE EXCEPTION 'There is already a review round called %.', v_name;
  END IF;

  INSERT INTO public.perf_cycles (organisation_id, name, cadence, start_date, end_date, created_by)
  VALUES (v_org, v_name, CASE WHEN v_days BETWEEN 80 AND 100 THEN 'quarterly' WHEN v_days BETWEEN 170 AND 190 THEN 'half_yearly' WHEN v_days BETWEEN 355 AND 370 THEN 'annual' ELSE 'custom' END, p_start, p_end, auth.uid())
  RETURNING id INTO v_cycle;

  INSERT INTO public.performance_reviews (organisation_id, employee_id, reviewer_id, cycle, cycle_id, self_status, manager_status, due_date)
  SELECT v_org, p.id, m.id, v_name, v_cycle, 'pending', 'scheduled', p_due
  FROM public.profiles p
  JOIN public.profiles m ON m.id = p.manager_id AND m.account_status = 'active' AND m.organisation_id = v_org
  WHERE p.organisation_id = v_org AND p.account_status = 'active' AND p.role <> 'guest';
  GET DIAGNOSTICS v_started = ROW_COUNT;
  IF v_started = 0 THEN RAISE EXCEPTION 'Nobody has a manager set, so there is no one to write the reviews. Set managers in Organisation first.'; END IF;

  SELECT count(*)::int INTO v_skipped FROM public.profiles p
  WHERE p.organisation_id = v_org AND p.account_status = 'active' AND p.role <> 'guest'
    AND NOT EXISTS (SELECT 1 FROM public.performance_reviews r WHERE r.cycle_id = v_cycle AND r.employee_id = p.id);

  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
  SELECT v_org, r.employee_id, 'Your review has started: ' || left(v_name, 80), 'Write your part by ' || to_char(p_due, 'FMDD Mon') || '. Your manager writes theirs after that.', '/performance-okrs/reviews', 'performance', FALSE
  FROM public.performance_reviews r WHERE r.cycle_id = v_cycle;
  PERFORM public._write_audit_log('REVIEW_ROUND_STARTED', 'perf_cycles', v_cycle::TEXT, jsonb_build_object('name', v_name, 'reviews', v_started));
  RETURN jsonb_build_object('started', v_started, 'without_manager', v_skipped);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- --------------------------------------------------------------------------
-- 3. Asking for feedback, which had no way in, and who may read it. Any manager could read
--    feedback about anyone in the company; now it is the person, their own managers and HR.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ask_for_feedback(p_subject UUID, p_reviewers UUID[], p_role TEXT, p_anonymous BOOLEAN, p_due DATE DEFAULT NULL)
RETURNS UUID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_ids UUID[];
  v_req UUID;
  v_name TEXT;
BEGIN
  IF NOT public.is_addon_enabled('performance_okrs', v_org) THEN RAISE EXCEPTION 'Performance & OKRs add-on is not enabled for this organisation.'; END IF;
  IF NOT public.is_staff() OR NOT (p_subject IN (SELECT public.my_people()) OR public.is_hr()) THEN
    RAISE EXCEPTION 'You can ask for feedback about yourself or people who report to you.';
  END IF;
  SELECT name INTO v_name FROM public.profiles WHERE id = p_subject AND organisation_id = v_org AND role <> 'guest';
  IF v_name IS NULL THEN RAISE EXCEPTION 'That person is not in your company.'; END IF;
  SELECT array_agg(id) INTO v_ids FROM public.profiles
  WHERE id = ANY (p_reviewers) AND id <> p_subject AND organisation_id = v_org AND account_status = 'active' AND role <> 'guest';
  IF COALESCE(cardinality(v_ids), 0) = 0 THEN RAISE EXCEPTION 'Choose who to ask.'; END IF;
  IF p_anonymous AND cardinality(v_ids) < 3 THEN
    RAISE EXCEPTION 'Ask at least three people if their names are hidden. With fewer it is easy to guess who wrote it.';
  END IF;

  INSERT INTO public.perf_feedback_360_requests (organisation_id, subject_user_id, reviewer_role, is_anonymous, due_date, created_by)
  VALUES (v_org, p_subject, p_role, p_anonymous, p_due, auth.uid()) RETURNING id INTO v_req;
  INSERT INTO public.perf_feedback_360_assignments (organisation_id, request_id, reviewer_id) SELECT v_org, v_req, unnest(v_ids);
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
  SELECT v_org, u, 'Your feedback on ' || left(v_name, 80) || ' is wanted',
    CASE WHEN p_anonymous THEN 'Your name will not be saved.' ELSE 'They will see your name.' END, '/performance-okrs/feedback', 'performance', FALSE
  FROM unnest(v_ids) u WHERE u <> auth.uid();
  RETURN v_req;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP POLICY IF EXISTS perf_360_req_read ON public.perf_feedback_360_requests;
CREATE POLICY perf_360_req_read ON public.perf_feedback_360_requests FOR SELECT TO authenticated
  USING ((SELECT public.is_addon_enabled('performance_okrs')) AND (
    subject_user_id IN (SELECT public.my_people()) OR (SELECT public.sees_everyone())
    OR EXISTS (SELECT 1 FROM public.perf_feedback_360_assignments a WHERE a.request_id = perf_feedback_360_requests.id AND a.reviewer_id = auth.uid())
  ));
DROP POLICY IF EXISTS perf_360_req_write ON public.perf_feedback_360_requests;
CREATE POLICY perf_360_req_write ON public.perf_feedback_360_requests FOR ALL TO authenticated
  USING ((SELECT public.is_addon_enabled('performance_okrs')) AND (SELECT public.is_hr()))
  WITH CHECK ((SELECT public.is_addon_enabled('performance_okrs')) AND (SELECT public.is_hr()));
DROP POLICY IF EXISTS perf_360_asgn_write ON public.perf_feedback_360_assignments;
CREATE POLICY perf_360_asgn_write ON public.perf_feedback_360_assignments FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_addon_enabled('performance_okrs')) AND (SELECT public.is_hr()));

-- For nameless feedback, the time someone answered is not kept either.
CREATE OR REPLACE FUNCTION public.submit_360_feedback(p_request_id UUID, p_rating INT, p_strengths TEXT, p_improvements TEXT)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_req RECORD;
  v_asgn RECORD;
  v_replies INT;
BEGIN
  IF NOT public.is_addon_enabled('performance_okrs', v_org) THEN
    RAISE EXCEPTION 'Performance & OKRs add-on is not enabled for this organisation.';
  END IF;
  SELECT * INTO v_req FROM public.perf_feedback_360_requests WHERE id = p_request_id AND organisation_id = v_org;
  IF NOT FOUND OR v_req.status <> 'open' THEN RAISE EXCEPTION 'Feedback request not found or closed.'; END IF;

  SELECT * INTO v_asgn FROM public.perf_feedback_360_assignments
  WHERE request_id = p_request_id AND reviewer_id = auth.uid() AND organisation_id = v_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'You are not assigned as a reviewer for this 360 request.'; END IF;
  IF v_asgn.submitted THEN RAISE EXCEPTION 'Feedback already submitted for this request.'; END IF;
  IF p_rating IS NULL THEN RAISE EXCEPTION 'Choose a rating.'; END IF;

  INSERT INTO public.perf_feedback_360_responses (organisation_id, request_id, respondent_id, reviewer_role, rating, strengths, improvements, submitted_day)
  VALUES (v_org, p_request_id, CASE WHEN v_req.is_anonymous THEN NULL ELSE auth.uid() END, v_req.reviewer_role, p_rating, p_strengths, p_improvements, CURRENT_DATE);
  UPDATE public.perf_feedback_360_assignments
  SET submitted = TRUE, submitted_at = CASE WHEN v_req.is_anonymous THEN NULL ELSE NOW() END WHERE id = v_asgn.id;

  SELECT count(*)::int INTO v_replies FROM public.perf_feedback_360_responses WHERE request_id = p_request_id;
  IF NOT v_req.is_anonymous OR v_replies = 3 THEN
    INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
    VALUES (v_org, v_req.subject_user_id, 'There is new feedback for you', 'Read it on the Feedback tab.', '/performance-okrs/feedback', 'performance', FALSE);
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
UPDATE public.perf_feedback_360_assignments a SET submitted_at = NULL
FROM public.perf_feedback_360_requests r WHERE r.id = a.request_id AND r.is_anonymous AND a.submitted_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.get_360_aggregated_feedback(p_subject_user_id UUID DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_target UUID := COALESCE(p_subject_user_id, auth.uid());
BEGIN
  IF NOT public.is_addon_enabled('performance_okrs', v_org) THEN
    RAISE EXCEPTION 'Performance & OKRs add-on is not enabled for this organisation.';
  END IF;
  IF NOT (v_target IN (SELECT public.my_people()) OR public.sees_everyone()) THEN
    RAISE EXCEPTION 'Not authorised to view this feedback summary.';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'request_id', r.id, 'reviewer_role', r.reviewer_role, 'is_anonymous', r.is_anonymous,
      'asked_count', (SELECT count(*)::int FROM public.perf_feedback_360_assignments a WHERE a.request_id = r.id),
      'responses_count', n.replies,
      -- One or two nameless replies give away who wrote them, so they wait for a third.
      'waiting_for_more', r.is_anonymous AND n.replies < 3,
      'avg_rating', CASE WHEN r.is_anonymous AND n.replies < 3 THEN NULL ELSE n.rating END,
      'items', CASE WHEN r.is_anonymous AND n.replies < 3 THEN '[]'::jsonb ELSE COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'rating', fr.rating, 'strengths', fr.strengths, 'improvements', fr.improvements,
          'submitted_day', CASE WHEN r.is_anonymous THEN NULL ELSE fr.submitted_day END,
          'respondent_name', CASE WHEN r.is_anonymous THEN 'Anonymous' ELSE COALESCE((SELECT name FROM public.profiles WHERE id = fr.respondent_id), 'Reviewer') END
        ) ORDER BY fr.id)
        FROM public.perf_feedback_360_responses fr WHERE fr.request_id = r.id
      ), '[]'::jsonb) END
    ) ORDER BY r.created_at DESC)
    FROM public.perf_feedback_360_requests r
    CROSS JOIN LATERAL (SELECT count(*)::int AS replies, ROUND(avg(fr.rating)::numeric, 1) AS rating FROM public.perf_feedback_360_responses fr WHERE fr.request_id = r.id) n
    WHERE r.organisation_id = v_org AND r.subject_user_id = v_target
  ), '[]'::jsonb);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- "Them and their manager" was readable by every manager.
DROP POLICY IF EXISTS perf_cfb_read ON public.perf_continuous_feedback;
CREATE POLICY perf_cfb_read ON public.perf_continuous_feedback FOR SELECT TO authenticated
  USING ((SELECT public.is_addon_enabled('performance_okrs')) AND (
    from_user_id = auth.uid() OR to_user_id = auth.uid()
    OR (visibility = 'public' AND (SELECT public.is_staff()))
    OR (visibility = 'manager_and_employee' AND ((SELECT public.is_hr()) OR to_user_id IN (SELECT public.my_people())))
  ));

CREATE OR REPLACE FUNCTION public.tell_person_about_feedback()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
  VALUES (NEW.organisation_id, NEW.to_user_id, COALESCE((SELECT name FROM public.profiles WHERE id = NEW.from_user_id), 'A colleague') || ' left you feedback', 'Read it on the Feedback tab.', '/performance-okrs/feedback', 'performance', FALSE);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.tell_person_about_feedback() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tell_person_about_feedback ON public.perf_continuous_feedback;
CREATE TRIGGER trg_tell_person_about_feedback AFTER INSERT ON public.perf_continuous_feedback
  FOR EACH ROW EXECUTE FUNCTION public.tell_person_about_feedback();

-- --------------------------------------------------------------------------
-- 4. Skill levels: one current level per person and skill. A second record would have left the old gap on the list.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_skill_level(p_user UUID, p_competency UUID, p_level INT)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_expected INT;
  v_keep UUID;
BEGIN
  IF NOT public.is_addon_enabled('performance_okrs', v_org) THEN RAISE EXCEPTION 'Performance & OKRs add-on is not enabled for this organisation.'; END IF;
  IF p_user = auth.uid() THEN RAISE EXCEPTION 'Your manager or HR records your skill level.'; END IF;
  IF NOT (public.is_hr() OR p_user IN (SELECT public.my_people())) THEN RAISE EXCEPTION 'You can only do this for people who report to you.'; END IF;
  IF p_level IS NULL OR p_level NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Choose a level from 1 to 5.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user AND organisation_id = v_org) THEN RAISE EXCEPTION 'That person is not in your company.'; END IF;
  SELECT expected_level INTO v_expected FROM public.perf_competencies WHERE id = p_competency AND organisation_id = v_org;
  IF v_expected IS NULL THEN RAISE EXCEPTION 'That skill is no longer on the list.'; END IF;

  SELECT id INTO v_keep FROM public.perf_competency_assessments
  WHERE user_id = p_user AND competency_id = p_competency AND organisation_id = v_org ORDER BY assessed_at DESC LIMIT 1;
  IF v_keep IS NULL THEN
    INSERT INTO public.perf_competency_assessments (organisation_id, user_id, competency_id, assessor_id, current_level, expected_level)
    VALUES (v_org, p_user, p_competency, auth.uid(), p_level, v_expected);
  ELSE
    UPDATE public.perf_competency_assessments SET current_level = p_level, expected_level = v_expected, assessor_id = auth.uid(), assessed_at = NOW() WHERE id = v_keep;
    DELETE FROM public.perf_competency_assessments WHERE user_id = p_user AND competency_id = p_competency AND organisation_id = v_org AND id <> v_keep;
  END IF;
  PERFORM public._write_audit_log('SKILL_LEVEL_SET', 'perf_competency_assessments', p_user::TEXT, jsonb_build_object('competency_id', p_competency, 'level', p_level));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- --------------------------------------------------------------------------
-- 5. The page's data. Your own goals come first, so a big company's list cannot push them out.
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
               pg.progress, pg.start_date, pg.target_date, pg.updated_at, pg.key_results,
               COALESCE((SELECT jsonb_agg(row_to_json(kr) ORDER BY kr.created_at) FROM public.perf_key_results kr WHERE kr.goal_id = pg.id), '[]'::jsonb) AS krs
        FROM public.performance_goals pg
        JOIN public.profiles p ON p.id = pg.owner_id
        WHERE pg.organisation_id = v_org
          AND (v_all OR COALESCE(pg.goal_level, 'individual') <> 'individual' OR pg.owner_id = ANY (v_team))
        ORDER BY (pg.owner_id = auth.uid()) DESC, (COALESCE(pg.goal_level, 'individual') <> 'individual') DESC, pg.updated_at DESC
        LIMIT 300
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
        ORDER BY (pr.employee_id = auth.uid()) DESC, (pr.reviewer_id = auth.uid()) DESC, pr.due_date DESC NULLS LAST, pe.name
        LIMIT 300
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
    -- Feedback asked about other people: how many have answered, never who.
    'team_360', COALESCE((
      SELECT jsonb_agg(row_to_json(t) ORDER BY t.created_at DESC) FROM (
        SELECT r.id AS request_id, r.subject_user_id, sp.name AS subject_name, r.reviewer_role, r.is_anonymous, r.due_date, r.created_at,
               (SELECT count(*)::int FROM public.perf_feedback_360_assignments a WHERE a.request_id = r.id) AS asked_count,
               (SELECT count(*)::int FROM public.perf_feedback_360_assignments a WHERE a.request_id = r.id AND a.submitted) AS replied_count
        FROM public.perf_feedback_360_requests r
        JOIN public.profiles sp ON sp.id = r.subject_user_id
        WHERE r.organisation_id = v_org AND r.subject_user_id <> auth.uid() AND (v_all OR r.subject_user_id = ANY (v_team))
        ORDER BY r.created_at DESC LIMIT 50
      ) t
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

DO $$
DECLARE v_f TEXT;
BEGIN
  FOREACH v_f IN ARRAY ARRAY['start_review_round(TEXT, DATE, DATE, DATE)', 'ask_for_feedback(UUID, UUID[], TEXT, BOOLEAN, DATE)', 'set_skill_level(UUID, UUID, INT)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', v_f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', v_f);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
