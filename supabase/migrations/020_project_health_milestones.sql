-- ==============================================================================
-- 020_project_health_milestones.sql
-- Real Project Milestones Enhancements & Realtime Publication
-- ==============================================================================

BEGIN;

ALTER TABLE public.project_milestones 
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS completed BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_project_milestones_proj ON public.project_milestones(project_id);
CREATE INDEX IF NOT EXISTS idx_project_milestones_date ON public.project_milestones(date);

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.project_milestones;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
