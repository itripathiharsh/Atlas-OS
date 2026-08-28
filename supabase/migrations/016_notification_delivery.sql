-- ==============================================================================
-- P2-12 NOTIFICATION DELIVERY SECURITY: 016_notification_delivery.sql
-- ==============================================================================
-- Fixes the critical delivery defect: cross-user notification inserts are
-- denied by RLS, so every producer silently fails and recipients never get
-- notified.
--
-- DESIGN:
--   • All notification creation goes through SECURITY DEFINER
--     public.send_notification(). Direct table INSERT is fully revoked
--     (no INSERT policy) — clients cannot create rows for anyone, including
--     themselves, except through the RPC.
--   • The RPC enforces workflow-level sender authorization per event type
--     using the same predicates as the underlying RLS (no new permission
--     system): meeting lead/manager+, task-update rights + recipient is the
--     task assignee, project manager, leave reviewer, or announcement
--     publisher (team_lead+).
--   • Exactly-once delivery via optional p_dedupe_key + unique index.
--   • Recipients must be ACTIVE accounts; senders must be active too.
--   • SELECT / UPDATE / DELETE remain strictly own-row (auth.uid()=user_id).
--
-- Antigravity must apply this migration via MCP.
-- ==============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Dedupe support
-- --------------------------------------------------------------------------
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS dedupe_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_user_dedupe
  ON public.notifications(user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

-- --------------------------------------------------------------------------
-- 2. Replace blanket FOR ALL policy with explicit own-row policies.
--    NOTE: no INSERT policy => direct client inserts are denied for everyone;
--    creation happens exclusively through send_notification().
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can only view and manage own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can insert own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can delete own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Active users can insert notifications" ON public.notifications;
DROP POLICY IF EXISTS "Active users can view own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Active users can update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Active users can delete own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Scoped select notifications" ON public.notifications;
DROP POLICY IF EXISTS "Scoped update notifications" ON public.notifications;
DROP POLICY IF EXISTS "Scoped delete notifications" ON public.notifications;
DROP POLICY IF EXISTS "Scoped insert notifications" ON public.notifications;

CREATE POLICY "Users can view own notifications"
  ON public.notifications FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can update own notifications"
  ON public.notifications FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own notifications"
  ON public.notifications FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- --------------------------------------------------------------------------
-- 3. Secure delivery RPC
-- --------------------------------------------------------------------------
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
  v_target      public.profiles%ROWTYPE;
  v_existing_id uuid := NULL;
  v_new_id      uuid := NULL;
BEGIN
  -- ---- caller authentication -------------------------------------------------
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_caller AND account_status = 'active'
  ) THEN
    RAISE EXCEPTION 'Sender account is not active';
  END IF;

  -- ---- argument validation ---------------------------------------------------
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Target user id is required';
  END IF;
  IF btrim(coalesce(p_title,'')) = '' THEN
    RAISE EXCEPTION 'Notification title is required';
  END IF;
  IF length(p_title) > 255 THEN
    RAISE EXCEPTION 'Notification title exceeds 255 characters';
  END IF;

  -- ---- target validation -----------------------------------------------------
  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user not found';
  END IF;
  IF v_target.account_status <> 'active' THEN
    RAISE EXCEPTION 'Target user account is not active (%)', v_target.account_status;
  END IF;

  -- ---- workflow-level sender authorization ------------------------------------
  -- Mirrors the authorization predicates of the underlying business tables.
  IF p_context_type = 'meeting' THEN
    -- Caller must manage the meeting (lead or manager/admin); target must be a participant.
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
    -- Caller must hold task-update rights (same predicate as tasks UPDATE policy);
    -- recipient must be the task assignee.
    IF NOT EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id::text = p_context_id
        AND t.assignee_id = p_user_id
        AND (
          public.is_admin_or_super()
          OR t.assignee_id = v_caller
          OR public.is_project_member(t.project_id)
          OR public.is_project_owner(t.project_id)
        )
    ) THEN
      RAISE EXCEPTION 'Not authorized to notify about this task assignment';
    END IF;

  ELSIF p_context_type = 'project' THEN
    -- Caller must manage project membership (owner or team_lead+/admin);
    -- recipient must be a member of the project.
    IF NOT EXISTS (
      SELECT 1 FROM public.projects pr
      WHERE pr.id::text = p_context_id
        AND (
          pr.owner_id = v_caller
          OR public.is_team_lead_or_above()
        )
    ) THEN
      RAISE EXCEPTION 'Not authorized to send notifications for this project';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.project_members pm
      WHERE pm.project_id::text = p_context_id AND pm.user_id = p_user_id
    ) THEN
      RAISE EXCEPTION 'Recipient is not a member of this project';
    END IF;

  ELSIF p_context_type = 'leave' THEN
    -- Caller must be the recorded reviewer of a decided leave request owned by target.
    IF NOT EXISTS (
      SELECT 1 FROM public.leave_requests lr
      WHERE lr.id::text = p_context_id
        AND lr.user_id = p_user_id
        AND lr.reviewed_by = v_caller
        AND lr.status IN ('approved','rejected')
    ) THEN
      RAISE EXCEPTION 'Not authorized to send this leave decision notification';
    END IF;

  ELSIF p_context_type = 'announcement' THEN
    -- Only publishers (team_lead+) may broadcast.
    IF NOT public.is_team_lead_or_above() THEN
      RAISE EXCEPTION 'Not authorized to broadcast announcements';
    END IF;

  ELSIF p_context_type IS NULL OR p_context_type = '' THEN
    -- Generic path: still requires an active sender + active target (checked above).
    NULL;
  ELSE
    RAISE EXCEPTION 'Unknown notification context type';
  END IF;

  -- ---- insert with dedupe handling --------------------------------------------
  IF nullif(btrim(p_dedupe_key), '') IS NOT NULL THEN
    INSERT INTO public.notifications
      (user_id, title, subtitle, link_url, type, is_read, dedupe_key)
    VALUES
      (p_user_id,
       left(p_title, 255),
       left(coalesce(p_subtitle,''), 500),
       coalesce(left(p_link_url,500), ''),
       left(coalesce(nullif(btrim(p_type),''),'general'), 60),
       FALSE,
       btrim(p_dedupe_key))
    ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
    RETURNING id INTO v_new_id;

    IF v_new_id IS NULL THEN
      -- Race lost to concurrent identical send: return the winner's id.
      SELECT n.id INTO v_new_id
      FROM public.notifications n
      WHERE n.user_id = p_user_id AND n.dedupe_key = btrim(p_dedupe_key)
      LIMIT 1;
    END IF;
  ELSE
    INSERT INTO public.notifications
      (user_id, title, subtitle, link_url, type, is_read, dedupe_key)
    VALUES
      (p_user_id,
       left(p_title, 255),
       left(coalesce(p_subtitle,''), 500),
       coalesce(left(p_link_url,500), ''),
       left(coalesce(nullif(btrim(p_type),''),'general'), 60),
       FALSE,
       NULL)
    RETURNING id INTO v_new_id;
  END IF;

  RETURN v_new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.send_notification(uuid,text,text,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_notification(uuid,text,text,text,text,text,text,text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
