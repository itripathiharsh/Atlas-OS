-- 075: Documents people can really read before they confirm them.
--
--  1. A policy, and a paper for one person, can hold its full text. A PDF or picture still goes in file_id.
--  2. Confirming always counts for the version on screen, with the server's own time. The last one ticks the joining checklist.
--  3. A paper sent to one person opens for that person and HR, nobody else. They can confirm it, not change it.
--  4. Everyone who has to read something is told, once for each version.
--  5. Atlas Echo answers from the full text, not only the summary.

BEGIN;

ALTER TABLE public.company_documents ADD COLUMN IF NOT EXISTS body TEXT;
ALTER TABLE public.hr_documents ADD COLUMN IF NOT EXISTS body TEXT;

-- --------------------------------------------------------------------------
-- 1. Confirming a policy
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_document_acknowledgement()
RETURNS TRIGGER AS $$
DECLARE v_doc RECORD;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  SELECT version, active INTO v_doc FROM public.company_documents WHERE id = NEW.company_doc_id AND organisation_id = public.current_org_id();
  IF NOT FOUND OR NOT v_doc.active THEN RAISE EXCEPTION 'This document is no longer there.'; END IF;
  IF NEW.version IS DISTINCT FROM v_doc.version THEN RAISE EXCEPTION 'This document has changed. Open it again to read the new version.'; END IF;
  NEW.acknowledged_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.check_document_acknowledgement() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_check_document_acknowledgement ON public.document_acknowledgements;
CREATE TRIGGER trg_check_document_acknowledgement BEFORE INSERT ON public.document_acknowledgements
  FOR EACH ROW EXECUTE FUNCTION public.check_document_acknowledgement();

-- Someone joining has a "company handbook" step. It ticks itself when the last policy is read.
CREATE OR REPLACE FUNCTION public.handbook_read_when_all_read()
RETURNS TRIGGER AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.company_documents d
    WHERE d.organisation_id = NEW.organisation_id AND d.active AND d.requires_ack AND (COALESCE(trim(d.body), '') <> '' OR d.file_id IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM public.document_acknowledgements a WHERE a.company_doc_id = d.id AND a.user_id = NEW.user_id AND a.version = d.version)
  ) THEN
    UPDATE public.hr_onboarding SET policy_acknowledged_at = NOW(), updated_at = NOW()
    WHERE user_id = NEW.user_id AND organisation_id = NEW.organisation_id AND policy_acknowledged_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.handbook_read_when_all_read() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_handbook_read_when_all_read ON public.document_acknowledgements;
CREATE TRIGGER trg_handbook_read_when_all_read AFTER INSERT ON public.document_acknowledgements
  FOR EACH ROW EXECUTE FUNCTION public.handbook_read_when_all_read();

-- --------------------------------------------------------------------------
-- 2. Confirming a paper of your own
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_hr_document_rules()
RETURNS TRIGGER AS $$
DECLARE
  acting_uid UUID := auth.uid();
BEGIN
  IF acting_uid IS NULL THEN RETURN NEW; END IF;
  -- The first confirmation is the one that counts. The time is ours, not the browser's.
  NEW.acknowledged_at := CASE
    WHEN OLD.status = 'acknowledged' AND NEW.status = 'acknowledged' THEN OLD.acknowledged_at
    WHEN NEW.status = 'acknowledged' THEN NOW()
  END;
  IF public.is_hr() THEN RETURN NEW; END IF;
  IF OLD.user_id <> acting_uid THEN
    RAISE EXCEPTION 'Not authorized to update this HR document.';
  END IF;
  -- Everything except the confirmation has to stay exactly as HR sent it, including columns added later.
  IF (to_jsonb(NEW) - 'status' - 'acknowledged_at') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'acknowledged_at') THEN
    RAISE EXCEPTION 'Employees may only acknowledge their own HR documents.';
  END IF;
  IF NEW.status <> 'acknowledged' THEN
    RAISE EXCEPTION 'Invalid HR document status change.';
  END IF;
  IF OLD.status <> 'acknowledged' THEN
    PERFORM public._write_audit_log('HR_DOCUMENT_ACKNOWLEDGED', 'hr_document', OLD.id::text, jsonb_build_object('title', OLD.title));
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- --------------------------------------------------------------------------
-- 3. The file of a paper sent to one person
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_paper_for_me(p_file UUID)
RETURNS BOOLEAN AS $$
  SELECT public.is_active_user() AND EXISTS (
    SELECT 1 FROM public.hr_documents d
    WHERE d.file_id = p_file AND d.organisation_id = public.current_org_id() AND (d.user_id = auth.uid() OR public.is_hr())
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.is_paper_for_me(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_paper_for_me(UUID) TO authenticated;

DROP POLICY IF EXISTS "Papers open for the person they are for" ON public.files;
CREATE POLICY "Papers open for the person they are for" ON public.files FOR SELECT TO authenticated
  USING (public.is_paper_for_me(id));
DROP POLICY IF EXISTS "Papers open for the person they are for" ON storage.objects;
CREATE POLICY "Papers open for the person they are for" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'atlas-files' AND EXISTS (SELECT 1 FROM public.files f WHERE f.storage_path = storage.objects.name AND public.is_paper_for_me(f.id)));

-- --------------------------------------------------------------------------
-- 4. Telling people there is something to read
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tell_everyone_to_read()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT NEW.active OR NOT NEW.requires_ack OR (COALESCE(trim(NEW.body), '') = '' AND NEW.file_id IS NULL) THEN RETURN NEW; END IF;
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
  SELECT NEW.organisation_id, p.id, 'Please read: ' || left(NEW.title, 140), CASE WHEN NEW.version > 1 THEN 'It has changed. Read it and confirm it again.' ELSE 'Open it, read to the end and tick the box.' END,
    '/documents', 'document_to_read', FALSE, 'document_to_read:' || NEW.id || ':' || NEW.version
  FROM public.profiles p
  WHERE p.organisation_id = NEW.organisation_id AND p.account_status = 'active' AND p.role <> 'guest' AND p.id <> auth.uid()
    AND NOT EXISTS (SELECT 1 FROM public.document_acknowledgements a WHERE a.company_doc_id = NEW.id AND a.user_id = p.id AND a.version = NEW.version)
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.tell_everyone_to_read() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tell_everyone_to_read ON public.company_documents;
CREATE TRIGGER trg_tell_everyone_to_read AFTER INSERT OR UPDATE ON public.company_documents
  FOR EACH ROW EXECUTE FUNCTION public.tell_everyone_to_read();

CREATE OR REPLACE FUNCTION public.tell_person_about_paper()
RETURNS TRIGGER AS $$
BEGIN
  IF auth.uid() IS NULL OR NEW.user_id = auth.uid() OR NEW.status <> 'pending_signature' OR (COALESCE(trim(NEW.body), '') = '' AND NEW.file_id IS NULL) THEN RETURN NEW; END IF;
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
  VALUES (NEW.organisation_id, NEW.user_id, 'HR sent you a document: ' || left(NEW.title, 140), CASE WHEN NEW.mandatory THEN 'Open it, read to the end and tick the box.' ELSE 'It is on your Documents page.' END, '/documents', 'document_to_read', FALSE, 'paper_to_read:' || NEW.id)
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.tell_person_about_paper() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tell_person_about_paper ON public.hr_documents;
CREATE TRIGGER trg_tell_person_about_paper AFTER INSERT ON public.hr_documents
  FOR EACH ROW EXECUTE FUNCTION public.tell_person_about_paper();

-- --------------------------------------------------------------------------
-- 5. Atlas Echo reads the full text
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rebuild_echo_chunks_for_company_doc(p_doc_id UUID)
RETURNS VOID AS $$
DECLARE
  v_doc RECORD;
  v_part TEXT;
  v_idx INT := 0;
BEGIN
  SELECT id, organisation_id, title, summary, body, version INTO v_doc FROM public.company_documents WHERE id = p_doc_id;
  IF NOT FOUND THEN RETURN; END IF;

  DELETE FROM public.echo_document_chunks WHERE source_kind = 'company_document' AND source_id = p_doc_id;

  FOR v_part IN
    SELECT trim(seg) FROM regexp_split_to_table(COALESCE(v_doc.summary, ''), E'\\n{2,}|(?<=\\.)\\s+(?=[A-Z])') AS seg WHERE length(trim(seg)) > 0
    UNION ALL
    SELECT trim(regexp_replace(seg, '^[#>*-]+\s*', '')) FROM regexp_split_to_table(COALESCE(v_doc.body, ''), E'\\n+') AS seg WHERE length(trim(seg)) > 0
  LOOP
    INSERT INTO public.echo_document_chunks (
      organisation_id, source_kind, source_id, doc_title, doc_version, section_label, chunk_index, content, updated_at
    ) VALUES (
      v_doc.organisation_id, 'company_document', v_doc.id, v_doc.title, 'v' || COALESCE(v_doc.version::TEXT, '1'),
      'Company Policy', v_idx, left(v_part, 900), NOW()
    );
    v_idx := v_idx + 1;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_company_docs_echo_chunks ON public.company_documents;
CREATE TRIGGER trg_company_docs_echo_chunks
  AFTER INSERT OR UPDATE OF title, summary, body, version OR DELETE ON public.company_documents
  FOR EACH ROW EXECUTE FUNCTION public.trg_echo_chunk_company_doc();

COMMIT;
