-- 083: Insights over time.
--
--  1. A task now remembers when it was finished. Before, only the last change of any kind was kept, so nobody could
--     say how much was finished in a week, or whether it was on time. The database writes the date, not the browser.
--     For tasks finished before this update: the day the history says so, else their last change.
--  2. get_work_insights() adds up tasks and attendance week by week for the Insights page. It has no rights of its
--     own: it counts only the rows the person asking may already read (a manager: their people and projects).

BEGIN;

ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

UPDATE public.tasks t SET completed_at = COALESCE(
  (SELECT max(a.created_at) FROM public.audit_logs a
   WHERE a.action = 'TASK_STATUS' AND a.entity_type = 'project' AND a.entity_id = t.project_id::text
     AND a.details->>'task_id' = t.id::text AND a.details->>'status' = 'completed'),
  t.updated_at, t.created_at)
WHERE t.status = 'completed' AND t.completed_at IS NULL;

CREATE OR REPLACE FUNCTION public.set_task_finished()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status <> 'completed' THEN NEW.completed_at := NULL;
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'completed' THEN NEW.completed_at := OLD.completed_at;
  -- An import can bring its own date. A signed-in person cannot.
  ELSIF TG_OP = 'INSERT' AND auth.uid() IS NULL THEN NEW.completed_at := COALESCE(NEW.completed_at, NEW.updated_at, NOW());
  ELSE NEW.completed_at := NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
REVOKE ALL ON FUNCTION public.set_task_finished() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS set_task_finished ON public.tasks;
CREATE TRIGGER set_task_finished BEFORE INSERT OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.set_task_finished();
CREATE INDEX IF NOT EXISTS idx_tasks_completed_at ON public.tasks (organisation_id, completed_at) WHERE completed_at IS NOT NULL;

/* p_weeks full weeks up to this one, and as many before them to compare with. Weeks start on Monday.
   SECURITY INVOKER on purpose: the row rules of tasks and attendance decide what is counted. */
CREATE OR REPLACE FUNCTION public.get_work_insights(p_weeks INT DEFAULT 12)
RETURNS JSONB AS $$
DECLARE
  v_zone TEXT := COALESCE((SELECT timezone FROM public.organisations WHERE id = public.current_org_id()), 'Asia/Kolkata');
  v_today DATE := (NOW() AT TIME ZONE v_zone)::date;
  v_from DATE := date_trunc('week', v_today)::date - 7 * (2 * LEAST(52, GREATEST(1, COALESCE(p_weeks, 12))) - 1);
BEGIN
  RETURN jsonb_build_object(
    'today', v_today,
    'added', COALESCE((SELECT jsonb_agg(row_to_json(x)) FROM (
      SELECT date_trunc('week', t.created_at AT TIME ZONE v_zone)::date AS week, count(*)::int AS tasks
      FROM public.tasks t
      WHERE t.organisation_id = public.current_org_id() AND t.project_id IS NOT NULL AND (t.created_at AT TIME ZONE v_zone)::date >= v_from
      GROUP BY 1 ORDER BY 1) x), '[]'::jsonb),
    'finished', COALESCE((SELECT jsonb_agg(row_to_json(x)) FROM (
      SELECT date_trunc('week', t.completed_at AT TIME ZONE v_zone)::date AS week, count(*)::int AS tasks,
             count(t.due_date)::int AS with_date,
             count(*) FILTER (WHERE (t.completed_at AT TIME ZONE v_zone)::date <= (t.due_date AT TIME ZONE v_zone)::date)::int AS on_time
      FROM public.tasks t
      WHERE t.organisation_id = public.current_org_id() AND t.project_id IS NOT NULL AND (t.completed_at AT TIME ZONE v_zone)::date >= v_from
      GROUP BY 1 ORDER BY 1) x), '[]'::jsonb),
    'attendance', COALESCE((SELECT jsonb_agg(row_to_json(x)) FROM (
      SELECT date_trunc('week', a.work_date)::date AS week, a.work_mode::text AS mode, count(*)::int AS days,
             count(*) FILTER (WHERE a.attendance_status = 'late')::int AS late,
             -- Only finished days count towards the hours; someone still at work has none yet.
             count(*) FILTER (WHERE a.status = 'completed' AND a.hours_worked > 0)::int AS hour_days,
             COALESCE(sum(a.hours_worked) FILTER (WHERE a.status = 'completed'), 0)::numeric AS hours
      FROM public.attendance_logs a
      WHERE a.organisation_id = public.current_org_id() AND a.work_date >= v_from AND a.work_date <= v_today AND a.attendance_status <> 'absent'
      GROUP BY 1, 2 ORDER BY 1, 2) x), '[]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.get_work_insights(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_work_insights(INT) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
