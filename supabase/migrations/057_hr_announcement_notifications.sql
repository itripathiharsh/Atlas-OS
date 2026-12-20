-- ==============================================================================
-- 057_hr_announcement_notifications.sql
-- Completes HR announcement parity from migration 056:
--   1. Allows `public.is_hr()` inside `send_notification()` for
--      `p_context_type = 'announcement'` (fixing "Announcement published, but
--      N notification(s) could not be delivered." when HR posts a broadcast).
--   2. Adds explicit same-organisation check on `v_target` and sets
--      `organisation_id` explicitly on insert.
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.send_notification(
  p_user_id       uuid,
  p_title         text,
  p_subtitle      text DEFAULT NULL,
  p_link_url      text DEFAULT NULL,
  p_type          text DEFAULT 'general',
  p_context_type  text DEFAULT NULL,
  p_context_id    text DEFAULT NULL,
  p_dedupe_key    text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller      uuid := auth.uid();
  v_org         uuid := public.current_org_id();
  v_target      public.profiles%ROWTYPE;
  v_new_id      uuid := NULL;
BEGIN
  IF v_caller IS NULL AND coalesce(p_context_type, '') <> 'system' THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_caller IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_caller AND account_status = 'active'
  ) THEN
    RAISE EXCEPTION 'Sender account is not active';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Target user id is required';
  END IF;
  IF btrim(coalesce(p_title,'')) = '' THEN
    RAISE EXCEPTION 'Notification title is required';
  END IF;
  IF length(p_title) > 255 THEN
    RAISE EXCEPTION 'Notification title exceeds 255 characters';
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user not found';
  END IF;
  IF v_caller IS NOT NULL AND v_target.organisation_id IS DISTINCT FROM v_org THEN
    RAISE EXCEPTION 'Target user belongs to another organisation';
  END IF;
  IF v_target.account_status <> 'active' THEN
    RAISE EXCEPTION 'Target user account is not active (%)', v_target.account_status;
  END IF;

  -- Server-side preference enforcement
  IF p_type = 'mention' AND coalesce((v_target.notification_preferences->>'mention_alerts')::boolean, TRUE) = FALSE THEN
    RETURN NULL;
  END IF;
  IF p_type IN ('task_assignment', 'task_assigned') AND coalesce((v_target.notification_preferences->>'task_assigned')::boolean, TRUE) = FALSE THEN
    RETURN NULL;
  END IF;

  -- Strict context authorization (no open NULL bypass)
  IF p_context_type = 'system' THEN
    IF v_caller IS NOT NULL THEN
      RAISE EXCEPTION 'Only server processes may send system notifications';
    END IF;

  ELSIF p_context_type = 'meeting' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.meetings m
      WHERE m.id::text = p_context_id
        AND (m.lead_id = v_caller OR public.is_manager_or_above())
    ) THEN
      RAISE EXCEPTION 'Not authorized to send notifications for this meeting';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.meeting_participants mp
      WHERE mp.meeting_id::text = p_context_id AND mp.user_id = p_user_id
    ) THEN
      RAISE EXCEPTION 'Recipient is not a participant of this meeting';
    END IF;

  ELSIF p_context_type = 'task' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id::text = p_context_id
        AND (
          public.is_admin_or_super()
          OR t.assignee_id = v_caller
          OR public.is_project_member(t.project_id)
          OR public.is_project_owner(t.project_id)
        )
    ) THEN
      RAISE EXCEPTION 'Not authorized to notify about this task';
    END IF;

  ELSIF p_context_type = 'project' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.projects pr
      WHERE pr.id::text = p_context_id
        AND (pr.owner_id = v_caller OR public.is_team_lead_or_above() OR public.is_project_member(pr.id))
    ) THEN
      RAISE EXCEPTION 'Not authorized to send notifications for this project';
    END IF;

  ELSIF p_context_type = 'leave' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.leave_requests lr
      WHERE lr.id::text = p_context_id
        AND lr.user_id = p_user_id
        AND lr.reviewed_by = v_caller
        AND lr.status IN ('approved', 'rejected')
    ) THEN
      RAISE EXCEPTION 'Not authorized to send this leave decision notification';
    END IF;

  ELSIF p_context_type = 'leave_requested' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.leave_requests lr
      WHERE lr.id::text = p_context_id
        AND lr.user_id = v_caller
        AND lr.status = 'pending'
    ) THEN
      RAISE EXCEPTION 'Not authorized to send leave submission notification';
    END IF;
    IF p_user_id = v_caller OR v_target.role NOT IN ('manager', 'hr', 'admin', 'super_admin', 'ceo') THEN
      RAISE EXCEPTION 'Target is not an authorized leave reviewer';
    END IF;

  ELSIF p_context_type = 'expense' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.expense_claims ec
      WHERE ec.id::text = p_context_id
        AND (
          (ec.user_id = v_caller AND v_target.role IN ('manager', 'hr', 'admin', 'super_admin'))
          OR (ec.reviewed_by = v_caller AND ec.user_id = p_user_id)
        )
    ) THEN
      RAISE EXCEPTION 'Not authorized to send notification for this expense claim';
    END IF;

  ELSIF p_context_type = 'hr' THEN
    IF NOT public.is_hr() THEN
      RAISE EXCEPTION 'Only HR or administrators may send HR notifications';
    END IF;

  ELSIF p_context_type = 'announcement' THEN
    IF NOT (public.is_team_lead_or_above() OR public.is_hr()) THEN
      RAISE EXCEPTION 'Not authorized to broadcast announcements';
    END IF;

  ELSE
    RAISE EXCEPTION 'Explicit authorized notification context required (got: %)', coalesce(p_context_type, 'NULL');
  END IF;

  IF nullif(btrim(p_dedupe_key), '') IS NOT NULL THEN
    INSERT INTO public.notifications
      (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
    VALUES
      (v_target.organisation_id, p_user_id, left(p_title, 255), left(coalesce(p_subtitle,''), 500), coalesce(left(p_link_url,500), ''),
       left(coalesce(nullif(btrim(p_type),''),'general'), 60), FALSE, btrim(p_dedupe_key))
    ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
    RETURNING id INTO v_new_id;

    IF v_new_id IS NULL THEN
      SELECT n.id INTO v_new_id
      FROM public.notifications n
      WHERE n.user_id = p_user_id AND n.dedupe_key = btrim(p_dedupe_key)
      LIMIT 1;
    END IF;
  ELSE
    INSERT INTO public.notifications
      (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
    VALUES
      (v_target.organisation_id, p_user_id, left(p_title, 255), left(coalesce(p_subtitle,''), 500), coalesce(left(p_link_url,500), ''),
       left(coalesce(nullif(btrim(p_type),''),'general'), 60), FALSE, NULL)
    RETURNING id INTO v_new_id;
  END IF;

  RETURN v_new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.send_notification(uuid,text,text,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_notification(uuid,text,text,text,text,text,text,text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
