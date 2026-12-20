-- ==============================================================================
-- 052_cross_addon_ecosystem.sql
-- Cross-add-on ecosystem wiring connecting:
--   1. Document Intelligence (`document_intelligence`)
--   2. Learning Management System (`atlas_learn`)
--   3. Performance & OKRs (`performance_okrs`)
--   4. People Intelligence (`people_intelligence`)
--   5. Integration Hub (`integration_hub`)
--   + Atlas Core (`hr_documents`, `notifications`, `workflow_instances`, `expense_claims`)
--
-- Principles:
--   - Zero duplicate plugin registry, employee master, document storage, or workflow engine.
--   - Atlas Flow was explicitly removed in 041; expiry/review automations reuse Core `workflow_instances`.
--   - Strict AS RESTRICTIVE tenant isolation + per-addon entitlement gates.
--   - Disabling a peer add-on degrades gracefully without breaking active add-ons.
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- 1. DOCUMENT INTELLIGENCE ENHANCEMENTS
-- ==============================================================================
ALTER TABLE public.doc_intel_jobs DROP CONSTRAINT IF EXISTS doc_intel_jobs_source_module_check;
ALTER TABLE public.doc_intel_jobs ADD CONSTRAINT doc_intel_jobs_source_module_check
  CHECK (source_module IN ('documents', 'onboarding', 'lms', 'performance', 'direct_upload'));

CREATE TABLE IF NOT EXISTS public.doc_intel_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL,
  display_name TEXT NOT NULL,
  required_fields TEXT[] NOT NULL DEFAULT ARRAY['name']::text[],
  default_expiry_reminder_days INT NOT NULL DEFAULT 30 CHECK (default_expiry_reminder_days BETWEEN 1 AND 365),
  requires_hr_verification BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, doc_type)
);

-- Seed sensible defaults for existing organisations
INSERT INTO public.doc_intel_categories (organisation_id, doc_type, display_name, required_fields, default_expiry_reminder_days)
SELECT o.id, v.doc_type, v.display_name, v.required_fields, v.rem_days
FROM public.organisations o
CROSS JOIN (VALUES
  ('pan', 'PAN Card', ARRAY['document_number','name']::text[], 30),
  ('aadhaar', 'Aadhaar / Address Proof', ARRAY['document_number','name']::text[], 30),
  ('passport', 'Passport', ARRAY['document_number','name','expiry_date']::text[], 90),
  ('driving_licence', 'Driving Licence', ARRAY['document_number','expiry_date']::text[], 30),
  ('certification', 'Professional / LMS Certification', ARRAY['name','issue_date']::text[], 30),
  ('education', 'Education Certificate', ARRAY['name','institution']::text[], 30),
  ('employment', 'Employment Letter', ARRAY['name','issue_date']::text[], 30),
  ('bank', 'Bank Proof / Cheque', ARRAY['name']::text[], 30),
  ('contract', 'Employment Contract', ARRAY['name','issue_date']::text[], 60)
) AS v(doc_type, display_name, required_fields, rem_days)
ON CONFLICT (organisation_id, doc_type) DO NOTHING;

CREATE OR REPLACE FUNCTION public.reprocess_doc_intel_job(p_job_id UUID, p_extracted_text TEXT DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_job RECORD;
  v_next_status TEXT;
BEGIN
  IF NOT public.is_addon_enabled('document_intelligence', v_org) THEN
    RAISE EXCEPTION 'Document Intelligence add-on is not enabled.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can reprocess document jobs.';
  END IF;

  SELECT * INTO v_job FROM public.doc_intel_jobs WHERE id = p_job_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Document intelligence job not found.'; END IF;

  v_next_status := CASE
    WHEN COALESCE(trim(COALESCE(p_extracted_text, v_job.extracted_text)), '') <> '' THEN 'requires_review'
    ELSE 'requires_review'
  END;

  UPDATE public.doc_intel_jobs SET
    extracted_text = COALESCE(p_extracted_text, extracted_text),
    retry_count = retry_count + 1,
    error_message = NULL,
    status = v_next_status,
    updated_at = NOW()
  WHERE id = p_job_id;

  PERFORM public._write_audit_log('DOC_INTEL_REPROCESSED', 'doc_intel_job', p_job_id::TEXT, jsonb_build_object('retry_count', v_job.retry_count + 1));
  RETURN jsonb_build_object('job_id', p_job_id, 'status', v_next_status, 'retry_count', v_job.retry_count + 1);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Safe cross-addon expiry reminder scanner (anti-duplicate via last_reminded_at)
CREATE OR REPLACE FUNCTION public.scan_doc_intel_expiries()
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_rec RECORD;
  v_hr RECORD;
  v_reminders INT := 0;
  v_events INT := 0;
  v_wfs INT := 0;
  v_wf_def UUID;
BEGIN
  IF NOT public.is_addon_enabled('document_intelligence', v_org) THEN
    RAISE EXCEPTION 'Document Intelligence add-on is not enabled.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can run document expiry scans.';
  END IF;

  SELECT id INTO v_wf_def FROM public.workflow_definitions
  WHERE organisation_id = v_org AND active = TRUE AND entity_type = 'document_approval'
  ORDER BY is_default DESC, priority ASC LIMIT 1;

  FOR v_rec IN
    SELECT j.id, j.user_id, j.doc_type, j.file_name, j.expiry_date, j.reminder_days_before, p.name AS emp_name
    FROM public.doc_intel_jobs j
    JOIN public.profiles p ON p.id = j.user_id
    WHERE j.organisation_id = v_org
      AND j.expiry_date IS NOT NULL
      AND j.expiry_date <= CURRENT_DATE + COALESCE(j.reminder_days_before, 30)
      AND j.status NOT IN ('rejected')
      AND (j.last_reminded_at IS NULL OR j.last_reminded_at < NOW() - INTERVAL '7 days')
  LOOP
    -- Mark expired automatically if past date
    IF v_rec.expiry_date < CURRENT_DATE THEN
      UPDATE public.doc_intel_jobs SET status = 'expired', last_reminded_at = NOW(), updated_at = NOW() WHERE id = v_rec.id;
    ELSE
      UPDATE public.doc_intel_jobs SET last_reminded_at = NOW(), updated_at = NOW() WHERE id = v_rec.id;
    END IF;

    -- Notify employee
    INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
    VALUES (
      v_org, v_rec.user_id,
      CASE WHEN v_rec.expiry_date < CURRENT_DATE THEN 'Document Expired: ' ELSE 'Document Expiring Soon: ' END || v_rec.file_name,
      v_rec.doc_type || ' expiry date: ' || v_rec.expiry_date::text,
      '/doc-intel', 'doc_expiry_reminder', FALSE
    );
    v_reminders := v_reminders + 1;

    -- Notify HR/Admin
    FOR v_hr IN
      SELECT id FROM public.profiles WHERE organisation_id = v_org AND role::text IN ('hr', 'admin', 'super_admin') AND account_status = 'active' AND id <> v_rec.user_id
    LOOP
      INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
      VALUES (v_org, v_hr.id, 'Expiry Alert: ' || v_rec.emp_name || ' (' || v_rec.doc_type || ')', v_rec.file_name || ' expires ' || v_rec.expiry_date::text, '/doc-intel', 'doc_expiry_reminder', FALSE);
    END LOOP;

    -- Optional Integration Hub event fanout (truthful status: pending_credentials if no live secrets)
    IF public.is_addon_enabled('integration_hub', v_org) THEN
      PERFORM public._fanout_integration_event(
        v_org, 'document.expiring', 'doc_exp:' || v_rec.id || ':' || v_rec.expiry_date::text,
        jsonb_build_object('job_id', v_rec.id, 'doc_type', v_rec.doc_type, 'expiry_date', v_rec.expiry_date)
      );
      v_events := v_events + 1;
    END IF;

    -- Optional Core workflow instance if org configured an active document_approval workflow
    IF v_wf_def IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.workflow_instances WHERE organisation_id = v_org AND entity_type = 'document_approval' AND entity_id = v_rec.id::text AND status = 'pending'
    ) THEN
      INSERT INTO public.workflow_instances (organisation_id, workflow_id, entity_type, entity_id, requester_id, status, payload)
      VALUES (v_org, v_wf_def, 'document_approval', v_rec.id::text, v_rec.user_id, 'pending', jsonb_build_object('source', 'doc_intel_expiry', 'expiry_date', v_rec.expiry_date));
      v_wfs := v_wfs + 1;
    END IF;
  END LOOP;

  PERFORM public._write_audit_log('DOC_INTEL_EXPIRY_SCAN', 'doc_intel_jobs', v_org::TEXT, jsonb_build_object('reminders', v_reminders, 'integration_events', v_events, 'workflows_started', v_wfs));
  RETURN jsonb_build_object('reminders_sent', v_reminders, 'integration_events', v_events, 'workflows_started', v_wfs);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ==============================================================================
-- 2. INTEGRATION HUB: SAFE INTERNAL FANOUT + TALLY EXPENSE XML EXPORT
-- ==============================================================================
CREATE OR REPLACE FUNCTION public._fanout_integration_event(
  p_org UUID,
  p_event_type TEXT,
  p_idempotency_key TEXT,
  p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS INT AS $$
DECLARE
  v_conn RECORD;
  v_queued INT := 0;
  v_status TEXT;
BEGIN
  IF NOT public.is_addon_enabled('integration_hub', p_org) THEN
    RETURN 0;
  END IF;

  FOR v_conn IN
    SELECT integration_id, status FROM public.org_integrations
    WHERE organisation_id = p_org
      AND status <> 'disconnected'
      AND p_event_type = ANY(subscribed_events)
  LOOP
    v_status := CASE WHEN v_conn.status = 'pending_credentials' THEN 'pending_credentials' ELSE 'queued' END;
    INSERT INTO public.integration_sync_jobs (
      organisation_id, integration_id, event_type, idempotency_key, payload_summary, status
    ) VALUES (
      p_org, v_conn.integration_id, p_event_type,
      p_idempotency_key || ':' || v_conn.integration_id,
      COALESCE(p_payload, '{}'::jsonb), v_status
    ) ON CONFLICT (organisation_id, idempotency_key) DO NOTHING;

    IF FOUND THEN
      INSERT INTO public.integration_execution_logs (organisation_id, integration_id, event_type, outcome, detail)
      VALUES (p_org, v_conn.integration_id, p_event_type, v_status,
        CASE WHEN v_status = 'pending_credentials'
          THEN 'Cross-addon event captured; awaiting live provider credentials before outbound delivery.'
          ELSE 'Cross-addon event queued for outbound delivery.' END);
      v_queued := v_queued + 1;
    END IF;
  END LOOP;
  RETURN v_queued;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.emit_addon_integration_event(
  p_event_type TEXT,
  p_idempotency_key TEXT,
  p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_cnt INT;
BEGIN
  IF NOT public.is_addon_enabled('integration_hub', v_org) THEN
    RAISE EXCEPTION 'Integration Hub add-on is not enabled.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can dispatch integration events.';
  END IF;
  v_cnt := public._fanout_integration_event(v_org, p_event_type, p_idempotency_key, p_payload);
  RETURN jsonb_build_object('event_type', p_event_type, 'jobs_created', v_cnt);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.generate_tally_expense_export(p_period TEXT DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_cfg JSONB := '{}'::jsonb;
  v_company TEXT;
  v_exp_ledger TEXT;
  v_bank_ledger TEXT;
  v_period TEXT := COALESCE(NULLIF(p_period, ''), to_char(CURRENT_DATE, 'YYYY-MM'));
  v_total NUMERIC := 0;
  v_count INT := 0;
  v_xml TEXT;
BEGIN
  IF NOT public.is_addon_enabled('integration_hub', v_org) THEN
    RAISE EXCEPTION 'Integration Hub add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_admin_or_super() OR public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Only Finance, HR, CEO, or Admin can export accounting vouchers.';
  END IF;

  SELECT COALESCE(sum(amount), 0), count(*)::int INTO v_total, v_count
  FROM public.expense_claims
  WHERE organisation_id = v_org AND status = 'approved'
    AND to_char(COALESCE(expense_date, submitted_at), 'YYYY-MM') = v_period;

  SELECT config INTO v_cfg FROM public.org_integrations WHERE organisation_id = v_org AND integration_id = 'tally_accounting';
  v_company := COALESCE(v_cfg->>'company_name', (SELECT name FROM public.organisations WHERE id = v_org));
  v_exp_ledger := COALESCE(NULLIF(v_cfg->>'expense_ledger', ''), 'Employee Reimbursements');
  v_bank_ledger := COALESCE(NULLIF(v_cfg->>'bank_ledger', ''), 'HDFC Bank A/C');

  v_xml := '<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>'
    || replace(replace(replace(v_company, '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
    || '</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC><REQUESTDATA><TALLYMESSAGE><VOUCHER VCHTYPE="Journal" ACTION="Create"><DATE>'
    || replace(v_period, '-', '') || '01'
    || '</DATE><NARRATION>Atlas OS Approved Expenses - ' || replace(replace(replace(v_period, '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
    || ' (' || v_count || ' claims)</NARRATION><ALLLEDGERENTRIES.LIST><LEDGERNAME>'
    || replace(replace(replace(v_exp_ledger, '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
    || '</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-' || v_total || '</AMOUNT></ALLLEDGERENTRIES.LIST><ALLLEDGERENTRIES.LIST><LEDGERNAME>'
    || replace(replace(replace(v_bank_ledger, '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
    || '</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>' || v_total || '</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER></TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>';

  PERFORM public._write_audit_log('TALLY_EXPENSE_EXPORT_GENERATED', 'expense_claims', v_org::TEXT, jsonb_build_object('period', v_period, 'total', v_total, 'count', v_count));
  RETURN jsonb_build_object('period', v_period, 'claims_count', v_count, 'total_amount', v_total, 'xml', v_xml);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ==============================================================================
-- 3. LMS <-> CORE DOCUMENTS <-> DOCUMENT INTELLIGENCE <-> PERFORMANCE & OKRs
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.sync_lms_certificate_to_documents(p_certificate_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_cert RECORD;
  v_hr_doc_id UUID;
  v_doc_job_id UUID := NULL;
  v_hash TEXT;
BEGIN
  IF NOT public.is_addon_enabled('atlas_learn', v_org) THEN
    RAISE EXCEPTION 'LMS add-on is not enabled.';
  END IF;

  SELECT * INTO v_cert FROM public.lms_certificates WHERE id = p_certificate_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Certificate not found.'; END IF;
  IF v_cert.user_id <> auth.uid() AND NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Not authorised to sync this certificate.';
  END IF;

  -- Register in Core hr_documents (reusing Core document ownership — zero duplicate storage!)
  SELECT id INTO v_hr_doc_id FROM public.hr_documents
  WHERE organisation_id = v_org AND user_id = v_cert.user_id AND title = 'LMS Certificate: ' || v_cert.course_title
  LIMIT 1;
  IF v_hr_doc_id IS NULL THEN
    INSERT INTO public.hr_documents (organisation_id, user_id, title, category, updated_at, status, mandatory)
    VALUES (v_org, v_cert.user_id, 'LMS Certificate: ' || v_cert.course_title, 'certification', CURRENT_DATE, 'acknowledged', FALSE)
    RETURNING id INTO v_hr_doc_id;
  END IF;

  -- Register in Document Intelligence when enabled (tracking issue/expiry & verification)
  IF public.is_addon_enabled('document_intelligence', v_org) THEN
    v_hash := md5('lms-cert:' || v_cert.certificate_code);
    INSERT INTO public.doc_intel_jobs (
      organisation_id, user_id, doc_type, source_module, source_record_id,
      file_name, mime_type, file_size_bytes, file_hash, idempotency_key,
      status, ocr_engine, confidence_score, extracted_text, issue_date, expiry_date, created_by
    ) VALUES (
      v_org, v_cert.user_id, 'certification', 'lms', v_cert.id,
      v_cert.certificate_code || '.txt', 'text/plain', length(v_cert.course_title) + 64, v_hash, 'lms_cert:' || v_cert.certificate_code,
      'extracted', 'atlas_lms_sync_v1', 100,
      'Certificate: ' || v_cert.certificate_code || ' | Course: ' || v_cert.course_title || ' | Issued: ' || v_cert.issued_at::text,
      v_cert.issued_at, v_cert.expires_at, auth.uid()
    ) ON CONFLICT (organisation_id, idempotency_key) DO NOTHING
    RETURNING id INTO v_doc_job_id;
  END IF;

  PERFORM public._fanout_integration_event(v_org, 'course.completed', 'lms_cert_evt:' || v_cert.id, jsonb_build_object('certificate_code', v_cert.certificate_code, 'course_title', v_cert.course_title));
  PERFORM public._write_audit_log('LMS_CERT_SYNCED_TO_DOCS', 'lms_certificate', v_cert.id::TEXT, jsonb_build_object('hr_doc_id', v_hr_doc_id, 'doc_intel_job_id', v_doc_job_id));
  RETURN jsonb_build_object('hr_document_id', v_hr_doc_id, 'doc_intel_job_id', v_doc_job_id, 'doc_intel_enabled', public.is_addon_enabled('document_intelligence', v_org));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.assign_lms_course_for_gap(
  p_user_id UUID,
  p_course_id UUID,
  p_due_date DATE DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_course RECORD;
  v_enr_id UUID;
BEGIN
  IF NOT public.is_addon_enabled('atlas_learn', v_org) THEN
    RAISE EXCEPTION 'LMS add-on is not enabled.';
  END IF;
  IF NOT (public.is_hr() OR public.is_manager_or_above() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR, managers, or administrators can assign courses.';
  END IF;
  SELECT * INTO v_course FROM public.lms_courses WHERE id = p_course_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Course not found.'; END IF;

  INSERT INTO public.lms_enrollments (organisation_id, course_id, user_id, assignment_type, due_date, status, assigned_by)
  VALUES (v_org, p_course_id, p_user_id, 'mandatory', p_due_date, 'enrolled', auth.uid())
  ON CONFLICT (course_id, user_id) DO UPDATE SET
    due_date = COALESCE(EXCLUDED.due_date, lms_enrollments.due_date),
    assignment_type = 'mandatory'
  RETURNING id INTO v_enr_id;

  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
  VALUES (v_org, p_user_id, 'Course Assigned: ' || v_course.title, COALESCE(p_reason, 'Assigned via Atlas OS development plan.'), '/lms', 'lms_course_assigned', FALSE);

  PERFORM public._fanout_integration_event(v_org, 'course.assigned', 'lms_assign:' || v_enr_id || ':' || CURRENT_DATE::text, jsonb_build_object('course_title', v_course.title, 'due_date', p_due_date));
  PERFORM public._write_audit_log('LMS_COURSE_ASSIGNED', 'lms_enrollment', v_enr_id::TEXT, jsonb_build_object('user_id', p_user_id, 'course_id', p_course_id));
  RETURN jsonb_build_object('enrollment_id', v_enr_id, 'course_title', v_course.title);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_lms_training_analytics()
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
BEGIN
  IF NOT public.is_addon_enabled('atlas_learn', v_org) THEN
    RAISE EXCEPTION 'LMS add-on is not enabled.';
  END IF;
  IF NOT (public.is_hr() OR public.is_manager_or_above() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Only HR, managers, CEO, or administrators can view training analytics.';
  END IF;

  RETURN jsonb_build_object(
    'total_enrollments', (SELECT count(*)::int FROM public.lms_enrollments WHERE organisation_id = v_org),
    'completed_enrollments', (SELECT count(*)::int FROM public.lms_enrollments WHERE organisation_id = v_org AND status = 'completed'),
    'mandatory_pending', (SELECT count(*)::int FROM public.lms_enrollments WHERE organisation_id = v_org AND assignment_type IN ('mandatory','onboarding') AND status <> 'completed'),
    'completion_rate_pct', COALESCE((
      SELECT ROUND((count(*) FILTER (WHERE status = 'completed')::numeric / NULLIF(count(*), 0)) * 100, 1)
      FROM public.lms_enrollments WHERE organisation_id = v_org
    ), 0),
    'learning_hours_completed', COALESCE((
      SELECT ROUND(sum(c.duration_mins)::numeric / 60.0, 1)
      FROM public.lms_enrollments e JOIN public.lms_courses c ON c.id = e.course_id
      WHERE e.organisation_id = v_org AND e.status = 'completed'
    ), 0),
    'avg_assessment_score', COALESCE((
      SELECT ROUND(avg(score_pct), 1) FROM public.lms_assessment_attempts WHERE organisation_id = v_org
    ), 0),
    'expiring_certificates_30d', (
      SELECT count(*)::int FROM public.lms_certificates
      WHERE organisation_id = v_org AND expires_at IS NOT NULL AND expires_at <= CURRENT_DATE + 30
    ),
    'by_department', COALESCE((
      SELECT jsonb_agg(row_to_json(d) ORDER BY d.completion_pct DESC) FROM (
        SELECT COALESCE(dep.name, 'Unassigned') AS department,
               count(*)::int AS enrolled,
               count(*) FILTER (WHERE e.status = 'completed')::int AS completed,
               count(*) FILTER (WHERE e.assignment_type IN ('mandatory','onboarding') AND e.status <> 'completed')::int AS mandatory_pending,
               ROUND((count(*) FILTER (WHERE e.status = 'completed')::numeric / NULLIF(count(*), 0)) * 100, 1) AS completion_pct
        FROM public.lms_enrollments e
        JOIN public.profiles p ON p.id = e.user_id
        LEFT JOIN public.departments dep ON dep.id = p.department_id
        WHERE e.organisation_id = v_org
        GROUP BY dep.name
      ) d
    ), '[]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- ==============================================================================
-- 4. PERFORMANCE & OKRs: CONTINUOUS FEEDBACK + LMS DEVELOPMENT PROGRESS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.perf_continuous_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  from_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  to_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('appreciation', 'recognition', 'development', 'suggestion')),
  visibility TEXT NOT NULL DEFAULT 'manager_and_employee' CHECK (visibility IN ('private', 'manager_and_employee', 'public')),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (from_user_id <> to_user_id)
);

CREATE OR REPLACE FUNCTION public.get_employee_dev_progress(p_user_id UUID DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_target UUID := COALESCE(p_user_id, auth.uid());
BEGIN
  IF NOT public.is_addon_enabled('performance_okrs', v_org) THEN
    RAISE EXCEPTION 'Performance & OKRs add-on is not enabled.';
  END IF;
  IF v_target <> auth.uid() AND NOT (public.is_hr() OR public.is_manager_or_above() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Not authorised to view another employee development plan.';
  END IF;

  IF NOT public.is_addon_enabled('atlas_learn', v_org) THEN
    RETURN jsonb_build_object('lms_enabled', FALSE, 'items', '[]'::jsonb);
  END IF;

  RETURN jsonb_build_object(
    'lms_enabled', TRUE,
    'note', 'Completing recommended courses tracks skill development only; it never automatically alters performance ratings.',
    'items', COALESCE((
      SELECT jsonb_agg(row_to_json(it)) FROM (
        SELECT c.code AS competency_code, c.name AS competency_name,
               a.current_level, a.expected_level, (a.expected_level - a.current_level) AS gap,
               lc.id AS course_id, lc.title AS course_title,
               enr.status AS enrollment_status, COALESCE(enr.progress_pct, 0) AS progress_pct
        FROM public.perf_competency_assessments a
        JOIN public.perf_competencies c ON c.id = a.competency_id
        LEFT JOIN public.lms_courses lc ON lc.organisation_id = v_org AND lower(lc.competency_code) = lower(c.code) AND lc.status = 'published'
        LEFT JOIN public.lms_enrollments enr ON enr.course_id = lc.id AND enr.user_id = v_target
        WHERE a.organisation_id = v_org AND a.user_id = v_target AND a.current_level < a.expected_level
        ORDER BY (a.expected_level - a.current_level) DESC
      ) it
    ), '[]'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- ==============================================================================
-- 5. PEOPLE INTELLIGENCE: WORKFORCE PLANNING + CROSS-ADD-ON ECOSYSTEM v2
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.people_workforce_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  target_quarter TEXT NOT NULL, -- e.g. Q1 2027
  planned_headcount INT NOT NULL CHECK (planned_headcount >= 0),
  open_vacancies INT NOT NULL DEFAULT 0 CHECK (open_vacancies >= 0),
  assumptions TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, department_id, target_quarter)
);

CREATE OR REPLACE FUNCTION public.get_people_intelligence_ecosystem_v2(
  p_dept_id UUID DEFAULT NULL,
  p_branch_id UUID DEFAULT NULL,
  p_from_date DATE DEFAULT NULL,
  p_to_date DATE DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_base JSONB;
  v_perf_on BOOLEAN := public.is_addon_enabled('performance_okrs', v_org);
  v_lms_on BOOLEAN := public.is_addon_enabled('atlas_learn', v_org);
  v_doc_on BOOLEAN := public.is_addon_enabled('document_intelligence', v_org);
  v_pay_on BOOLEAN := public.is_addon_enabled('payroll_expense_intel', v_org);
  v_okr JSONB := NULL;
  v_lms JSONB := NULL;
  v_doc JSONB := NULL;
  v_cost JSONB := NULL;
  v_plans JSONB := '[]'::jsonb;
  v_insights JSONB := '[]'::jsonb;
BEGIN
  IF NOT public.is_addon_enabled('people_intelligence', v_org) THEN
    RAISE EXCEPTION 'People Intelligence add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_ceo_or_admin()) THEN
    RAISE EXCEPTION 'Only HR, CEO, or administrators can access organisation People Intelligence.';
  END IF;

  v_base := public.get_people_intelligence_dashboard(p_dept_id, p_branch_id, p_from_date, p_to_date);

  -- Aggregate Performance & OKRs signals (zero confidential individual reviews!)
  IF v_perf_on THEN
    v_okr := jsonb_build_object(
      'total_goals', (SELECT count(*)::int FROM public.performance_goals WHERE organisation_id = v_org),
      'avg_goal_progress_pct', COALESCE((SELECT ROUND(avg(progress), 1) FROM public.performance_goals WHERE organisation_id = v_org), 0),
      'review_completion_pct', COALESCE((
        SELECT ROUND((count(*) FILTER (WHERE manager_status = 'submitted')::numeric / NULLIF(count(*), 0)) * 100, 1)
        FROM public.performance_reviews WHERE organisation_id = v_org
      ), 0),
      'competency_gaps_count', (SELECT count(*)::int FROM public.perf_competency_assessments WHERE organisation_id = v_org AND current_level < expected_level),
      'by_department', COALESCE((
        SELECT jsonb_agg(row_to_json(od)) FROM (
          SELECT COALESCE(dep.name, 'Unassigned') AS department, count(*)::int AS goals, ROUND(avg(pg.progress), 1) AS avg_progress
          FROM public.performance_goals pg
          JOIN public.profiles p ON p.id = pg.owner_id
          LEFT JOIN public.departments dep ON dep.id = p.department_id
          WHERE pg.organisation_id = v_org AND (p_dept_id IS NULL OR p.department_id = p_dept_id)
          GROUP BY dep.name ORDER BY avg_progress DESC
        ) od
      ), '[]'::jsonb)
    );
  END IF;

  -- Aggregate LMS training signals
  IF v_lms_on THEN
    v_lms := public.get_lms_training_analytics();
  END IF;

  -- Aggregate Document Compliance signals (zero raw document text or sensitive IDs!)
  IF v_doc_on THEN
    v_doc := jsonb_build_object(
      'pending_verification', (SELECT count(*)::int FROM public.doc_intel_jobs WHERE organisation_id = v_org AND status IN ('extracted','requires_review')),
      'expiring_30d', (SELECT count(*)::int FROM public.doc_intel_jobs WHERE organisation_id = v_org AND expiry_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 30 AND status <> 'rejected'),
      'expired', (SELECT count(*)::int FROM public.doc_intel_jobs WHERE organisation_id = v_org AND (status = 'expired' OR expiry_date < CURRENT_DATE))
    );
  END IF;

  -- Aggregate Workforce Cost signal (only if payroll_expense_intel enabled)
  IF v_pay_on THEN
    SELECT jsonb_build_object(
      'latest_period', pr.period,
      'latest_gross', pr.gross_total,
      'headcount', pr.employees_count,
      'avg_cost_per_employee', CASE WHEN pr.employees_count > 0 THEN ROUND(pr.gross_total / pr.employees_count, 2) ELSE 0 END
    ) INTO v_cost
    FROM public.payroll_runs pr WHERE pr.organisation_id = v_org ORDER BY pr.pay_date DESC LIMIT 1;
  END IF;

  -- Workforce Planning assumptions + open vacancies from Core job_openings if present
  SELECT COALESCE(jsonb_agg(row_to_json(wp) ORDER BY wp.target_quarter DESC), '[]'::jsonb) INTO v_plans
  FROM (
    SELECT pwp.id, pwp.target_quarter, pwp.planned_headcount, pwp.open_vacancies, pwp.assumptions,
           COALESCE(dep.name, 'Organisation-wide') AS department_name
    FROM public.people_workforce_plans pwp
    LEFT JOIN public.departments dep ON dep.id = pwp.department_id
    WHERE pwp.organisation_id = v_org
  ) wp;

  -- Structured evidence-backed insights (separating observation from interpretation!)
  v_insights := jsonb_build_array(
    jsonb_build_object(
      'kind', 'workforce',
      'observation', 'Active workforce is ' || (v_base->'overview'->>'active_employees') || ' with attrition rate ' || (v_base->'overview'->>'attrition_rate_pct') || '%.',
      'period', COALESCE(p_from_date::text, (CURRENT_DATE - 180)::text) || ' to ' || COALESCE(p_to_date::text, CURRENT_DATE::text),
      'metric', 'attrition_rate_pct=' || (v_base->'overview'->>'attrition_rate_pct') || '%',
      'baseline', 'Selected date range',
      'affected', 'Organisation / filtered scope',
      'interpretation', 'Descriptive summary only — correlate with exit records and manager discussions before acting (not a prediction).'
    )
  );

  IF v_lms_on AND COALESCE((v_lms->>'mandatory_pending')::int, 0) > 0 THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object(
      'kind', 'training',
      'observation', (v_lms->>'mandatory_pending') || ' mandatory LMS course assignment(s) remain incomplete.',
      'period', 'Current active enrollments',
      'metric', 'completion_rate_pct=' || (v_lms->>'completion_rate_pct') || '%',
      'baseline', '100% mandatory completion target',
      'affected', 'See LMS department breakdown',
      'interpretation', 'Possible onboarding lag or scheduling conflict; review in LMS before escalating.'
    ));
  END IF;

  IF v_doc_on AND COALESCE((v_doc->>'expired')::int, 0) > 0 THEN
    v_insights := v_insights || jsonb_build_array(jsonb_build_object(
      'kind', 'compliance',
      'observation', (v_doc->>'expired') || ' tracked employee document(s) or certification(s) are expired.',
      'period', 'As of ' || CURRENT_DATE::text,
      'metric', 'expired=' || (v_doc->>'expired') || ', expiring_30d=' || (v_doc->>'expiring_30d'),
      'baseline', '0 expired mandatory docs',
      'affected', 'Document Intelligence queue',
      'interpretation', 'Trigger Document Intelligence expiry scan to send anti-duplicate renewal reminders.'
    ));
  END IF;

  RETURN v_base || jsonb_build_object(
    'performance_okrs_enabled', v_perf_on,
    'lms_enabled', v_lms_on,
    'doc_intel_enabled', v_doc_on,
    'payroll_intel_enabled', v_pay_on,
    'okr_summary', v_okr,
    'lms_summary', v_lms,
    'doc_compliance', v_doc,
    'workforce_cost', v_cost,
    'workforce_plans', v_plans,
    'structured_insights', v_insights
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- ==============================================================================
-- 6. RLS & AS RESTRICTIVE TENANT ISOLATION FOR NEW TABLES
-- ==============================================================================
DO $$
DECLARE v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['doc_intel_categories', 'perf_continuous_feedback', 'people_workforce_plans'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

CREATE POLICY doc_cat_read ON public.doc_intel_categories FOR SELECT TO authenticated
  USING (public.is_addon_enabled('document_intelligence') AND public.is_active_user());
CREATE POLICY doc_cat_write ON public.doc_intel_categories FOR ALL TO authenticated
  USING (public.is_addon_enabled('document_intelligence') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('document_intelligence') AND (public.is_hr() OR public.is_admin_or_super()));

CREATE POLICY perf_cfb_read ON public.perf_continuous_feedback FOR SELECT TO authenticated
  USING (
    public.is_addon_enabled('performance_okrs')
    AND (
      visibility = 'public'
      OR from_user_id = auth.uid()
      OR to_user_id = auth.uid()
      OR (visibility = 'manager_and_employee' AND (public.is_hr() OR public.is_manager_or_above()))
    )
  );
CREATE POLICY perf_cfb_insert ON public.perf_continuous_feedback FOR INSERT TO authenticated
  WITH CHECK (public.is_addon_enabled('performance_okrs') AND from_user_id = auth.uid() AND public.is_active_user());

CREATE POLICY wp_plans_read ON public.people_workforce_plans FOR SELECT TO authenticated
  USING (public.is_addon_enabled('people_intelligence') AND (public.is_hr() OR public.is_ceo_or_admin()));
CREATE POLICY wp_plans_write ON public.people_workforce_plans FOR ALL TO authenticated
  USING (public.is_addon_enabled('people_intelligence') AND (public.is_hr() OR public.is_admin_or_super()))
  WITH CHECK (public.is_addon_enabled('people_intelligence') AND (public.is_hr() OR public.is_admin_or_super()));

NOTIFY pgrst, 'reload schema';

COMMIT;
