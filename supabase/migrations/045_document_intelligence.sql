-- ==============================================================================
-- 045_document_intelligence.sql
-- Phase B: Shared Document Intelligence Add-on (`document_intelligence`)
--
-- Reuses Atlas Core:
--   - public.plugin_registry / public.org_plugins
--   - public.document_categories (extended with extraction schema & expiry rules)
--   - public.hr_documents & public.onboarding_documents (sync target on human verify/reject)
--   - public.employees / public.profiles (profile cross-check, masked output)
--   - public.notifications & public.audit_logs
--
-- Zero duplicate storage bucket. OCR/extraction is truthful pattern/rule-based
-- processing over supplied document text/metadata (external vision OCR provider
-- can plug in later without changing tables or RPCs). Never claims government
-- authenticity verification.
-- ==============================================================================

BEGIN;

-- 1. Register `document_intelligence` in central plugin_registry (disabled by default)
INSERT INTO public.plugin_registry (
  id, name, category, description, tagline, icon, version, is_core, requires_secret, active,
  availability_status, dependencies, features, config_schema, route_paths, nav_label, sort_order
) VALUES (
  'document_intelligence', 'Document Intelligence', 'doc_intel',
  'Shared OCR text extraction, classification, field validation, duplicate detection, human verification queue, and expiry reminders integrated with Core Documents & Onboarding.',
  'Classification, extraction, validation & expiry tracking',
  'scan-search', '1.0.0', FALSE, FALSE, TRUE,
  'available', ARRAY[]::text[],
  '["PAN, Aadhaar, Passport, DL & Bank extraction pipeline","Required-field, format, expiry & duplicate validation","HR side-by-side verification & correction audit trail","Shared service for Core Documents & Employee Onboarding"]'::jsonb,
  '{"configurable":true,"route":"/doc-intel"}'::jsonb,
  ARRAY['/doc-intel']::text[], 'Doc Intel', 22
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

-- 2. Extend existing document_categories with extraction & expiry rules
ALTER TABLE public.document_categories
  ADD COLUMN IF NOT EXISTS doc_type_key TEXT NOT NULL DEFAULT 'custom',
  ADD COLUMN IF NOT EXISTS required_fields JSONB NOT NULL DEFAULT '["full_name"]'::jsonb,
  ADD COLUMN IF NOT EXISTS has_expiry BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS default_reminder_days INT NOT NULL DEFAULT 30;

-- 3. Processing pipeline tables (reusing Core storage paths — zero duplicate file storage)
CREATE TABLE IF NOT EXISTS public.doc_intel_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.document_categories(id) ON DELETE SET NULL,
  doc_type TEXT NOT NULL CHECK (doc_type IN (
    'pan', 'aadhaar', 'passport', 'driving_licence', 'education',
    'employment', 'bank', 'certification', 'contract', 'custom'
  )),
  source_module TEXT NOT NULL DEFAULT 'documents' CHECK (source_module IN ('documents', 'onboarding', 'direct_upload')),
  source_record_id UUID,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (file_size_bytes >= 0 AND file_size_bytes <= 26214400),
  storage_path TEXT,
  file_hash TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'uploaded' CHECK (status IN (
    'uploaded', 'processing', 'extracted', 'requires_review', 'verified', 'rejected', 'expired', 'failed'
  )),
  ocr_engine TEXT NOT NULL DEFAULT 'atlas_pattern_v1',
  page_count INT NOT NULL DEFAULT 1,
  confidence_score NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (confidence_score BETWEEN 0 AND 100),
  extracted_text TEXT,
  issue_date DATE,
  expiry_date DATE,
  reminder_days_before INT NOT NULL DEFAULT 30,
  last_reminded_at TIMESTAMPTZ,
  retry_count INT NOT NULL DEFAULT 0,
  error_message TEXT,
  reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (organisation_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_doc_intel_jobs_org_status ON public.doc_intel_jobs(organisation_id, status, doc_type);
CREATE INDEX IF NOT EXISTS idx_doc_intel_jobs_hash ON public.doc_intel_jobs(organisation_id, file_hash);
CREATE INDEX IF NOT EXISTS idx_doc_intel_jobs_expiry ON public.doc_intel_jobs(organisation_id, expiry_date) WHERE expiry_date IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.doc_intel_extracted_fields (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES public.doc_intel_jobs(id) ON DELETE CASCADE,
  field_key TEXT NOT NULL,
  field_label TEXT NOT NULL,
  raw_value TEXT,
  masked_value TEXT,
  corrected_value TEXT,
  confidence NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (confidence BETWEEN 0 AND 100),
  is_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
  corrected_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  corrected_at TIMESTAMPTZ,
  UNIQUE (job_id, field_key)
);

CREATE TABLE IF NOT EXISTS public.doc_intel_validations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES public.doc_intel_jobs(id) ON DELETE CASCADE,
  check_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pass', 'warn', 'fail')),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.doc_intel_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id UUID NOT NULL DEFAULT public.current_org_id_or_default() REFERENCES public.organisations(id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES public.doc_intel_jobs(id) ON DELETE CASCADE,
  reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  notes TEXT,
  field_corrections JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Masking helper (never expose full PAN/Aadhaar/Account numbers in logs or overview lists)
CREATE OR REPLACE FUNCTION public._mask_doc_value(p_val TEXT, p_is_sensitive BOOLEAN)
RETURNS TEXT AS $$
BEGIN
  IF p_val IS NULL OR trim(p_val) = '' THEN RETURN ''; END IF;
  IF NOT p_is_sensitive THEN RETURN p_val; END IF;
  IF length(p_val) <= 4 THEN RETURN repeat('X', length(p_val)); END IF;
  RETURN repeat('X', GREATEST(4, length(p_val) - 4)) || right(p_val, 4);
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 5. RPC: Register & Process Document Intelligence Job (idempotent, validates MIME & size)
CREATE OR REPLACE FUNCTION public.register_and_process_doc_intel(
  p_user_id UUID,
  p_doc_type TEXT,
  p_file_name TEXT,
  p_mime_type TEXT,
  p_file_size_bytes BIGINT,
  p_file_hash TEXT,
  p_extracted_text TEXT DEFAULT NULL,
  p_source_module TEXT DEFAULT 'documents',
  p_source_record_id UUID DEFAULT NULL,
  p_storage_path TEXT DEFAULT NULL,
  p_issue_date DATE DEFAULT NULL,
  p_expiry_date DATE DEFAULT NULL,
  p_page_count INT DEFAULT 1
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_idemp TEXT;
  v_job_id UUID;
  v_existing UUID;
  v_dup_count INT := 0;
  v_prof RECORD;
  v_pan TEXT;
  v_aadhaar TEXT;
  v_passport TEXT;
  v_ifsc TEXT;
  v_dl TEXT;
  v_name_match BOOLEAN := FALSE;
  v_conf NUMERIC := 40;
  v_has_fail BOOLEAN := FALSE;
  v_has_warn BOOLEAN := FALSE;
  v_status TEXT := 'extracted';
  v_allowed_mimes TEXT[] := ARRAY['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'text/plain'];
  v_text TEXT := COALESCE(p_extracted_text, '');
BEGIN
  IF NOT public.is_addon_enabled('document_intelligence', v_org) THEN
    RAISE EXCEPTION 'Document Intelligence add-on is not enabled for this organisation.';
  END IF;
  IF NOT (p_user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Not authorised to submit documents for this employee.';
  END IF;
  IF lower(p_mime_type) <> ALL(v_allowed_mimes) THEN
    RAISE EXCEPTION 'Unsupported file type %. Accepted: PDF, JPG, PNG, WEBP, TXT.', p_mime_type;
  END IF;
  IF p_file_size_bytes <= 0 OR p_file_size_bytes > 26214400 THEN
    RAISE EXCEPTION 'File size must be between 1 byte and 25 MB.';
  END IF;
  IF p_doc_type NOT IN ('pan', 'aadhaar', 'passport', 'driving_licence', 'education', 'employment', 'bank', 'certification', 'contract', 'custom') THEN
    RAISE EXCEPTION 'Unsupported document type %.', p_doc_type;
  END IF;

  SELECT id, name INTO v_prof FROM public.profiles WHERE id = p_user_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Employee profile not found in this organisation.'; END IF;

  v_idemp := p_user_id::text || ':' || p_doc_type || ':' || p_file_hash;
  SELECT id INTO v_existing FROM public.doc_intel_jobs WHERE organisation_id = v_org AND idempotency_key = v_idemp;
  IF v_existing IS NOT NULL THEN
    RETURN jsonb_build_object('job_id', v_existing, 'duplicate_skipped', TRUE, 'status', (SELECT status FROM public.doc_intel_jobs WHERE id = v_existing));
  END IF;

  SELECT count(*)::int INTO v_dup_count FROM public.doc_intel_jobs
  WHERE organisation_id = v_org AND file_hash = p_file_hash AND status <> 'rejected';

  INSERT INTO public.doc_intel_jobs (
    organisation_id, user_id, doc_type, source_module, source_record_id,
    file_name, mime_type, file_size_bytes, storage_path, file_hash, idempotency_key,
    status, page_count, extracted_text, issue_date, expiry_date, created_by
  ) VALUES (
    v_org, p_user_id, p_doc_type, p_source_module, p_source_record_id,
    p_file_name, lower(p_mime_type), p_file_size_bytes, p_storage_path, p_file_hash, v_idemp,
    'processing', GREATEST(1, COALESCE(p_page_count, 1)), NULLIF(v_text, ''), p_issue_date, p_expiry_date, auth.uid()
  ) RETURNING id INTO v_job_id;

  -- Deterministic pattern-based extraction over supplied text
  IF v_text <> '' THEN
    v_pan := (regexp_match(upper(v_text), '\m([A-Z]{5}[0-9]{4}[A-Z])\M'))[1];
    v_aadhaar := (regexp_match(v_text, '\m([2-9][0-9]{3}[\s-]?[0-9]{4}[\s-]?[0-9]{4})\M'))[1];
    v_passport := (regexp_match(upper(v_text), '\m([A-Z][0-9]{7})\M'))[1];
    v_ifsc := (regexp_match(upper(v_text), '\m([A-Z]{4}0[A-Z0-9]{6})\M'))[1];
    v_dl := (regexp_match(upper(v_text), '\m([A-Z]{2}[0-9]{2}[\s-]?[0-9]{4}[0-9]{7})\M'))[1];
    v_name_match := position(lower(split_part(v_prof.name, ' ', 1)) IN lower(v_text)) > 0;
  END IF;

  -- Insert detected fields with strict masking
  IF p_doc_type = 'pan' THEN
    INSERT INTO public.doc_intel_extracted_fields (organisation_id, job_id, field_key, field_label, raw_value, masked_value, confidence, is_sensitive)
    VALUES (v_org, v_job_id, 'pan_number', 'PAN Number', v_pan, public._mask_doc_value(v_pan, TRUE), CASE WHEN v_pan IS NOT NULL THEN 92 ELSE 15 END, TRUE);
    IF v_pan IS NOT NULL THEN
      v_conf := 90;
      INSERT INTO public.doc_intel_validations (organisation_id, job_id, check_key, status, message)
      VALUES (v_org, v_job_id, 'pan_format', 'pass', 'Matched standard 10-character PAN pattern (not government-verified).');
    ELSE
      v_conf := 25; v_has_fail := TRUE;
      INSERT INTO public.doc_intel_validations (organisation_id, job_id, check_key, status, message)
      VALUES (v_org, v_job_id, 'pan_format', 'fail', 'PAN number not detected in supplied text — manual review required.');
    END IF;
  ELSIF p_doc_type = 'aadhaar' THEN
    INSERT INTO public.doc_intel_extracted_fields (organisation_id, job_id, field_key, field_label, raw_value, masked_value, confidence, is_sensitive)
    VALUES (v_org, v_job_id, 'aadhaar_number', 'Aadhaar Number', v_aadhaar, public._mask_doc_value(v_aadhaar, TRUE), CASE WHEN v_aadhaar IS NOT NULL THEN 90 ELSE 15 END, TRUE);
    IF v_aadhaar IS NOT NULL THEN
      v_conf := 88;
      INSERT INTO public.doc_intel_validations (organisation_id, job_id, check_key, status, message)
      VALUES (v_org, v_job_id, 'aadhaar_format', 'pass', 'Matched 12-digit Aadhaar format (masked; not UIDAI-verified).');
    ELSE
      v_conf := 25; v_has_fail := TRUE;
      INSERT INTO public.doc_intel_validations (organisation_id, job_id, check_key, status, message)
      VALUES (v_org, v_job_id, 'aadhaar_format', 'fail', 'Aadhaar digits not detected — manual entry required.');
    END IF;
  ELSIF p_doc_type = 'passport' THEN
    INSERT INTO public.doc_intel_extracted_fields (organisation_id, job_id, field_key, field_label, raw_value, masked_value, confidence, is_sensitive)
    VALUES (v_org, v_job_id, 'passport_number', 'Passport Number', v_passport, public._mask_doc_value(v_passport, TRUE), CASE WHEN v_passport IS NOT NULL THEN 88 ELSE 15 END, TRUE);
    v_conf := CASE WHEN v_passport IS NOT NULL THEN 85 ELSE 30 END;
    IF v_passport IS NULL THEN v_has_fail := TRUE; END IF;
    INSERT INTO public.doc_intel_validations (organisation_id, job_id, check_key, status, message)
    VALUES (v_org, v_job_id, 'passport_format', CASE WHEN v_passport IS NOT NULL THEN 'pass' ELSE 'fail' END,
            CASE WHEN v_passport IS NOT NULL THEN 'Matched Indian passport pattern (not MEA-verified).' ELSE 'Passport number not detected.' END);
  ELSIF p_doc_type = 'driving_licence' THEN
    INSERT INTO public.doc_intel_extracted_fields (organisation_id, job_id, field_key, field_label, raw_value, masked_value, confidence, is_sensitive)
    VALUES (v_org, v_job_id, 'dl_number', 'Driving Licence', v_dl, public._mask_doc_value(v_dl, TRUE), CASE WHEN v_dl IS NOT NULL THEN 82 ELSE 20 END, TRUE);
    v_conf := CASE WHEN v_dl IS NOT NULL THEN 80 ELSE 30 END;
    IF v_dl IS NULL THEN v_has_warn := TRUE; END IF;
  ELSIF p_doc_type = 'bank' THEN
    INSERT INTO public.doc_intel_extracted_fields (organisation_id, job_id, field_key, field_label, raw_value, masked_value, confidence, is_sensitive)
    VALUES (v_org, v_job_id, 'ifsc_code', 'IFSC Code', v_ifsc, v_ifsc, CASE WHEN v_ifsc IS NOT NULL THEN 90 ELSE 20 END, FALSE);
    v_conf := CASE WHEN v_ifsc IS NOT NULL THEN 85 ELSE 35 END;
    IF v_ifsc IS NULL THEN v_has_warn := TRUE; END IF;
    INSERT INTO public.doc_intel_validations (organisation_id, job_id, check_key, status, message)
    VALUES (v_org, v_job_id, 'ifsc_format', CASE WHEN v_ifsc IS NOT NULL THEN 'pass' ELSE 'warn' END,
            CASE WHEN v_ifsc IS NOT NULL THEN 'IFSC code detected and formatted cleanly.' ELSE 'IFSC code not found in text.' END);
  ELSE
    v_conf := CASE WHEN length(v_text) > 20 THEN 75 ELSE 50 END;
  END IF;

  INSERT INTO public.doc_intel_extracted_fields (organisation_id, job_id, field_key, field_label, raw_value, masked_value, confidence, is_sensitive)
  VALUES (v_org, v_job_id, 'profile_name_check', 'Name Match Hint', CASE WHEN v_name_match THEN v_prof.name ELSE NULL END, CASE WHEN v_name_match THEN v_prof.name ELSE 'Not matched' END, CASE WHEN v_name_match THEN 88 ELSE 30 END, FALSE);

  IF v_text <> '' AND NOT v_name_match THEN
    v_has_warn := TRUE;
    INSERT INTO public.doc_intel_validations (organisation_id, job_id, check_key, status, message)
    VALUES (v_org, v_job_id, 'name_consistency', 'warn', 'Employee first name was not detected in extracted text — verify identity match.');
  END IF;

  IF v_dup_count > 0 THEN
    v_has_warn := TRUE;
    INSERT INTO public.doc_intel_validations (organisation_id, job_id, check_key, status, message)
    VALUES (v_org, v_job_id, 'duplicate_hash', 'warn', 'Identical file hash already exists in organisation (' || v_dup_count || ' prior record(s)).');
  END IF;

  IF p_issue_date IS NOT NULL AND p_expiry_date IS NOT NULL AND p_expiry_date < p_issue_date THEN
    v_has_fail := TRUE;
    INSERT INTO public.doc_intel_validations (organisation_id, job_id, check_key, status, message)
    VALUES (v_org, v_job_id, 'date_consistency', 'fail', 'Expiry date precedes issue date.');
  END IF;

  IF p_expiry_date IS NOT NULL AND p_expiry_date < CURRENT_DATE THEN
    v_status := 'expired';
    INSERT INTO public.doc_intel_validations (organisation_id, job_id, check_key, status, message)
    VALUES (v_org, v_job_id, 'expiry_check', 'fail', 'Document has already expired on ' || p_expiry_date || '.');
  ELSIF v_has_fail OR v_has_warn OR v_conf < 70 THEN
    v_status := 'requires_review';
  ELSE
    v_status := 'extracted';
  END IF;

  UPDATE public.doc_intel_jobs
  SET status = v_status, confidence_score = v_conf, updated_at = NOW()
  WHERE id = v_job_id;

  -- Log metadata only (NEVER raw identity numbers or document text!)
  PERFORM public._write_audit_log('DOC_INTEL_PROCESSED', 'doc_intel_job', v_job_id::TEXT, jsonb_build_object(
    'doc_type', p_doc_type, 'status', v_status, 'confidence', v_conf, 'source_module', p_source_module
  ));

  RETURN jsonb_build_object('job_id', v_job_id, 'duplicate_skipped', FALSE, 'status', v_status, 'confidence', v_conf);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 6. RPC: Human verification & correction (syncs status back to onboarding_documents if linked)
CREATE OR REPLACE FUNCTION public.review_doc_intel_job(
  p_job_id UUID,
  p_status TEXT,
  p_notes TEXT DEFAULT NULL,
  p_corrections JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_job RECORD;
  v_k TEXT;
  v_v TEXT;
BEGIN
  IF NOT public.is_addon_enabled('document_intelligence', v_org) THEN
    RAISE EXCEPTION 'Document Intelligence add-on is not enabled for this organisation.';
  END IF;
  IF NOT (public.is_hr() OR public.is_admin_or_super()) THEN
    RAISE EXCEPTION 'Only HR or administrators can verify documents.';
  END IF;
  IF p_status NOT IN ('verified', 'rejected', 'requires_review', 'expired') THEN
    RAISE EXCEPTION 'Invalid verification status.';
  END IF;

  SELECT * INTO v_job FROM public.doc_intel_jobs WHERE id = p_job_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Document processing job not found.'; END IF;

  FOR v_k, v_v IN SELECT key, value FROM jsonb_each_text(COALESCE(p_corrections, '{}'::jsonb)) LOOP
    UPDATE public.doc_intel_extracted_fields
    SET corrected_value = v_v,
        masked_value = public._mask_doc_value(v_v, is_sensitive),
        corrected_by = auth.uid(),
        corrected_at = NOW()
    WHERE job_id = p_job_id AND organisation_id = v_org AND field_key = v_k;
  END LOOP;

  UPDATE public.doc_intel_jobs SET
    status = p_status,
    reviewer_id = auth.uid(),
    reviewed_at = NOW(),
    review_notes = p_notes,
    updated_at = NOW()
  WHERE id = p_job_id;

  INSERT INTO public.doc_intel_reviews (organisation_id, job_id, reviewer_id, previous_status, new_status, notes, field_corrections)
  VALUES (v_org, p_job_id, auth.uid(), v_job.status, p_status, p_notes, jsonb_build_object('corrected_keys', (SELECT COALESCE(jsonb_agg(k), '[]'::jsonb) FROM jsonb_object_keys(COALESCE(p_corrections, '{}'::jsonb)) k)));

  -- Cross-add-on sync back to Employee Onboarding if linked
  IF v_job.source_module = 'onboarding' AND v_job.source_record_id IS NOT NULL AND public.is_addon_enabled('employee_onboarding', v_org) THEN
    UPDATE public.onboarding_documents
    SET status = CASE WHEN p_status = 'verified' THEN 'verified' WHEN p_status = 'rejected' THEN 'rejected' ELSE 'resubmission_requested' END,
        reviewer_id = auth.uid(),
        reviewed_at = NOW(),
        review_comment = p_notes,
        updated_at = NOW()
    WHERE id = v_job.source_record_id AND organisation_id = v_org;
  END IF;

  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
  VALUES (
    v_org, v_job.user_id,
    'Document ' || replace(p_status, '_', ' ') || ': ' || v_job.file_name,
    COALESCE(p_notes, 'Your uploaded document status has been updated by HR.'),
    '/doc-intel', 'doc_intel_review', FALSE
  );

  PERFORM public._write_audit_log('DOC_INTEL_' || upper(p_status), 'doc_intel_job', p_job_id::TEXT, jsonb_build_object('from', v_job.status, 'to', p_status));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 7. RPC: Dashboard & Expiry Tracker (role-scoped — employees see ONLY their own!)
CREATE OR REPLACE FUNCTION public.get_doc_intel_dashboard(
  p_doc_type TEXT DEFAULT NULL,
  p_status TEXT DEFAULT NULL,
  p_search TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_is_hr BOOLEAN := (public.is_hr() OR public.is_admin_or_super());
  v_kpis JSONB;
  v_jobs JSONB;
  v_expiring JSONB;
BEGIN
  IF NOT public.is_addon_enabled('document_intelligence', v_org) THEN
    RAISE EXCEPTION 'Document Intelligence add-on is not enabled for this organisation.';
  END IF;

  SELECT jsonb_build_object(
    'total', count(*),
    'requires_review', count(*) FILTER (WHERE status = 'requires_review'),
    'extracted', count(*) FILTER (WHERE status = 'extracted'),
    'verified', count(*) FILTER (WHERE status = 'verified'),
    'rejected', count(*) FILTER (WHERE status = 'rejected'),
    'expired', count(*) FILTER (WHERE status = 'expired' OR (expiry_date IS NOT NULL AND expiry_date < CURRENT_DATE)),
    'expiring_soon', count(*) FILTER (WHERE expiry_date IS NOT NULL AND expiry_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 30),
    'failed', count(*) FILTER (WHERE status = 'failed')
  ) INTO v_kpis
  FROM public.doc_intel_jobs
  WHERE organisation_id = v_org AND (v_is_hr OR user_id = auth.uid());

  SELECT COALESCE(jsonb_agg(row_to_json(x) ORDER BY x.created_at DESC), '[]'::jsonb) INTO v_jobs
  FROM (
    SELECT j.id, j.user_id, p.name AS employee_name, j.doc_type, j.source_module,
           j.file_name, j.mime_type, j.file_size_bytes, j.page_count, j.status,
           j.confidence_score, j.ocr_engine, j.issue_date, j.expiry_date, j.retry_count,
           j.error_message, j.review_notes, j.created_at,
           (SELECT COALESCE(jsonb_agg(jsonb_build_object(
              'field_key', f.field_key, 'field_label', f.field_label,
              'value', f.masked_value, 'corrected', f.corrected_value IS NOT NULL,
              'confidence', f.confidence, 'is_sensitive', f.is_sensitive
            ) ORDER BY f.field_key), '[]'::jsonb)
            FROM public.doc_intel_extracted_fields f WHERE f.job_id = j.id) AS fields,
           (SELECT COALESCE(jsonb_agg(jsonb_build_object('check_key', v.check_key, 'status', v.status, 'message', v.message)), '[]'::jsonb)
            FROM public.doc_intel_validations v WHERE v.job_id = j.id) AS validations
    FROM public.doc_intel_jobs j
    JOIN public.profiles p ON p.id = j.user_id
    WHERE j.organisation_id = v_org
      AND (v_is_hr OR j.user_id = auth.uid())
      AND (p_doc_type IS NULL OR p_doc_type = '' OR j.doc_type = p_doc_type)
      AND (p_status IS NULL OR p_status = '' OR j.status = p_status)
      AND (p_search IS NULL OR p_search = '' OR j.file_name ILIKE '%' || p_search || '%' OR p.name ILIKE '%' || p_search || '%')
    LIMIT 100
  ) x;

  SELECT COALESCE(jsonb_agg(row_to_json(e) ORDER BY e.expiry_date ASC), '[]'::jsonb) INTO v_expiring
  FROM (
    SELECT j.id, p.name AS employee_name, j.doc_type, j.file_name, j.expiry_date, j.status
    FROM public.doc_intel_jobs j JOIN public.profiles p ON p.id = j.user_id
    WHERE j.organisation_id = v_org AND (v_is_hr OR j.user_id = auth.uid())
      AND j.expiry_date IS NOT NULL AND j.expiry_date <= CURRENT_DATE + 60
    LIMIT 30
  ) e;

  RETURN jsonb_build_object('kpis', v_kpis, 'jobs', v_jobs, 'expiring', v_expiring);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- 8. RLS & AS RESTRICTIVE tenant isolation
DO $$
DECLARE v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['doc_intel_jobs', 'doc_intel_extracted_fields', 'doc_intel_validations', 'doc_intel_reviews'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON public.%I', v_t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (organisation_id = public.current_org_id()) WITH CHECK (organisation_id = public.current_org_id())',
      v_t
    );
  END LOOP;
END $$;

CREATE POLICY doc_intel_jobs_select ON public.doc_intel_jobs FOR SELECT TO authenticated
  USING (public.is_addon_enabled('document_intelligence') AND (user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super()));
CREATE POLICY doc_intel_fields_select ON public.doc_intel_extracted_fields FOR SELECT TO authenticated
  USING (public.is_addon_enabled('document_intelligence') AND EXISTS (
    SELECT 1 FROM public.doc_intel_jobs j WHERE j.id = job_id AND (j.user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super())
  ));
CREATE POLICY doc_intel_val_select ON public.doc_intel_validations FOR SELECT TO authenticated
  USING (public.is_addon_enabled('document_intelligence') AND EXISTS (
    SELECT 1 FROM public.doc_intel_jobs j WHERE j.id = job_id AND (j.user_id = auth.uid() OR public.is_hr() OR public.is_admin_or_super())
  ));
CREATE POLICY doc_intel_rev_select ON public.doc_intel_reviews FOR SELECT TO authenticated
  USING (public.is_addon_enabled('document_intelligence') AND (public.is_hr() OR public.is_admin_or_super()));

-- Mutations strictly through validated SECURITY DEFINER RPCs
REVOKE INSERT, UPDATE, DELETE ON public.doc_intel_jobs FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.doc_intel_extracted_fields FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.doc_intel_validations FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.doc_intel_reviews FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
