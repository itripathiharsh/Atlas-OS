-- ==============================================================================
-- P2-11 SECURITY REMEDIATION — FILES & KNOWLEDGE
-- ==============================================================================
-- Fixes critical RLS over-permissiveness found in audit P2-11.
-- Antigravity must apply this migration via MCP. Do NOT apply manually.
--
-- Changes:
-- 1. files table RLS: restrict SELECT/INSERT/UPDATE/DELETE to owner,
--    authorized project members, or admin/super_admin (was is_active_user() for all).
-- 2. storage.objects RLS for atlas-files: SELECT/DELETE must be consistent with
--    files row authorization (was any active user could read any file).
-- 3. knowledge_documents RLS: restrict UPDATE/DELETE to author or Team Lead+/
--    Admin/Super Admin (was any active user).
-- 4. Indexes for performance of new policies.
-- ==============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. FILES TABLE RLS — replace permissive policies
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Active users can view files" ON public.files;
DROP POLICY IF EXISTS "Active users can upload and manage files" ON public.files;
DROP POLICY IF EXISTS "Scoped select files" ON public.files;
DROP POLICY IF EXISTS "Scoped insert files" ON public.files;
DROP POLICY IF EXISTS "Scoped update files" ON public.files;
DROP POLICY IF EXISTS "Scoped delete files" ON public.files;

-- SELECT: owner, project members/owners, or admin/super_admin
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

-- INSERT: active user creating own file, optionally linked to a project they belong to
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

-- UPDATE: owner, project members/owners, or admin/super_admin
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

-- DELETE: same as UPDATE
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

-- Indexes for policy performance
CREATE INDEX IF NOT EXISTS idx_files_owner ON public.files(owner_id);
CREATE INDEX IF NOT EXISTS idx_files_project ON public.files(project_id);
CREATE INDEX IF NOT EXISTS idx_files_storage_path ON public.files(storage_path);

-- --------------------------------------------------------------------------
-- 2. STORAGE RLS — make SELECT/DELETE consistent with files row
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Active users can read atlas-files" ON storage.objects;
DROP POLICY IF EXISTS "Scoped read atlas-files" ON storage.objects;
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
            f.owner_id = auth.uid()
            OR (
              f.project_id IS NOT NULL
              AND (public.is_project_member(f.project_id) OR public.is_project_owner(f.project_id))
            )
          )
      )
    )
  );

DROP POLICY IF EXISTS "Owners can delete atlas-files" ON storage.objects;
DROP POLICY IF EXISTS "Scoped delete atlas-files" ON storage.objects;
CREATE POLICY "Scoped delete atlas-files"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'atlas-files'
    AND (
      public.is_admin_or_super()
      OR owner = auth.uid()
      OR owner_id = auth.uid()::text
      OR EXISTS (
        SELECT 1 FROM public.files f
        WHERE f.storage_path = storage.objects.name
          AND (
            f.project_id IS NOT NULL
            AND (public.is_project_member(f.project_id) OR public.is_project_owner(f.project_id))
          )
      )
    )
  );

-- Keep INSERT/UPDATE policies from 009 unchanged (active users can upload, owners can update)
-- No change to bucket public flag (remains private)

-- --------------------------------------------------------------------------
-- 3. KNOWLEDGE_DOCUMENTS RLS — restrict UPDATE/DELETE
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Active users can view knowledge documents" ON public.knowledge_documents;
DROP POLICY IF EXISTS "Active users can create and edit knowledge documents" ON public.knowledge_documents;
DROP POLICY IF EXISTS "Scoped select knowledge_documents" ON public.knowledge_documents;
DROP POLICY IF EXISTS "Scoped insert knowledge_documents" ON public.knowledge_documents;
DROP POLICY IF EXISTS "Scoped update knowledge_documents" ON public.knowledge_documents;
DROP POLICY IF EXISTS "Scoped delete knowledge_documents" ON public.knowledge_documents;

CREATE POLICY "Scoped select knowledge_documents"
  ON public.knowledge_documents FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Scoped insert knowledge_documents"
  ON public.knowledge_documents FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user());

CREATE POLICY "Scoped update knowledge_documents"
  ON public.knowledge_documents FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_super()
    OR public.is_team_lead_or_above()
    OR author_id = auth.uid()
  )
  WITH CHECK (
    public.is_admin_or_super()
    OR public.is_team_lead_or_above()
    OR author_id = auth.uid()
  );

CREATE POLICY "Scoped delete knowledge_documents"
  ON public.knowledge_documents FOR DELETE TO authenticated
  USING (
    public.is_admin_or_super()
    OR public.is_team_lead_or_above()
    OR author_id = auth.uid()
  );

CREATE INDEX IF NOT EXISTS idx_knowledge_author ON public.knowledge_documents(author_id);

NOTIFY pgrst, 'reload schema';

COMMIT;
