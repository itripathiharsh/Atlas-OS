-- ==============================================================================
-- 064_approvals_link.sql
-- The Approvals inbox was never filled, and deciding there changed nothing.
--   * leave, overtime, attendance corrections and expenses now open an approval
--   * deciding in the inbox updates the request itself
--   * deciding or cancelling on the request's own screen closes the approval
-- ==============================================================================

BEGIN;

-- 1. A new request opens an approval.
CREATE OR REPLACE FUNCTION public.open_approval()
RETURNS TRIGGER AS $$
DECLARE
  v_type TEXT := TG_ARGV[0];
  v_row JSONB := to_jsonb(NEW);
  v_payload JSONB;
  v_instance UUID;
BEGIN
  IF NEW.workflow_instance_id IS NOT NULL OR NEW.status::text <> 'pending' OR auth.uid() IS DISTINCT FROM NEW.user_id THEN RETURN NEW; END IF;
  -- A company may have switched approvals off for this kind of request.
  IF NOT EXISTS (
    SELECT 1 FROM public.workflow_definitions d
    WHERE d.organisation_id = NEW.organisation_id AND d.entity_type = v_type AND d.active
      AND EXISTS (SELECT 1 FROM public.workflow_steps_config s WHERE s.workflow_id = d.id)
  ) THEN RETURN NEW; END IF;

  v_payload := jsonb_strip_nulls(jsonb_build_object(
    'requester_name', (SELECT name FROM public.profiles WHERE id = NEW.user_id),
    'reason', v_row->'reason', 'title', v_row->'title', 'category', v_row->'category', 'amount', v_row->'amount',
    'leave_type', v_row->'leave_type', 'start_date', v_row->'start_date', 'end_date', v_row->'end_date', 'days', v_row->'working_days_count',
    'work_date', v_row->'work_date', 'minutes', v_row->'requested_minutes',
    'clock_in', v_row->'requested_clock_in', 'clock_out', v_row->'requested_clock_out'
  ));
  BEGIN
    v_instance := public.start_workflow(v_type, NEW.id::text, v_payload);
  EXCEPTION WHEN OTHERS THEN
    -- The request itself must not be lost: it can still be decided on its own screen.
    RAISE WARNING 'Could not open an approval for % %: %', v_type, NEW.id, SQLERRM;
    RETURN NEW;
  END;
  EXECUTE format('UPDATE public.%I SET workflow_instance_id = $1 WHERE id = $2', TG_TABLE_NAME) USING v_instance, NEW.id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 2. A decision in the inbox is applied to the request.
CREATE OR REPLACE FUNCTION public.apply_approval()
RETURNS TRIGGER AS $$
DECLARE
  v_comment TEXT;
  v_id UUID;
BEGIN
  IF NEW.status = OLD.status OR NEW.status NOT IN ('approved', 'rejected')
     OR NEW.entity_type NOT IN ('leave_request', 'overtime_request', 'attendance_regularisation', 'expense_claim')
     OR COALESCE(current_setting('atlas.closing_approval', true), '') = 'on'
     OR NEW.entity_id !~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' THEN
    RETURN NEW;
  END IF;
  v_id := NEW.entity_id::uuid;
  SELECT comment INTO v_comment FROM public.workflow_step_actions
  WHERE instance_id = NEW.id AND decision = NEW.status ORDER BY decided_at DESC NULLS LAST LIMIT 1;

  PERFORM set_config('atlas.workflow_entity', NEW.entity_type || ':' || v_id::text, true);
  CASE NEW.entity_type
    WHEN 'leave_request' THEN
      UPDATE public.leave_requests SET status = NEW.status::leave_status, review_comment = v_comment, updated_at = NOW()
      WHERE id = v_id AND organisation_id = NEW.organisation_id AND workflow_instance_id = NEW.id AND status = 'pending';
    WHEN 'overtime_request' THEN
      UPDATE public.overtime_requests SET status = NEW.status
      WHERE id = v_id AND organisation_id = NEW.organisation_id AND workflow_instance_id = NEW.id AND status = 'pending';
    WHEN 'attendance_regularisation' THEN
      UPDATE public.attendance_regularisations SET status = NEW.status, review_comment = v_comment
      WHERE id = v_id AND organisation_id = NEW.organisation_id AND workflow_instance_id = NEW.id AND status = 'pending';
    WHEN 'expense_claim' THEN
      UPDATE public.expense_claims SET status = NEW.status, review_comment = v_comment
      WHERE id = v_id AND organisation_id = NEW.organisation_id AND workflow_instance_id = NEW.id AND status = 'pending';
  END CASE;
  PERFORM set_config('atlas.workflow_entity', '', true);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_apply_approval ON public.workflow_instances;
CREATE TRIGGER trg_apply_approval
  AFTER UPDATE OF status ON public.workflow_instances
  FOR EACH ROW EXECUTE FUNCTION public.apply_approval();

-- 3. A decision on the request's own screen closes the approval.
CREATE OR REPLACE FUNCTION public.close_approval()
RETURNS TRIGGER AS $$
DECLARE
  v_status TEXT := NEW.status::text;
  v_step INT;
BEGIN
  IF NEW.workflow_instance_id IS NULL OR v_status = OLD.status::text OR v_status NOT IN ('approved', 'rejected', 'cancelled')
     OR public._is_workflow_decision(TG_ARGV[0], NEW.id) THEN
    RETURN NEW;
  END IF;
  PERFORM set_config('atlas.closing_approval', 'on', true);
  UPDATE public.workflow_instances SET status = v_status, completed_at = NOW()
  WHERE id = NEW.workflow_instance_id AND status IN ('pending', 'escalated')
  RETURNING current_step_order INTO v_step;
  IF v_step IS NOT NULL THEN
    UPDATE public.workflow_step_actions SET
      decision = CASE WHEN step_order = v_step AND v_status <> 'cancelled' THEN v_status ELSE 'skipped' END,
      actor_id = auth.uid(), decided_at = NOW()
    WHERE instance_id = NEW.workflow_instance_id AND decision = 'pending';
  END IF;
  PERFORM set_config('atlas.closing_approval', '', true);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DO $$
DECLARE v_r RECORD;
BEGIN
  FOR v_r IN SELECT * FROM (VALUES
    ('leave_requests', 'leave_request'), ('overtime_requests', 'overtime_request'),
    ('attendance_regularisations', 'attendance_regularisation'), ('expense_claims', 'expense_claim')
  ) AS t(tbl, entity) LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_open_approval ON public.%I', v_r.tbl);
    EXECUTE format('CREATE TRIGGER trg_open_approval AFTER INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.open_approval(%L)', v_r.tbl, v_r.entity);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_close_approval ON public.%I', v_r.tbl);
    EXECUTE format('CREATE TRIGGER trg_close_approval AFTER UPDATE OF status ON public.%I FOR EACH ROW EXECUTE FUNCTION public.close_approval(%L)', v_r.tbl, v_r.entity);
  END LOOP;
END $$;

-- 4. The person the approval was given to may decide, even if they are not a manager (for example a stand-in).
CREATE OR REPLACE FUNCTION public.enforce_leave_request_rules()
RETURNS TRIGGER AS $$
DECLARE
  acting_uid   UUID := auth.uid();
  acting_mgr   BOOLEAN;
BEGIN
  IF acting_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated.';
  END IF;

  SELECT (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = acting_uid
        AND account_status = 'active'
        AND role IN ('manager', 'admin', 'super_admin', 'hr')
    ) OR public.is_hr()
    OR (TG_OP = 'UPDATE' AND public._is_workflow_decision('leave_request', NEW.id))
  ) INTO acting_mgr;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id <> acting_uid THEN
      RAISE EXCEPTION 'You can only submit leave requests for yourself.';
    END IF;
    NEW.status       := 'pending';
    NEW.reviewed_by  := NULL;
    NEW.reviewed_at  := NULL;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF NEW.user_id <> OLD.user_id THEN
    RAISE EXCEPTION 'Leave requests cannot be reassigned to another user.';
  END IF;

  IF NEW.status <> OLD.status THEN
    IF NEW.status NOT IN ('approved', 'rejected', 'cancelled') THEN
      RAISE EXCEPTION 'Invalid leave status transition.';
    END IF;

    IF NEW.status IN ('approved', 'rejected') THEN
      -- Decisions are terminal: only a pending request may be decided.
      IF OLD.status <> 'pending' THEN
        RAISE EXCEPTION 'This leave request has already been % and cannot be re-decided.', OLD.status;
      END IF;
      IF NOT acting_mgr THEN
        RAISE EXCEPTION 'Only HR, managers, and administrators can approve or reject leave requests.';
      END IF;
      IF acting_uid = OLD.user_id THEN
        RAISE EXCEPTION 'You cannot approve or reject your own leave request.';
      END IF;
      NEW.reviewed_by := acting_uid;
      NEW.reviewed_at := NOW();
    END IF;

    IF NEW.status = 'cancelled' THEN
      IF acting_uid <> OLD.user_id AND NOT acting_mgr THEN
        RAISE EXCEPTION 'Only the requester, HR, or a manager can cancel a leave request.';
      END IF;
      NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL;
    END IF;
  ELSE
    -- No status change: substantive edits
    IF acting_uid <> OLD.user_id AND NOT acting_mgr THEN
      RAISE EXCEPTION 'You can only modify your own leave requests.';
    END IF;
    IF OLD.status <> 'pending' THEN
      RAISE EXCEPTION 'Decided leave requests cannot be edited.';
    END IF;
    IF acting_uid = OLD.user_id THEN
      NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.enforce_regularisation_rules()
RETURNS TRIGGER AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id <> v_uid THEN RAISE EXCEPTION 'You can only request regularisation for yourself.'; END IF;
    NEW.status := 'pending';
    NEW.reviewed_by := NULL;
    NEW.reviewed_at := NULL;
    RETURN NEW;
  END IF;

  IF OLD.status IN ('approved', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'Terminal regularisation requests are immutable.';
  END IF;
  IF NEW.status IN ('approved', 'rejected') THEN
    IF v_uid = OLD.user_id THEN RAISE EXCEPTION 'Self-approval of attendance regularisation is forbidden.'; END IF;
    IF NOT (public.is_manager_or_above() OR public.is_hr() OR public._is_workflow_decision('attendance_regularisation', OLD.id)) THEN RAISE EXCEPTION 'Only managers or HR can decide regularisation requests.'; END IF;
    NEW.reviewed_by := v_uid;
    NEW.reviewed_at := NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. Requests already waiting get an approval too.
DO $$
DECLARE
  v_r RECORD;
  v_sub TEXT := COALESCE(current_setting('request.jwt.claim.sub', true), '');
  v_claims TEXT := COALESCE(current_setting('request.jwt.claims', true), '');
  v_instance UUID;
BEGIN
  FOR v_r IN
    SELECT 'leave_requests' AS tbl, 'leave_request' AS entity, l.id, l.user_id, jsonb_build_object('leave_type', l.leave_type, 'start_date', l.start_date, 'end_date', l.end_date, 'reason', l.reason) AS payload
      FROM public.leave_requests l WHERE l.status = 'pending' AND l.workflow_instance_id IS NULL
    UNION ALL SELECT 'overtime_requests', 'overtime_request', o.id, o.user_id, jsonb_build_object('work_date', o.work_date, 'minutes', o.requested_minutes, 'reason', o.reason)
      FROM public.overtime_requests o WHERE o.status = 'pending' AND o.workflow_instance_id IS NULL
    UNION ALL SELECT 'attendance_regularisations', 'attendance_regularisation', a.id, a.user_id, jsonb_build_object('work_date', a.work_date, 'clock_in', a.requested_clock_in, 'clock_out', a.requested_clock_out, 'reason', a.reason)
      FROM public.attendance_regularisations a WHERE a.status = 'pending' AND a.workflow_instance_id IS NULL
    UNION ALL SELECT 'expense_claims', 'expense_claim', e.id, e.user_id, jsonb_build_object('title', e.title, 'amount', e.amount, 'category', e.category)
      FROM public.expense_claims e WHERE e.status = 'pending' AND e.workflow_instance_id IS NULL
  LOOP
    BEGIN
      PERFORM set_config('request.jwt.claim.sub', v_r.user_id::text, true);
      PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_r.user_id, 'role', 'authenticated')::text, true);
      v_instance := public.start_workflow(v_r.entity, v_r.id::text,
        v_r.payload || jsonb_build_object('requester_name', (SELECT name FROM public.profiles WHERE id = v_r.user_id)));
      EXECUTE format('UPDATE public.%I SET workflow_instance_id = $1 WHERE id = $2', v_r.tbl) USING v_instance, v_r.id;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'No approval opened for % %: %', v_r.entity, v_r.id, SQLERRM;
    END;
  END LOOP;
  PERFORM set_config('request.jwt.claim.sub', v_sub, true);
  PERFORM set_config('request.jwt.claims', v_claims, true);
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
