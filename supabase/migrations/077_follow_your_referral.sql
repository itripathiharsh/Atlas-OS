-- 077: Following a referral, step by step.
--
--  1. We keep when a candidate last moved, and how far they had got if they were turned down or dropped out.
--  2. The person who referred them (or applied) sees both, and is told about every step.

BEGIN;

ALTER TABLE public.candidates
  ADD COLUMN IF NOT EXISTS stage_changed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_from TEXT;

-- The time and the step are ours, whatever the browser sends.
CREATE OR REPLACE FUNCTION public.note_candidate_step()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN NEW.stage_changed_at := NOW(); NEW.closed_from := NULL; END IF;
  ELSIF NEW.stage IS DISTINCT FROM OLD.stage THEN
    NEW.stage_changed_at := NOW();
    NEW.closed_from := CASE
      WHEN NEW.stage NOT IN ('rejected', 'withdrawn') THEN NULL
      WHEN OLD.stage IN ('rejected', 'withdrawn') THEN OLD.closed_from
      ELSE OLD.stage
    END;
  ELSE
    NEW.stage_changed_at := OLD.stage_changed_at;
    NEW.closed_from := OLD.closed_from;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
DROP TRIGGER IF EXISTS trg_note_candidate_step ON public.candidates;
CREATE TRIGGER trg_note_candidate_step BEFORE INSERT OR UPDATE ON public.candidates
  FOR EACH ROW EXECUTE FUNCTION public.note_candidate_step();

DROP FUNCTION IF EXISTS public.my_referrals_and_applications();
CREATE FUNCTION public.my_referrals_and_applications()
RETURNS TABLE (id UUID, job_id UUID, job_title TEXT, kind TEXT, name TEXT, stage TEXT, applied_at DATE, stage_changed_at TIMESTAMPTZ, closed_from TEXT) AS $$
  SELECT c.id, c.job_id, COALESCE(j.title, c.role_title), CASE WHEN c.applicant_id = auth.uid() THEN 'application' ELSE 'referral' END, c.name, c.stage::text, c.applied_at, c.stage_changed_at, c.closed_from
  FROM public.candidates c LEFT JOIN public.job_openings j ON j.id = c.job_id
  WHERE (c.referred_by = auth.uid() OR c.applicant_id = auth.uid()) AND c.organisation_id = public.current_org_id()
    AND public.is_staff() AND public.is_addon_enabled('hirewise')
  ORDER BY c.applied_at DESC, c.name;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.my_referrals_and_applications() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_referrals_and_applications() TO authenticated;

CREATE OR REPLACE FUNCTION public.tell_about_candidate()
RETURNS TRIGGER AS $$
DECLARE
  v_job TEXT := left(NEW.role_title, 100);
  v_from TEXT;
  v_person UUID := COALESCE(NEW.applicant_id, NEW.referred_by);
  v_own BOOLEAN := NEW.applicant_id IS NOT NULL;
  v_title TEXT;
BEGIN
  IF auth.uid() IS NULL OR v_person IS NULL THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT name INTO v_from FROM public.profiles WHERE id = NEW.referred_by;
    v_title := left(CASE WHEN v_own THEN NEW.name || ' is interested in ' || v_job ELSE v_from || ' referred ' || NEW.name END, 200);
    INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
    SELECT NEW.organisation_id, p.id, v_title, CASE WHEN v_own THEN 'Only HR and the hiring manager can see this.' ELSE 'For ' || v_job || '.' END,
      '/add-ons/hirewise', 'hiring', FALSE, 'hiring_new:' || NEW.id
    FROM public.profiles p
    WHERE p.organisation_id = NEW.organisation_id AND p.account_status = 'active' AND p.id <> auth.uid()
      AND (p.role = 'hr' OR p.id = (SELECT hiring_manager_id FROM public.job_openings WHERE id = NEW.job_id))
    ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    RETURN NEW;
  END IF;

  IF NEW.stage = OLD.stage OR v_person = auth.uid() THEN RETURN NEW; END IF;
  -- Same words as mySteps() and myStatus() in src/lib/hiringPipeline.ts.
  v_title := CASE NEW.stage
    WHEN 'screening' THEN CASE WHEN v_own THEN 'Your application is being reviewed' ELSE NEW.name || ' is being reviewed' END
    WHEN 'technical' THEN CASE WHEN v_own THEN 'You are shortlisted' ELSE NEW.name || ' is shortlisted' END
    WHEN 'offer' THEN CASE WHEN v_own THEN 'You have an offer' ELSE NEW.name || ' has an offer' END
    WHEN 'hired' THEN CASE WHEN v_own THEN 'You got the job' ELSE NEW.name || ' is hired' END
    WHEN 'rejected' THEN CASE WHEN v_own THEN 'You were not selected this time' ELSE NEW.name || ' was not selected' END
    WHEN 'withdrawn' THEN CASE WHEN v_own THEN 'Your application was closed' ELSE NEW.name || ' is no longer taking part' END
  END;
  IF v_title IS NULL THEN RETURN NEW; END IF;
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
  VALUES (NEW.organisation_id, v_person, left(v_title, 200), 'For ' || v_job || '.', '/add-ons/hirewise', 'hiring', FALSE, 'hiring_stage:' || NEW.id || ':' || NEW.stage)
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.tell_about_candidate() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
