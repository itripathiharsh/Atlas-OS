-- ==============================================================================
-- 023_storage_security_hardening.sql
-- Synchronize Storage RLS with Granular Files Permissions & Task/Meeting Relations
-- ==============================================================================

BEGIN;

DROP POLICY IF EXISTS "Active users can read atlas-files" ON storage.objects;
DROP POLICY IF EXISTS "Scoped read atlas-files" ON storage.objects;

-- SELECT POLICY FOR STORAGE: Enforce aligned permissions with public.files
CREATE POLICY "Scoped read atlas-files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'atlas-files'
    AND public.is_active_user()
    AND (
      public.is_admin_or_super()
      OR EXISTS (
        SELECT 1 FROM public.files f
        WHERE f.storage_path = storage.objects.name
          AND (
            lower(f.permissions) IN ('public', 'internal')
            OR (
              lower(f.permissions) = 'confidential' AND (
                f.owner_id = auth.uid()
                OR (f.project_id IS NOT NULL AND (public.is_project_member(f.project_id) OR public.is_project_owner(f.project_id)))
                OR (f.task_id IS NOT NULL AND EXISTS (
                  SELECT 1 FROM public.tasks t
                  WHERE t.id = f.task_id AND (
                    t.assignee_id = auth.uid()
                    OR public.is_project_member(t.project_id)
                    OR public.is_project_owner(t.project_id)
                  )
                ))
                OR (f.meeting_id IS NOT NULL AND (
                  EXISTS (SELECT 1 FROM public.meetings m WHERE m.id = f.meeting_id AND m.lead_id = auth.uid())
                  OR EXISTS (SELECT 1 FROM public.meeting_participants mp WHERE mp.meeting_id = f.meeting_id AND mp.user_id = auth.uid())
                ))
              )
            )
          )
      )
    )
  );

DROP POLICY IF EXISTS "Owners can delete atlas-files" ON storage.objects;
DROP POLICY IF EXISTS "Scoped delete atlas-files" ON storage.objects;

-- DELETE POLICY FOR STORAGE: Owner or admin can delete storage objects
CREATE POLICY "Scoped delete atlas-files"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'atlas-files'
    AND public.is_active_user()
    AND (
      public.is_admin_or_super()
      OR owner = auth.uid()
      OR owner_id = auth.uid()::text
      OR EXISTS (
        SELECT 1 FROM public.files f
        WHERE f.storage_path = storage.objects.name
          AND f.owner_id = auth.uid()
      )
    )
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
