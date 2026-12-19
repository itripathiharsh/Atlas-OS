-- ==============================================================================
-- 042_onboarding_payroll_people_addons.sql
-- Implements three independent optional Atlas OS add-ons:
--   1. employee_onboarding   (Employee Onboarding — extends hr_onboarding, templates & it_assets)
--   2. payroll_expense_intel (Payroll & Expense Intelligence — read-only layer over Core payroll/expenses)
--   3. people_intelligence   (People Intelligence — aggregate privacy-safe workforce analytics)
--
-- Security & Architecture Guarantees:
--   - Reuses plugin_registry & org_plugins (zero duplicate registries)
--   - All 3 disabled by default per organisation; independent toggling; zero data deletion on disable
--   - Strict AS RESTRICTIVE tenant isolation + is_addon_enabled() gate on every table & RPC
--   - Never modifies or recalculates authoritative Core payroll records
--   - Never exposes sensitive individual leave reasons in People Intelligence dashboards
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- 0. REGISTER ALL THREE ADD-ONS IN CENTRAL plugin_registry (disabled by default)
-- ==============================================================================
INSERT INTO public.plugin_registry (
  id, name, category, description, tagline, icon, version, is_core, requires_secret, active,
  availability_status, dependencies, features, config_schema, route_paths, nav_label, sort_order
) VALUES
  (
    'employee_onboarding', 'Employee Onboarding', 'hr_lifecycle',
    'Manages the full joining journey: configurable 10-stage onboarding checklists, sensitive document verification, role-assigned tasks, welcome kit, asset allocation, and probation reviews.',
    'Pre-joining docs, checklists, assets & probation',
    'user-plus', '1.0.0', FALSE, FALSE, TRUE,
    'available', ARRAY[]::text[],
    '["10-stage onboarding journey & reusable templates","PAN, Aadhaar, bank & KYC document verification","Auto-assigned HR, IT, Manager & Finance tasks","IT asset allocation & probation review tracking"]'::jsonb,
    '{"configurable":true,"route":"/onboarding"}'::jsonb,
    ARRAY['/onboarding']::text[], 'Onboarding', 15
  ),
  (
    'payroll_expense_intel', 'Payroll & Expense Intelligence', 'finance_intel',
    'Read-only validation, anomaly detection, MoM variance, duplicate claim screening, budget vs actual analysis, and forecasting built cleanly over Atlas Core payroll & expense data.',
    'Payroll validation, anomaly scans & cost forecasts',
    'shield-alert', '1.0.0', FALSE, FALSE, TRUE,
    'available', ARRAY[]::text[],
    '["Automated payroll & salary-structure variance scans","Duplicate claim, missing receipt & policy-cap flags","Month-on-month, dept & budget-vs-actual reports","Audited anomaly review workflow & CSV exports"]'::jsonb,
    '{"configurable":true,"route":"/payroll-intel"}'::jsonb,
    ARRAY['/payroll-intel']::text[], 'Payroll Intel', 25
  ),
  (
    'people_intelligence', 'People Intelligence', 'workforce_intel',
    'Privacy-safe workforce analytics covering headcount distribution, attrition trends, absenteeism, manager ratios, retention patterns, forecasting, and data-backed insights.',
    'Headcount, attrition, absenteeism & forecasts',
    'line-chart', '1.0.0', FALSE, FALSE, TRUE,
    'available', ARRAY[]::text[],
    '["Headcount, tenure & employment-type distribution","Turnover, exit tenure & hiring-vs-exit trends","Aggregate absenteeism & leave utilisation","Clearly labeled forecasts & data-backed insights"]'::jsonb,
    '{"configurable":true,"route":"/people-intel"}'::jsonb,
    ARRAY['/people-intel']::text[], 'People Intel', 35
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  description = EXCLUDED.description,
  tagline = EXCLUDED.tagline,
  icon = EXCLUDED.icon,
  version = EXCLUDED.version,
  active = TRUE,
  availability_status = 'available',
  features = EXCLUDED.features,
  config_schema = EXCLUDED.config_schema,
  route_paths = EXCLUDED.route_paths,
  nav_label = EXCLUDED.nav_label,
  sort_order = EXCLUDED.sort_order;

-- ==============================================================================
-- PART A: EMPLOYEE ONBOARDING (extends existing hr_onboarding & templates)
-- ==============================================================================
ALTER TABLE public.onboarding_templates
  ADD COLUMN IF NOT EXISTS employee_category TEXT NOT NULL DEFAULT 'full_time',
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS designation_id UUID REFERENCES public.designations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS default_probation_months INT NOT NULL DEFAULT 6,
  ADD COLUMN IF NOT EXISTS stages JSONB NOT NULL DEFAULT '["offer_accepted","pre_joining","document_submission","document_verification","record_creation","it_asset_prep","dept_intro","orientation","completed","probation_initiated"]'::jsonb;

ALTER TABLE public.hr_onboarding
  ADD COLUMN IF NOT EXISTS organisation_id UUID DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS template_id UUID REFERENCES public.onboarding_templates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stage TEXT NOT NULL DEFAULT 'offer_accepted' CHECK (stage IN (
    'offer_accepted', 'pre_joining', 'document_submission', 'document_verification',
    'record_creation', 'it_asset_prep', 'dept_intro', 'orientation', 'completed', 'probation_initiated'
  )),
  ADD COLUMN IF NOT EXISTS offer_accepted_at DATE,
  ADD COLUMN IF NOT EXISTS orientation_date DATE,
  ADD COLUMN IF NOT EXISTS welcome_message TEXT,
  ADD COLUMN IF NOT EXISTS welcome_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS policy_acknowledged_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS probation_start_date DATE,
  ADD COLUMN IF NOT EXISTS probation_end_date DATE,
  ADD COLUMN IF NOT EXISTS probation_status TEXT NOT NULL DEFAULT 'not_started' CHECK (probation_status IN ('not_started', 'in_probation', 'confirmed', 'extended', 'terminated'));

ALTER TABLE public.hr_onboarding_items
  ADD COLUMN IF NOT EXISTS organisation_id UUID DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS stage TEXT NOT NULL DEFAULT 'pre_joining',
  ADD COLUMN IF NOT EXISTS owner_role TEXT NOT NULL DEFAULT 'hr',
  ADD COLUMN IF NOT EXISTS assignee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  ADD COLUMN IF NOT EXISTS due_date DATE,
  ADD COLUMN IF NOT EXISTS linked_task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reminded_at TIMESTAMPTZ;

UPDATE public.hr_onboarding ho SET organisation_id = p.organisation_id
FROM public.profiles p WHERE p.id = ho.user_id AND ho.organisation_id IS NULL;
UPDATE public.hr_onboarding_items hi SET organisation_id = ho.organisation_id
FROM public.hr_onboarding ho WHERE ho.id = hi.onboarding_id AND hi.organisation_id IS NULL;

CREATE TABLE IF NOT EXISTS public.onboarding_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  onboarding_id UUID NOT NULL REFERENCES public.hr_onboarding(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK (doc_type IN (
    'personal_info', 'identity', 'address', 'pan', 'aadhaar', 'bank_details',
    'education', 'previous_employment', 'signed_company_doc', 'custom'
  )),
  title TEXT NOT NULL,
  is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'verified', 'rejected', 'resubmission_requested')),
  storage_path TEXT,
  reference_masked TEXT,
  due_date DATE,
  submitted_at TIMESTAMPTZ,
  reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_onb_docs_parent ON public.onboarding_documents(organisation_id, onboarding_id, status);

CREATE TABLE IF NOT EXISTS public.onboarding_asset_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  onboarding_id UUID NOT NULL REFERENCES public.hr_onboarding(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  it_asset_id UUID REFERENCES public.it_assets(id) ON DELETE SET NULL,
  asset_category TEXT NOT NULL CHECK (asset_category IN ('laptop', 'desktop', 'mobile', 'id_card', 'access_credentials', 'other')),
  asset_label TEXT NOT NULL,
  serial_number TEXT,
  status TEXT NOT NULL DEFAULT 'allocated' CHECK (status IN ('requested', 'allocated', 'acknowledged', 'returned')),
  allocated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  allocated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acknowledged_at TIMESTAMPTZ,
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_onb_assets_parent ON public.onboarding_asset_allocations(organisation_id, onboarding_id);

CREATE TABLE IF NOT EXISTS public.onboarding_probation_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  onboarding_id UUID NOT NULL REFERENCES public.hr_onboarding(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewer_role TEXT NOT NULL DEFAULT 'manager',
  feedback TEXT NOT NULL,
  recommendation TEXT NOT NULL CHECK (recommendation IN ('confirm', 'extend', 'terminate')),
  extension_days INT,
  applied_to_core BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed reusable onboarding templates per organisation
CREATE OR REPLACE FUNCTION public.seed_onboarding_templates_v2(p_org_id UUID)
RETURNS VOID AS $$
DECLARE
  v_tpl UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.onboarding_templates WHERE organisation_id = p_org_id AND name = 'Standard Full-Time Onboarding') THEN
    INSERT INTO public.onboarding_templates (organisation_id, name, template_type, employee_category, default_probation_months, is_default)
    VALUES (p_org_id, 'Standard Full-Time Onboarding', 'onboarding', 'full_time', 6, TRUE) RETURNING id INTO v_tpl;
    INSERT INTO public.onboarding_template_items (organisation_id, template_id, title, owner_role, due_offset_days, position) VALUES
      (p_org_id, v_tpl, 'Verify PAN, Aadhaar & address proof', 'hr', -3, 1),
      (p_org_id, v_tpl, 'Collect bank details & tax declaration', 'finance', -2, 2),
      (p_org_id, v_tpl, 'Provision laptop, email & SSO access', 'admin', -1, 3),
      (p_org_id, v_tpl, 'Complete handbook & policy acknowledgement', 'employee', 2, 4),
      (p_org_id, v_tpl, 'Schedule manager 1:1 & team introduction', 'manager', 3, 5),
      (p_org_id, v_tpl, 'Complete Day-7 orientation & induction', 'hr', 7, 6);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.onboarding_templates WHERE organisation_id = p_org_id AND name = 'Intern / Campus Joiner') THEN
    INSERT INTO public.onboarding_templates (organisation_id, name, template_type, employee_category, default_probation_months, is_default)
    VALUES (p_org_id, 'Intern / Campus Joiner', 'onboarding', 'intern', 3, FALSE) RETURNING id INTO v_tpl;
    INSERT INTO public.onboarding_template_items (organisation_id, template_id, title, owner_role, due_offset_days, position) VALUES
      (p_org_id, v_tpl, 'Verify college ID & bonafide letter', 'hr', -2, 1),
      (p_org_id, v_tpl, 'Assign mentor & starter project', 'manager', 1, 2),
      (p_org_id, v_tpl, 'Issue access credentials & welcome kit', 'admin', 0, 3);
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT id FROM public.organisations LOOP
    PERFORM public.seed_onboarding_templates_v2(r.id);
  END LOOP;
END $$;

-- RPC: Create Onboarding Journey (auto-tasks, docs, welcome notification, Core probation dates)
CREATE OR REPLACE FUNCTION public.create_onboarding_journey(
  p_user_id UUID,
  p_start_date DATE,
  p_template_id UUID DEFAULT NULL,
  p_probation_months INT DEFAULT 6,
  p_welcome_message TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_prof RECORD;
  v_onb_id UUID;
  v_tpl RECORD;
  v_proj UUID;
  v_task_id UUID;
  v_assignee UUID;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can create onboarding journeys.';
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = p_user_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Employee profile not found in this organisation.'; END IF;

  INSERT INTO public.hr_onboarding (
    organisation_id, user_id, template_id, department_id, branch_id,
    start_date, status, stage, offer_accepted_at, orientation_date,
    welcome_message, welcome_sent_at,
    probation_start_date, probation_end_date, probation_status, created_by
  ) VALUES (
    v_org, p_user_id, p_template_id, v_prof.department_id, v_prof.branch_id,
    p_start_date,
    CASE WHEN p_start_date > CURRENT_DATE THEN 'upcoming' ELSE 'in_progress' END,
    'pre_joining',
    CURRENT_DATE,
    p_start_date,
    COALESCE(NULLIF(trim(p_welcome_message), ''), 'Welcome to the team! Complete your pre-joining checklist and policy acknowledgements.'),
    NOW(),
    p_start_date,
    (p_start_date + make_interval(months => GREATEST(1, COALESCE(p_probation_months, 6))))::date,
    'in_probation',
    auth.uid()
  ) RETURNING id INTO v_onb_id;

  SELECT id INTO v_proj FROM public.projects WHERE organisation_id = v_org ORDER BY created_at LIMIT 1;

  -- Populate tasks from template (or defaults)
  FOR v_tpl IN
    SELECT title, owner_role, due_offset_days
    FROM public.onboarding_template_items
    WHERE template_id = p_template_id AND organisation_id = v_org
    ORDER BY position
  LOOP
    v_assignee := CASE v_tpl.owner_role
      WHEN 'employee' THEN p_user_id
      WHEN 'manager' THEN COALESCE(v_prof.manager_id, auth.uid())
      ELSE COALESCE((SELECT id FROM public.profiles WHERE organisation_id = v_org AND role::text = v_tpl.owner_role AND account_status = 'active' LIMIT 1), auth.uid())
    END;
    v_task_id := NULL;
    IF v_proj IS NOT NULL THEN
      INSERT INTO public.tasks (organisation_id, project_id, assignee_id, title, description, priority, status, due_date)
      VALUES (v_org, v_proj, v_assignee, '[Onboarding] ' || v_tpl.title, 'Onboarding task for ' || v_prof.name, 'medium', 'todo', (p_start_date + v_tpl.due_offset_days)::timestamptz)
      RETURNING id INTO v_task_id;
    END IF;
    INSERT INTO public.hr_onboarding_items (organisation_id, onboarding_id, title, stage, owner_role, assignee_id, due_date, priority, linked_task_id)
    VALUES (v_org, v_onb_id, v_tpl.title, CASE WHEN v_tpl.due_offset_days < 0 THEN 'pre_joining' ELSE 'orientation' END, v_tpl.owner_role, v_assignee, p_start_date + v_tpl.due_offset_days, 'medium', v_task_id);
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM public.hr_onboarding_items WHERE onboarding_id = v_onb_id) THEN
    INSERT INTO public.hr_onboarding_items (organisation_id, onboarding_id, title, stage, owner_role, assignee_id, due_date, priority) VALUES
      (v_org, v_onb_id, 'Submit KYC & bank details', 'document_submission', 'employee', p_user_id, p_start_date - 2, 'high'),
      (v_org, v_onb_id, 'Verify identity documents', 'document_verification', 'hr', auth.uid(), p_start_date - 1, 'high'),
      (v_org, v_onb_id, 'Provision laptop & access credentials', 'it_asset_prep', 'admin', auth.uid(), p_start_date, 'high'),
      (v_org, v_onb_id, 'Complete orientation & manager intro', 'orientation', 'manager', COALESCE(v_prof.manager_id, auth.uid()), p_start_date + 3, 'medium');
  END IF;

  -- Seed standard document checklist
  INSERT INTO public.onboarding_documents (organisation_id, onboarding_id, user_id, doc_type, title, is_mandatory, due_date) VALUES
    (v_org, v_onb_id, p_user_id, 'pan', 'PAN Card Copy', TRUE, p_start_date - 2),
    (v_org, v_onb_id, p_user_id, 'aadhaar', 'Aadhaar / Address Proof', TRUE, p_start_date - 2),
    (v_org, v_onb_id, p_user_id, 'bank_details', 'Cancelled Cheque / Bank Proof', TRUE, p_start_date - 1),
    (v_org, v_onb_id, p_user_id, 'education', 'Degree / Educational Certificates', TRUE, p_start_date + 3),
    (v_org, v_onb_id, p_user_id, 'previous_employment', 'Relieving Letter (if applicable)', FALSE, p_start_date + 7),
    (v_org, v_onb_id, p_user_id, 'signed_company_doc', 'Signed Offer & Handbook Acknowledgement', TRUE, p_start_date + 1);

  -- Send welcome notification
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
  VALUES (v_org, p_user_id, 'Welcome to Atlas OS!', 'Your onboarding checklist and document requests are ready.', '/onboarding', 'onboarding_welcome', FALSE);

  PERFORM public._write_audit_log('ONBOARDING_JOURNEY_CREATED', 'hr_onboarding', v_onb_id::TEXT, jsonb_build_object('user_id', p_user_id, 'start_date', p_start_date));
  RETURN v_onb_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.review_onboarding_document(
  p_doc_id UUID,
  p_status TEXT,
  p_comment TEXT DEFAULT NULL
)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_doc RECORD;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can verify onboarding documents.';
  END IF;
  IF p_status NOT IN ('verified', 'rejected', 'resubmission_requested', 'pending') THEN
    RAISE EXCEPTION 'Invalid document verification status.';
  END IF;

  SELECT * INTO v_doc FROM public.onboarding_documents WHERE id = p_doc_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Onboarding document not found.'; END IF;

  UPDATE public.onboarding_documents SET
    status = p_status,
    reviewer_id = auth.uid(),
    reviewed_at = NOW(),
    review_comment = p_comment,
    updated_at = NOW()
  WHERE id = p_doc_id;

  IF p_status IN ('rejected', 'resubmission_requested') THEN
    INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
    VALUES (v_org, v_doc.user_id, 'Document action needed: ' || v_doc.title, COALESCE(p_comment, 'Please resubmit this onboarding document.'), '/onboarding', 'onboarding_doc', FALSE);
  END IF;

  PERFORM public._write_audit_log('ONBOARDING_DOC_' || upper(p_status), 'onboarding_document', p_doc_id::TEXT, jsonb_build_object('comment', p_comment));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.allocate_onboarding_asset(
  p_onboarding_id UUID,
  p_asset_category TEXT,
  p_asset_label TEXT,
  p_serial TEXT DEFAULT NULL,
  p_it_asset_id UUID DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_onb RECORD;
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
    UPDATE public.it_assets SET assigned_to = v_onb.user_id, status = 'assigned' WHERE id = p_it_asset_id;
  END IF;

  INSERT INTO public.onboarding_asset_allocations (
    organisation_id, onboarding_id, user_id, it_asset_id, asset_category, asset_label, serial_number, status, allocated_by, notes
  ) VALUES (
    v_org, p_onboarding_id, v_onb.user_id, p_it_asset_id, p_asset_category, p_asset_label, p_serial, 'allocated', auth.uid(), p_notes
  ) RETURNING id INTO v_id;

  PERFORM public._write_audit_log('ONBOARDING_ASSET_ALLOCATED', 'onboarding_asset', v_id::TEXT, jsonb_build_object('label', p_asset_label, 'category', p_asset_category));
  RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.submit_probation_review(
  p_onboarding_id UUID,
  p_feedback TEXT,
  p_recommendation TEXT,
  p_extension_days INT DEFAULT NULL,
  p_apply_to_core BOOLEAN DEFAULT FALSE
)
RETURNS UUID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_onb RECORD;
  v_id UUID;
  v_role TEXT;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN
    RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.';
  END IF;
  IF p_recommendation NOT IN ('confirm', 'extend', 'terminate') THEN
    RAISE EXCEPTION 'Invalid probation recommendation.';
  END IF;

  SELECT * INTO v_onb FROM public.hr_onboarding WHERE id = p_onboarding_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Onboarding journey not found.'; END IF;
  SELECT role::text INTO v_role FROM public.profiles WHERE id = auth.uid();
  IF NOT (public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()) THEN
    RAISE EXCEPTION 'Only managers, HR, or administrators can submit probation reviews.';
  END IF;

  INSERT INTO public.onboarding_probation_reviews (
    organisation_id, onboarding_id, user_id, reviewer_id, reviewer_role, feedback, recommendation, extension_days, applied_to_core
  ) VALUES (
    v_org, p_onboarding_id, v_onb.user_id, auth.uid(), COALESCE(v_role, 'manager'), p_feedback, p_recommendation, p_extension_days, (p_apply_to_core AND (public.is_hr() OR public.is_admin_or_super()))
  ) RETURNING id INTO v_id;

  IF p_apply_to_core AND (public.is_hr() OR public.is_admin_or_super()) THEN
    IF p_recommendation = 'confirm' THEN
      UPDATE public.hr_onboarding SET probation_status = 'confirmed', status = 'completed', stage = 'completed', completed_at = COALESCE(completed_at, NOW()), updated_at = NOW() WHERE id = p_onboarding_id;
      UPDATE public.employees SET lifecycle_status = 'active', confirmation_date = CURRENT_DATE WHERE profile_id = v_onb.user_id AND organisation_id = v_org;
    ELSIF p_recommendation = 'extend' THEN
      UPDATE public.hr_onboarding SET probation_status = 'extended', probation_end_date = COALESCE(probation_end_date, CURRENT_DATE) + GREATEST(7, COALESCE(p_extension_days, 30)), updated_at = NOW() WHERE id = p_onboarding_id;
    ELSIF p_recommendation = 'terminate' THEN
      UPDATE public.hr_onboarding SET probation_status = 'terminated', updated_at = NOW() WHERE id = p_onboarding_id;
      UPDATE public.employees SET lifecycle_status = 'offboarding' WHERE profile_id = v_onb.user_id AND organisation_id = v_org;
    END IF;
    PERFORM public._write_audit_log('PROBATION_DECISION_APPLIED', 'hr_onboarding', p_onboarding_id::TEXT, jsonb_build_object('recommendation', p_recommendation));
  END IF;

  RETURN v_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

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
    'pending_documents', (SELECT count(*) FROM public.onboarding_documents d WHERE d.organisation_id = v_org AND d.status IN ('pending', 'resubmission_requested')),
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
           d.name AS department_name, b.name AS branch_name,
           ho.start_date, ho.status, ho.stage, ho.probation_start_date, ho.probation_end_date, ho.probation_status,
           ho.welcome_sent_at, ho.policy_acknowledged_at,
           (SELECT count(*)::int FROM public.hr_onboarding_items hi WHERE hi.onboarding_id = ho.id) AS total_tasks,
           (SELECT count(*)::int FROM public.hr_onboarding_items hi WHERE hi.onboarding_id = ho.id AND hi.completed = TRUE) AS done_tasks,
           (SELECT count(*)::int FROM public.onboarding_documents od WHERE od.onboarding_id = ho.id AND od.status = 'verified') AS verified_docs,
           (SELECT count(*)::int FROM public.onboarding_documents od WHERE od.onboarding_id = ho.id) AS total_docs
    FROM public.hr_onboarding ho
    JOIN public.profiles p ON p.id = ho.user_id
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

-- ==============================================================================
-- PART B: PAYROLL & EXPENSE INTELLIGENCE (read-only layer over Core payroll/expenses)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.intel_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  period TEXT NOT NULL, -- YYYY-MM
  payroll_budget NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (payroll_budget >= 0),
  expense_budget NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (expense_budget >= 0),
  notes TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, department_id, branch_id, period)
);

CREATE TABLE IF NOT EXISTS public.intel_anomalies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  domain TEXT NOT NULL CHECK (domain IN ('payroll', 'expense')),
  category TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  period TEXT,
  employee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  detected_value TEXT NOT NULL,
  reference_value TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'valid', 'false_positive')),
  assigned_reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  review_comment TEXT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, fingerprint)
);
CREATE INDEX IF NOT EXISTS idx_intel_anom_org_status ON public.intel_anomalies(organisation_id, domain, status, severity);

CREATE TABLE IF NOT EXISTS public.intel_anomaly_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  anomaly_id UUID NOT NULL REFERENCES public.intel_anomalies(id) ON DELETE CASCADE,
  reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent real-data anomaly scanner (NEVER modifies payroll or expense records!)
CREATE OR REPLACE FUNCTION public.run_payroll_expense_anomaly_scan()
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_found INT := 0;
  r RECORD;
  v_prev RECORD;
BEGIN
  IF NOT public.is_addon_enabled('payroll_expense_intel', v_org) THEN
    RAISE EXCEPTION 'Payroll & Expense Intelligence add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Only Finance, HR, or administrators can run payroll intelligence scans.';
  END IF;

  -- 1. Duplicate expense claims (same user + lowercase title + amount)
  FOR r IN
    SELECT user_id, lower(trim(title)) AS t, amount, count(*)::int AS cnt, array_agg(id::text) AS ids
    FROM public.expense_claims
    WHERE organisation_id = v_org
    GROUP BY user_id, lower(trim(title)), amount
    HAVING count(*) > 1
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, employee_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_dup:' || r.user_id || ':' || r.t || ':' || r.amount, 'expense', 'duplicate_claim', 'high', r.user_id, 'expense_claim', r.ids[1],
            r.cnt || ' identical claims (₹' || r.amount || ')', '1 claim expected', 'Multiple expense claims share identical title and amount for the same employee.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- 2. Missing receipts (> INR 500 without receipt_ref or receipt_file_id)
  FOR r IN
    SELECT ec.id, ec.user_id, ec.title, ec.amount, p.department_id
    FROM public.expense_claims ec JOIN public.profiles p ON p.id = ec.user_id
    WHERE ec.organisation_id = v_org AND ec.amount > 500 AND COALESCE(trim(ec.receipt_ref), '') = '' AND ec.receipt_file_id IS NULL
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_no_rcpt:' || r.id, 'expense', 'missing_receipt', 'medium', r.user_id, r.department_id, 'expense_claim', r.id::text,
            '₹' || r.amount || ' (no receipt)', 'Receipt required above ₹500', 'Claim "' || r.title || '" exceeds ₹500 without an attached receipt reference.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- 3. Expense outlier (> ₹10,000 single claim)
  FOR r IN
    SELECT ec.id, ec.user_id, ec.title, ec.category, ec.amount, p.department_id
    FROM public.expense_claims ec JOIN public.profiles p ON p.id = ec.user_id
    WHERE ec.organisation_id = v_org AND ec.amount > 10000
  LOOP
    INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
    VALUES (v_org, 'exp_high:' || r.id, 'expense', 'policy_threshold', 'medium', r.user_id, r.department_id, 'expense_claim', r.id::text,
            '₹' || r.amount, '₹10,000 single-claim review threshold', 'High-value claim "' || r.title || '" (' || r.category || ') merits manual review.')
    ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
    v_found := v_found + 1;
  END LOOP;

  -- 4. Payroll LOP & component anomalies from Core payroll_run_items
  FOR r IN
    SELECT pri.id, pri.user_id, pri.basic, pri.gross_earnings, pri.lop_days, pri.lop_deduction, pri.overtime_pay,
           pr.period, p.department_id,
           (SELECT (esa.monthly_basic + esa.monthly_hra + esa.monthly_allowances) FROM public.employee_salary_assignments esa
            JOIN public.employees e ON e.id = esa.employee_id WHERE e.profile_id = pri.user_id ORDER BY esa.effective_from DESC LIMIT 1) AS expected_gross
    FROM public.payroll_run_items pri
    JOIN public.payroll_runs pr ON pr.id = pri.payroll_run_id
    JOIN public.profiles p ON p.id = pri.user_id
    WHERE pri.organisation_id = v_org
  LOOP
    IF r.basic <= 0 OR r.gross_earnings <= 0 THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'pay_zero:' || r.id, 'payroll', 'missing_component', 'critical', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
              'Basic ₹' || r.basic || ' / Gross ₹' || r.gross_earnings, 'Positive salary structure', 'Missing or zero salary component detected in payroll run.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;

    IF r.lop_days > 0 THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'pay_lop:' || r.id, 'payroll', 'lop_change', 'low', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
              r.lop_days || ' LOP day(s) (-₹' || r.lop_deduction || ')', '0 LOP days baseline', 'Loss of pay deduction applied in ' || r.period || '; verify approved unpaid leave logs.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;

    IF r.expected_gross IS NOT NULL AND r.expected_gross > 0 AND abs(r.gross_earnings - r.expected_gross) / r.expected_gross > 0.10 THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'pay_var:' || r.id, 'payroll', 'salary_variance', 'high', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
              '₹' || r.gross_earnings, '₹' || r.expected_gross || ' assigned gross', 'Payroll gross differs by >10% from active salary structure assignment.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;

    IF r.basic > 0 AND r.overtime_pay > r.basic * 0.25 THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, period, employee_id, department_id, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'pay_ot:' || r.id, 'payroll', 'unusual_overtime', 'high', r.period, r.user_id, r.department_id, 'payroll_run_item', r.id::text,
              '₹' || r.overtime_pay || ' OT', '<= 25% of basic', 'Overtime payout exceeds 25% of monthly basic salary.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;
  END LOOP;

  -- 5. Month-on-month total payroll run swing (> 10%)
  v_prev := NULL;
  FOR r IN SELECT id, period, gross_total, pay_date FROM public.payroll_runs WHERE organisation_id = v_org ORDER BY pay_date ASC LOOP
    IF v_prev.id IS NOT NULL AND v_prev.gross_total > 0 AND abs(r.gross_total - v_prev.gross_total) / v_prev.gross_total > 0.10 THEN
      INSERT INTO public.intel_anomalies (organisation_id, fingerprint, domain, category, severity, period, entity_type, entity_id, detected_value, reference_value, reason)
      VALUES (v_org, 'run_mom:' || r.id, 'payroll', 'period_variance', 'medium', r.period, 'payroll_run', r.id::text,
              '₹' || r.gross_total, '₹' || v_prev.gross_total || ' (' || v_prev.period || ')', 'Total gross payroll shifted >10% compared with prior cycle.')
      ON CONFLICT (organisation_id, fingerprint) DO NOTHING;
      v_found := v_found + 1;
    END IF;
    v_prev := r;
  END LOOP;

  PERFORM public._write_audit_log('INTEL_ANOMALY_SCAN_RUN', 'intel_anomalies', v_org::TEXT, jsonb_build_object('checks_evaluated', v_found));
  RETURN jsonb_build_object(
    'checks_evaluated', v_found,
    'open_anomalies', (SELECT count(*)::int FROM public.intel_anomalies WHERE organisation_id = v_org AND status = 'open')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.review_intel_anomaly(
  p_anomaly_id UUID,
  p_status TEXT,
  p_comment TEXT DEFAULT NULL,
  p_assigned_reviewer_id UUID DEFAULT NULL
)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_prev RECORD;
BEGIN
  IF NOT public.is_addon_enabled('payroll_expense_intel', v_org) THEN
    RAISE EXCEPTION 'Payroll & Expense Intelligence add-on is not enabled.';
  END IF;
  IF NOT (public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Only Finance, HR, or administrators can review anomalies.';
  END IF;
  IF p_status NOT IN ('open', 'reviewed', 'valid', 'false_positive') THEN
    RAISE EXCEPTION 'Invalid review status.';
  END IF;

  SELECT * INTO v_prev FROM public.intel_anomalies WHERE id = p_anomaly_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Anomaly not found.'; END IF;

  UPDATE public.intel_anomalies SET
    status = p_status,
    review_comment = COALESCE(p_comment, review_comment),
    assigned_reviewer_id = COALESCE(p_assigned_reviewer_id, assigned_reviewer_id),
    reviewed_by = auth.uid(),
    reviewed_at = NOW()
  WHERE id = p_anomaly_id;

  INSERT INTO public.intel_anomaly_reviews (organisation_id, anomaly_id, reviewer_id, previous_status, new_status, comment)
  VALUES (v_org, p_anomaly_id, auth.uid(), v_prev.status, p_status, p_comment);

  PERFORM public._write_audit_log('INTEL_ANOMALY_REVIEWED', 'intel_anomaly', p_anomaly_id::TEXT, jsonb_build_object('from', v_prev.status, 'to', p_status));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_payroll_expense_intel_dashboard(p_months INT DEFAULT 6)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_runs JSONB;
  v_depts JSONB;
  v_branches JSONB;
  v_exp JSONB;
  v_budgets JSONB;
  v_avg_gross NUMERIC := 0;
  v_avg_exp NUMERIC := 0;
BEGIN
  IF NOT public.is_addon_enabled('payroll_expense_intel', v_org) THEN
    RAISE EXCEPTION 'Payroll & Expense Intelligence add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Restricted: Finance, HR, CEO, or Admin access required.';
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(r) ORDER BY r.pay_date DESC), '[]'::jsonb) INTO v_runs
  FROM (
    SELECT pr.id, pr.period, pr.pay_date, pr.status, pr.employees_count, pr.gross_total, pr.tax_total, pr.net_total,
           COALESCE((SELECT sum(overtime_pay) FROM public.payroll_run_items WHERE payroll_run_id = pr.id), 0) AS ot_total,
           COALESCE((SELECT sum(lop_deduction) FROM public.payroll_run_items WHERE payroll_run_id = pr.id), 0) AS lop_total,
           COALESCE((SELECT sum(reimbursements) FROM public.payroll_run_items WHERE payroll_run_id = pr.id), 0) AS reimb_total
    FROM public.payroll_runs pr
    WHERE pr.organisation_id = v_org
    ORDER BY pr.pay_date DESC LIMIT GREATEST(1, LEAST(24, COALESCE(p_months, 6)))
  ) r;

  SELECT COALESCE(avg(gross_total), 0) INTO v_avg_gross FROM public.payroll_runs WHERE organisation_id = v_org;
  SELECT COALESCE(sum(amount), 0) / GREATEST(1, count(DISTINCT to_char(submitted_at, 'YYYY-MM'))) INTO v_avg_exp FROM public.expense_claims WHERE organisation_id = v_org;

  SELECT COALESCE(jsonb_agg(row_to_json(d)), '[]'::jsonb) INTO v_depts
  FROM (
    SELECT COALESCE(dep.name, 'Unassigned') AS department,
           ROUND(COALESCE(sum(pri.gross_earnings), 0), 2) AS payroll_gross,
           ROUND(COALESCE(sum(pri.net_pay), 0), 2) AS payroll_net,
           count(DISTINCT pri.user_id)::int AS employees
    FROM public.payroll_run_items pri
    JOIN public.profiles p ON p.id = pri.user_id
    LEFT JOIN public.departments dep ON dep.id = p.department_id
    WHERE pri.organisation_id = v_org
    GROUP BY dep.name ORDER BY payroll_gross DESC
  ) d;

  SELECT COALESCE(jsonb_agg(row_to_json(b)), '[]'::jsonb) INTO v_branches
  FROM (
    SELECT COALESCE(br.name, 'Unassigned') AS branch,
           ROUND(COALESCE(sum(pri.gross_earnings), 0), 2) AS payroll_gross
    FROM public.payroll_run_items pri
    JOIN public.profiles p ON p.id = pri.user_id
    LEFT JOIN public.branches br ON br.id = p.branch_id
    WHERE pri.organisation_id = v_org
    GROUP BY br.name ORDER BY payroll_gross DESC
  ) b;

  SELECT jsonb_build_object(
    'total_claims', count(*),
    'submitted_amount', COALESCE(sum(amount), 0),
    'pending_count', count(*) FILTER (WHERE status = 'pending'),
    'pending_amount', COALESCE(sum(amount) FILTER (WHERE status = 'pending'), 0),
    'approved_unpaid_amount', COALESCE(sum(amount) FILTER (WHERE status = 'approved' AND reimbursement_status <> 'paid'), 0),
    'paid_amount', COALESCE(sum(amount) FILTER (WHERE reimbursement_status = 'paid'), 0),
    'rejected_count', count(*) FILTER (WHERE status = 'rejected'),
    'overdue_reimbursements', count(*) FILTER (WHERE status = 'approved' AND reimbursement_status <> 'paid' AND submitted_at < CURRENT_DATE - 15),
    'by_category', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('category', c.category, 'total', c.tot, 'count', c.cnt))
      FROM (SELECT category, sum(amount) AS tot, count(*)::int AS cnt FROM public.expense_claims WHERE organisation_id = v_org GROUP BY category ORDER BY tot DESC) c
    ), '[]'::jsonb)
  ) INTO v_exp
  FROM public.expense_claims WHERE organisation_id = v_org;

  SELECT COALESCE(jsonb_agg(row_to_json(bg) ORDER BY bg.period DESC), '[]'::jsonb) INTO v_budgets
  FROM (
    SELECT b.id, b.period, b.payroll_budget, b.expense_budget, dep.name AS department, br.name AS branch
    FROM public.intel_budgets b
    LEFT JOIN public.departments dep ON dep.id = b.department_id
    LEFT JOIN public.branches br ON br.id = b.branch_id
    WHERE b.organisation_id = v_org LIMIT 24
  ) bg;

  RETURN jsonb_build_object(
    'runs', v_runs,
    'by_department', v_depts,
    'by_branch', v_branches,
    'expenses', v_exp,
    'budgets', v_budgets,
    'anomalies', COALESCE((
      SELECT jsonb_agg(row_to_json(a) ORDER BY a.detected_at DESC) FROM (
        SELECT ia.*, p.name AS employee_name, dep.name AS department_name
        FROM public.intel_anomalies ia
        LEFT JOIN public.profiles p ON p.id = ia.employee_id
        LEFT JOIN public.departments dep ON dep.id = ia.department_id
        WHERE ia.organisation_id = v_org LIMIT 100
      ) a
    ), '[]'::jsonb),
    'forecast', jsonb_build_object(
      'is_estimate', TRUE,
      'next_month_payroll_est', ROUND(v_avg_gross, 2),
      'next_month_expense_est', ROUND(v_avg_exp, 2),
      'next_quarter_total_est', ROUND((v_avg_gross + v_avg_exp) * 3, 2),
      'methodology', 'Rolling historical average of stored Atlas Core payroll runs and submitted expense claims (not an accounting commitment).'
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- ==============================================================================
-- PART C: PEOPLE INTELLIGENCE (privacy-safe aggregate workforce analytics)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.people_intel_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  snapshot_date DATE NOT NULL DEFAULT CURRENT_DATE,
  headcount INT NOT NULL DEFAULT 0,
  attrition_rate_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
  absenteeism_rate_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, snapshot_date)
);

CREATE OR REPLACE FUNCTION public.get_people_intelligence_dashboard(
  p_dept_id UUID DEFAULT NULL,
  p_branch_id UUID DEFAULT NULL,
  p_from_date DATE DEFAULT (CURRENT_DATE - 180),
  p_to_date DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_total INT := 0;
  v_active INT := 0;
  v_joiners INT := 0;
  v_exits INT := 0;
  v_vol_exits INT := 0;
  v_invol_exits INT := 0;
  v_att_total INT := 0;
  v_att_absent INT := 0;
  v_attrition NUMERIC := 0;
  v_absent_rate NUMERIC := 0;
  v_mgr_ratio NUMERIC := 0;
  v_insights JSONB := '[]'::jsonb;
  v_pulse_on BOOLEAN := public.is_addon_enabled('pulse', v_org);
  v_depts JSONB;
  v_branches JSONB;
  v_emp_types JSONB;
  v_tenure JSONB;
  v_leave_util JSONB;
BEGIN
  IF NOT public.is_addon_enabled('people_intelligence', v_org) THEN
    RAISE EXCEPTION 'People Intelligence add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Restricted: HR, CEO, or Admin access required for People Intelligence.';
  END IF;

  SELECT
    count(*)::int,
    count(*) FILTER (WHERE lifecycle_status IN ('active', 'joined', 'onboarding', 'probation', 'on_leave', 'notice_period'))::int,
    count(*) FILTER (WHERE joining_date BETWEEN p_from_date AND p_to_date)::int,
    count(*) FILTER (WHERE lifecycle_status IN ('exited', 'retired', 'terminated'))::int,
    count(*) FILTER (WHERE lifecycle_status = 'exited')::int,
    count(*) FILTER (WHERE lifecycle_status IN ('terminated'))::int
  INTO v_total, v_active, v_joiners, v_exits, v_vol_exits, v_invol_exits
  FROM public.employees e
  WHERE e.organisation_id = v_org
    AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
    AND (p_branch_id IS NULL OR e.branch_id = p_branch_id);

  v_attrition := CASE WHEN v_total = 0 THEN 0 ELSE ROUND((v_exits::numeric / GREATEST(1, v_total)::numeric) * 100, 1) END;

  SELECT count(*)::int, count(*) FILTER (WHERE attendance_status IN ('absent', 'on_leave'))::int
  INTO v_att_total, v_att_absent
  FROM public.attendance_logs a
  JOIN public.profiles p ON p.id = a.user_id
  WHERE a.organisation_id = v_org
    AND a.work_date BETWEEN p_from_date AND p_to_date
    AND (p_dept_id IS NULL OR p.department_id = p_dept_id)
    AND (p_branch_id IS NULL OR p.branch_id = p_branch_id);

  v_absent_rate := CASE WHEN v_att_total = 0 THEN 0 ELSE ROUND((v_att_absent::numeric / v_att_total::numeric) * 100, 1) END;

  SELECT CASE WHEN count(DISTINCT manager_id) = 0 THEN v_active ELSE ROUND(v_active::numeric / GREATEST(1, count(DISTINCT manager_id))::numeric, 1) END
  INTO v_mgr_ratio
  FROM public.employees WHERE organisation_id = v_org AND manager_id IS NOT NULL;

  SELECT COALESCE(jsonb_agg(row_to_json(d)), '[]'::jsonb) INTO v_depts
  FROM (
    SELECT COALESCE(dep.name, 'Unassigned') AS department,
           count(*)::int AS headcount,
           count(*) FILTER (WHERE e.lifecycle_status IN ('exited', 'terminated', 'retired'))::int AS exits
    FROM public.employees e
    LEFT JOIN public.departments dep ON dep.id = e.department_id
    WHERE e.organisation_id = v_org
      AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    GROUP BY dep.name ORDER BY headcount DESC
  ) d;

  SELECT COALESCE(jsonb_agg(row_to_json(b)), '[]'::jsonb) INTO v_branches
  FROM (
    SELECT COALESCE(br.name, 'Unassigned') AS branch, count(*)::int AS headcount
    FROM public.employees e
    LEFT JOIN public.branches br ON br.id = e.branch_id
    WHERE e.organisation_id = v_org
      AND (p_dept_id IS NULL OR e.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR e.branch_id = p_branch_id)
    GROUP BY br.name ORDER BY headcount DESC
  ) b;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('type', employment_type, 'count', cnt)), '[]'::jsonb) INTO v_emp_types
  FROM (SELECT employment_type, count(*)::int AS cnt FROM public.employees WHERE organisation_id = v_org GROUP BY employment_type) t;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('bucket', bucket, 'count', cnt)), '[]'::jsonb) INTO v_tenure
  FROM (
    SELECT CASE
      WHEN joining_date IS NULL THEN 'Unspecified'
      WHEN CURRENT_DATE - joining_date < 180 THEN '< 6 months'
      WHEN CURRENT_DATE - joining_date < 365 THEN '6–12 months'
      WHEN CURRENT_DATE - joining_date < 1095 THEN '1–3 years'
      ELSE '3+ years'
    END AS bucket, count(*)::int AS cnt
    FROM public.employees WHERE organisation_id = v_org
    GROUP BY bucket
  ) tb;

  -- Aggregate leave utilisation WITHOUT exposing individual leave reasons or employee names
  SELECT COALESCE(jsonb_agg(jsonb_build_object('leave_type', leave_type, 'days', days, 'requests', reqs)), '[]'::jsonb) INTO v_leave_util
  FROM (
    SELECT lr.leave_type, COALESCE(sum(lr.working_days_count), 0) AS days, count(*)::int AS reqs
    FROM public.leave_requests lr
    JOIN public.profiles p ON p.id = lr.user_id
    WHERE lr.organisation_id = v_org AND lr.status = 'approved'
      AND lr.start_date BETWEEN p_from_date AND p_to_date
      AND (p_dept_id IS NULL OR p.department_id = p_dept_id)
      AND (p_branch_id IS NULL OR p.branch_id = p_branch_id)
    GROUP BY lr.leave_type
  ) lu;

  -- Strictly data-grounded insights (never fabricated)
  IF v_exits > 0 THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'attrition', 'message', v_exits || ' recorded exit(s) (' || v_attrition || '% turnover across ' || v_total || ' employees).'));
  ELSE
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'retention', 'message', 'Zero employee exits recorded in the selected dataset (' || v_active || ' active employees).'));
  END IF;
  IF v_absent_rate >= 10 THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'absenteeism', 'message', 'Aggregate absenteeism rate is ' || v_absent_rate || '% across ' || v_att_total || ' attendance logs.'));
  END IF;
  IF v_joiners > 0 THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'growth', 'message', v_joiners || ' employee(s) joined during ' || p_from_date || ' to ' || p_to_date || '.'));
  END IF;
  IF NOT v_pulse_on THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object('kind', 'integration', 'message', 'Pulse add-on is disabled — engagement survey correlations are paused until Pulse is enabled.'));
  END IF;

  RETURN jsonb_build_object(
    'overview', jsonb_build_object(
      'total_workforce', v_total,
      'active_employees', v_active,
      'new_joiners', v_joiners,
      'exits', v_exits,
      'voluntary_exits', v_vol_exits,
      'involuntary_exits', v_invol_exits,
      'attrition_rate_pct', v_attrition,
      'absenteeism_rate_pct', v_absent_rate,
      'attendance_logs_analyzed', v_att_total,
      'manager_to_employee_ratio', v_mgr_ratio
    ),
    'by_department', v_depts,
    'by_branch', v_branches,
    'employment_types', v_emp_types,
    'tenure_distribution', v_tenure,
    'leave_utilisation', v_leave_util,
    'pulse_enabled', v_pulse_on,
    'privacy_note', 'All absenteeism and leave utilisation metrics are aggregated. Individual sensitive leave reasons are never displayed here.',
    'forecast', jsonb_build_object(
      'is_estimate', TRUE,
      'projected_headcount_6m', v_active + GREATEST(0, ROUND((v_joiners - v_exits) * 0.5)::int),
      'estimated_exits_6m', ROUND(v_active * (v_attrition / 100.0) * 0.5, 1),
      'assumptions', 'Linear extrapolation of net hiring minus recorded exit rate over the selected window; treats aggregate trends only, never predicts individuals.',
      'confidence', CASE WHEN v_total < 20 THEN 'Low (small workforce sample size)' ELSE 'Moderate (historical trend extrapolation)' END
    ),
    'insights', v_insights
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- ==============================================================================
-- RLS & AS RESTRICTIVE TENANT ISOLATION FOR ALL NEW ADD-ON TABLES
-- ==============================================================================
DO $$
DECLARE v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY[
    'onboarding_documents', 'onboarding_asset_allocations', 'onboarding_probation_reviews',
    'intel_budgets', 'intel_anomalies', 'intel_anomaly_reviews', 'people_intel_snapshots'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

-- Employee Onboarding RLS (gated by employee_onboarding add-on)
CREATE POLICY onb_docs_select ON public.onboarding_documents FOR SELECT TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()));
CREATE POLICY onb_docs_write ON public.onboarding_documents FOR ALL TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('employee_onboarding') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY onb_assets_select ON public.onboarding_asset_allocations FOR SELECT TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()));
CREATE POLICY onb_assets_write ON public.onboarding_asset_allocations FOR ALL TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('employee_onboarding') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY onb_prob_select ON public.onboarding_probation_reviews FOR SELECT TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()));
CREATE POLICY onb_prob_write ON public.onboarding_probation_reviews FOR ALL TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND (public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()))
  WITH CHECK (public.is_addon_enabled('employee_onboarding') AND (public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()));

-- Payroll & Expense Intelligence RLS (strictly Finance/HR/CEO/Admin + add-on enabled)
CREATE POLICY intel_budgets_read ON public.intel_budgets FOR SELECT TO authenticated
  USING (public.is_addon_enabled('payroll_expense_intel') AND (public.is_hr() OR public.is_ceo_or_admin()));
CREATE POLICY intel_budgets_write ON public.intel_budgets FOR ALL TO authenticated
  USING (public.is_addon_enabled('payroll_expense_intel') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('payroll_expense_intel') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY intel_anomalies_read ON public.intel_anomalies FOR SELECT TO authenticated
  USING (public.is_addon_enabled('payroll_expense_intel') AND (public.is_hr() OR public.is_ceo_or_admin()));
CREATE POLICY intel_reviews_read ON public.intel_anomaly_reviews FOR SELECT TO authenticated
  USING (public.is_addon_enabled('payroll_expense_intel') AND (public.is_hr() OR public.is_ceo_or_admin()));
REVOKE INSERT, UPDATE, DELETE ON public.intel_anomalies FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.intel_anomaly_reviews FROM anon, authenticated;

-- People Intelligence RLS
CREATE POLICY people_intel_read ON public.people_intel_snapshots FOR SELECT TO authenticated
  USING (public.is_addon_enabled('people_intelligence') AND (public.is_hr() OR public.is_ceo_or_admin()));
CREATE POLICY people_intel_write ON public.people_intel_snapshots FOR ALL TO authenticated
  USING (public.is_addon_enabled('people_intelligence') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('people_intelligence') AND (public.is_hr() OR public.is_admin_or_super()));

NOTIFY pgrst, 'reload schema';

COMMIT;
