-- 087: The CEO can open Hirewise too, for every job, and approve offers there.
--      That includes colleagues who apply for a job inside the company. The form they fill in says so.

BEGIN;

DROP POLICY IF EXISTS candidates_read ON public.candidates;
CREATE POLICY candidates_read ON public.candidates FOR SELECT
  USING (public.is_hr() OR public.is_ceo_or_admin() OR (public.is_manager_or_above() AND applicant_id IS NULL) OR public.is_hiring_manager_of(job_id));

-- Their page shows every job, like HR's.
CREATE OR REPLACE FUNCTION public.hirewise_state()
RETURNS JSONB AS $$
DECLARE v_ext public.org_extensions; v_on BOOLEAN; v_all BOOLEAN := public.is_hr() OR public.is_ceo_or_admin();
BEGIN
  IF NOT public.is_staff() OR NOT public.is_addon_enabled('hirewise') THEN RETURN jsonb_build_object('connected', FALSE, 'can_open', FALSE, 'can_connect', FALSE); END IF;
  SELECT * INTO v_ext FROM public.org_extensions WHERE organisation_id = public.current_org_id() AND extension_id = 'hirewise';
  v_on := COALESCE(v_ext.enabled, FALSE);
  RETURN jsonb_build_object(
    'connected', v_on,
    'can_connect', public.is_admin_or_super(),
    'all_jobs', v_all,
    'can_open', v_on AND (v_all OR EXISTS (SELECT 1 FROM public.job_openings WHERE hiring_manager_id = auth.uid() AND organisation_id = public.current_org_id())),
    'careers_url', CASE WHEN v_on THEN v_ext.public_url END,
    'last_sync_at', v_ext.last_sync_at,
    'sync_error', CASE WHEN v_all THEN v_ext.sync_error END,
    'interviews_ahead', CASE WHEN v_all THEN v_ext.stats->'interviews_ahead' END,
    'offers_waiting', CASE WHEN v_all THEN v_ext.stats->'offers_waiting' END);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- The server asks this before it hands out a sign-in link.
CREATE OR REPLACE FUNCTION public.hirewise_caller(p_user UUID)
RETURNS JSONB AS $$
  SELECT jsonb_build_object('org', p.organisation_id, 'org_name', o.name, 'email', lower(p.email),
    'staff', p.role <> 'guest', 'admin', p.role IN ('super_admin', 'admin'),
    'can_open', p.role IN ('super_admin', 'admin', 'ceo', 'hr') OR EXISTS (SELECT 1 FROM public.job_openings j WHERE j.hiring_manager_id = p.id AND j.organisation_id = p.organisation_id),
    'addon', EXISTS (SELECT 1 FROM public.org_plugins x WHERE x.organisation_id = p.organisation_id AND x.plugin_id = 'hirewise' AND x.enabled))
  FROM public.profiles p JOIN public.organisations o ON o.id = p.organisation_id
  WHERE p.id = p_user AND p.account_status = 'active';
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- In Hirewise the CEO has the same access as an admin.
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
          WHEN p.role IN ('super_admin', 'admin', 'ceo') THEN 'admin' WHEN p.role = 'hr' THEN 'recruiter'
          WHEN p.role IN ('manager', 'team_lead') OR EXISTS (SELECT 1 FROM public.job_openings j WHERE j.hiring_manager_id = p.id AND j.organisation_id = p_org) THEN 'hiring_manager'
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

NOTIFY pgrst, 'reload schema';

COMMIT;
