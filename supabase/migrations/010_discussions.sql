-- ==============================================================================
-- DISCUSSIONS — REAL PERSISTENT CHAT: 010_discussions.sql — P2-5.1
-- ==============================================================================
-- Replaces ephemeral useState(INITIAL_MESSAGES) with Supabase persistence.
-- Channels/messages are organization-wide (no private channel_members yet).
-- If private channels are needed later, add channel_members table.
--
-- Tables:
--  - channels: organization-wide discussion channels
--  - messages: channel messages, author_id = auth.uid()

-- --------------------------------------------------------------------------
-- 1. Channels table
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.channels (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(120) NOT NULL UNIQUE,
    description TEXT,
    category VARCHAR(60) NOT NULL DEFAULT 'General',
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_channels_name ON public.channels(name);
CREATE INDEX IF NOT EXISTS idx_channels_category ON public.channels(category);

-- --------------------------------------------------------------------------
-- 2. Messages table
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    channel_id UUID NOT NULL REFERENCES public.channels(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT NOT NULL CHECK (char_length(content) > 0 AND char_length(content) <= 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_channel_id ON public.messages(channel_id);
CREATE INDEX IF NOT EXISTS idx_messages_author_id ON public.messages(author_id);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON public.messages(channel_id, created_at ASC);

-- --------------------------------------------------------------------------
-- 3. RLS
-- --------------------------------------------------------------------------
ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- Channels: all active users can read, only active can create (admin/lead in app, but RLS allows any active to create for now)
DROP POLICY IF EXISTS "Active users can view channels" ON public.channels;
CREATE POLICY "Active users can view channels"
ON public.channels FOR SELECT TO authenticated
USING (public.is_active_user());

DROP POLICY IF EXISTS "Active users can create channels" ON public.channels;
CREATE POLICY "Active users can create channels"
ON public.channels FOR INSERT TO authenticated
WITH CHECK (public.is_active_user() AND created_by = auth.uid());

DROP POLICY IF EXISTS "Creators can update channels" ON public.channels;
CREATE POLICY "Creators can update channels"
ON public.channels FOR UPDATE TO authenticated
USING (public.is_active_user() AND (created_by = auth.uid() OR public.is_admin_or_super()))
WITH CHECK (public.is_active_user());

-- Messages: active users can read messages in any channel they can see (org-wide)
DROP POLICY IF EXISTS "Active users can view messages" ON public.messages;
CREATE POLICY "Active users can view messages"
ON public.messages FOR SELECT TO authenticated
USING (public.is_active_user());

DROP POLICY IF EXISTS "Active users can create own messages" ON public.messages;
CREATE POLICY "Active users can create own messages"
ON public.messages FOR INSERT TO authenticated
WITH CHECK (public.is_active_user() AND author_id = auth.uid());

DROP POLICY IF EXISTS "Authors can update own messages" ON public.messages;
CREATE POLICY "Authors can update own messages"
ON public.messages FOR UPDATE TO authenticated
USING (public.is_active_user() AND author_id = auth.uid())
WITH CHECK (public.is_active_user() AND author_id = auth.uid());

DROP POLICY IF EXISTS "Authors can delete own messages" ON public.messages;
CREATE POLICY "Authors can delete own messages"
ON public.messages FOR DELETE TO authenticated
USING (public.is_active_user() AND (author_id = auth.uid() OR public.is_admin_or_super()));

-- --------------------------------------------------------------------------
-- 4. Seed static channels (migrate DEFAULT_CHANNELS into DB)
--    Use stable UUIDs so the migration is idempotent and UI can keep using
--    the same channel IDs/slugs.
-- --------------------------------------------------------------------------
INSERT INTO public.channels (id, name, description, category) VALUES
  ('11111111-0000-4000-a000-000000000001', 'general-org', 'Company-wide announcements, open team discussions, and culture updates.', 'Organization'),
  ('11111111-0000-4000-a000-000000000002', 'core-architecture', 'Distributed sync protocol discussion, Raft consensus invariants, and benchmarking.', 'Engineering'),
  ('11111111-0000-4000-a000-000000000003', 'product-sentio', 'Sentio Systems SDK integration, token auth schemas, and telemetry sync.', 'Product'),
  ('11111111-0000-4000-a000-000000000004', 'strategic-partnerships', 'Tier 1 enterprise discussions, NDA exchanges, and executive POC roadmaps.', 'Operations'),
  ('11111111-0000-4000-a000-000000000005', 'devops-secops', 'Infrastructure CI/CD pipelines, cluster health, and zero-trust policy enforcement.', 'Security')
ON CONFLICT (id) DO NOTHING;

-- Also seed via unique name to handle already-inserted via name
INSERT INTO public.channels (name, description, category) VALUES
  ('general-org', 'Company-wide announcements, open team discussions, and culture updates.', 'Organization'),
  ('core-architecture', 'Distributed sync protocol discussion, Raft consensus invariants, and benchmarking.', 'Engineering'),
  ('product-sentio', 'Sentio Systems SDK integration, token auth schemas, and telemetry sync.', 'Product'),
  ('strategic-partnerships', 'Tier 1 enterprise discussions, NDA exchanges, and executive POC roadmaps.', 'Operations'),
  ('devops-secops', 'Infrastructure CI/CD pipelines, cluster health, and zero-trust policy enforcement.', 'Security')
ON CONFLICT (name) DO NOTHING;

-- --------------------------------------------------------------------------
-- 5. Enable Realtime for messages (if not already)
-- --------------------------------------------------------------------------
-- Supabase Realtime uses the `supabase_realtime` publication. Add messages.
ALTER TABLE public.messages REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;
EXCEPTION WHEN duplicate_object THEN NULL;
WHEN others THEN NULL;
END $$;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';
