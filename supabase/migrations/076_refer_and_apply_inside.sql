-- 076: Jobs people can read, refer someone for, or put their own hand up for.
--
--  1. A job has a description, a pay range and a hiring manager who is a real person in Atlas.
--  2. Everyone on staff can refer someone, or say they are interested themselves. They follow it without seeing scores or other candidates.
--  3. A hiring manager works with the candidates of their own job, whatever their role is.
--  4. When a colleague applies, only HR and that job's hiring manager know. Nobody decides on their own application.
--  5. HR and the hiring manager are told about new people. The person who referred, or applied, is told when something changes.

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Jobs
-- --------------------------------------------------------------------------
ALTER TABLE public.job_openings
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS pay_range TEXT,
  ADD COLUMN IF NOT EXISTS hiring_manager_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.job_openings DROP CONSTRAINT IF EXISTS job_openings_status_check;
UPDATE public.job_openings SET status = 'closed' WHERE status NOT IN ('open', 'closed');
ALTER TABLE public.job_openings ADD CONSTRAINT job_openings_status_check CHECK (status IN ('open', 'closed'));

-- Jobs so far only had a typed name. Link it where exactly one colleague has that name.
UPDATE public.job_openings j SET hiring_manager_id = m.id
FROM (SELECT organisation_id, lower(trim(name)) AS name, (array_agg(id))[1] AS id FROM public.profiles
      WHERE role <> 'guest' AND account_status = 'active' GROUP BY 1, 2 HAVING count(*) = 1) m
WHERE j.hiring_manager_id IS NULL AND m.organisation_id = j.organisation_id AND m.name = lower(trim(j.hiring_manager));

CREATE OR REPLACE FUNCTION public.check_hiring_manager()
RETURNS TRIGGER AS $$
DECLARE v_name TEXT;
BEGIN
  IF NEW.hiring_manager_id IS NULL THEN
    -- Taken off by HR: the old name goes too. An account that was deleted keeps its name on the job.
    IF TG_OP = 'UPDATE' AND OLD.hiring_manager_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.profiles WHERE id = OLD.hiring_manager_id) THEN NEW.hiring_manager := NULL; END IF;
    RETURN NEW;
  END IF;
  SELECT name INTO v_name FROM public.profiles
  WHERE id = NEW.hiring_manager_id AND organisation_id = NEW.organisation_id AND role <> 'guest'
    AND (account_status = 'active' OR (TG_OP = 'UPDATE' AND NEW.hiring_manager_id = OLD.hiring_manager_id));
  IF NOT FOUND THEN RAISE EXCEPTION 'Choose a hiring manager who works here.'; END IF;
  NEW.hiring_manager := v_name;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.check_hiring_manager() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_check_hiring_manager ON public.job_openings;
CREATE TRIGGER trg_check_hiring_manager BEFORE INSERT OR UPDATE ON public.job_openings
  FOR EACH ROW EXECUTE FUNCTION public.check_hiring_manager();

CREATE OR REPLACE FUNCTION public.is_hiring_manager_of(p_job UUID)
RETURNS BOOLEAN AS $$
  SELECT public.is_staff() AND EXISTS (
    SELECT 1 FROM public.job_openings j WHERE j.id = p_job AND j.hiring_manager_id = auth.uid() AND j.organisation_id = public.current_org_id()
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.is_hiring_manager_of(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_hiring_manager_of(UUID) TO authenticated;

-- --------------------------------------------------------------------------
-- 2. Who put a candidate forward, and who may see them
-- --------------------------------------------------------------------------
ALTER TABLE public.candidates
  ADD COLUMN IF NOT EXISTS referred_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS applicant_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS note TEXT,
  ADD COLUMN IF NOT EXISTS profile_url TEXT;
ALTER TABLE public.candidates DROP CONSTRAINT IF EXISTS candidates_profile_url_check;
ALTER TABLE public.candidates ADD CONSTRAINT candidates_profile_url_check CHECK (profile_url IS NULL OR profile_url ~* '^https?://');
CREATE INDEX IF NOT EXISTS candidates_referred_by_idx ON public.candidates (referred_by) WHERE referred_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS candidates_job_idx ON public.candidates (job_id);
CREATE UNIQUE INDEX IF NOT EXISTS candidates_one_application_idx ON public.candidates (job_id, applicant_id) WHERE applicant_id IS NOT NULL;

DROP POLICY IF EXISTS candidates_read ON public.candidates;
CREATE POLICY candidates_read ON public.candidates FOR SELECT
  USING (public.is_hr() OR (public.is_manager_or_above() AND applicant_id IS NULL) OR public.is_hiring_manager_of(job_id));
DROP POLICY IF EXISTS candidates_write ON public.candidates;
CREATE POLICY candidates_write ON public.candidates FOR ALL
  USING (public.is_hr() OR (public.is_manager_or_above() AND applicant_id IS NULL) OR public.is_hiring_manager_of(job_id))
  WITH CHECK (public.is_hr() OR (public.is_manager_or_above() AND applicant_id IS NULL) OR public.is_hiring_manager_of(job_id));

-- Runs as the person who is signed in, so current_user tells a direct change apart from the functions below.
CREATE OR REPLACE FUNCTION public.protect_candidate_source()
RETURNS TRIGGER AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.referred_by := NULL;
    NEW.applicant_id := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.referred_by, NEW.applicant_id, NEW.note) IS DISTINCT FROM (OLD.referred_by, OLD.applicant_id, OLD.note)
    OR (OLD.applicant_id IS NOT NULL AND NEW.job_id IS DISTINCT FROM OLD.job_id) THEN
    RAISE EXCEPTION 'Who put a candidate forward, and what they wrote, cannot be changed.';
  END IF;
  IF OLD.applicant_id = auth.uid() THEN RAISE EXCEPTION 'You cannot decide on your own application.'; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
DROP TRIGGER IF EXISTS trg_protect_candidate_source ON public.candidates;
CREATE TRIGGER trg_protect_candidate_source BEFORE INSERT OR UPDATE ON public.candidates
  FOR EACH ROW EXECUTE FUNCTION public.protect_candidate_source();

-- --------------------------------------------------------------------------
-- 3. Refer someone, apply yourself, take it back, follow it
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.open_job_for_me(p_job UUID)
RETURNS public.job_openings AS $$
DECLARE v_job public.job_openings;
BEGIN
  IF NOT public.is_staff() THEN RAISE EXCEPTION 'Only people who work here can do this.'; END IF;
  IF NOT public.is_addon_enabled('hirewise') THEN RAISE EXCEPTION 'Hirewise is switched off.'; END IF;
  -- The lock makes two people putting the same person forward wait for each other.
  SELECT * INTO v_job FROM public.job_openings WHERE id = p_job AND organisation_id = public.current_org_id() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This job is no longer there.'; END IF;
  IF v_job.status <> 'open' THEN RAISE EXCEPTION 'This job is closed now.'; END IF;
  RETURN v_job;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.open_job_for_me(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.refer_candidate(p_job UUID, p_name TEXT, p_email TEXT, p_note TEXT DEFAULT NULL, p_profile_url TEXT DEFAULT NULL)
RETURNS UUID AS $$
DECLARE
  v_job public.job_openings := public.open_job_for_me(p_job);
  v_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_name TEXT := trim(COALESCE(p_name, ''));
  v_url TEXT := NULLIF(trim(COALESCE(p_profile_url, '')), '');
  v_id UUID;
BEGIN
  IF length(v_name) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Enter their full name.'; END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(v_email) > 200 THEN RAISE EXCEPTION 'Enter a valid email address.'; END IF;
  IF v_url IS NOT NULL AND (v_url !~* '^https?://' OR length(v_url) > 500) THEN RAISE EXCEPTION 'The link has to start with https://'; END IF;
  IF length(COALESCE(p_note, '')) > 1000 THEN RAISE EXCEPTION 'Keep the note under 1,000 letters.'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND lower(email) = v_email) THEN RAISE EXCEPTION 'That is your own email. Use "I''m interested" to apply yourself.'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE organisation_id = v_job.organisation_id AND lower(email) = v_email AND account_status = 'active' AND role <> 'guest') THEN
    RAISE EXCEPTION 'This person already works here. They can press "I''m interested" themselves.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.candidates WHERE job_id = v_job.id AND lower(email) = v_email) THEN RAISE EXCEPTION 'HR already has this person for this job.'; END IF;
  INSERT INTO public.candidates (organisation_id, name, email, role_title, job_id, stage, score, applied_at, referred_by, note, profile_url)
  VALUES (v_job.organisation_id, v_name, v_email, v_job.title, v_job.id, 'applied', 0, (NOW() AT TIME ZONE 'Asia/Kolkata')::date, auth.uid(), NULLIF(trim(COALESCE(p_note, '')), ''), v_url)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.apply_for_job(p_job UUID, p_note TEXT DEFAULT NULL)
RETURNS UUID AS $$
DECLARE
  v_job public.job_openings := public.open_job_for_me(p_job);
  v_me RECORD;
  v_id UUID;
BEGIN
  IF v_job.hiring_manager_id = auth.uid() THEN RAISE EXCEPTION 'You are the hiring manager for this job. Ask HR to choose someone else first.'; END IF;
  IF length(COALESCE(p_note, '')) > 1000 THEN RAISE EXCEPTION 'Keep the note under 1,000 letters.'; END IF;
  -- Changed your mind and changed it back: start fresh.
  DELETE FROM public.candidates WHERE job_id = v_job.id AND applicant_id = auth.uid() AND stage = 'withdrawn';
  IF EXISTS (SELECT 1 FROM public.candidates WHERE job_id = v_job.id AND applicant_id = auth.uid()) THEN RAISE EXCEPTION 'You have already applied for this job.'; END IF;
  SELECT p.name, p.email, p.title, d.name AS department INTO v_me FROM public.profiles p LEFT JOIN public.departments d ON d.id = p.department_id WHERE p.id = auth.uid();
  INSERT INTO public.candidates (organisation_id, name, email, role_title, job_id, stage, score, experience, applied_at, applicant_id, note)
  VALUES (v_job.organisation_id, COALESCE(v_me.name, v_me.email), lower(v_me.email), v_job.title, v_job.id, 'applied', 0,
    NULLIF(concat_ws(', ', NULLIF(v_me.title, ''), v_me.department), ''), (NOW() AT TIME ZONE 'Asia/Kolkata')::date, auth.uid(), NULLIF(trim(COALESCE(p_note, '')), ''))
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.withdraw_my_application(p_id UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE public.candidates SET stage = 'withdrawn'
  WHERE id = p_id AND applicant_id = auth.uid() AND organisation_id = public.current_org_id() AND stage IN ('applied', 'screening', 'technical', 'offer');
  IF NOT FOUND THEN RAISE EXCEPTION 'This application can no longer be taken back.'; END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Only what the person may know: no score, and nothing about anyone else.
CREATE OR REPLACE FUNCTION public.my_referrals_and_applications()
RETURNS TABLE (id UUID, job_id UUID, job_title TEXT, kind TEXT, name TEXT, stage TEXT, applied_at DATE) AS $$
  SELECT c.id, c.job_id, COALESCE(j.title, c.role_title), CASE WHEN c.applicant_id = auth.uid() THEN 'application' ELSE 'referral' END, c.name, c.stage::text, c.applied_at
  FROM public.candidates c LEFT JOIN public.job_openings j ON j.id = c.job_id
  WHERE (c.referred_by = auth.uid() OR c.applicant_id = auth.uid()) AND c.organisation_id = public.current_org_id()
    AND public.is_staff() AND public.is_addon_enabled('hirewise')
  ORDER BY c.applied_at DESC, c.name;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

DO $$
DECLARE v_f TEXT;
BEGIN
  FOREACH v_f IN ARRAY ARRAY['refer_candidate(uuid, text, text, text, text)', 'apply_for_job(uuid, text)', 'withdraw_my_application(uuid)', 'my_referrals_and_applications()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', v_f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', v_f);
  END LOOP;
END $$;

-- --------------------------------------------------------------------------
-- 4. Telling people
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tell_about_candidate()
RETURNS TRIGGER AS $$
DECLARE
  v_job TEXT := left(NEW.role_title, 100);
  v_from TEXT;
  v_person UUID := COALESCE(NEW.applicant_id, NEW.referred_by);
  v_title TEXT;
BEGIN
  IF auth.uid() IS NULL OR v_person IS NULL THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT name INTO v_from FROM public.profiles WHERE id = NEW.referred_by;
    v_title := left(CASE WHEN NEW.applicant_id IS NOT NULL THEN NEW.name || ' is interested in ' || v_job ELSE v_from || ' referred ' || NEW.name END, 200);
    INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
    SELECT NEW.organisation_id, p.id, v_title, CASE WHEN NEW.applicant_id IS NOT NULL THEN 'Only HR and the hiring manager can see this.' ELSE 'For ' || v_job || '.' END,
      '/add-ons/hirewise', 'hiring', FALSE, 'hiring_new:' || NEW.id
    FROM public.profiles p
    WHERE p.organisation_id = NEW.organisation_id AND p.account_status = 'active' AND p.id <> auth.uid()
      AND (p.role = 'hr' OR p.id = (SELECT hiring_manager_id FROM public.job_openings WHERE id = NEW.job_id))
    ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    RETURN NEW;
  END IF;

  IF NEW.stage = OLD.stage OR v_person = auth.uid() THEN RETURN NEW; END IF;
  v_title := CASE NEW.stage
    WHEN 'screening' THEN 'HR is looking at ' WHEN 'technical' THEN 'Interviews have started for ' WHEN 'hired' THEN 'Good news about ' WHEN 'rejected' THEN 'An update about '
  END;
  -- An offer is private until it is accepted.
  IF v_title IS NULL THEN RETURN NEW; END IF;
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
  VALUES (NEW.organisation_id, v_person, left(v_title || CASE WHEN NEW.applicant_id IS NOT NULL THEN 'your application' ELSE NEW.name END, 200),
    CASE NEW.stage WHEN 'hired' THEN v_job || ': the offer was accepted.' WHEN 'rejected' THEN v_job || ': not selected this time.' ELSE 'For ' || v_job || '.' END,
    '/add-ons/hirewise', 'hiring', FALSE, 'hiring_stage:' || NEW.id || ':' || NEW.stage)
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.tell_about_candidate() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tell_about_candidate ON public.candidates;
CREATE TRIGGER trg_tell_about_candidate AFTER INSERT OR UPDATE OF stage ON public.candidates
  FOR EACH ROW EXECUTE FUNCTION public.tell_about_candidate();

CREATE OR REPLACE FUNCTION public.tell_hiring_manager()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NULL OR NEW.hiring_manager_id IS NULL OR NEW.hiring_manager_id = auth.uid() OR (TG_OP = 'UPDATE' AND NEW.hiring_manager_id IS NOT DISTINCT FROM OLD.hiring_manager_id) THEN RETURN NEW; END IF;
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
  VALUES (NEW.organisation_id, NEW.hiring_manager_id, 'You are the hiring manager for ' || left(NEW.title, 120), 'You can see and move its candidates in Hirewise.', '/add-ons/hirewise', 'hiring', FALSE, 'hiring_manager:' || NEW.id)
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.tell_hiring_manager() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tell_hiring_manager ON public.job_openings;
CREATE TRIGGER trg_tell_hiring_manager AFTER INSERT OR UPDATE ON public.job_openings
  FOR EACH ROW EXECUTE FUNCTION public.tell_hiring_manager();

NOTIFY pgrst, 'reload schema';

COMMIT;
