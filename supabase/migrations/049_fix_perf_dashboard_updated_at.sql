-- ==============================================================================
-- 049_fix_perf_dashboard_updated_at.sql
-- Fixes missing `pg.updated_at` projection in get_perf_okrs_dashboard() subquery.
-- ==============================================================================

BEGIN;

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
               pg.progress, pg.start_date, pg.target_date, pg.updated_at,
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
               pip.title, pip.objectives, pip.expected_outcomes, pip.start_date, pip.review_date, pip.status, pip.progress_notes, pip.created_at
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

NOTIFY pgrst, 'reload schema';

COMMIT;
