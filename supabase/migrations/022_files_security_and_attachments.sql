-- ==============================================================================
-- 022_files_security_and_attachments.sql
-- Confidential File RLS Enforcement, Task Attachments, and Meeting Storage Security
-- ==============================================================================

BEGIN;

-- 1. Add task_id column to files table if not present
ALTER TABLE public.files
  ADD COLUMN IF NOT EXISTS task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE;

-- 2. Indexes for fast relation lookups
CREATE INDEX IF NOT EXISTS idx_files_task_id ON public.files(task_id);
CREATE INDEX IF NOT EXISTS idx_files_meeting_id ON public.files(meeting_id);
CREATE INDEX IF NOT EXISTS idx_files_project_id ON public.files(project_id);
CREATE INDEX IF NOT EXISTS idx_files_owner_id ON public.files(owner_id);
CREATE INDEX IF NOT EXISTS idx_files_permissions ON public.files(permissions);

-- 3. Confidential & Granular RLS Policies for Files
DROP POLICY IF EXISTS "Active users can view files" ON public.files;
DROP POLICY IF EXISTS "Active users can upload and manage files" ON public.files;
DROP POLICY IF EXISTS "Users can view authorized files" ON public.files;
DROP POLICY IF EXISTS "Users can upload files" ON public.files;
DROP POLICY IF EXISTS "Users can update own files" ON public.files;
DROP POLICY IF EXISTS "Users can delete own files" ON public.files;

-- SELECT POLICY: Enforce Confidential boundaries
CREATE POLICY "Users can view authorized files"
  ON public.files FOR SELECT TO authenticated
  USING (
    public.is_active_user() AND (
      -- Public / Internal files accessible to all active employees
      lower(permissions) IN ('public', 'internal')
      -- Confidential files strictly restricted to owner, admin, or authorized project/task/meeting members
      OR (
        lower(permissions) = 'confidential' AND (
          owner_id = auth.uid()
          OR public.is_admin_or_super()
          OR (project_id IS NOT NULL AND (public.is_project_owner(project_id) OR public.is_project_member(project_id)))
          OR (task_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.tasks t
            WHERE t.id = task_id AND (
              t.assignee_id = auth.uid()
              OR public.is_project_owner(t.project_id)
              OR public.is_project_member(t.project_id)
            )
          ))
          OR (meeting_id IS NOT NULL AND (
            EXISTS (SELECT 1 FROM public.meetings m WHERE m.id = meeting_id AND m.lead_id = auth.uid())
            OR EXISTS (SELECT 1 FROM public.meeting_participants mp WHERE mp.meeting_id = files.meeting_id AND mp.user_id = auth.uid())
          ))
        )
      )
    )
  );

-- INSERT POLICY: Active authenticated users can insert files they own
CREATE POLICY "Users can upload files"
  ON public.files FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_user() AND owner_id = auth.uid()
  );

-- UPDATE POLICY: File owners or admins can update file metadata
CREATE POLICY "Users can update own files"
  ON public.files FOR UPDATE TO authenticated
  USING (
    public.is_active_user() AND (owner_id = auth.uid() OR public.is_admin_or_super())
  );

-- DELETE POLICY: File owners or admins can delete files
CREATE POLICY "Users can delete own files"
  ON public.files FOR DELETE TO authenticated
  USING (
    public.is_active_user() AND (owner_id = auth.uid() OR public.is_admin_or_super())
  );

-- 4. Publication for Realtime
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.files;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
