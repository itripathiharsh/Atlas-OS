-- 084: A partner pipeline that can be used.
--
--  1. Six stages instead of nine. Contacted, Conversation and Meeting meant the same thing: you are talking.
--     Closed and Declined are both the end; the reason is kept in words.
--  2. Requirements and technical changes, at any stage: a partner can ask for a change long after they are active.
--  3. Comments, with a line added by the database each time a partner moves to another stage.
--  Who may read a partner may read and add these. Outside guests may not: this is what we say about them.

BEGIN;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'partner_stage' AND e.enumlabel = 'Conversation') THEN
    ALTER TYPE public.partner_stage RENAME VALUE 'Conversation' TO 'Talking';
    ALTER TYPE public.partner_stage RENAME VALUE 'Closed' TO 'Ended';
  END IF;
END $$;

ALTER TABLE public.partners ADD COLUMN IF NOT EXISTS ended_reason TEXT CHECK (length(ended_reason) <= 500);
UPDATE public.partners SET stage = 'Talking' WHERE stage::text IN ('Contacted', 'Meeting');
UPDATE public.partners SET stage = 'Ended', ended_reason = COALESCE(ended_reason, 'Declined') WHERE stage::text = 'Declined';
ALTER TABLE public.partners DROP CONSTRAINT IF EXISTS partners_six_stages;
ALTER TABLE public.partners ADD CONSTRAINT partners_six_stages CHECK (stage::text IN ('Prospect', 'Talking', 'Proposal', 'Negotiation', 'Active', 'Ended'));

CREATE TABLE IF NOT EXISTS public.partner_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  partner_id UUID NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'requirement' CHECK (kind IN ('requirement', 'change')),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  details TEXT CHECK (length(details) <= 2000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'agreed', 'done', 'dropped')),
  due_date DATE,
  created_by UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS public.partner_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  partner_id UUID NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'comment' CHECK (kind IN ('comment', 'stage')),
  body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 2000),
  author_id UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_partner_requirements_partner ON public.partner_requirements (partner_id);
CREATE INDEX IF NOT EXISTS idx_partner_requirements_org ON public.partner_requirements (organisation_id);
CREATE INDEX IF NOT EXISTS idx_partner_comments_partner ON public.partner_comments (partner_id, created_at);
CREATE INDEX IF NOT EXISTS idx_partner_comments_org ON public.partner_comments (organisation_id);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['partner_requirements', 'partner_comments'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated, service_role', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())', t);
    EXECUTE format('DROP POLICY IF EXISTS staff_only ON public.%I', t);
    EXECUTE format('CREATE POLICY staff_only ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()))', t);
    -- The rules of partners decide which partners this person sees.
    EXECUTE format('DROP POLICY IF EXISTS partner_read ON public.%I', t);
    EXECUTE format('CREATE POLICY partner_read ON public.%I FOR SELECT TO authenticated USING (partner_id IN (SELECT id FROM public.partners))', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS requirement_add ON public.partner_requirements;
CREATE POLICY requirement_add ON public.partner_requirements FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND partner_id IN (SELECT id FROM public.partners));
DROP POLICY IF EXISTS requirement_change ON public.partner_requirements;
CREATE POLICY requirement_change ON public.partner_requirements FOR UPDATE TO authenticated
  USING (partner_id IN (SELECT id FROM public.partners)) WITH CHECK (partner_id IN (SELECT id FROM public.partners));
DROP POLICY IF EXISTS requirement_remove ON public.partner_requirements;
CREATE POLICY requirement_remove ON public.partner_requirements FOR DELETE TO authenticated
  USING (partner_id IN (SELECT id FROM public.partners) AND (created_by = auth.uid() OR (SELECT public.is_manager_or_above())));

-- Nobody can write as somebody else, or write a stage line by hand. A comment is not edited later.
DROP POLICY IF EXISTS comment_add ON public.partner_comments;
CREATE POLICY comment_add ON public.partner_comments FOR INSERT TO authenticated
  WITH CHECK (kind = 'comment' AND author_id = auth.uid() AND partner_id IN (SELECT id FROM public.partners));
DROP POLICY IF EXISTS comment_remove ON public.partner_comments;
CREATE POLICY comment_remove ON public.partner_comments FOR DELETE TO authenticated
  USING (kind = 'comment' AND (author_id = auth.uid() OR (SELECT public.is_admin_or_super())));

CREATE OR REPLACE FUNCTION public.partner_requirement_keep()
RETURNS TRIGGER AS $$
BEGIN
  NEW.partner_id := OLD.partner_id;
  NEW.created_by := CASE WHEN NEW.created_by IS NULL THEN NULL ELSE OLD.created_by END;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
DROP TRIGGER IF EXISTS partner_requirement_keep ON public.partner_requirements;
CREATE TRIGGER partner_requirement_keep BEFORE UPDATE ON public.partner_requirements FOR EACH ROW EXECUTE FUNCTION public.partner_requirement_keep();

CREATE OR REPLACE FUNCTION public.partner_reason_only_when_ended()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.stage::text <> 'Ended' THEN NEW.ended_reason := NULL; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
DROP TRIGGER IF EXISTS partner_reason_only_when_ended ON public.partners;
CREATE TRIGGER partner_reason_only_when_ended BEFORE INSERT OR UPDATE ON public.partners FOR EACH ROW EXECUTE FUNCTION public.partner_reason_only_when_ended();

/* Tells the person who looks after a partner, but not about their own doing, and only if they can open the page. */
CREATE OR REPLACE FUNCTION public._tell_partner_owner(p_partner UUID, p_title TEXT, p_text TEXT)
RETURNS VOID AS $$
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
  SELECT p.organisation_id, p.owner_id, replace(p_title, '%', left(p.name, 80)), left(p_text, 160), '/partner/' || p.id, 'partner', FALSE
  FROM public.partners p JOIN public.profiles o ON o.id = p.owner_id
  WHERE p.id = p_partner AND p.owner_id <> auth.uid() AND o.account_status = 'active' AND o.role::text IN ('super_admin', 'ceo', 'admin', 'manager');
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public._tell_partner_owner(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.partner_changed()
RETURNS TRIGGER AS $$
BEGIN
  -- Only what a signed-in person does. Imports and repairs are not news.
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO public.partner_comments (organisation_id, partner_id, kind, body, author_id)
    VALUES (NEW.organisation_id, NEW.id, 'stage', 'Moved from ' || OLD.stage::text || ' to ' || NEW.stage::text || COALESCE('. ' || NULLIF(trim(NEW.ended_reason), ''), ''), auth.uid());
    PERFORM public._tell_partner_owner(NEW.id, '% moved to ' || NEW.stage::text, 'It was in ' || OLD.stage::text || '.');
  END IF;
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    PERFORM public._tell_partner_owner(NEW.id, 'You now look after %', COALESCE('Next step: ' || NULLIF(NEW.next_action, ''), 'No next step is set yet.'));
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
DROP TRIGGER IF EXISTS partner_changed ON public.partners;
CREATE TRIGGER partner_changed AFTER UPDATE ON public.partners FOR EACH ROW EXECUTE FUNCTION public.partner_changed();

CREATE OR REPLACE FUNCTION public.partner_news()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME = 'partner_requirements' THEN
    PERFORM public._tell_partner_owner(NEW.partner_id, CASE WHEN NEW.kind = 'change' THEN 'New technical change for %' ELSE 'New requirement for %' END, NEW.title);
  ELSIF NEW.kind = 'comment' THEN
    PERFORM public._tell_partner_owner(NEW.partner_id, 'New comment on %', NEW.body);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
DROP TRIGGER IF EXISTS partner_news ON public.partner_requirements;
CREATE TRIGGER partner_news AFTER INSERT ON public.partner_requirements FOR EACH ROW EXECUTE FUNCTION public.partner_news();
DROP TRIGGER IF EXISTS partner_news ON public.partner_comments;
CREATE TRIGGER partner_news AFTER INSERT ON public.partner_comments FOR EACH ROW EXECUTE FUNCTION public.partner_news();

DO $$
DECLARE f TEXT;
BEGIN
  FOREACH f IN ARRAY ARRAY['partner_requirement_keep()', 'partner_reason_only_when_ended()', 'partner_changed()', 'partner_news()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
