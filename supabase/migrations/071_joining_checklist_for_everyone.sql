-- ==============================================================================
-- 071: The joining checklist works for the person who is joining, not only for HR.
--   1. The new joiner can confirm they read the handbook (only they can).
--   2. People can tick the checklist items that are theirs.
--   3. HR can ask for documents on a journey that was started without any.
--   4. Joining proofs open for their owner and HR. Storage only knew about the files
--      table, so HR could not open a proof they were asked to check.
--   5. A person's own manager reviews their probation (a team lead could not, any other manager could).
--   6. A probation recommendation stays with managers and HR until HR applies it.
-- ==============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public.acknowledge_onboarding_handbook(p_onboarding_id UUID)
RETURNS TIMESTAMPTZ AS $$
DECLARE v_at TIMESTAMPTZ;
BEGIN
  UPDATE public.hr_onboarding SET policy_acknowledged_at = COALESCE(policy_acknowledged_at, NOW()), updated_at = NOW()
  WHERE id = p_onboarding_id AND organisation_id = public.current_org_id() AND user_id = auth.uid() AND public.is_active_user()
  RETURNING policy_acknowledged_at INTO v_at;
  IF v_at IS NULL THEN RAISE EXCEPTION 'Only the person who is joining can confirm this.'; END IF;
  PERFORM public._write_audit_log('ONBOARDING_HANDBOOK_ACKNOWLEDGED', 'hr_onboarding', p_onboarding_id::TEXT, '{}'::jsonb);
  RETURN v_at;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.set_onboarding_item_done(p_item_id UUID, p_done BOOLEAN)
RETURNS VOID AS $$
DECLARE v_item RECORD;
BEGIN
  SELECT i.id, i.owner_role, i.assignee_id, o.user_id INTO v_item
  FROM public.hr_onboarding_items i JOIN public.hr_onboarding o ON o.id = i.onboarding_id
  WHERE i.id = p_item_id AND o.organisation_id = public.current_org_id();
  IF NOT FOUND OR NOT public.is_active_user() THEN RAISE EXCEPTION 'Checklist item not found.'; END IF;
  IF NOT (
    public.is_hr()
    OR v_item.assignee_id IS NOT DISTINCT FROM auth.uid()
    OR (v_item.owner_role = 'employee' AND v_item.user_id = auth.uid())
    OR (v_item.owner_role = 'manager' AND v_item.user_id <> auth.uid() AND v_item.user_id IN (SELECT public.my_people()))
  ) THEN
    RAISE EXCEPTION 'This item is for someone else to tick.';
  END IF;
  UPDATE public.hr_onboarding_items
  SET completed = p_done, completed_at = CASE WHEN p_done THEN NOW() END, completed_by = CASE WHEN p_done THEN auth.uid() END
  WHERE id = p_item_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- With a title: ask for that one document. Without: ask for the usual ones that are not there yet.
CREATE OR REPLACE FUNCTION public.request_onboarding_documents(p_onboarding_id UUID, p_title TEXT DEFAULT NULL)
RETURNS INT AS $$
DECLARE
  v_org UUID := public.current_org_id();
  v_onb RECORD;
  v_title TEXT := NULLIF(trim(p_title), '');
  v_count INT;
BEGIN
  IF NOT public.is_addon_enabled('employee_onboarding', v_org) THEN RAISE EXCEPTION 'Employee Onboarding add-on is not enabled for this organisation.'; END IF;
  IF NOT public.is_hr() THEN RAISE EXCEPTION 'Only HR or administrators can ask for documents.'; END IF;
  SELECT * INTO v_onb FROM public.hr_onboarding WHERE id = p_onboarding_id AND organisation_id = v_org;
  IF NOT FOUND THEN RAISE EXCEPTION 'Onboarding journey not found.'; END IF;

  INSERT INTO public.onboarding_documents (organisation_id, onboarding_id, user_id, doc_type, title, is_mandatory)
  SELECT v_org, p_onboarding_id, v_onb.user_id, d.doc_type, d.title, d.must
  FROM (
    SELECT 'custom' AS doc_type, left(v_title, 120) AS title, TRUE AS must WHERE v_title IS NOT NULL
    UNION ALL
    SELECT u.* FROM (VALUES
      ('pan', 'PAN card', TRUE),
      ('aadhaar', 'Aadhaar or address proof', TRUE),
      ('bank_details', 'Cancelled cheque or bank proof', TRUE),
      ('education', 'Degree or latest marksheet', TRUE),
      ('previous_employment', 'Relieving letter (if you worked before)', FALSE),
      ('signed_company_doc', 'Signed offer letter', TRUE)
    ) AS u(doc_type, title, must) WHERE v_title IS NULL
  ) d
  WHERE NOT EXISTS (
    SELECT 1 FROM public.onboarding_documents x
    WHERE x.onboarding_id = p_onboarding_id AND (lower(x.title) = lower(d.title) OR (d.doc_type <> 'custom' AND x.doc_type = d.doc_type))
  );
  GET DIAGNOSTICS v_count = ROW_COUNT;

  IF v_count > 0 THEN
    INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
    VALUES (v_org, v_onb.user_id, 'HR needs a document from you',
      CASE WHEN v_title IS NOT NULL THEN left(v_title, 120) ELSE 'Upload your joining documents on the Onboarding page.' END, '/onboarding', 'onboarding_doc', FALSE);
    PERFORM public._write_audit_log('ONBOARDING_DOCS_REQUESTED', 'hr_onboarding', p_onboarding_id::TEXT, jsonb_build_object('count', v_count));
  END IF;
  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ID and bank proofs: the person themself and HR, nobody else.
CREATE OR REPLACE FUNCTION public.can_open_joining_proof(p_name TEXT)
RETURNS BOOLEAN AS $$
  SELECT public.is_active_user() AND (
    EXISTS (SELECT 1 FROM public.onboarding_documents d
            WHERE d.storage_path = p_name AND d.organisation_id = public.current_org_id() AND (d.user_id = auth.uid() OR public.is_hr()))
    OR (public.is_hr() AND EXISTS (SELECT 1 FROM public.onboarding_candidate_proofs c
            WHERE c.storage_path = p_name AND c.organisation_id = public.current_org_id()))
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

DROP POLICY IF EXISTS "Joining proofs open for their owner and HR" ON storage.objects;
CREATE POLICY "Joining proofs open for their owner and HR"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'atlas-files' AND public.can_open_joining_proof(name));

DROP POLICY IF EXISTS onb_prob_select ON public.onboarding_probation_reviews;
CREATE POLICY onb_prob_select ON public.onboarding_probation_reviews FOR SELECT TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND (
    (user_id = auth.uid() AND applied_to_core)
    OR (SELECT public.sees_everyone())
    OR (user_id <> auth.uid() AND user_id IN (SELECT public.my_people()))
  ));
-- Managers add reviews through submit_probation_review(). The old write policy also let any manager read them all.
DROP POLICY IF EXISTS onb_prob_write ON public.onboarding_probation_reviews;
CREATE POLICY onb_prob_write ON public.onboarding_probation_reviews FOR ALL TO authenticated
  USING (public.is_addon_enabled('employee_onboarding') AND public.is_hr())
  WITH CHECK (public.is_addon_enabled('employee_onboarding') AND public.is_hr());

DO $do$
DECLARE
  v_def TEXT := pg_get_functiondef('public.submit_probation_review(uuid, text, text, integer, boolean)'::regprocedure);
  v_old TEXT := 'IF NOT (public.is_hr() OR public.is_admin_or_super() OR public.is_manager_or_above()) THEN';
BEGIN
  IF position('public.my_people()' IN v_def) = 0 THEN
    IF position(v_old IN v_def) = 0 THEN RAISE EXCEPTION 'submit_probation_review is not the version this migration expects.'; END IF;
    EXECUTE replace(v_def, v_old, 'IF v_onb.user_id = auth.uid() OR NOT (public.sees_everyone() OR v_onb.user_id IN (SELECT public.my_people())) THEN');
  END IF;
END $do$;

REVOKE ALL ON FUNCTION public.acknowledge_onboarding_handbook(UUID), public.set_onboarding_item_done(UUID, BOOLEAN), public.request_onboarding_documents(UUID, TEXT), public.can_open_joining_proof(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_onboarding_handbook(UUID), public.set_onboarding_item_done(UUID, BOOLEAN), public.request_onboarding_documents(UUID, TEXT), public.can_open_joining_proof(TEXT) TO authenticated;

COMMIT;
