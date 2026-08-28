-- ============================================================================
-- Migration 029: Leave Decision Immutability
-- Description:
--   Closes a workflow hole found during audit: the status-transition whitelist
--   allowed an authorized reviewer to RE-DECIDE an already-decided request
--   (e.g. flip approved → rejected, re-stamping reviewer/date each time).
--   After this fix, approve/reject decisions are terminal: they can only ever
--   originate from 'pending'. Cancellation keeps its existing authorization
--   (requester or manager/HR may cancel from any state).
-- ============================================================================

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
$$ LANGUAGE plpgsql SECURITY DEFINER;
