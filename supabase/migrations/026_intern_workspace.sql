-- ==============================================================================
-- 026_intern_workspace.sql
-- Dedicated Intern Role & Workspace Security
-- ==============================================================================

BEGIN;

-- 1. Safely add 'intern' to user_role enum
DO $$
BEGIN
  ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'intern';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
