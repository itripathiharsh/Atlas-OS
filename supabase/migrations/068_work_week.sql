-- Which days the company works was fixed at Monday to Friday on every page, although leave and payroll
-- already read org_settings.weekly_off_days. HR can now change it. Each change has a start date, so a
-- Saturday before that date is still a day off and old leave and pay are not counted again.
BEGIN;

CREATE TABLE IF NOT EXISTS public.work_weeks (
  organisation_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  effective_from DATE NOT NULL,
  weekly_off_days SMALLINT[] NOT NULL CHECK (weekly_off_days <@ ARRAY[0,1,2,3,4,5,6]::smallint[] AND cardinality(weekly_off_days) < 7),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (organisation_id, effective_from)
);
ALTER TABLE public.work_weeks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS work_weeks_read ON public.work_weeks;
CREATE POLICY work_weeks_read ON public.work_weeks FOR SELECT TO authenticated
  USING (organisation_id = (SELECT public.current_org_id()));
REVOKE INSERT, UPDATE, DELETE ON public.work_weeks FROM anon, authenticated;

-- The days off (0 is Sunday) that apply on one date. A branch with its own days off keeps them.
CREATE OR REPLACE FUNCTION public._weekly_offs_on(p_org UUID, p_branch UUID, p_day DATE)
RETURNS SMALLINT[] AS $$
  SELECT COALESCE(
    (SELECT b.weekly_off_days FROM public.branches b WHERE b.id = p_branch),
    (SELECT w.weekly_off_days FROM public.work_weeks w WHERE w.organisation_id = p_org AND w.effective_from <= p_day ORDER BY w.effective_from DESC LIMIT 1),
    (SELECT s.weekly_off_days FROM public.org_settings s WHERE s.organisation_id = p_org),
    ARRAY[0, 6]::smallint[]);
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public._weekly_offs_on(UUID, UUID, DATE) FROM PUBLIC, anon, authenticated;

-- My working week, oldest first. The first row applies to everything before the second one.
CREATE OR REPLACE FUNCTION public.my_work_week()
RETURNS TABLE (effective_from DATE, weekly_off_days SMALLINT[]) AS $$
  WITH me AS (
    SELECT p.organisation_id AS org, p.branch_id AS branch, (SELECT b.weekly_off_days FROM public.branches b WHERE b.id = p.branch_id) AS own
    FROM public.profiles p WHERE p.id = auth.uid() AND public.is_active_user()
  ), saved AS (
    SELECT w.effective_from, w.weekly_off_days FROM public.work_weeks w, me WHERE w.organisation_id = me.org AND me.own IS NULL
  )
  SELECT * FROM saved
  UNION ALL
  SELECT DATE '1900-01-01', public._weekly_offs_on(me.org, me.branch, DATE '1900-01-01') FROM me WHERE NOT EXISTS (SELECT 1 FROM saved)
  ORDER BY 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.my_work_week() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_work_week() TO authenticated;

CREATE OR REPLACE FUNCTION public.set_work_week(p_weekly_off_days SMALLINT[], p_from DATE)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_today DATE := (NOW() AT TIME ZONE 'Asia/Kolkata')::date;
  v_off SMALLINT[];
BEGIN
  IF NOT public.is_hr() THEN RAISE EXCEPTION 'Only HR and admins can change the working days.'; END IF;
  SELECT COALESCE(array_agg(DISTINCT d ORDER BY d), '{}') INTO v_off FROM unnest(p_weekly_off_days) d;
  IF NOT v_off <@ ARRAY[0,1,2,3,4,5,6]::smallint[] THEN RAISE EXCEPTION 'That is not a day of the week.'; END IF;
  IF cardinality(v_off) = 7 THEN RAISE EXCEPTION 'Choose at least one working day.'; END IF;
  IF p_from IS NULL OR p_from < date_trunc('month', v_today)::date THEN RAISE EXCEPTION 'The new working days can start this month or later, not in a month that is over.'; END IF;

  -- The first change also keeps what applied until now.
  INSERT INTO public.work_weeks (organisation_id, effective_from, weekly_off_days, created_by)
  SELECT v_org, DATE '1900-01-01', public._weekly_offs_on(v_org, NULL, v_today), auth.uid()
  WHERE NOT EXISTS (SELECT 1 FROM public.work_weeks WHERE organisation_id = v_org);

  DELETE FROM public.work_weeks WHERE organisation_id = v_org AND effective_from >= p_from;
  INSERT INTO public.work_weeks (organisation_id, effective_from, weekly_off_days, created_by) VALUES (v_org, p_from, v_off, auth.uid());

  INSERT INTO public.org_settings (organisation_id, weekly_off_days, working_days_per_week)
  VALUES (v_org, v_off, 7 - cardinality(v_off))
  ON CONFLICT (organisation_id) DO UPDATE SET weekly_off_days = EXCLUDED.weekly_off_days, working_days_per_week = EXCLUDED.working_days_per_week, updated_at = NOW();

  -- Leave that nobody has decided yet is counted again. Decided leave keeps the days it was approved with.
  UPDATE public.leave_requests SET working_days_count = NULL WHERE organisation_id = v_org AND status = 'pending' AND end_date >= p_from;

  PERFORM public._write_audit_log('WORK_WEEK_CHANGED', 'org_settings', v_org::text, jsonb_build_object('weekly_off_days', v_off, 'from', p_from));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.set_work_week(SMALLINT[], DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_work_week(SMALLINT[], DATE) TO authenticated;

-- Waiting leave is counted again whenever it is touched, so the approver decides on the right number.
CREATE OR REPLACE FUNCTION public.set_leave_working_days()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' OR OLD.status = 'pending' OR NEW.start_date <> OLD.start_date OR NEW.end_date <> OLD.end_date OR NEW.is_half_day IS DISTINCT FROM OLD.is_half_day THEN
    NEW.working_days_count := public.calculate_leave_working_days(NEW.user_id, NEW.start_date, NEW.end_date, COALESCE(NEW.is_half_day, FALSE), TRUE, TRUE, FALSE);
  ELSIF auth.uid() IS NOT NULL THEN
    NEW.working_days_count := OLD.working_days_count;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Same counting as before, but the days off are looked up for each date.
CREATE OR REPLACE FUNCTION public.calculate_leave_working_days(
  p_user_id UUID,
  p_start DATE,
  p_end DATE,
  p_is_half_day BOOLEAN DEFAULT FALSE,
  p_exclude_holidays BOOLEAN DEFAULT TRUE,
  p_exclude_weekends BOOLEAN DEFAULT TRUE,
  p_sandwich BOOLEAN DEFAULT FALSE
)
RETURNS NUMERIC AS $$
DECLARE
  v_org UUID;
  v_branch UUID;
  v_count NUMERIC;
BEGIN
  IF p_end < p_start THEN RETURN 0; END IF;
  IF p_is_half_day AND p_start = p_end THEN RETURN 0.5; END IF;
  IF p_sandwich THEN RETURN (p_end - p_start + 1)::numeric; END IF;

  SELECT p.organisation_id, p.branch_id INTO v_org, v_branch FROM public.profiles p WHERE p.id = p_user_id;
  SELECT COUNT(*) INTO v_count
  FROM generate_series(p_start, p_end, INTERVAL '1 day') AS g(d)
  WHERE NOT (p_exclude_weekends AND EXTRACT(DOW FROM g.d)::smallint = ANY(public._weekly_offs_on(v_org, v_branch, g.d::date)))
    AND NOT (p_exclude_holidays AND EXISTS (
      SELECT 1 FROM public.holidays h
      WHERE h.organisation_id = v_org AND h.holiday_date = g.d::date
        AND (h.branch_id IS NULL OR h.branch_id = v_branch) AND h.holiday_type <> 'optional'));
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

COMMIT;
