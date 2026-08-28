-- ==============================================================================
-- CALENDAR / LEAVE / HOLIDAYS: 011_calendar_leave.sql — P2-6
-- ==============================================================================

-- --------------------------------------------------------------------------
-- 1. Enums (idempotent)
-- --------------------------------------------------------------------------
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'calendar_event_type') THEN
    CREATE TYPE calendar_event_type AS ENUM ('deadline', 'personal', 'company');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'leave_type') THEN
    CREATE TYPE leave_type AS ENUM ('annual', 'sick', 'casual', 'unpaid');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'leave_status') THEN
    CREATE TYPE leave_status AS ENUM ('pending', 'approved', 'rejected', 'cancelled');
  END IF;
END $$;

-- --------------------------------------------------------------------------
-- 2. calendar_events
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.calendar_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title VARCHAR(200) NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    description TEXT,
    event_type calendar_event_type NOT NULL DEFAULT 'personal',
    start_date DATE NOT NULL,
    end_date DATE,
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_owner ON public.calendar_events(owner_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_start ON public.calendar_events(start_date);
CREATE INDEX IF NOT EXISTS idx_calendar_events_project ON public.calendar_events(project_id);

-- --------------------------------------------------------------------------
-- 3. leave_requests
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leave_requests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    leave_type leave_type NOT NULL DEFAULT 'annual',
    reason TEXT NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    total_days INTEGER NOT NULL CHECK (total_days > 0),
    status leave_status NOT NULL DEFAULT 'pending',
    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    review_comment VARCHAR(500),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT leave_dates_valid CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_leave_requests_user ON public.leave_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON public.leave_requests(status);
CREATE INDEX IF NOT EXISTS idx_leave_requests_dates ON public.leave_requests(start_date, end_date);

-- Workflow enforcement trigger: employees can never approve/reject (incl. own);
-- requests always start pending; decided requests are immutable; reviewer stamping.
CREATE OR REPLACE FUNCTION public.enforce_leave_request_rules()
RETURNS TRIGGER AS $$
DECLARE
  acting_uid   UUID := auth.uid();
  acting_mgr   BOOLEAN;
BEGIN
  IF acting_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = acting_uid
      AND account_status = 'active'
      AND role IN ('manager', 'admin', 'super_admin')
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
      IF NOT acting_mgr THEN
        RAISE EXCEPTION 'Only managers and administrators can approve or reject leave requests.';
      END IF;
      IF acting_uid = OLD.user_id THEN
        RAISE EXCEPTION 'You cannot approve or reject your own leave request.';
      END IF;
      NEW.reviewed_by := acting_uid;
      NEW.reviewed_at := NOW();
    END IF;

    IF NEW.status = 'cancelled' THEN
      IF acting_uid <> OLD.user_id AND NOT acting_mgr THEN
        RAISE EXCEPTION 'Only the requester or a manager can cancel a leave request.';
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

DROP TRIGGER IF EXISTS trg_enforce_leave_rules ON public.leave_requests;
CREATE TRIGGER trg_enforce_leave_rules
BEFORE INSERT OR UPDATE ON public.leave_requests
FOR EACH ROW EXECUTE FUNCTION public.enforce_leave_request_rules();

-- --------------------------------------------------------------------------
-- 4. holidays
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.holidays (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(120) NOT NULL,
    holiday_date DATE NOT NULL UNIQUE,
    description VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_holidays_date ON public.holidays(holiday_date);

-- Seed neutral fixed-date organization holidays (admins extend via DB)
INSERT INTO public.holidays (name, holiday_date, description) VALUES
  ('New Year''s Day',              '2026-01-01', 'Organization-wide holiday'),
  ('International Workers'' Day',  '2026-05-01', 'Organization-wide holiday'),
  ('Christmas Day',                '2026-12-25', 'Organization-wide holiday'),
  ('New Year''s Eve',              '2026-12-31', 'Organization-wide holiday')
ON CONFLICT (holiday_date) DO NOTHING;

-- --------------------------------------------------------------------------
-- 5. Row Level Security
-- --------------------------------------------------------------------------
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holidays        ENABLE ROW LEVEL SECURITY;

-- calendar_events: org-visible to active users; owner/admin mutate
DROP POLICY IF EXISTS "Active users can view calendar events" ON public.calendar_events;
CREATE POLICY "Active users can view calendar events"
ON public.calendar_events FOR SELECT TO authenticated
USING (public.is_active_user());

DROP POLICY IF EXISTS "Active users can create own events" ON public.calendar_events;
CREATE POLICY "Active users can create own events"
ON public.calendar_events FOR INSERT TO authenticated
WITH CHECK (public.is_active_user() AND owner_id = auth.uid());

DROP POLICY IF EXISTS "Owners can update own events" ON public.calendar_events;
CREATE POLICY "Owners can update own events"
ON public.calendar_events FOR UPDATE TO authenticated
USING (public.is_active_user() AND (owner_id = auth.uid() OR public.is_admin_or_super()))
WITH CHECK (public.is_active_user());

DROP POLICY IF EXISTS "Owners can delete own events" ON public.calendar_events;
CREATE POLICY "Owners can delete own events"
ON public.calendar_events FOR DELETE TO authenticated
USING (public.is_active_user() AND (owner_id = auth.uid() OR public.is_admin_or_super()));

-- leave_requests: owner sees own; manager+ sees all
DROP POLICY IF EXISTS "Users view own leave, managers view all" ON public.leave_requests;
CREATE POLICY "Users view own leave, managers view all"
ON public.leave_requests FOR SELECT TO authenticated
USING (public.is_active_user() AND (user_id = auth.uid() OR public.is_manager_or_above()));

DROP POLICY IF EXISTS "Users submit own pending leave" ON public.leave_requests;
CREATE POLICY "Users submit own pending leave"
ON public.leave_requests FOR INSERT TO authenticated
WITH CHECK (public.is_active_user() AND user_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "Owner or manager updates leave" ON public.leave_requests;
CREATE POLICY "Owner or manager updates leave"
ON public.leave_requests FOR UPDATE TO authenticated
USING (public.is_active_user() AND (user_id = auth.uid() OR public.is_manager_or_above()));

DROP POLICY IF EXISTS "Admins delete leave records" ON public.leave_requests;
CREATE POLICY "Admins delete leave records"
ON public.leave_requests FOR DELETE TO authenticated
USING (public.is_admin_or_super());

-- holidays: read for active users; manage admin-only
DROP POLICY IF EXISTS "Active users can view holidays" ON public.holidays;
CREATE POLICY "Active users can view holidays"
ON public.holidays FOR SELECT TO authenticated
USING (public.is_active_user());

DROP POLICY IF EXISTS "Admins manage holidays" ON public.holidays;
CREATE POLICY "Admins manage holidays"
ON public.holidays FOR ALL TO authenticated
USING (public.is_admin_or_super())
WITH CHECK (public.is_admin_or_super());

NOTIFY pgrst, 'reload schema';
