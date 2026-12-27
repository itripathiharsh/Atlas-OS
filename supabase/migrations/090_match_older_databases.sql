-- 090: The first live database was set up slightly differently from the update files. This brings it in line.
--      On a database made from these files, nothing changes.

BEGIN;

-- Anyone in the company could read and change every project question. The rules for the people on the project stay.
DROP POLICY IF EXISTS "Active users can view project doubts" ON public.project_doubts;
DROP POLICY IF EXISTS "Active users can create and answer project doubts" ON public.project_doubts;

-- People on a project may open its files (the same rules as in 015).
DROP POLICY IF EXISTS "Scoped select files" ON public.files;
CREATE POLICY "Scoped select files"
  ON public.files FOR SELECT TO authenticated
  USING (
    public.is_admin_or_super()
    OR (
      public.is_active_user() AND (
        owner_id = auth.uid()
        OR (
          project_id IS NOT NULL
          AND (public.is_project_member(project_id) OR public.is_project_owner(project_id))
        )
      )
    )
  );

DROP POLICY IF EXISTS "Scoped insert files" ON public.files;
CREATE POLICY "Scoped insert files"
  ON public.files FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND owner_id = auth.uid()
    AND (
      project_id IS NULL
      OR public.is_admin_or_super()
      OR public.is_project_member(project_id)
      OR public.is_project_owner(project_id)
    )
  );

DROP POLICY IF EXISTS "Scoped update files" ON public.files;
CREATE POLICY "Scoped update files"
  ON public.files FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_super()
    OR (
      public.is_active_user() AND (
        owner_id = auth.uid()
        OR (
          project_id IS NOT NULL
          AND (public.is_project_member(project_id) OR public.is_project_owner(project_id))
        )
      )
    )
  )
  WITH CHECK (
    public.is_admin_or_super()
    OR (
      public.is_active_user() AND (
        owner_id = auth.uid()
        OR (
          project_id IS NOT NULL
          AND (public.is_project_member(project_id) OR public.is_project_owner(project_id))
        )
      )
    )
  );

DROP POLICY IF EXISTS "Scoped delete files" ON public.files;
CREATE POLICY "Scoped delete files"
  ON public.files FOR DELETE TO authenticated
  USING (
    public.is_admin_or_super()
    OR (
      public.is_active_user() AND (
        owner_id = auth.uid()
        OR (
          project_id IS NOT NULL
          AND (public.is_project_member(project_id) OR public.is_project_owner(project_id))
        )
      )
    )
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
