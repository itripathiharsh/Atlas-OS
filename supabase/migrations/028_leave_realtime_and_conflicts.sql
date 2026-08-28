-- ============================================================================
-- Migration 028: Employee Leave Workflow Completion
-- Description:
--   1. leave_requests realtime: REPLICA IDENTITY FULL + supabase_realtime
--      publication, so employees/managers see status changes live.
--   2. Database-level duplicate/conflict prevention: a requester can never
--      hold two overlapping active (pending/approved) leave requests.
--   No RLS policy is weakened; all existing access rules remain untouched.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Realtime coverage for leave_requests (matches 017/024 pattern)
-- ----------------------------------------------------------------------------
ALTER TABLE public.leave_requests REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'leave_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.leave_requests;
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Overlapping active-leave exclusion (duplicate/conflict prevention).
--    Requires btree_gist (pre-provisioned on Supabase). Only pending and
--    approved requests participate — rejected/cancelled rows are free again.
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leave_requests_no_overlapping_active'
      AND conrelid = 'public.leave_requests'::regclass
  ) THEN
    ALTER TABLE public.leave_requests
      ADD CONSTRAINT leave_requests_no_overlapping_active
      EXCLUDE USING gist (
        user_id WITH =,
        daterange(start_date, end_date, '[]') WITH &&
      ) WHERE (status IN ('pending', 'approved'));
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
