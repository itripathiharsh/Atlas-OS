-- ============================================================================
-- Migration 018: Knowledge Document Version History
-- Description:
--   Creates table public.knowledge_document_versions to store real immutable
--   snapshots of documents over time. Configures RLS, indexes, and Realtime.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.knowledge_document_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES public.knowledge_documents(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  author_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_doc_versions_doc_id ON public.knowledge_document_versions(document_id);
CREATE INDEX IF NOT EXISTS idx_doc_versions_created_at ON public.knowledge_document_versions(created_at DESC);

-- Enable RLS
ALTER TABLE public.knowledge_document_versions ENABLE ROW LEVEL SECURITY;

-- 1. Active users can view versions of documents they can view
CREATE POLICY "Active users can view doc versions"
  ON public.knowledge_document_versions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.account_status = 'active'
    )
  );

-- 2. Authors, Admins, and Team Leads can insert versions
CREATE POLICY "Authorized users can insert doc versions"
  ON public.knowledge_document_versions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      JOIN public.knowledge_documents d ON d.id = document_id
      WHERE p.id = auth.uid()
        AND p.account_status = 'active'
        AND (
          p.role IN ('super_admin', 'admin', 'manager', 'team_lead')
          OR d.author_id = auth.uid()
        )
    )
  );

-- 3. Only Admins can delete versions
CREATE POLICY "Admins can delete doc versions"
  ON public.knowledge_document_versions
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.account_status = 'active'
        AND profiles.role IN ('super_admin', 'admin')
    )
  );

-- Set REPLICA IDENTITY FULL and add to Realtime publication
ALTER TABLE public.knowledge_document_versions REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'knowledge_document_versions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.knowledge_document_versions;
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
WHEN others THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';
