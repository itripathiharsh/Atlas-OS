-- 086: Hirewise runs the hiring. Atlas keeps a copy of where everyone stands.
--
--  1. An admin connects a company to its own Hirewise workspace. The key is stored encrypted, where the browser cannot read it.
--  2. While connected, jobs and candidates are changed in Hirewise only. In Atlas people can still refer, apply, and take their application back.
--  3. A sync on the server sends those to Hirewise and brings back jobs, steps and joining dates.
--  4. People are told about every step exactly as before. HR is told when someone says yes, so onboarding can start.

BEGIN;

ALTER TABLE public.org_extensions DROP CONSTRAINT IF EXISTS org_extensions_extension_id_check;
ALTER TABLE public.org_extensions ADD CONSTRAINT org_extensions_extension_id_check CHECK (extension_id IN ('leadwise', 'recap', 'hirewise'));
ALTER TABLE public.org_extensions
  ADD COLUMN IF NOT EXISTS public_url TEXT,
  ADD COLUMN IF NOT EXISTS workspace_ref TEXT,
  ADD COLUMN IF NOT EXISTS stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS sync_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sync_error TEXT;

ALTER TABLE public.job_openings ADD COLUMN IF NOT EXISTS hirewise_id TEXT;
ALTER TABLE public.candidates
  ADD COLUMN IF NOT EXISTS hirewise_id TEXT,
  ADD COLUMN IF NOT EXISTS hirewise_pending BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS joining_date DATE;
CREATE UNIQUE INDEX IF NOT EXISTS job_openings_hirewise_idx ON public.job_openings (organisation_id, hirewise_id) WHERE hirewise_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS candidates_hirewise_idx ON public.candidates (organisation_id, hirewise_id) WHERE hirewise_id IS NOT NULL;

-- --------------------------------------------------------------------------
-- 1. Is my company connected, and may I open Hirewise?
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.hirewise_connected()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (SELECT 1 FROM public.org_extensions WHERE organisation_id = public.current_org_id() AND extension_id = 'hirewise' AND enabled);
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.hirewise_state()
RETURNS JSONB AS $$
DECLARE v_ext public.org_extensions; v_on BOOLEAN; v_hr BOOLEAN := public.is_hr();
BEGIN
  IF NOT public.is_staff() OR NOT public.is_addon_enabled('hirewise') THEN RETURN jsonb_build_object('connected', FALSE, 'can_open', FALSE, 'can_connect', FALSE); END IF;
  SELECT * INTO v_ext FROM public.org_extensions WHERE organisation_id = public.current_org_id() AND extension_id = 'hirewise';
  v_on := COALESCE(v_ext.enabled, FALSE);
  RETURN jsonb_build_object(
    'connected', v_on,
    'can_connect', public.is_admin_or_super(),
    'can_open', v_on AND (v_hr OR EXISTS (SELECT 1 FROM public.job_openings WHERE hiring_manager_id = auth.uid() AND organisation_id = public.current_org_id())),
    'careers_url', CASE WHEN v_on THEN v_ext.public_url END,
    'last_sync_at', v_ext.last_sync_at,
    'sync_error', CASE WHEN v_hr THEN v_ext.sync_error END,
    'interviews_ahead', CASE WHEN v_hr THEN v_ext.stats->'interviews_ahead' END,
    'offers_waiting', CASE WHEN v_hr THEN v_ext.stats->'offers_waiting' END);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- --------------------------------------------------------------------------
-- 2. While connected, Hirewise is the only place to change jobs and candidates
-- --------------------------------------------------------------------------
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['job_openings', 'candidates'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS hirewise_owns_add ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS hirewise_owns_change ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS hirewise_owns_delete ON public.%I', t);
    EXECUTE format('CREATE POLICY hirewise_owns_add ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT (SELECT public.hirewise_connected()))', t);
    EXECUTE format('CREATE POLICY hirewise_owns_change ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT (SELECT public.hirewise_connected()))', t);
    EXECUTE format('CREATE POLICY hirewise_owns_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT (SELECT public.hirewise_connected()))', t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.hirewise_is_syncing()
RETURNS BOOLEAN AS $$ SELECT COALESCE(current_setting('atlas.hirewise_sync', TRUE), '') = 'on'; $$ LANGUAGE sql STABLE SET search_path = public;

-- Anything that happens in Atlas waits to be sent. The browser cannot set the link to Hirewise itself.
CREATE OR REPLACE FUNCTION public.mark_for_hirewise()
RETURNS TRIGGER AS $$
BEGIN
  IF public.hirewise_is_syncing() AND auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.hirewise_id := NULL; ELSE NEW.hirewise_id := OLD.hirewise_id; END IF;
  IF TG_TABLE_NAME = 'candidates' THEN
    IF TG_OP = 'INSERT' THEN NEW.hirewise_pending := TRUE;
    ELSE NEW.hirewise_pending := OLD.hirewise_pending OR NEW.stage IS DISTINCT FROM OLD.stage; END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
DROP TRIGGER IF EXISTS trg_zz_mark_for_hirewise ON public.candidates;
CREATE TRIGGER trg_zz_mark_for_hirewise BEFORE INSERT OR UPDATE ON public.candidates FOR EACH ROW EXECUTE FUNCTION public.mark_for_hirewise();
DROP TRIGGER IF EXISTS trg_zz_mark_for_hirewise ON public.job_openings;
CREATE TRIGGER trg_zz_mark_for_hirewise BEFORE INSERT OR UPDATE ON public.job_openings FOR EACH ROW EXECUTE FUNCTION public.mark_for_hirewise();

-- --------------------------------------------------------------------------
-- 3. The sync. Only the server may call these.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.hirewise_caller(p_user UUID)
RETURNS JSONB AS $$
  SELECT jsonb_build_object('org', p.organisation_id, 'org_name', o.name, 'email', lower(p.email),
    'staff', p.role <> 'guest', 'admin', p.role IN ('super_admin', 'admin'),
    'can_open', p.role IN ('super_admin', 'admin', 'hr') OR EXISTS (SELECT 1 FROM public.job_openings j WHERE j.hiring_manager_id = p.id AND j.organisation_id = p.organisation_id),
    'addon', EXISTS (SELECT 1 FROM public.org_plugins x WHERE x.organisation_id = p.organisation_id AND x.plugin_id = 'hirewise' AND x.enabled))
  FROM public.profiles p JOIN public.organisations o ON o.id = p.organisation_id
  WHERE p.id = p_user AND p.account_status = 'active';
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.hirewise_save_connection(p_org UUID, p_user UUID, p_url TEXT, p_workspace TEXT, p_key_encrypted TEXT, p_careers_url TEXT)
RETURNS VOID AS $$
BEGIN
  -- A different workspace knows none of our jobs and candidates, so they all go over again.
  IF EXISTS (SELECT 1 FROM public.org_extensions WHERE organisation_id = p_org AND extension_id = 'hirewise' AND workspace_ref IS DISTINCT FROM p_workspace) THEN
    PERFORM set_config('atlas.hirewise_sync', 'on', TRUE);
    UPDATE public.job_openings SET hirewise_id = NULL WHERE organisation_id = p_org;
    UPDATE public.candidates SET hirewise_id = NULL, hirewise_pending = TRUE WHERE organisation_id = p_org;
    PERFORM set_config('atlas.hirewise_sync', '', TRUE);
  END IF;
  INSERT INTO public.org_extensions (organisation_id, extension_id, enabled, workspace_url, workspace_ref, public_url, connected_by, connected_at, updated_at)
  VALUES (p_org, 'hirewise', TRUE, p_url, p_workspace, p_careers_url, p_user, NOW(), NOW())
  ON CONFLICT (organisation_id, extension_id) DO UPDATE SET enabled = TRUE, workspace_url = EXCLUDED.workspace_url, workspace_ref = EXCLUDED.workspace_ref, public_url = EXCLUDED.public_url,
    connected_by = EXCLUDED.connected_by, connected_at = NOW(), updated_at = NOW(), sync_error = NULL, sync_started_at = NULL;
  INSERT INTO public.extension_secrets (organisation_id, extension_id, api_key_encrypted, updated_at) VALUES (p_org, 'hirewise', p_key_encrypted, NOW())
  ON CONFLICT (organisation_id, extension_id) DO UPDATE SET api_key_encrypted = EXCLUDED.api_key_encrypted, updated_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.hirewise_connection(p_org UUID)
RETURNS JSONB AS $$
  SELECT jsonb_build_object('url', e.workspace_url, 'key', s.api_key_encrypted) FROM public.org_extensions e
  JOIN public.extension_secrets s ON s.organisation_id = e.organisation_id AND s.extension_id = e.extension_id
  WHERE e.organisation_id = p_org AND e.extension_id = 'hirewise' AND e.enabled;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.hirewise_disconnect(p_org UUID)
RETURNS VOID AS $$
BEGIN
  DELETE FROM public.extension_secrets WHERE organisation_id = p_org AND extension_id = 'hirewise';
  UPDATE public.org_extensions SET enabled = FALSE, sync_error = NULL, stats = '{}'::jsonb, updated_at = NOW() WHERE organisation_id = p_org AND extension_id = 'hirewise';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Companies to sync in the background.
CREATE OR REPLACE FUNCTION public.hirewise_companies()
RETURNS JSONB AS $$
  SELECT COALESCE(jsonb_agg(e.organisation_id), '[]'::jsonb) FROM public.org_extensions e
  JOIN public.org_plugins x ON x.organisation_id = e.organisation_id AND x.plugin_id = 'hirewise' AND x.enabled
  WHERE e.extension_id = 'hirewise' AND e.enabled;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- Takes the turn to sync and says what to send. Null: another sync is running, or one has just finished.
CREATE OR REPLACE FUNCTION public.hirewise_start_sync(p_org UUID, p_every_seconds INT DEFAULT 0)
RETURNS JSONB AS $$
DECLARE v_ext public.org_extensions; v_key TEXT;
BEGIN
  UPDATE public.org_extensions SET sync_started_at = NOW()
  WHERE organisation_id = p_org AND extension_id = 'hirewise' AND enabled
    AND (sync_started_at IS NULL OR sync_started_at < NOW() - interval '45 seconds')
    AND (last_sync_at IS NULL OR last_sync_at < NOW() - make_interval(secs => p_every_seconds)
      OR EXISTS (SELECT 1 FROM public.candidates WHERE organisation_id = p_org AND hirewise_pending))
  RETURNING * INTO v_ext;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT api_key_encrypted INTO v_key FROM public.extension_secrets WHERE organisation_id = p_org AND extension_id = 'hirewise';
  RETURN jsonb_build_object('url', v_ext.workspace_url, 'key', v_key,
    'people', (SELECT COALESCE(jsonb_agg(jsonb_build_object('email', lower(p.email), 'name', COALESCE(p.name, p.email), 'department', d.name, 'role', CASE
          WHEN p.role IN ('super_admin', 'admin') THEN 'admin' WHEN p.role = 'hr' THEN 'recruiter'
          WHEN p.role IN ('ceo', 'manager', 'team_lead') OR EXISTS (SELECT 1 FROM public.job_openings j WHERE j.hiring_manager_id = p.id AND j.organisation_id = p_org) THEN 'hiring_manager'
          ELSE 'employee' END) ORDER BY p.email), '[]'::jsonb)
        FROM public.profiles p LEFT JOIN public.departments d ON d.id = p.department_id
        WHERE p.organisation_id = p_org AND p.account_status = 'active' AND p.role <> 'guest' AND p.email IS NOT NULL),
    'jobs', (SELECT COALESCE(jsonb_agg(jsonb_build_object('ref', j.id, 'title', j.title, 'department', j.department, 'location', j.location, 'type', split_part(j.type, ' · ', 1),
          'description', j.description, 'status', j.status, 'pay_range', j.pay_range, 'hiring_manager_email', lower(m.email),
          'hired', (SELECT count(*) FROM public.candidates c WHERE c.job_id = j.id AND c.stage = 'hired'))), '[]'::jsonb)
        FROM public.job_openings j LEFT JOIN public.profiles m ON m.id = j.hiring_manager_id
        WHERE j.organisation_id = p_org AND j.hirewise_id IS NULL),
    'candidates', (SELECT COALESCE(jsonb_agg(jsonb_build_object('ref', c.id, 'hirewise_id', c.hirewise_id, 'job_ref', c.job_id, 'job_id', j.hirewise_id, 'name', c.name, 'email', lower(c.email), 'stage', c.stage,
          'applied_at', c.applied_at, 'changed_at', c.stage_changed_at, 'experience', c.experience, 'note', c.note, 'profile_url', c.profile_url, 'score', NULLIF(c.score, 0),
          'referrer_email', lower(r.email), 'works_here', c.applicant_id IS NOT NULL) ORDER BY c.applied_at), '[]'::jsonb)
        FROM public.candidates c JOIN public.job_openings j ON j.id = c.job_id LEFT JOIN public.profiles r ON r.id = c.referred_by
        WHERE c.organisation_id = p_org AND c.hirewise_pending));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.hirewise_sync_failed(p_org UUID, p_message TEXT)
RETURNS VOID AS $$
  UPDATE public.org_extensions SET sync_started_at = NULL, sync_error = left(p_message, 300) WHERE organisation_id = p_org AND extension_id = 'hirewise';
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

-- p_sent is what hirewise_start_sync gave out: someone who changed their mind since then stays waiting for the next sync.
CREATE OR REPLACE FUNCTION public.hirewise_finish_sync(p_org UUID, p_sent JSONB, p_got JSONB)
RETURNS VOID AS $$
DECLARE
  r RECORD;
  v_row public.candidates;
  v_job UUID;
  v_person UUID;
  v_referrer UUID;
  v_stage TEXT;
  v_id UUID;
BEGIN
  PERFORM set_config('atlas.hirewise_sync', 'on', TRUE);

  -- What we sent now has a twin in Hirewise.
  UPDATE public.job_openings j SET hirewise_id = l.value FROM jsonb_each_text(p_got->'linked'->'jobs') l
  WHERE j.id::text = l.key AND j.organisation_id = p_org AND j.hirewise_id IS NULL;
  FOR r IN SELECT l.key::uuid AS ref, l.value AS hid, s.item->>'stage' AS stage FROM jsonb_each_text(p_got->'linked'->'candidates') l
           JOIN jsonb_array_elements(p_sent->'candidates') s(item) ON s.item->>'ref' = l.key LOOP
    SELECT * INTO v_row FROM public.candidates WHERE organisation_id = p_org AND hirewise_id = r.hid AND id <> r.ref;
    IF FOUND THEN
      -- The same person is already here, for example referred first and hired as an intern since. Keep one row.
      SELECT applicant_id INTO v_person FROM public.candidates WHERE id = r.ref AND organisation_id = p_org;
      DELETE FROM public.candidates WHERE id = r.ref AND organisation_id = p_org;
      UPDATE public.candidates SET applicant_id = COALESCE(applicant_id, v_person) WHERE id = v_row.id;
    ELSE
      UPDATE public.candidates SET hirewise_id = r.hid, hirewise_pending = (stage <> r.stage) WHERE id = r.ref AND organisation_id = p_org;
    END IF;
  END LOOP;

  -- Jobs. A draft in Hirewise stays there until it is published.
  FOR r IN SELECT x.*, m.id AS manager FROM jsonb_to_recordset(p_got->'jobs') AS x(id TEXT, title TEXT, department TEXT, location TEXT, type TEXT, description TEXT, pay_range TEXT, open BOOLEAN, hiring_manager_email TEXT)
           LEFT JOIN public.profiles m ON m.organisation_id = p_org AND lower(m.email) = lower(x.hiring_manager_email) AND m.role <> 'guest' AND m.account_status = 'active' LOOP
    UPDATE public.job_openings j SET title = r.title, department = r.department, location = r.location, type = r.type, description = r.description, pay_range = r.pay_range,
      status = CASE WHEN r.open THEN 'open' ELSE 'closed' END, hiring_manager_id = r.manager
    WHERE j.organisation_id = p_org AND j.hirewise_id = r.id
      AND (j.title, j.department, j.location, j.type, j.description, j.pay_range, j.status = 'open', j.hiring_manager_id) IS DISTINCT FROM (r.title, r.department, r.location, r.type, r.description, r.pay_range, r.open, r.manager);
    IF r.open AND NOT EXISTS (SELECT 1 FROM public.job_openings WHERE organisation_id = p_org AND hirewise_id = r.id) THEN
      INSERT INTO public.job_openings (organisation_id, title, department, location, type, description, pay_range, status, hiring_manager_id, hirewise_id)
      VALUES (p_org, r.title, r.department, r.location, r.type, r.description, r.pay_range, 'open', r.manager, r.id);
    END IF;
  END LOOP;

  -- Candidates. If someone applied twice for the same job, the application that is still running counts.
  FOR r IN SELECT DISTINCT ON (x.job_id, lower(x.email)) x.* FROM jsonb_to_recordset(p_got->'candidates') AS x(id TEXT, job_id TEXT, job_title TEXT, name TEXT, email TEXT, stage TEXT, score INT, applied_at TIMESTAMPTZ, referrer_email TEXT, joining_date DATE)
           ORDER BY x.job_id, lower(x.email), (x.stage IN ('withdrawn', 'rejected')) NULLS FIRST, x.applied_at DESC LOOP
    v_job := (SELECT id FROM public.job_openings WHERE organisation_id = p_org AND hirewise_id = r.job_id);
    v_person := (SELECT id FROM public.profiles WHERE organisation_id = p_org AND lower(email) = lower(r.email) AND role <> 'guest' AND account_status = 'active');
    v_referrer := (SELECT id FROM public.profiles WHERE organisation_id = p_org AND lower(email) = lower(r.referrer_email));
    SELECT * INTO v_row FROM public.candidates WHERE organisation_id = p_org AND hirewise_id = r.id;
    IF NOT FOUND THEN
      -- They applied again: the same row follows the new application.
      SELECT * INTO v_row FROM public.candidates WHERE organisation_id = p_org AND job_id = v_job AND lower(email) = lower(r.email) AND NOT hirewise_pending LIMIT 1;
    END IF;
    IF v_row.id IS NULL THEN
      -- Someone who has applied again in Atlas is on the way to Hirewise. Wait for that.
      IF EXISTS (SELECT 1 FROM public.candidates WHERE organisation_id = p_org AND job_id = v_job AND lower(email) = lower(r.email)) THEN CONTINUE; END IF;
      INSERT INTO public.candidates (organisation_id, name, email, role_title, job_id, stage, score, applied_at, stage_changed_at, applicant_id, referred_by, hirewise_id, hirewise_pending, joining_date)
      VALUES (p_org, r.name, lower(r.email), r.job_title, v_job, COALESCE(r.stage, 'screening'), COALESCE(r.score, 0), (r.applied_at AT TIME ZONE 'Asia/Kolkata')::date, NOW(),
        v_person, CASE WHEN v_person IS NULL THEN v_referrer END, r.id, FALSE, r.joining_date)
      RETURNING id INTO v_id;
      v_stage := NULL;
    ELSE
      IF v_row.hirewise_pending THEN CONTINUE; END IF;
      v_id := v_row.id;
      v_stage := v_row.stage;
      UPDATE public.candidates c SET hirewise_id = r.id, name = r.name, email = lower(r.email), role_title = r.job_title, job_id = COALESCE(v_job, c.job_id), score = COALESCE(r.score, 0),
        stage = COALESCE(r.stage, c.stage), referred_by = CASE WHEN c.applicant_id IS NULL THEN COALESCE(c.referred_by, v_referrer) END, joining_date = r.joining_date
      WHERE c.id = v_id AND (c.hirewise_id, c.name, c.email, c.role_title, c.job_id, c.score, c.stage::text, c.referred_by, c.joining_date) IS DISTINCT FROM
        (r.id, r.name, lower(r.email), r.job_title, COALESCE(v_job, c.job_id), COALESCE(r.score, 0), COALESCE(r.stage, c.stage)::text, CASE WHEN c.applicant_id IS NULL THEN COALESCE(c.referred_by, v_referrer) END, r.joining_date);
    END IF;

    -- They said yes. HR takes it from here, unless the person already works here.
    IF r.stage = 'hired' AND v_stage IS DISTINCT FROM 'hired' AND v_person IS NULL AND COALESCE(v_row.applicant_id, v_person) IS NULL
       AND EXISTS (SELECT 1 FROM public.org_plugins WHERE organisation_id = p_org AND plugin_id = 'employee_onboarding' AND enabled) THEN
      INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
      SELECT p_org, p.id, left(r.name || ' said yes to the offer', 200), 'Send the joining form for ' || left(r.job_title, 100) || '.', '/onboarding/from-hire/' || v_id, 'hiring', FALSE, 'hiring_onboard:' || v_id
      FROM public.profiles p WHERE p.organisation_id = p_org AND p.role = 'hr' AND p.account_status = 'active'
      ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
    END IF;
  END LOOP;

  -- Deleted there, for example because the person asked for it: deleted here. Someone merely missing from the answer is left alone.
  DELETE FROM public.candidates WHERE organisation_id = p_org AND hirewise_id IN (SELECT jsonb_array_elements_text(COALESCE(p_got->'deleted', '[]'::jsonb)));
  UPDATE public.job_openings j SET applicants_count = n.total FROM (SELECT o.id, count(c.id)::int AS total FROM public.job_openings o LEFT JOIN public.candidates c ON c.job_id = o.id WHERE o.organisation_id = p_org GROUP BY o.id) n
  WHERE j.id = n.id AND j.applicants_count <> n.total;

  UPDATE public.org_extensions SET last_sync_at = NOW(), sync_started_at = NULL, sync_error = NULL, public_url = COALESCE(p_got->>'careers_url', public_url),
    last_sync_count = jsonb_array_length(p_got->'candidates'), stats = jsonb_build_object('interviews_ahead', p_got->'interviews_ahead', 'offers_waiting', p_got->'offers_waiting')
  WHERE organisation_id = p_org AND extension_id = 'hirewise';
  PERFORM set_config('atlas.hirewise_sync', '', TRUE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DO $$
DECLARE v_f TEXT;
BEGIN
  FOREACH v_f IN ARRAY ARRAY['hirewise_caller(uuid)', 'hirewise_connection(uuid)', 'hirewise_save_connection(uuid, uuid, text, text, text, text)', 'hirewise_disconnect(uuid)', 'hirewise_companies()',
    'hirewise_start_sync(uuid, integer)', 'hirewise_sync_failed(uuid, text)', 'hirewise_finish_sync(uuid, jsonb, jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', v_f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', v_f);
  END LOOP;
  FOREACH v_f IN ARRAY ARRAY['hirewise_connected()', 'hirewise_state()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', v_f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', v_f);
  END LOOP;
END $$;

-- --------------------------------------------------------------------------
-- 4. The same news as before, now also when the step came from Hirewise
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tell_about_candidate()
RETURNS TRIGGER AS $$
DECLARE
  v_job TEXT := left(NEW.role_title, 100);
  v_from TEXT;
  v_person UUID := COALESCE(NEW.applicant_id, NEW.referred_by);
  v_own BOOLEAN := NEW.applicant_id IS NOT NULL;
  v_title TEXT;
BEGIN
  IF (auth.uid() IS NULL AND NOT public.hirewise_is_syncing()) OR v_person IS NULL THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT name INTO v_from FROM public.profiles WHERE id = NEW.referred_by;
    v_title := left(CASE WHEN v_own THEN NEW.name || ' is interested in ' || v_job ELSE v_from || ' referred ' || NEW.name END, 200);
    INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
    SELECT NEW.organisation_id, p.id, v_title, CASE WHEN v_own THEN 'Only HR and the hiring manager can see this.' ELSE 'For ' || v_job || '.' END,
      '/add-ons/hirewise', 'hiring', FALSE, 'hiring_new:' || NEW.id
    FROM public.profiles p
    WHERE p.organisation_id = NEW.organisation_id AND p.account_status = 'active' AND p.id IS DISTINCT FROM auth.uid() AND p.id <> v_person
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

CREATE OR REPLACE FUNCTION public.tell_hiring_manager()
RETURNS TRIGGER AS $$
BEGIN
  IF (auth.uid() IS NULL AND NOT public.hirewise_is_syncing()) OR NEW.hiring_manager_id IS NULL OR NEW.hiring_manager_id IS NOT DISTINCT FROM auth.uid() OR (TG_OP = 'UPDATE' AND NEW.hiring_manager_id IS NOT DISTINCT FROM OLD.hiring_manager_id) THEN RETURN NEW; END IF;
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
  VALUES (NEW.organisation_id, NEW.hiring_manager_id, 'You are the hiring manager for ' || left(NEW.title, 120), 'You can see and move its candidates in Hirewise.', '/add-ons/hirewise', 'hiring', FALSE, 'hiring_manager:' || NEW.id)
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

NOTIFY pgrst, 'reload schema';

COMMIT;
