-- 074: Fixes from checking the logic of every page.
--
--  1. Tasks and projects may have no due date. Leaving it empty used to save "today" (tasks) or "in 30 days" (projects).
--  2. Decision and document codes are the next free number, and belong to one company.
--  3. Every kind of leave can be asked for and has its own balance; HR's yearly days reach everyone, new joiners too.
--  4. A holiday or day off is never "late".
--  5. The approver hears about a request, and the person who asked hears the answer, whichever page is used.
--  6. People Intelligence counts absence, exits and headcount from real records and respects the dates chosen.

-- New enum values cannot be used in the transaction that adds them. Nothing below uses them as enum values.
ALTER TYPE public.leave_type ADD VALUE IF NOT EXISTS 'comp_off';
ALTER TYPE public.leave_type ADD VALUE IF NOT EXISTS 'maternity';
ALTER TYPE public.leave_type ADD VALUE IF NOT EXISTS 'paternity';
ALTER TYPE public.leave_type ADD VALUE IF NOT EXISTS 'bereavement';

BEGIN;

-- --------------------------------------------------------------------------
-- 1. No due date means no due date
-- --------------------------------------------------------------------------
ALTER TABLE public.tasks ALTER COLUMN due_date DROP NOT NULL;
ALTER TABLE public.projects ALTER COLUMN deadline DROP NOT NULL;

-- --------------------------------------------------------------------------
-- 2. Codes: DEC-103 comes after DEC-102
-- --------------------------------------------------------------------------
ALTER TABLE public.decisions DROP CONSTRAINT IF EXISTS decisions_code_key;
ALTER TABLE public.knowledge_documents DROP CONSTRAINT IF EXISTS knowledge_documents_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS decisions_org_code_key ON public.decisions (organisation_id, code);
CREATE UNIQUE INDEX IF NOT EXISTS knowledge_documents_org_code_key ON public.knowledge_documents (organisation_id, code);

CREATE OR REPLACE FUNCTION public.next_record_code(p_table TEXT, p_prefix TEXT)
RETURNS TEXT AS $$
DECLARE
  v_n INT;
BEGIN
  IF NOT public.is_staff() THEN RAISE EXCEPTION 'Only staff can add this.'; END IF;
  IF p_table NOT IN ('decisions', 'knowledge_documents') OR p_prefix !~ '^[A-Z]{2,6}$' THEN RAISE EXCEPTION 'Unknown code.'; END IF;
  EXECUTE format('SELECT COALESCE(MAX(substring(code FROM %L)::int), 100) + 1 FROM public.%I WHERE organisation_id = $1', '^' || p_prefix || '-([0-9]{1,8})$', p_table)
    INTO v_n USING public.current_org_id();
  RETURN p_prefix || '-' || v_n;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.next_record_code(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_record_code(TEXT, TEXT) TO authenticated;

-- --------------------------------------------------------------------------
-- 3. Leave
-- --------------------------------------------------------------------------
ALTER TABLE public.leave_balances DROP CONSTRAINT IF EXISTS leave_balances_leave_type_check;
ALTER TABLE public.leave_balances ADD CONSTRAINT leave_balances_leave_type_check
  CHECK (leave_type IN ('annual', 'sick', 'casual', 'unpaid', 'comp_off', 'maternity', 'paternity', 'bereavement'));

-- Maternity, paternity, bereavement and comp off were taken from other balances. Each kind now has its own.
CREATE OR REPLACE FUNCTION public.adjust_leave_balance(p_user_id UUID, p_leave_type_code TEXT, p_days NUMERIC, p_entry_type TEXT, p_reason TEXT)
RETURNS NUMERIC AS $$
DECLARE
  v_org UUID := public.current_org_id_or_default();
  v_uid UUID := auth.uid();
  v_bal NUMERIC(6,2);
BEGIN
  IF v_uid IS NOT NULL AND NOT public.is_hr() THEN
    RAISE EXCEPTION 'Only HR or administrators can adjust leave balances.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id AND organisation_id = v_org) THEN RAISE EXCEPTION 'That person is not in your organisation.'; END IF;

  INSERT INTO public.leave_balances (organisation_id, user_id, leave_type, total_days, used_days, pending_days)
  VALUES (v_org, p_user_id, p_leave_type_code, 0, 0, 0)
  ON CONFLICT (user_id, leave_type) DO NOTHING;

  IF p_entry_type IN ('leave_debit', 'encashment', 'lapse') THEN
    UPDATE public.leave_balances SET used_days = used_days + ABS(p_days)
    WHERE user_id = p_user_id AND leave_type = p_leave_type_code RETURNING (total_days - used_days) INTO v_bal;
  ELSIF p_entry_type = 'leave_reversal' THEN
    UPDATE public.leave_balances SET used_days = GREATEST(0, used_days - ABS(p_days))
    WHERE user_id = p_user_id AND leave_type = p_leave_type_code RETURNING (total_days - used_days) INTO v_bal;
  ELSE
    UPDATE public.leave_balances SET total_days = total_days + p_days
    WHERE user_id = p_user_id AND leave_type = p_leave_type_code RETURNING (total_days - used_days) INTO v_bal;
  END IF;

  INSERT INTO public.leave_balance_ledger (organisation_id, user_id, leave_type_code, entry_type, days, balance_after, reason, actor_id)
  VALUES (v_org, p_user_id, p_leave_type_code, p_entry_type, p_days, COALESCE(v_bal, 0), p_reason, v_uid);

  PERFORM public._write_audit_log('LEAVE_BALANCE_ADJUSTED', 'leave_balance', p_user_id::text, jsonb_build_object('type', p_leave_type_code, 'days', p_days, 'entry_type', p_entry_type, 'reason', p_reason));
  RETURN COALESCE(v_bal, 0);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.sync_leave_balance_on_decision()
RETURNS TRIGGER AS $$
DECLARE
  v_days NUMERIC(5,2);
  v_type TEXT := NEW.leave_type::text;
  v_bal NUMERIC(6,2);
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  v_days := COALESCE(NEW.working_days_count, public.calculate_leave_working_days(NEW.user_id, NEW.start_date, NEW.end_date, NEW.is_half_day, TRUE, TRUE, FALSE));

  IF OLD.status = 'pending' AND NEW.status = 'approved' THEN
    INSERT INTO public.leave_balances (organisation_id, user_id, leave_type, total_days, used_days, pending_days)
    VALUES (NEW.organisation_id, NEW.user_id, v_type, 0, 0, 0)
    ON CONFLICT (user_id, leave_type) DO NOTHING;

    UPDATE public.leave_balances SET used_days = used_days + v_days
    WHERE user_id = NEW.user_id AND leave_type = v_type RETURNING (total_days - used_days) INTO v_bal;

    INSERT INTO public.leave_balance_ledger (organisation_id, user_id, leave_type_code, entry_type, days, balance_after, reference_type, reference_id, reason, actor_id)
    VALUES (NEW.organisation_id, NEW.user_id, COALESCE(NEW.leave_type_code, v_type), 'leave_debit', -v_days, COALESCE(v_bal, 0), 'leave_request', NEW.id::text, 'Leave approved', auth.uid());
  ELSIF OLD.status = 'approved' AND NEW.status = 'cancelled' THEN
    UPDATE public.leave_balances SET used_days = GREATEST(0, used_days - v_days)
    WHERE user_id = NEW.user_id AND leave_type = v_type RETURNING (total_days - used_days) INTO v_bal;

    INSERT INTO public.leave_balance_ledger (organisation_id, user_id, leave_type_code, entry_type, days, balance_after, reference_type, reference_id, reason, actor_id)
    VALUES (NEW.organisation_id, NEW.user_id, COALESCE(NEW.leave_type_code, v_type), 'leave_reversal', v_days, COALESCE(v_bal, 0), 'leave_request', NEW.id::text, 'Approved leave cancelled', auth.uid());
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Nobody can ask for more days than they have. Kinds of leave with no yearly days are agreed with HR instead.
CREATE OR REPLACE FUNCTION public.check_leave_balance()
RETURNS TRIGGER AS $$
DECLARE
  v_total NUMERIC;
  v_left NUMERIC;
BEGIN
  IF auth.uid() IS NULL OR NEW.status <> 'pending' THEN RETURN NEW; END IF;
  IF NEW.working_days_count = 0 THEN RAISE EXCEPTION 'These days are already days off or holidays, so no leave is needed.'; END IF;
  IF NEW.leave_type::text = 'unpaid' THEN RETURN NEW; END IF;
  SELECT total_days, total_days - used_days INTO v_total, v_left FROM public.leave_balances WHERE user_id = NEW.user_id AND leave_type = NEW.leave_type::text;
  IF COALESCE(v_total, 0) <= 0 THEN RETURN NEW; END IF;
  SELECT v_left - COALESCE(SUM(l.working_days_count), 0) INTO v_left FROM public.leave_requests l
  WHERE l.user_id = NEW.user_id AND l.leave_type::text = NEW.leave_type::text AND l.status = 'pending' AND l.id <> NEW.id;
  IF NEW.working_days_count > v_left THEN
    RAISE EXCEPTION 'You have % day(s) of this leave left, counting requests that are still waiting. This request needs %. Ask for fewer days, or use unpaid leave for the rest.', trim_scale(GREATEST(v_left, 0)), trim_scale(NEW.working_days_count);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.check_leave_balance() FROM PUBLIC, anon, authenticated;
-- Runs after trg_set_leave_working_days (name order), which counts the days.
DROP TRIGGER IF EXISTS zz_check_leave_balance ON public.leave_requests;
CREATE TRIGGER zz_check_leave_balance BEFORE INSERT ON public.leave_requests FOR EACH ROW EXECUTE FUNCTION public.check_leave_balance();

-- Someone who joins during the year gets the share for the months that are left, to the nearest half day.
CREATE OR REPLACE FUNCTION public._leave_share(p_days NUMERIC, p_joined DATE)
RETURNS NUMERIC AS $$
  SELECT CASE WHEN p_joined IS NULL OR p_joined < date_trunc('year', (NOW() AT TIME ZONE 'Asia/Kolkata'))::date THEN p_days
    ELSE trim_scale(ROUND(p_days * (13 - EXTRACT(MONTH FROM p_joined)) / 12 * 2) / 2) END;
$$ LANGUAGE sql STABLE;
REVOKE ALL ON FUNCTION public._leave_share(NUMERIC, DATE) FROM PUBLIC, anon, authenticated;

-- "Save policy" stored a row that nothing read. HR now sets the days in a year for one kind of leave and everybody's balance follows.
CREATE OR REPLACE FUNCTION public.set_yearly_leave(p_leave_type_code TEXT, p_days NUMERIC)
RETURNS INT AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_type public.leave_types;
  v_old NUMERIC;
  v_change NUMERIC;
  v_bal NUMERIC;
  v_count INT := 0;
  r RECORD;
BEGIN
  IF NOT public.is_hr() THEN RAISE EXCEPTION 'Only HR and admins can set the days in a year.'; END IF;
  IF p_days IS NULL OR p_days < 0 OR p_days > 366 THEN RAISE EXCEPTION 'Days in a year must be between 0 and 366.'; END IF;
  SELECT * INTO v_type FROM public.leave_types WHERE organisation_id = v_org AND code = p_leave_type_code;
  IF v_type.id IS NULL OR v_type.code NOT IN ('annual', 'casual', 'sick') THEN RAISE EXCEPTION 'That kind of leave has no yearly days. Add days for one person instead.'; END IF;

  SELECT annual_entitlement INTO v_old FROM public.leave_policies WHERE organisation_id = v_org AND leave_type_id = v_type.id AND active ORDER BY effective_from DESC, id LIMIT 1;
  UPDATE public.leave_policies SET active = FALSE WHERE organisation_id = v_org AND leave_type_id = v_type.id AND active;
  INSERT INTO public.leave_policies (organisation_id, leave_type_id, name, accrual_frequency, annual_entitlement)
  VALUES (v_org, v_type.id, v_type.name, 'annual', p_days);

  FOR r IN
    SELECT p.id, p.joined_date, b.total_days FROM public.profiles p
    LEFT JOIN public.leave_balances b ON b.user_id = p.id AND b.leave_type = p_leave_type_code
    WHERE p.organisation_id = v_org AND p.role <> 'guest' AND p.account_status = 'active'
  LOOP
    -- Balances HR has corrected by hand keep that correction: only the difference is added.
    -- When no yearly days were ever set, this number becomes the total.
    v_change := public._leave_share(p_days, r.joined_date) - CASE WHEN r.total_days IS NULL THEN 0 ELSE COALESCE(public._leave_share(v_old, r.joined_date), r.total_days) END;
    IF v_change = 0 THEN CONTINUE; END IF;
    INSERT INTO public.leave_balances AS b (organisation_id, user_id, leave_type, total_days, used_days, pending_days)
    VALUES (v_org, r.id, p_leave_type_code, v_change, 0, 0)
    ON CONFLICT (user_id, leave_type) DO UPDATE SET total_days = GREATEST(0, b.total_days + v_change)
    RETURNING total_days - used_days INTO v_bal;
    INSERT INTO public.leave_balance_ledger (organisation_id, user_id, leave_type_code, entry_type, days, balance_after, reason, actor_id)
    VALUES (v_org, r.id, p_leave_type_code, 'accrual', v_change, v_bal, 'Yearly days set to ' || trim_scale(p_days), auth.uid());
    v_count := v_count + 1;
  END LOOP;
  PERFORM public._write_audit_log('YEARLY_LEAVE_SET', 'leave_policy', v_type.id::text, jsonb_build_object('type', p_leave_type_code, 'days', p_days, 'people', v_count));
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.set_yearly_leave(TEXT, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_yearly_leave(TEXT, NUMERIC) TO authenticated;

-- A new joiner starts with their share. Until now they had no leave at all.
CREATE OR REPLACE FUNCTION public.give_yearly_leave()
RETURNS TRIGGER AS $$
BEGIN
  WITH added AS (
    INSERT INTO public.leave_balances (organisation_id, user_id, leave_type, total_days, used_days, pending_days)
    SELECT NEW.organisation_id, NEW.profile_id, t.code, public._leave_share(lp.annual_entitlement, NEW.joining_date), 0, 0
    FROM public.leave_policies lp JOIN public.leave_types t ON t.id = lp.leave_type_id
    WHERE lp.organisation_id = NEW.organisation_id AND lp.active AND lp.annual_entitlement > 0 AND t.code IN ('annual', 'casual', 'sick')
    ON CONFLICT (user_id, leave_type) DO NOTHING
    RETURNING organisation_id, user_id, leave_type, total_days
  )
  INSERT INTO public.leave_balance_ledger (organisation_id, user_id, leave_type_code, entry_type, days, balance_after, reason)
  SELECT organisation_id, user_id, leave_type, 'opening', total_days, total_days, 'Leave for the rest of this year' FROM added;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.give_yearly_leave() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_give_yearly_leave ON public.employees;
CREATE TRIGGER trg_give_yearly_leave AFTER INSERT ON public.employees FOR EACH ROW EXECUTE FUNCTION public.give_yearly_leave();

-- Old leave without a day count was shown in calendar days. Decided leave is locked, so the lock is lifted for this one update.
ALTER TABLE public.leave_requests DISABLE TRIGGER trg_enforce_leave_rules;
UPDATE public.leave_requests SET working_days_count = public.calculate_leave_working_days(user_id, start_date, end_date, COALESCE(is_half_day, FALSE)) WHERE working_days_count IS NULL;
ALTER TABLE public.leave_requests ENABLE TRIGGER trg_enforce_leave_rules;

-- Companies that already have balances but no usable policy: write down the days most of their people have,
-- so that the first change HR makes is counted from there and not added on top.
UPDATE public.leave_policies lp SET active = FALSE
WHERE active AND EXISTS (SELECT 1 FROM public.leave_types t JOIN public.leave_balances b ON b.leave_type = t.code AND b.organisation_id = t.organisation_id WHERE t.id = lp.leave_type_id);
INSERT INTO public.leave_policies (organisation_id, leave_type_id, name, accrual_frequency, annual_entitlement)
SELECT t.organisation_id, t.id, t.name, 'annual', m.days
FROM public.leave_types t
JOIN LATERAL (SELECT mode() WITHIN GROUP (ORDER BY b.total_days) AS days FROM public.leave_balances b WHERE b.organisation_id = t.organisation_id AND b.leave_type = t.code) m ON m.days > 0
WHERE t.code IN ('annual', 'casual', 'sick');

-- --------------------------------------------------------------------------
-- 4. Nobody is late on a holiday or a day off
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.not_late_on_day_off()
RETURNS TRIGGER AS $$
BEGIN
  IF COALESCE(NEW.late_minutes, 0) > 0 AND public.calculate_leave_working_days(NEW.user_id, NEW.work_date, NEW.work_date) = 0 THEN
    NEW.late_minutes := 0;
    IF NEW.attendance_status = 'late' THEN NEW.attendance_status := 'present'; END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.not_late_on_day_off() FROM PUBLIC, anon, authenticated;
-- Runs after zz_mark_attendance_day (name order).
DROP TRIGGER IF EXISTS zzz_not_late_on_day_off ON public.attendance_logs;
CREATE TRIGGER zzz_not_late_on_day_off BEFORE INSERT OR UPDATE ON public.attendance_logs FOR EACH ROW EXECUTE FUNCTION public.not_late_on_day_off();

-- --------------------------------------------------------------------------
-- 5. Approvals tell people
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._request_words(p_type TEXT, p JSONB)
RETURNS TABLE (what TEXT, detail TEXT) AS $$
  SELECT
    CASE p_type
      WHEN 'leave_request' THEN CASE p->>'leave_type' WHEN 'annual' THEN 'Earned leave' WHEN 'casual' THEN 'Casual leave' WHEN 'sick' THEN 'Sick leave'
        WHEN 'comp_off' THEN 'Comp off' WHEN 'maternity' THEN 'Maternity leave' WHEN 'paternity' THEN 'Paternity leave'
        WHEN 'bereavement' THEN 'Bereavement leave' WHEN 'unpaid' THEN 'Unpaid leave' ELSE 'Leave' END
      WHEN 'expense_claim' THEN 'Expense'
      WHEN 'overtime_request' THEN 'Overtime'
      ELSE 'Attendance correction' END,
    CASE p_type
      WHEN 'leave_request' THEN to_char((p->>'start_date')::date, 'FMDD Mon YYYY')
        || CASE WHEN p->>'end_date' <> p->>'start_date' THEN ' to ' || to_char((p->>'end_date')::date, 'FMDD Mon YYYY') ELSE '' END
      WHEN 'expense_claim' THEN concat_ws(', ', p->>'title', '₹' || to_char((p->>'amount')::numeric, 'FM99,99,99,99,990'))
      ELSE to_char((p->>'work_date')::date, 'FMDD Mon YYYY') END;
$$ LANGUAGE sql STABLE;
REVOKE ALL ON FUNCTION public._request_words(TEXT, JSONB) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._tell_approver(p_instance UUID)
RETURNS VOID AS $$
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
  SELECT i.organisation_id, s.assigned_approver_id, w.what || ' to approve: ' || COALESCE(p.name, 'someone in your team'), COALESCE(w.detail, ''), '/approvals', 'approval_waiting', FALSE,
    'approval_waiting:' || i.id || ':' || s.step_order
  FROM public.workflow_instances i
  JOIN public.workflow_step_actions s ON s.instance_id = i.id AND s.step_order = i.current_step_order AND s.decision = 'pending'
  LEFT JOIN public.profiles p ON p.id = i.requester_id
  CROSS JOIN LATERAL public._request_words(i.entity_type, i.payload) w
  WHERE i.id = p_instance AND i.status IN ('pending', 'escalated') AND s.assigned_approver_id IS NOT NULL AND s.assigned_approver_id <> i.requester_id
    AND i.entity_type IN ('leave_request', 'overtime_request', 'attendance_regularisation', 'expense_claim')
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public._tell_approver(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tell_first_approver()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM public._tell_approver(NEW.instance_id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.tell_first_approver() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tell_first_approver ON public.workflow_step_actions;
CREATE TRIGGER trg_tell_first_approver AFTER INSERT ON public.workflow_step_actions FOR EACH ROW EXECUTE FUNCTION public.tell_first_approver();

CREATE OR REPLACE FUNCTION public.tell_about_decision()
RETURNS TRIGGER AS $$
DECLARE
  v_what TEXT;
  v_detail TEXT;
  v_comment TEXT;
BEGIN
  IF NEW.entity_type NOT IN ('leave_request', 'overtime_request', 'attendance_regularisation', 'expense_claim') THEN RETURN NEW; END IF;
  IF NEW.current_step_order <> OLD.current_step_order THEN PERFORM public._tell_approver(NEW.id); END IF;
  IF NEW.status = OLD.status OR NEW.status NOT IN ('approved', 'rejected') OR NEW.requester_id = auth.uid() THEN RETURN NEW; END IF;

  SELECT what, detail INTO v_what, v_detail FROM public._request_words(NEW.entity_type, NEW.payload);
  -- Answered in the inbox the reason is on the step; answered on the request's own page it is on the request.
  SELECT comment INTO v_comment FROM public.workflow_step_actions WHERE instance_id = NEW.id AND decision = NEW.status ORDER BY decided_at DESC NULLS LAST LIMIT 1;
  IF v_comment IS NULL THEN
    CASE NEW.entity_type
      WHEN 'leave_request' THEN SELECT review_comment INTO v_comment FROM public.leave_requests WHERE id::text = NEW.entity_id;
      WHEN 'expense_claim' THEN SELECT review_comment INTO v_comment FROM public.expense_claims WHERE id::text = NEW.entity_id;
      WHEN 'attendance_regularisation' THEN SELECT review_comment INTO v_comment FROM public.attendance_regularisations WHERE id::text = NEW.entity_id;
      ELSE NULL;
    END CASE;
  END IF;
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
  VALUES (NEW.organisation_id, NEW.requester_id, v_what || CASE NEW.status WHEN 'approved' THEN ' approved' ELSE ' declined' END,
    left(concat_ws('. ', NULLIF(v_detail, ''), NULLIF(btrim(v_comment), '')), 500),
    CASE NEW.entity_type WHEN 'leave_request' THEN '/leave' WHEN 'expense_claim' THEN '/expenses' ELSE '/attendance' END,
    CASE NEW.entity_type WHEN 'leave_request' THEN 'leave' WHEN 'expense_claim' THEN 'expense' ELSE 'attendance' END || '_' || NEW.status, FALSE,
    'answered:' || NEW.id)
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.tell_about_decision() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tell_about_decision ON public.workflow_instances;
CREATE TRIGGER trg_tell_about_decision AFTER UPDATE OF status, current_step_order ON public.workflow_instances FOR EACH ROW EXECUTE FUNCTION public.tell_about_decision();

-- --------------------------------------------------------------------------
-- 6. People Intelligence
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_people_intelligence_dashboard(
  p_dept_id UUID DEFAULT NULL,
  p_branch_id UUID DEFAULT NULL,
  p_from_date DATE DEFAULT (CURRENT_DATE - 180),
  p_to_date DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  -- The other dashboards call this with empty dates, which matched nothing.
  v_from DATE := COALESCE(p_from_date, CURRENT_DATE - 180);
  v_to DATE := COALESCE(p_to_date, CURRENT_DATE);
  v_gone CONSTANT TEXT[] := ARRAY['exited', 'retired', 'terminated'];
  v_total INT := 0;
  v_active INT := 0;
  v_joiners INT := 0;
  v_exits INT := 0;
  v_vol_exits INT := 0;
  v_invol_exits INT := 0;
  v_att_total INT := 0;
  v_att_absent NUMERIC := 0;
  v_attrition NUMERIC := 0;
  v_absent_rate NUMERIC := 0;
  v_mgr_ratio NUMERIC := 0;
  v_insights JSONB := '[]'::jsonb;
  v_pulse_on BOOLEAN := public.is_addon_enabled('pulse', v_org);
  v_depts JSONB;
  v_branches JSONB;
  v_emp_types JSONB;
  v_tenure JSONB;
  v_leave_util JSONB;
BEGIN
  IF NOT public.is_addon_enabled('people_intelligence', v_org) THEN
    RAISE EXCEPTION 'People Intelligence add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Restricted: HR, CEO, or Admin access required for People Intelligence.';
  END IF;

  SELECT
    count(*) FILTER (WHERE NOT lifecycle_status = ANY (v_gone) OR COALESCE(last_working_date, updated_at::date) >= v_from)::int,
    count(*) FILTER (WHERE NOT lifecycle_status = ANY (v_gone))::int,
    count(*) FILTER (WHERE joining_date BETWEEN v_from AND v_to)::int,
    count(*) FILTER (WHERE lifecycle_status = ANY (v_gone) AND COALESCE(last_working_date, updated_at::date) BETWEEN v_from AND v_to)::int,
    count(*) FILTER (WHERE lifecycle_status IN ('exited', 'retired') AND COALESCE(last_working_date, updated_at::date) BETWEEN v_from AND v_to)::int,
    count(*) FILTER (WHERE lifecycle_status = 'terminated' AND COALESCE(last_working_date, updated_at::date) BETWEEN v_from AND v_to)::int
  INTO v_total, v_active, v_joiners, v_exits, v_vol_exits, v_invol_exits
  FROM public.employees e
  WHERE e.organisation_id = v_org
    AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
    AND (p_branch_id IS NULL OR e.branch_id = p_branch_id);

  v_attrition := CASE WHEN v_total = 0 THEN 0 ELSE ROUND((v_exits::numeric / GREATEST(1, v_total)::numeric) * 100, 1) END;

  -- A day off sick never has a clock-in row, so absence is counted from approved leave: working days lost to sick, casual
  -- and unpaid leave, out of all the working days people had in this period. People with the same start are counted once.
  SELECT COALESCE(SUM(g.people * public.calculate_leave_working_days(g.someone, g.since, v_to)), 0)::int INTO v_att_total
  FROM (
    SELECT count(*) AS people, (array_agg(e.profile_id))[1] AS someone, GREATEST(COALESCE(e.joining_date, v_from), v_from) AS since
    FROM public.employees e
    WHERE e.organisation_id = v_org AND NOT e.lifecycle_status = ANY (v_gone) AND COALESCE(e.joining_date, v_from) <= v_to
      AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    GROUP BY e.branch_id, GREATEST(COALESCE(e.joining_date, v_from), v_from)
  ) g;
  SELECT COALESCE(SUM(public.calculate_leave_working_days(lr.user_id, GREATEST(lr.start_date, v_from), LEAST(lr.end_date, v_to), COALESCE(lr.is_half_day, FALSE))), 0) INTO v_att_absent
  FROM public.leave_requests lr
  JOIN public.employees e ON e.profile_id = lr.user_id
  WHERE lr.organisation_id = v_org AND lr.status = 'approved' AND lr.leave_type::text IN ('sick', 'casual', 'unpaid')
    AND lr.start_date <= v_to AND lr.end_date >= v_from AND NOT e.lifecycle_status = ANY (v_gone)
    AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
    AND (p_branch_id IS NULL OR e.branch_id = p_branch_id);

  v_absent_rate := CASE WHEN v_att_total = 0 THEN 0 ELSE ROUND((v_att_absent / v_att_total::numeric) * 100, 1) END;

  SELECT CASE WHEN count(DISTINCT manager_id) = 0 THEN v_active ELSE ROUND(v_active::numeric / GREATEST(1, count(DISTINCT manager_id))::numeric, 1) END
  INTO v_mgr_ratio
  FROM public.employees e
  WHERE e.organisation_id = v_org
    AND e.manager_id IS NOT NULL AND NOT e.lifecycle_status = ANY (v_gone)
    AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
    AND (p_branch_id IS NULL OR e.branch_id = p_branch_id);

  SELECT COALESCE(jsonb_agg(row_to_json(d)), '[]'::jsonb) INTO v_depts
  FROM (
    SELECT COALESCE(dep.name, 'Unassigned') AS department,
           count(*) FILTER (WHERE NOT e.lifecycle_status = ANY (v_gone))::int AS headcount,
           count(*) FILTER (WHERE e.lifecycle_status = ANY (v_gone) AND COALESCE(e.last_working_date, e.updated_at::date) BETWEEN v_from AND v_to)::int AS exits
    FROM public.employees e
    LEFT JOIN public.departments dep ON dep.id = e.department_id
    WHERE e.organisation_id = v_org
      AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    GROUP BY dep.name ORDER BY headcount DESC
  ) d;

  SELECT COALESCE(jsonb_agg(row_to_json(b)), '[]'::jsonb) INTO v_branches
  FROM (
    SELECT COALESCE(br.name, 'Unassigned') AS branch, count(*)::int AS headcount
    FROM public.employees e
    LEFT JOIN public.branches br ON br.id = e.branch_id
    WHERE e.organisation_id = v_org AND NOT e.lifecycle_status = ANY (v_gone)
      AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    GROUP BY br.name ORDER BY headcount DESC
  ) b;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('type', employment_type, 'count', cnt)), '[]'::jsonb) INTO v_emp_types
  FROM (
    SELECT e.employment_type, count(*)::int AS cnt
    FROM public.employees e
    WHERE e.organisation_id = v_org AND NOT e.lifecycle_status = ANY (v_gone)
      AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    GROUP BY e.employment_type
  ) t;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('bucket', bucket, 'count', cnt)), '[]'::jsonb) INTO v_tenure
  FROM (
    SELECT CASE
      WHEN e.joining_date IS NULL THEN 'Unspecified'
      WHEN CURRENT_DATE - e.joining_date < 180 THEN '< 6 months'
      WHEN CURRENT_DATE - e.joining_date < 365 THEN '6–12 months'
      WHEN CURRENT_DATE - e.joining_date < 1095 THEN '1–3 years'
      ELSE '3+ years'
    END AS bucket, count(*)::int AS cnt
    FROM public.employees e
    WHERE e.organisation_id = v_org AND NOT e.lifecycle_status = ANY (v_gone)
      AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    GROUP BY bucket
  ) tb;

  -- Aggregate leave utilisation WITHOUT exposing individual leave reasons or employee names
  SELECT COALESCE(jsonb_agg(jsonb_build_object('leave_type', leave_type, 'days', days, 'requests', reqs)), '[]'::jsonb) INTO v_leave_util
  FROM (
    SELECT lr.leave_type, COALESCE(sum(public.calculate_leave_working_days(lr.user_id, GREATEST(lr.start_date, v_from), LEAST(lr.end_date, v_to), COALESCE(lr.is_half_day, FALSE))), 0) AS days, count(*)::int AS reqs
    FROM public.leave_requests lr
    JOIN public.profiles p ON p.id = lr.user_id
    WHERE lr.organisation_id = v_org AND lr.status = 'approved'
      AND lr.start_date <= v_to AND lr.end_date >= v_from
      AND (p_dept_id IS NULL OR p.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
    GROUP BY lr.leave_type
  ) lu;

  -- Strictly data-grounded insights (never fabricated)
  IF v_exits > 0 THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'attrition', 'message', v_exits || CASE WHEN v_exits = 1 THEN ' person' ELSE ' people' END || ' left in this period, ' || v_attrition || '% of the ' || v_total || ' who worked here.'));
  ELSE
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'retention', 'message', 'Nobody left in this period. ' || v_active || ' people work here now.'));
  END IF;
  IF v_absent_rate >= 10 THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'absenteeism', 'message', v_absent_rate || '% of working days were lost to sick, casual or unpaid leave.'));
  END IF;
  IF v_joiners > 0 THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'growth', 'message', v_joiners || CASE WHEN v_joiners = 1 THEN ' person' ELSE ' people' END || ' joined between ' || to_char(v_from, 'FMDD Mon YYYY') || ' and ' || to_char(v_to, 'FMDD Mon YYYY') || '.'));
  END IF;
  IF NOT v_pulse_on THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'integration', 'message', 'Turn on Pulse to see how people feel next to these numbers.'));
  END IF;

  RETURN jsonb_build_object(
    'overview', jsonb_build_object(
      'total_workforce', v_total,
      'active_employees', v_active,
      'new_joiners', v_joiners,
      'exits', v_exits,
      'voluntary_exits', v_vol_exits,
      'involuntary_exits', v_invol_exits,
      'attrition_rate_pct', v_attrition,
      'absenteeism_rate_pct', v_absent_rate,
      'attendance_logs_analyzed', v_att_total,
      'manager_to_employee_ratio', v_mgr_ratio
    ),
    'by_department', v_depts,
    'by_branch', v_branches,
    'employment_types', v_emp_types,
    'tenure_distribution', v_tenure,
    'leave_utilisation', v_leave_util,
    'pulse_enabled', v_pulse_on,
    'privacy_note', 'All absenteeism and leave utilisation metrics are aggregated. Individual sensitive leave reasons are never displayed here.',
    'forecast', jsonb_build_object(
      'is_estimate', TRUE,
      'projected_headcount_6m', v_active + GREATEST(0, ROUND((v_joiners - v_exits) * 0.5)::int),
      'estimated_exits_6m', ROUND(v_active * (v_attrition / 100.0) * 0.5, 1),
      'assumptions', 'Linear extrapolation of net hiring minus recorded exit rate over the selected window; treats aggregate trends only, never predicts individuals.',
      'confidence', CASE WHEN v_total < 20 THEN 'Low (small workforce sample size)' ELSE 'Moderate (historical trend extrapolation)' END
    ),
    'insights', v_insights
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

COMMIT;
