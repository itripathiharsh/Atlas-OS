-- ==============================================================================
-- 027_ceo_command_center.sql
-- Dedicated CEO Role & Executive Command Center Security
-- ==============================================================================

BEGIN;

-- 1. Safely add 'ceo' to user_role enum
DO $$
BEGIN
  ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'ceo';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
