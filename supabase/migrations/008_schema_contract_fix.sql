-- ==============================================================================
-- ATLAS SCHEMA CONTRACT FIX: 008_schema_contract_fix.sql — P1-2
-- ==============================================================================
-- Aligns local migrations with LIVE Supabase schema and fixes contract
-- mismatches between DB ↔ TypeScript ↔ Services ↔ UI.
--
-- Live DB already has these columns/tables (seen via select * on 2026-08-24
-- for profiles: title, phone, work_hours, joined_date, notification_preferences
-- and project_doubts table). Local 001..007 did not create them, so local
-- `supabase db` is behind. This migration makes local authoritative and
-- ensures `src/types/database.ts` is the single contract.
--
-- Also fixes:
--  - meetings.meeting_link missing (TS expects MeetingRow.meeting_link, service
--    inserts meeting_link, but 001 only had recording_url)
--  - project_doubts missing locally (TS ProjectDoubtRow, service doubtsService,
--    live has table with 0 rows)
--  - task_checklists.text vs title (service mapping, not DB — no DDL needed)
--  - project_milestones.status free VARCHAR vs enum (kept VARCHAR, TS restricts)
--  All DDL uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS for idempotency.

-- --------------------------------------------------------------------------
-- 1. profiles — extra columns that live already has, local 001 was missing
--    TS ProfileRow has title?, phone?, work_hours?, joined_date?, 
--    notification_preferences? as optional.
-- --------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS title VARCHAR(120);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone VARCHAR(60);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS work_hours VARCHAR(60);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS joined_date DATE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS notification_preferences JSONB;

-- Ensure defaults match TS expectations (optional, no NOT NULL)
-- title default null, phone null, work_hours null, joined_date null, notification_preferences null
-- No default needed; TS handles fallback to 'Software Engineer' etc.

-- --------------------------------------------------------------------------
-- 2. meetings — meeting_link missing in 001, but TS MeetingRow and
--    meetingsService.createMeeting insert meeting_link. Live may already have
--    it (inferred from profiles drift). Add if missing.
-- --------------------------------------------------------------------------
ALTER TABLE public.meetings ADD COLUMN IF NOT EXISTS meeting_link TEXT;

-- --------------------------------------------------------------------------
-- 3. project_doubts — present live (select * returned 0 rows not error) but
--    missing in local 001..007. Create to match src/types/database.ts:142
--    and doubtsService expectations.
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.project_doubts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
    asked_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    answer TEXT,
    answered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    answered_at TIMESTAMPTZ,
    status VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for project_doubts
CREATE INDEX IF NOT EXISTS idx_project_doubts_project_id ON public.project_doubts(project_id);
CREATE INDEX IF NOT EXISTS idx_project_doubts_task_id ON public.project_doubts(task_id);
CREATE INDEX IF NOT EXISTS idx_project_doubts_asked_by ON public.project_doubts(asked_by);
CREATE INDEX IF NOT EXISTS idx_project_doubts_status ON public.project_doubts(status);

-- RLS for project_doubts (consistent with tasks: member/owner/admin)
ALTER TABLE public.project_doubts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view project doubts" ON public.project_doubts;
CREATE POLICY "Users can view project doubts"
  ON public.project_doubts FOR SELECT TO authenticated
  USING (
    public.is_admin_or_super()
    OR public.is_manager_or_above()
    OR asked_by = auth.uid()
    OR answered_by = auth.uid()
    OR public.is_project_member(project_id)
    OR public.is_project_owner(project_id)
  );

DROP POLICY IF EXISTS "Users can create doubts" ON public.project_doubts;
CREATE POLICY "Users can create doubts"
  ON public.project_doubts FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND (
      public.is_project_member(project_id)
      OR public.is_project_owner(project_id)
      OR public.is_admin_or_super()
      OR public.is_manager_or_above()
    )
    AND asked_by = auth.uid()
  );

DROP POLICY IF EXISTS "Leads can answer doubts" ON public.project_doubts;
CREATE POLICY "Leads can answer doubts"
  ON public.project_doubts FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_super()
    OR public.is_manager_or_above()
    OR public.is_project_member(project_id)
    OR public.is_project_owner(project_id)
  )
  WITH CHECK (
    public.is_admin_or_super()
    OR public.is_manager_or_above()
    OR public.is_project_member(project_id)
    OR public.is_project_owner(project_id)
  );

-- --------------------------------------------------------------------------
-- 4. Ensure task_checklists.text is correctly used (no DDL, just contract)
--    DB has text VARCHAR(255) NOT NULL (001:185), TS TaskChecklistItemRow.text
--    matches, service now maps c.text (fixed in tasksService). No migration
--    needed, but ensure column not renamed to title.
-- --------------------------------------------------------------------------
-- Verification only: SELECT column_name FROM information_schema.columns
-- WHERE table_name='task_checklists' should show 'text' not 'title'.

-- --------------------------------------------------------------------------
-- 5. project_milestones.status — DB is VARCHAR(40) DEFAULT 'upcoming', TS is
--    'upcoming'|'active'|'done'. Keep DB free, TS restricts. No DDL needed.
--    Ensure check constraint not added that would break existing 'done' data.
-- --------------------------------------------------------------------------

-- --------------------------------------------------------------------------
-- 6. Ensure account_status enum and defaults are correct (004 already did)
--    Verify live profiles.account_status default 'pending' and check.
-- --------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'account_status') THEN
    CREATE TYPE account_status AS ENUM ('pending', 'active', 'rejected', 'deactivated');
  END IF;
END $$;

-- Ensure profiles.account_status exists and is NOT NULL DEFAULT 'pending' (004 did)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='profiles' AND column_name='account_status') THEN
    -- Ensure default
    EXECUTE 'ALTER TABLE public.profiles ALTER COLUMN account_status SET DEFAULT ''pending''::account_status';
  END IF;
END $$;

-- --------------------------------------------------------------------------
-- 7. Ensure tasks.project_id is NOT NULL (001:167) and TS TaskRow.project_id
--    is required. No change, but ensure service no longer sends null (P0-4).
-- --------------------------------------------------------------------------
-- No DDL — contract enforced by service throw if no project.

-- --------------------------------------------------------------------------
-- 8. Refresh PostgREST schema cache
-- --------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';
