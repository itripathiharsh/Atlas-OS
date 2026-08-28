-- ==============================================================================
-- 025_hr_people_operations.sql
-- People Operations (HR) Workspace, Lifecycle, Onboarding & Offboarding
-- ==============================================================================

BEGIN;

-- 1. Add 'hr' to user_role enum safely
DO $$
BEGIN
  ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'hr';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Add lifecycle_status to profiles if not present
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS lifecycle_status VARCHAR(20) NOT NULL DEFAULT 'active'
  CHECK (lifecycle_status IN ('joined', 'onboarding', 'active', 'on_leave', 'offboarding', 'exited'));

-- 3. Seed 'Human Resources & People Operations' department if missing
INSERT INTO public.departments (id, name, description)
VALUES ('d6666666-6666-6666-6666-666666666666', 'People Operations', 'Talent acquisition, employee lifecycle, workplace culture and compliance')
ON CONFLICT (id) DO NOTHING;

-- 4. Database Authorization Function: is_hr()
CREATE OR REPLACE FUNCTION public.is_hr()
RETURNS BOOLEAN AS $$
DECLARE
  v_role TEXT;
  v_dept TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT p.role, d.name INTO v_role, v_dept
  FROM public.profiles p
  LEFT JOIN public.departments d ON d.id = p.department_id
  WHERE p.id = auth.uid() AND p.account_status = 'active';

  IF v_role IN ('super_admin', 'admin', 'hr') THEN
    RETURN TRUE;
  END IF;

  IF v_dept ILIKE '%Human Resources%' OR v_dept ILIKE '%People Operations%' OR v_dept ILIKE '%People & Talent%' THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- 5. Onboarding Tables
CREATE TABLE IF NOT EXISTS public.hr_onboarding (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    start_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'in_progress' CHECK (status IN ('upcoming', 'in_progress', 'completed')),
    notes TEXT,
    completed_at TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hr_onboarding_user ON public.hr_onboarding(user_id);
CREATE INDEX IF NOT EXISTS idx_hr_onboarding_status ON public.hr_onboarding(status);

CREATE TABLE IF NOT EXISTS public.hr_onboarding_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    onboarding_id UUID NOT NULL REFERENCES public.hr_onboarding(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    completed BOOLEAN NOT NULL DEFAULT FALSE,
    completed_at TIMESTAMPTZ,
    completed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hr_onboarding_items_parent ON public.hr_onboarding_items(onboarding_id);

-- 6. Offboarding Tables
CREATE TABLE IF NOT EXISTS public.hr_offboarding (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    last_working_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'in_progress' CHECK (status IN ('upcoming', 'in_progress', 'completed')),
    reason TEXT,
    notes TEXT,
    completed_at TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hr_offboarding_user ON public.hr_offboarding(user_id);
CREATE INDEX IF NOT EXISTS idx_hr_offboarding_status ON public.hr_offboarding(status);

CREATE TABLE IF NOT EXISTS public.hr_offboarding_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    offboarding_id UUID NOT NULL REFERENCES public.hr_offboarding(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    completed BOOLEAN NOT NULL DEFAULT FALSE,
    completed_at TIMESTAMPTZ,
    completed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hr_offboarding_items_parent ON public.hr_offboarding_items(offboarding_id);

-- 7. Row Level Security for Onboarding & Offboarding
ALTER TABLE public.hr_onboarding ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_onboarding_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_offboarding ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_offboarding_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "HR and Admins manage onboarding" ON public.hr_onboarding;
CREATE POLICY "HR and Admins manage onboarding"
  ON public.hr_onboarding FOR ALL TO authenticated
  USING (public.is_hr())
  WITH CHECK (public.is_hr());

DROP POLICY IF EXISTS "HR and Admins manage onboarding items" ON public.hr_onboarding_items;
CREATE POLICY "HR and Admins manage onboarding items"
  ON public.hr_onboarding_items FOR ALL TO authenticated
  USING (public.is_hr())
  WITH CHECK (public.is_hr());

DROP POLICY IF EXISTS "HR and Admins manage offboarding" ON public.hr_offboarding;
CREATE POLICY "HR and Admins manage offboarding"
  ON public.hr_offboarding FOR ALL TO authenticated
  USING (public.is_hr())
  WITH CHECK (public.is_hr());

DROP POLICY IF EXISTS "HR and Admins manage offboarding items" ON public.hr_offboarding_items;
CREATE POLICY "HR and Admins manage offboarding items"
  ON public.hr_offboarding_items FOR ALL TO authenticated
  USING (public.is_hr())
  WITH CHECK (public.is_hr());

-- 8. Expand leave_requests RLS to include HR
DROP POLICY IF EXISTS "Users view own leave, managers view all" ON public.leave_requests;
CREATE POLICY "Users view own leave, managers view all"
  ON public.leave_requests FOR SELECT TO authenticated
  USING (public.is_active_user() AND (user_id = auth.uid() OR public.is_manager_or_above() OR public.is_hr()));

DROP POLICY IF EXISTS "Owner or manager updates leave" ON public.leave_requests;
CREATE POLICY "Owner or manager updates leave"
  ON public.leave_requests FOR UPDATE TO authenticated
  USING (public.is_active_user() AND (user_id = auth.uid() OR public.is_manager_or_above() OR public.is_hr()));

-- Update leave enforcement trigger to allow HR to decide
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

-- 9. Realtime Publication
ALTER TABLE public.hr_onboarding REPLICA IDENTITY FULL;
ALTER TABLE public.hr_onboarding_items REPLICA IDENTITY FULL;
ALTER TABLE public.hr_offboarding REPLICA IDENTITY FULL;
ALTER TABLE public.hr_offboarding_items REPLICA IDENTITY FULL;

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.hr_onboarding;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.hr_onboarding_items;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.hr_offboarding;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.hr_offboarding_items;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
