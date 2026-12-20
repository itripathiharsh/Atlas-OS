-- ==============================================================================
-- 050_onboarding_v2_portal_proofs_assets_probation.sql
-- Upgrades Employee Onboarding (`employee_onboarding`) with:
--   1. Real document proof metadata (file_name, mime_type, size, storage_path,
--      issuing_authority, issue_date, expiry_date, proof_notes) + upload RPC
--   2. Dynamic category-specific asset specs, stock linking & return lifecycle
--   3. Self-written editable probation duration (days or months, e.g. 0/1/2/3/45/90/6/12)
--      on both templates and active journeys + custom end date override
--   4. Rich Welcome Journey (message, orientation date/time/link/host, handbook,
--      Day-1 agenda, resend counter)
--   5. Token-gated Candidate Pre-Joining Portal (`onboarding_candidate_invites`,
--      `onboarding_candidate_proofs`) with SHA-256 hashed tokens & zero anon reads
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Extend onboarding_documents for real file proofs & verification context
-- ------------------------------------------------------------------------------
ALTER TABLE public.onboarding_documents
  ADD COLUMN IF NOT EXISTS file_name TEXT,
  ADD COLUMN IF NOT EXISTS mime_type TEXT,
  ADD COLUMN IF NOT EXISTS file_size_bytes BIGINT,
  ADD COLUMN IF NOT EXISTS issuing_authority TEXT,
  ADD COLUMN IF NOT EXISTS issue_date DATE,
  ADD COLUMN IF NOT EXISTS expiry_date DATE,
  ADD COLUMN IF NOT EXISTS proof_notes TEXT;

-- ------------------------------------------------------------------------------
-- 2. Extend onboarding_asset_allocations for dynamic specs & return lifecycle
-- ------------------------------------------------------------------------------
ALTER TABLE public.onboarding_asset_allocations
  ADD COLUMN IF NOT EXISTS specs JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS condition_on_issue TEXT NOT NULL DEFAULT 'new' CHECK (condition_on_issue IN ('new', 'good', 'refurbished')),
  ADD COLUMN IF NOT EXISTS expected_return_date DATE,
  ADD COLUMN IF NOT EXISTS returned_at TIMESTAMPTZ;

-- ------------------------------------------------------------------------------
-- 3. Extend templates & hr_onboarding for custom probation + rich welcome
-- ------------------------------------------------------------------------------
ALTER TABLE public.onboarding_templates
  ADD COLUMN IF NOT EXISTS default_probation_value INT NOT NULL DEFAULT 6 CHECK (default_probation_value >= 0 AND default_probation_value <= 730),
  ADD COLUMN IF NOT EXISTS default_probation_unit TEXT NOT NULL DEFAULT 'months' CHECK (default_probation_unit IN ('days', 'months'));

UPDATE public.onboarding_templates
SET default_probation_value = default_probation_months, default_probation_unit = 'months'
WHERE default_probation_value = 6 AND default_probation_months <> 6;

ALTER TABLE public.hr_onboarding
  ADD COLUMN IF NOT EXISTS probation_value INT NOT NULL DEFAULT 6 CHECK (probation_value >= 0 AND probation_value <= 730),
  ADD COLUMN IF NOT EXISTS probation_unit TEXT NOT NULL DEFAULT 'months' CHECK (probation_unit IN ('days', 'months')),
  ADD COLUMN IF NOT EXISTS orientation_time TEXT,
  ADD COLUMN IF NOT EXISTS orientation_meeting_url TEXT,
  ADD COLUMN IF NOT EXISTS orientation_host_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS handbook_summary TEXT,
  ADD COLUMN IF NOT EXISTS day_one_agenda JSONB NOT NULL DEFAULT '[{"time":"10:00 AM","title":"Welcome & IT setup check","owner":"IT / HR"},{"time":"11:30 AM","title":"Company overview & handbook walkthrough","owner":"HR"},{"time":"02:30 PM","title":"Team introduction & 30-day goals","owner":"Reporting Manager"}]'::jsonb,
  ADD COLUMN IF NOT EXISTS welcome_resend_count INT NOT NULL DEFAULT 0;

-- ------------------------------------------------------------------------------
-- 4. Candidate Pre-Joining Portal (SHA-256 hashed tokens; ZERO anon table access)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.onboarding_candidate_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  token_hint TEXT NOT NULL,
  candidate_name TEXT NOT NULL,
  candidate_email TEXT NOT NULL,
  job_title TEXT NOT NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  template_id UUID REFERENCES public.onboarding_templates(id) ON DELETE SET NULL,
  joining_date DATE NOT NULL,
  probation_value INT NOT NULL DEFAULT 6 CHECK (probation_value >= 0 AND probation_value <= 730),
  probation_unit TEXT NOT NULL DEFAULT 'months' CHECK (probation_unit IN ('days', 'months')),
  welcome_message TEXT,
  handbook_summary TEXT,
  orientation_date DATE,
  orientation_time TEXT,
  orientation_meeting_url TEXT,
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'draft', 'submitted', 'changes_requested', 'approved', 'converted', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '14 days'),
  personal_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  kyc_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  education_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  dpdp_consent_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  hr_review_notes TEXT,
  converted_onboarding_id UUID REFERENCES public.hr_onboarding(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_onb_cand_org_status ON public.onboarding_candidate_invites(organisation_id, status);

CREATE TABLE IF NOT EXISTS public.onboarding_candidate_proofs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL REFERENCES public.organisations(id) ON DELETE CASCADE,
  invite_id UUID NOT NULL REFERENCES public.onboarding_candidate_invites(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('pan', 'aadhaar', 'address_proof', 'bank_proof', 'education', 'previous_employment', 'photo', 'custom')),
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  storage_path TEXT NOT NULL,
  doc_number_masked TEXT,
  issuing_authority TEXT,
  issue_date DATE,
  expiry_date DATE,
  review_status TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending', 'verified', 'rejected', 'resubmission_requested')),
  review_comment TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_onb_cand_proofs_inv ON public.onboarding_candidate_proofs(invite_id);

-- ------------------------------------------------------------------------------
-- 5. RPCs: Submit Real Document Proof (rejects unsafe MIME / oversize)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_onboarding_document_proof(
  p_doc_id UUID,
  p_reference_masked TEXT DEFAULT NULL,
  p_file_name TEXT DEFAULT NULL,
  p_mime_type TEXT DEFAULT NULL,
  p_file_size_bytes BIGINT DEFAULT NULL,
  p_storage_path TEXT DEFAULT NULL,
  p_issuing_authority TEXT DEFAULT NULL,
  p_issue_date DATE DEFAULT NULL,
  p_expiry_date DATE DEFAULT NULL,
  p_proof_notes TEXT DEFAULT NULL
)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_doc RECORD;
  v_allowed_mimes TEXT[] := ARRAY['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.';
  END IF;
  SELECT * INTO v_doc FROM public.onboarding_documents WHERE id = p_doc_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Onboarding document not found.'; END IF;
  IF NOT (v_doc.user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Not authorised to upload proof for this document.';
  END IF;
  IF p_mime_type IS NOT NULL AND lower(p_mime_type) <> ALL(v_allowed_mimes) THEN
    RAISE EXCEPTION 'Unsupported proof format %. Allowed: PDF, JPG, PNG, WEBP.', p_mime_type;
  END IF;
  IF p_file_size_bytes IS NOT NULL AND (p_file_size_bytes <= 0 OR p_file_size_bytes > 10485760) THEN
    RAISE EXCEPTION 'File size must be between 1 byte and 10 MB.';
  END IF;

  UPDATE public.onboarding_documents SET
    status = 'submitted',
    reference_masked = COALESCE(NULLIF(trim(p_reference_masked), ''), reference_masked),
    file_name = COALESCE(p_file_name, file_name),
    mime_type = COALESCE(lower(p_mime_type), mime_type),
    file_size_bytes = COALESCE(p_file_size_bytes, file_size_bytes),
    storage_path = COALESCE(p_storage_path, storage_path),
    issuing_authority = COALESCE(NULLIF(trim(p_issuing_authority), ''), issuing_authority),
    issue_date = COALESCE(p_issue_date, issue_date),
    expiry_date = COALESCE(p_expiry_date, expiry_date),
    proof_notes = COALESCE(NULLIF(trim(p_proof_notes), ''), proof_notes),
    submitted_at = NOW(),
    updated_at = NOW()
  WHERE id = p_doc_id;

  PERFORM public._write_audit_log('ONBOARDING_DOC_SUBMITTED', 'onboarding_document', p_doc_id::TEXT, jsonb_build_object(
    'has_file', p_storage_path IS NOT NULL, 'mime_type', p_mime_type
  ));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ------------------------------------------------------------------------------
-- 6. RPC: Dynamic Asset Allocation & Return Lifecycle (synced with Core it_assets)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.allocate_onboarding_asset_v2(
  p_onboarding_id UUID,
  p_asset_category TEXT,
  p_asset_label TEXT,
  p_serial TEXT DEFAULT NULL,
  p_it_asset_id UUID DEFAULT NULL,
  p_specs JSONB DEFAULT '{}'::jsonb,
  p_condition TEXT DEFAULT 'new',
  p_expected_return_date DATE DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_onb RECORD;
  v_asset RECORD;
  v_id UUID;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or IT administrators can allocate onboarding assets.';
  END IF;

  SELECT * INTO v_onb FROM public.hr_onboarding WHERE id = p_onboarding_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Onboarding journey not found.'; END IF;

  IF p_it_asset_id IS NOT NULL THEN
    SELECT * INTO v_asset FROM public.it_assets WHERE id = p_it_asset_id AND organisation_id = v_org;
    IF NOT FOUND THEN RAISE EXCEPTION 'Referenced IT asset not found in this organisation.'; END IF;
    UPDATE public.it_assets SET assigned_to = v_onb.user_id, status = 'assigned' WHERE id = p_it_asset_id AND organisation_id = v_org;
  END IF;

  INSERT INTO public.onboarding_asset_allocations (
    organisation_id, onboarding_id, user_id, it_asset_id, asset_category, asset_label, serial_number,
    specs, condition_on_issue, expected_return_date, status, allocated_by, notes
  ) VALUES (
    v_org, p_onboarding_id, v_onb.user_id, p_it_asset_id, p_asset_category,
    COALESCE(NULLIF(trim(p_asset_label), ''), v_asset.name),
    COALESCE(NULLIF(trim(p_serial), ''), v_asset.serial),
    COALESCE(p_specs, '{}'::jsonb),
    COALESCE(p_condition, 'new'),
    p_expected_return_date,
    'allocated',
    auth.uid(),
    p_notes
  ) RETURNING id INTO v_id;

  PERFORM public._write_audit_log('ONBOARDING_ASSET_ALLOCATED', 'onboarding_asset', v_id::TEXT, jsonb_build_object(
    'category', p_asset_category, 'linked_stock', p_it_asset_id IS NOT NULL
  ));
  RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.return_onboarding_asset(p_alloc_id UUID)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_row RECORD;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or IT administrators can mark assets returned.';
  END IF;
  SELECT * INTO v_row FROM public.onboarding_asset_allocations WHERE id = p_alloc_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Asset allocation not found.'; END IF;

  UPDATE public.onboarding_asset_allocations SET status = 'returned', returned_at = NOW() WHERE id = p_alloc_id;
  IF v_row.it_asset_id IS NOT NULL THEN
    UPDATE public.it_assets SET assigned_to = NULL, status = 'in_stock' WHERE id = v_row.it_asset_id AND organisation_id = v_org;
  END IF;
  PERFORM public._write_audit_log('ONBOARDING_ASSET_RETURNED', 'onboarding_asset', p_alloc_id::TEXT, '{}'::jsonb);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ------------------------------------------------------------------------------
-- 7. RPC: Editable Custom Probation Duration (any days/months, e.g. 0, 1, 2, 3, 45, 90, 12)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_onboarding_probation(
  p_onboarding_id UUID,
  p_start_date DATE,
  p_value INT,
  p_unit TEXT DEFAULT 'months',
  p_custom_end_date DATE DEFAULT NULL,
  p_status TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_onb RECORD;
  v_end DATE;
  v_status TEXT;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can edit probation duration.';
  END IF;
  IF p_unit NOT IN ('days', 'months') THEN
    RAISE EXCEPTION 'Probation unit must be days or months.';
  END IF;
  IF p_value < 0 OR p_value > 730 THEN
    RAISE EXCEPTION 'Probation duration must be between 0 and 730.';
  END IF;

  SELECT * INTO v_onb FROM public.hr_onboarding WHERE id = p_onboarding_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Onboarding journey not found.'; END IF;

  IF p_custom_end_date IS NOT NULL THEN
    v_end := p_custom_end_date;
  ELSIF p_value = 0 THEN
    v_end := p_start_date;
  ELSIF p_unit = 'days' THEN
    v_end := p_start_date + p_value;
  ELSE
    v_end := (p_start_date + make_interval(months => p_value))::date;
  END IF;

  v_status := COALESCE(p_status, CASE WHEN p_value = 0 THEN 'confirmed' ELSE v_onb.probation_status END);

  UPDATE public.hr_onboarding SET
    probation_start_date = p_start_date,
    probation_end_date = v_end,
    probation_value = p_value,
    probation_unit = p_unit,
    probation_status = v_status,
    updated_at = NOW()
  WHERE id = p_onboarding_id;

  PERFORM public._write_audit_log('PROBATION_SCHEDULE_UPDATED', 'hr_onboarding', p_onboarding_id::TEXT, jsonb_build_object(
    'value', p_value, 'unit', p_unit, 'start_date', p_start_date, 'end_date', v_end
  ));

  RETURN jsonb_build_object('probation_start_date', p_start_date, 'probation_end_date', v_end, 'probation_value', p_value, 'probation_unit', p_unit, 'probation_status', v_status);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ------------------------------------------------------------------------------
-- 8. RPC: Rich Welcome & Orientation Update + Resend Notification
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_onboarding_welcome(
  p_onboarding_id UUID,
  p_welcome_message TEXT,
  p_orientation_date DATE DEFAULT NULL,
  p_orientation_time TEXT DEFAULT NULL,
  p_orientation_meeting_url TEXT DEFAULT NULL,
  p_orientation_host_id UUID DEFAULT NULL,
  p_handbook_summary TEXT DEFAULT NULL,
  p_day_one_agenda JSONB DEFAULT NULL,
  p_resend_notification BOOLEAN DEFAULT FALSE
)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_onb RECORD;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can edit the welcome journey.';
  END IF;

  SELECT * INTO v_onb FROM public.hr_onboarding WHERE id = p_onboarding_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Onboarding journey not found.'; END IF;

  UPDATE public.hr_onboarding SET
    welcome_message = p_welcome_message,
    orientation_date = COALESCE(p_orientation_date, orientation_date),
    orientation_time = p_orientation_time,
    orientation_meeting_url = p_orientation_meeting_url,
    orientation_host_id = p_orientation_host_id,
    handbook_summary = p_handbook_summary,
    day_one_agenda = COALESCE(p_day_one_agenda, day_one_agenda),
    welcome_sent_at = CASE WHEN p_resend_notification THEN NOW() ELSE welcome_sent_at END,
    welcome_resend_count = CASE WHEN p_resend_notification THEN welcome_resend_count + 1 ELSE welcome_resend_count END,
    updated_at = NOW()
  WHERE id = p_onboarding_id;

  IF p_resend_notification THEN
    INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
    VALUES (
      v_org, v_onb.user_id,
      'Your Day-1 Welcome & Orientation Details Are Ready',
      COALESCE(left(p_welcome_message, 120), 'Check your onboarding welcome tab for schedule & handbook.'),
      '/onboarding', 'onboarding_welcome', FALSE
    );
  END IF;

  PERFORM public._write_audit_log('ONBOARDING_WELCOME_UPDATED', 'hr_onboarding', p_onboarding_id::TEXT, jsonb_build_object('resent', p_resend_notification));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ------------------------------------------------------------------------------
-- 9. Refresh get_onboarding_dashboard() to include new probation/welcome fields & candidate counts
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_onboarding_dashboard(
  p_dept_id UUID DEFAULT NULL,
  p_branch_id UUID DEFAULT NULL,
  p_status TEXT DEFAULT NULL,
  p_from_date DATE DEFAULT NULL,
  p_to_date DATE DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_is_mgr_hr BOOLEAN := (public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above());
  v_kpis JSONB;
  v_rows JSONB;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.';
  END IF;

  SELECT jsonb_build_object(
    'total', count(*),
    'upcoming', count(*) FILTER (WHERE ho.status = 'upcoming'),
    'in_progress', count(*) FILTER (WHERE ho.status = 'in_progress'),
    'completed', count(*) FILTER (WHERE ho.status = 'completed'),
    'overdue_tasks', (SELECT count(*) FROM public.hr_onboarding_items hi WHERE hi.organisation_id = v_org AND hi.completed = FALSE AND hi.due_date < CURRENT_DATE),
    'pending_documents', (SELECT count(*) FROM public.onboarding_documents d WHERE d.organisation_id = v_org AND d.status IN ('pending', 'submitted', 'resubmission_requested')),
    'candidate_invites_open', (SELECT count(*) FROM public.onboarding_candidate_invites ci WHERE ci.organisation_id = v_org AND ci.status IN ('invited', 'draft', 'submitted', 'changes_requested')),
    'completion_pct', COALESCE((
      SELECT ROUND((count(*) FILTER (WHERE hi.completed = TRUE)::numeric / NULLIF(count(*), 0)::numeric) * 100, 1)
      FROM public.hr_onboarding_items hi WHERE hi.organisation_id = v_org
    ), 0),
    'atlas_flow_enabled', public.is_addon_enabled('atlas_flow', v_org)
  ) INTO v_kpis
  FROM public.hr_onboarding ho
  WHERE ho.organisation_id = v_org
    AND (v_is_mgr_hr OR ho.user_id = auth.uid())
    AND (p_dept_id IS NULL OR ho.department_id = p_dept_id)
    AND (p_branch_id IS NULL OR ho.branch_id = p_branch_id)
    AND (p_status IS NULL OR p_status = '' OR ho.status = p_status)
    AND (p_from_date IS NULL OR ho.start_date >= p_from_date)
    AND (p_to_date IS NULL OR ho.start_date <= p_to_date);

  SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.start_date DESC), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT ho.id, ho.user_id, p.name AS employee_name, p.email, p.title,
           d.name AS department_name, b.name AS branch_name, m.name AS manager_name,
           ho.start_date, ho.status, ho.stage,
           ho.probation_start_date, ho.probation_end_date, ho.probation_value, ho.probation_unit, ho.probation_status,
           ho.welcome_message, ho.welcome_sent_at, ho.welcome_resend_count, ho.policy_acknowledged_at,
           ho.orientation_date, ho.orientation_time, ho.orientation_meeting_url, ho.orientation_host_id,
           oh.name AS orientation_host_name, ho.handbook_summary, ho.day_one_agenda,
           (SELECT count(*)::int FROM public.hr_onboarding_items hi WHERE hi.onboarding_id = ho.id) AS total_tasks,
           (SELECT count(*)::int FROM public.hr_onboarding_items hi WHERE hi.onboarding_id = ho.id AND hi.completed = TRUE) AS done_tasks,
           (SELECT count(*)::int FROM public.onboarding_documents od WHERE od.onboarding_id = ho.id AND od.status = 'verified') AS verified_docs,
           (SELECT count(*)::int FROM public.onboarding_documents od WHERE od.onboarding_id = ho.id) AS total_docs
    FROM public.hr_onboarding ho
    JOIN public.profiles p ON p.id = ho.user_id
    LEFT JOIN public.profiles m ON m.id = p.manager_id
    LEFT JOIN public.profiles oh ON oh.id = ho.orientation_host_id
    LEFT JOIN public.departments d ON d.id = ho.department_id
    LEFT JOIN public.branches b ON b.id = ho.branch_id
    WHERE ho.organisation_id = v_org
      AND (v_is_mgr_hr OR ho.user_id = auth.uid())
      AND (p_dept_id IS NULL OR ho.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR ho.branch_id = p_branch_id)
      AND (p_status IS NULL OR p_status = '' OR ho.status = p_status)
      AND (p_from_date IS NULL OR ho.start_date >= p_from_date)
      AND (p_to_date IS NULL OR ho.start_date <= p_to_date)
  ) x;

  RETURN jsonb_build_object('kpis', v_kpis, 'journeys', v_rows);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- ------------------------------------------------------------------------------
-- 10. RPC: HR Candidate Invite Creation (stores ONLY SHA-256 hash), Review & Conversion
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_candidate_invite(
  p_token_hash TEXT,
  p_token_hint TEXT,
  p_candidate_name TEXT,
  p_candidate_email TEXT,
  p_job_title TEXT,
  p_joining_date DATE,
  p_department_id UUID DEFAULT NULL,
  p_branch_id UUID DEFAULT NULL,
  p_template_id UUID DEFAULT NULL,
  p_probation_value INT DEFAULT 6,
  p_probation_unit TEXT DEFAULT 'months',
  p_welcome_message TEXT DEFAULT NULL,
  p_handbook_summary TEXT DEFAULT NULL,
  p_orientation_date DATE DEFAULT NULL,
  p_orientation_time TEXT DEFAULT NULL,
  p_orientation_meeting_url TEXT DEFAULT NULL,
  p_expires_days INT DEFAULT 14
)
RETURNS UUID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_id UUID;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can invite candidates.';
  END IF;
  IF p_probation_unit NOT IN ('days', 'months') OR p_probation_value < 0 OR p_probation_value > 730 THEN
    RAISE EXCEPTION 'Invalid probation duration.';
  END IF;

  INSERT INTO public.onboarding_candidate_invites (
    organisation_id, token_hash, token_hint, candidate_name, candidate_email, job_title,
    department_id, branch_id, template_id, joining_date, probation_value, probation_unit,
    welcome_message, handbook_summary, orientation_date, orientation_time, orientation_meeting_url,
    expires_at, created_by
  ) VALUES (
    v_org, p_token_hash, p_token_hint, trim(p_candidate_name), lower(trim(p_candidate_email)), trim(p_job_title),
    p_department_id, p_branch_id, p_template_id, p_joining_date, p_probation_value, p_probation_unit,
    COALESCE(NULLIF(trim(p_welcome_message), ''), 'Welcome! Please complete your pre-joining form and upload clear ID, address, bank, and education proofs.'),
    COALESCE(NULLIF(trim(p_handbook_summary), ''), 'Standard working hours, leave policy, code of conduct, and data privacy guidelines apply from Day 1.'),
    COALESCE(p_orientation_date, p_joining_date), p_orientation_time, p_orientation_meeting_url,
    NOW() + make_interval(days => GREATEST(1, LEAST(90, COALESCE(p_expires_days, 14)))),
    auth.uid()
  ) RETURNING id INTO v_id;

  PERFORM public._write_audit_log('CANDIDATE_INVITE_CREATED', 'onboarding_candidate_invite', v_id::TEXT, jsonb_build_object(
    'email', lower(trim(p_candidate_email)), 'joining_date', p_joining_date
  ));
  RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.review_candidate_proof(
  p_proof_id UUID,
  p_status TEXT,
  p_comment TEXT DEFAULT NULL
)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_p RECORD;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can review candidate proofs.';
  END IF;
  IF p_status NOT IN ('verified', 'rejected', 'resubmission_requested') THEN
    RAISE EXCEPTION 'Invalid proof review status.';
  END IF;
  SELECT * INTO v_p FROM public.onboarding_candidate_proofs WHERE id = p_proof_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidate proof not found.'; END IF;

  UPDATE public.onboarding_candidate_proofs SET review_status = p_status, review_comment = p_comment WHERE id = p_proof_id;
  IF p_status IN ('resubmission_requested', 'rejected') THEN
    UPDATE public.onboarding_candidate_invites SET status = 'changes_requested', hr_review_notes = p_comment, updated_at = NOW()
    WHERE id = v_p.invite_id;
  END IF;
  PERFORM public._write_audit_log('CANDIDATE_PROOF_' || upper(p_status), 'onboarding_candidate_proof', p_proof_id::TEXT, jsonb_build_object('doc_type', v_p.doc_type));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.convert_candidate_invite_to_journey(
  p_invite_id UUID,
  p_target_user_id UUID
)
RETURNS UUID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_inv RECORD;
  v_onb_id UUID;
  v_pf RECORD;
  v_end DATE;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can convert candidate invites.';
  END IF;
  SELECT * INTO v_inv FROM public.onboarding_candidate_invites WHERE id = p_invite_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidate invite not found.'; END IF;
  IF v_inv.converted_onboarding_id IS NOT NULL THEN RETURN v_inv.converted_onboarding_id; END IF;

  v_onb_id := public.create_onboarding_journey(p_target_user_id, v_inv.joining_date, v_inv.template_id, 6, v_inv.welcome_message);

  -- Apply exact custom probation duration (days or months) + rich welcome details
  IF v_inv.probation_value = 0 THEN
    v_end := v_inv.joining_date;
  ELSIF v_inv.probation_unit = 'days' THEN
    v_end := v_inv.joining_date + v_inv.probation_value;
  ELSE
    v_end := (v_inv.joining_date + make_interval(months => v_inv.probation_value))::date;
  END IF;

  UPDATE public.hr_onboarding SET
    probation_value = v_inv.probation_value,
    probation_unit = v_inv.probation_unit,
    probation_end_date = v_end,
    probation_status = CASE WHEN v_inv.probation_value = 0 THEN 'confirmed' ELSE 'in_probation' END,
    handbook_summary = v_inv.handbook_summary,
    orientation_date = COALESCE(v_inv.orientation_date, v_inv.joining_date),
    orientation_time = v_inv.orientation_time,
    orientation_meeting_url = v_inv.orientation_meeting_url,
    policy_acknowledged_at = v_inv.dpdp_consent_at,
    stage = 'document_verification'
  WHERE id = v_onb_id;

  -- Copy every uploaded candidate proof (with real storage_path!) into onboarding_documents
  FOR v_pf IN SELECT * FROM public.onboarding_candidate_proofs WHERE invite_id = p_invite_id LOOP
    IF v_pf.doc_type IN ('pan', 'aadhaar', 'education', 'previous_employment') THEN
      UPDATE public.onboarding_documents SET
        status = CASE WHEN v_pf.review_status = 'verified' THEN 'verified' ELSE 'submitted' END,
        reference_masked = COALESCE(v_pf.doc_number_masked, reference_masked),
        file_name = v_pf.file_name,
        mime_type = v_pf.mime_type,
        file_size_bytes = v_pf.file_size_bytes,
        storage_path = v_pf.storage_path,
        issuing_authority = v_pf.issuing_authority,
        issue_date = v_pf.issue_date,
        expiry_date = v_pf.expiry_date,
        submitted_at = v_pf.uploaded_at,
        updated_at = NOW()
      WHERE onboarding_id = v_onb_id AND doc_type = v_pf.doc_type;
    ELSE
      INSERT INTO public.onboarding_documents (
        organisation_id, onboarding_id, user_id, doc_type, title, is_mandatory,
        status, reference_masked, file_name, mime_type, file_size_bytes, storage_path,
        issuing_authority, issue_date, expiry_date, submitted_at
      ) VALUES (
        v_org, v_onb_id, p_target_user_id,
        CASE v_pf.doc_type WHEN 'address_proof' THEN 'address' WHEN 'bank_proof' THEN 'bank_details' WHEN 'photo' THEN 'personal_info' ELSE 'custom' END,
        v_pf.title, TRUE,
        CASE WHEN v_pf.review_status = 'verified' THEN 'verified' ELSE 'submitted' END,
        v_pf.doc_number_masked, v_pf.file_name, v_pf.mime_type, v_pf.file_size_bytes, v_pf.storage_path,
        v_pf.issuing_authority, v_pf.issue_date, v_pf.expiry_date, v_pf.uploaded_at
      );
    END IF;
  END LOOP;

  UPDATE public.onboarding_candidate_invites SET status = 'converted', converted_onboarding_id = v_onb_id, updated_at = NOW() WHERE id = p_invite_id;
  PERFORM public._write_audit_log('CANDIDATE_INVITE_CONVERTED', 'onboarding_candidate_invite', p_invite_id::TEXT, jsonb_build_object('onboarding_id', v_onb_id, 'user_id', p_target_user_id));
  RETURN v_onb_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ------------------------------------------------------------------------------
-- 11. RLS & AS RESTRICTIVE tenant isolation (ZERO anon access!)
-- ------------------------------------------------------------------------------
DO $$
DECLARE v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['onboarding_candidate_invites', 'onboarding_candidate_proofs'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

REVOKE ALL ON public.onboarding_candidate_invites FROM anon;
REVOKE ALL ON public.onboarding_candidate_proofs FROM anon;

CREATE POLICY onb_cand_inv_hr_read ON public.onboarding_candidate_invites FOR SELECT TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND (public.is_hr() OR public.is_admin_or_super()));
CREATE POLICY onb_cand_inv_hr_write ON public.onboarding_candidate_invites FOR ALL TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('employee_onboarding') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY onb_cand_proofs_hr_read ON public.onboarding_candidate_proofs FOR SELECT TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND (public.is_hr() OR public.is_admin_or_super()));

NOTIFY pgrst, 'reload schema';

COMMIT;
