-- Many offices are off only on some Saturdays (2nd and 4th, or 1st and 3rd). HR now picks, for any day,
-- which weeks of the month it is off. some_weeks_off is {"6": [2, 4]}: day of the week (0 is Sunday) to
-- the 1st to 5th time that day comes in the month.
BEGIN;

ALTER TABLE public.work_weeks ADD COLUMN IF NOT EXISTS some_weeks_off JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public._is_weekly_off(p_org UUID, p_branch UUID, p_day DATE)
RETURNS BOOLEAN AS $$
  SELECT EXTRACT(DOW FROM p_day)::smallint = ANY(public._weekly_offs_on(p_org, p_branch, p_day))
    OR (
      -- A branch with its own days off does not follow the company's.
      NOT EXISTS (SELECT 1 FROM public.branches b WHERE b.id = p_branch AND b.weekly_off_days IS NOT NULL)
      AND COALESCE((
        SELECT w.some_weeks_off -> EXTRACT(DOW FROM p_day)::int::text @> to_jsonb(CEIL(EXTRACT(DAY FROM p_day) / 7.0)::int)
        FROM public.work_weeks w WHERE w.organisation_id = p_org AND w.effective_from <= p_day ORDER BY w.effective_from DESC LIMIT 1), FALSE)
    );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public._is_weekly_off(UUID, UUID, DATE) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.my_work_week();
CREATE FUNCTION public.my_work_week()
RETURNS TABLE (effective_from DATE, weekly_off_days SMALLINT[], some_weeks_off JSONB) AS $$
  WITH me AS (
    SELECT p.organisation_id AS org, p.branch_id AS branch, (SELECT b.weekly_off_days FROM public.branches b WHERE b.id = p.branch_id) AS own
    FROM public.profiles p WHERE p.id = auth.uid() AND public.is_active_user()
  ), saved AS (
    SELECT w.effective_from, w.weekly_off_days, w.some_weeks_off FROM public.work_weeks w, me WHERE w.organisation_id = me.org AND me.own IS NULL
  )
  SELECT * FROM saved
  UNION ALL
  SELECT DATE '1900-01-01', public._weekly_offs_on(me.org, me.branch, DATE '1900-01-01'), '{}'::jsonb FROM me WHERE NOT EXISTS (SELECT 1 FROM saved)
  ORDER BY 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.my_work_week() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_work_week() TO authenticated;

DROP FUNCTION IF EXISTS public.set_work_week(SMALLINT[], DATE);
CREATE OR REPLACE FUNCTION public.set_work_week(p_weekly_off_days SMALLINT[], p_from DATE, p_some_weeks_off JSONB DEFAULT '{}'::jsonb)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Kolkata')::date;
  v_off SMALLINT[];
  v_some JSONB := '{}'::jsonb;
  v_day TEXT;
  v_weeks INT[];
BEGIN
  IF NOT public.is_hr() THEN RAISE EXCEPTION 'Only HR and admins can change the working days.'; END IF;
  IF p_from IS NULL OR p_from < date_trunc('month', v_today)::date THEN RAISE EXCEPTION 'The new working days can start this month or later, not in a month that is over.'; END IF;
  SELECT COALESCE(array_agg(DISTINCT d ORDER BY d), '{}') INTO v_off FROM unnest(p_weekly_off_days) d;
  IF NOT v_off <@ ARRAY[0,1,2,3,4,5,6]::smallint[] THEN RAISE EXCEPTION 'That is not a day of the week.'; END IF;

  FOR v_day IN SELECT jsonb_object_keys(COALESCE(p_some_weeks_off, '{}'::jsonb)) LOOP
    IF v_day !~ '^[0-6]$' THEN RAISE EXCEPTION 'That is not a day of the week.'; END IF;
    SELECT COALESCE(array_agg(DISTINCT x::int ORDER BY x::int), '{}') INTO v_weeks FROM jsonb_array_elements_text(p_some_weeks_off -> v_day) x;
    IF NOT v_weeks <@ ARRAY[1,2,3,4,5] THEN RAISE EXCEPTION 'Choose weeks from the 1st to the 5th.'; END IF;
    IF cardinality(v_weeks) = 0 OR v_day::smallint = ANY(v_off) THEN CONTINUE; END IF;
    IF cardinality(v_weeks) = 5 THEN v_off := v_off || v_day::smallint; CONTINUE; END IF;
    v_some := v_some || jsonb_build_object(v_day, to_jsonb(v_weeks));
  END LOOP;
  SELECT COALESCE(array_agg(d ORDER BY d), '{}') INTO v_off FROM unnest(v_off) d;
  IF cardinality(v_off) = 7 THEN RAISE EXCEPTION 'Choose at least one working day.'; END IF;

  -- The first change also keeps what applied until now.
  INSERT INTO public.work_weeks (organisation_id, effective_from, weekly_off_days, created_by)
  SELECT v_org, DATE '1900-01-01', public._weekly_offs_on(v_org, NULL, v_today), auth.uid()
  WHERE NOT EXISTS (SELECT 1 FROM public.work_weeks WHERE organisation_id = v_org);

  DELETE FROM public.work_weeks WHERE organisation_id = v_org AND effective_from >= p_from;
  INSERT INTO public.work_weeks (organisation_id, effective_from, weekly_off_days, some_weeks_off, created_by) VALUES (v_org, p_from, v_off, v_some, auth.uid());

  INSERT INTO public.org_settings (organisation_id, weekly_off_days, working_days_per_week)
  VALUES (v_org, v_off, 7 - cardinality(v_off))
  ON CONFLICT (organisation_id) DO UPDATE SET weekly_off_days = EXCLUDED.weekly_off_days, working_days_per_week = EXCLUDED.working_days_per_week, updated_at = NOW();

  -- Leave that nobody has decided yet is counted again. Decided leave keeps the days it was approved with.
  UPDATE public.leave_requests SET working_days_count = NULL WHERE organisation_id = v_org AND status = 'pending' AND end_date >= p_from;

  PERFORM public._write_audit_log('WORK_WEEK_CHANGED', 'org_settings', v_org::text, jsonb_build_object('weekly_off_days', v_off, 'some_weeks_off', v_some, 'from', p_from));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.set_work_week(SMALLINT[], DATE, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_work_week(SMALLINT[], DATE, JSONB) TO authenticated;

DO $do$
DECLARE
  v_def TEXT := pg_get_functiondef('public.calculate_leave_working_days(uuid, date, date, boolean, boolean, boolean, boolean)'::regprocedure);
  v_old TEXT := 'EXTRACT(DOW FROM g.d)::smallint = ANY(public._weekly_offs_on(v_org, v_branch, g.d::date))';
BEGIN
  IF position('_is_weekly_off' IN v_def) = 0 THEN
    IF position(v_old IN v_def) = 0 THEN RAISE EXCEPTION 'calculate_leave_working_days is not the version this migration expects.'; END IF;
    EXECUTE replace(v_def, v_old, 'public._is_weekly_off(v_org, v_branch, g.d::date)');
  END IF;
END $do$;

COMMIT;
