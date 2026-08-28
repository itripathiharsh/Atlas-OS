-- ==============================================================================
-- ATLAS STORAGE BUCKET: 009_storage_bucket.sql — P2-1 Files / Storage
-- ==============================================================================
-- Creates the private `atlas-files` bucket and its Storage RLS policies.
-- The `files` table RLS is already correct via 006_authz (is_active_user).
-- This migration makes Storage authoritative and synchronized with `files`.

-- Create bucket `atlas-files` as private (public = false)
INSERT INTO storage.buckets (id, name, public)
VALUES ('atlas-files', 'atlas-files', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- Ensure bucket is private
UPDATE storage.buckets SET public = false WHERE id = 'atlas-files';

-- Drop old public policies
DROP POLICY IF EXISTS "Public can view files in atlas-files" ON storage.objects;
DROP POLICY IF EXISTS "Public can upload files in atlas-files" ON storage.objects;
DROP POLICY IF EXISTS "Public can update files in atlas-files" ON storage.objects;
DROP POLICY IF EXISTS "Public can delete files in atlas-files" ON storage.objects;

-- Drop previous policies
DROP POLICY IF EXISTS "Active users can upload to atlas-files" ON storage.objects;
DROP POLICY IF EXISTS "Active users can read atlas-files" ON storage.objects;
DROP POLICY IF EXISTS "Owners can update atlas-files" ON storage.objects;
DROP POLICY IF EXISTS "Owners can delete atlas-files" ON storage.objects;

-- --------------------------------------------------------------------------
-- Storage RLS — storage.objects is the underlying table for all buckets.
-- We use `is_active_user()` (profiles.account_status='active') as the
-- single source for file access, matching `files` table RLS.
-- --------------------------------------------------------------------------

-- Allow active users to INSERT objects into atlas-files
CREATE POLICY "Active users can upload to atlas-files"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'atlas-files'
  AND public.is_active_user()
);

-- Allow active users to SELECT (download/preview) objects
CREATE POLICY "Active users can read atlas-files"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'atlas-files'
  AND public.is_active_user()
);

-- Allow owners to UPDATE their objects (e.g., overwrite)
CREATE POLICY "Owners can update atlas-files"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'atlas-files'
  AND public.is_active_user()
  AND (owner = auth.uid() OR owner_id = auth.uid()::text)
)
WITH CHECK (
  bucket_id = 'atlas-files'
  AND public.is_active_user()
);

-- Allow owners or admins to DELETE
CREATE POLICY "Owners can delete atlas-files"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'atlas-files'
  AND (
    public.is_admin_or_super()
    OR owner = auth.uid()
    OR owner_id = auth.uid()::text
  )
);
