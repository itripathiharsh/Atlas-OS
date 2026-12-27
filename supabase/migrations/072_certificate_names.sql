-- ==============================================================================
-- 072: A certificate carries the names that were true on the day it was given:
--      who earned it and which company gave it. Later renames do not rewrite it.
--      The date is the company's own date: the database clock runs on UTC, so a
--      course finished in India before 5:30 am was dated the day before.
-- ==============================================================================
BEGIN;

ALTER TABLE public.lms_certificates
  ADD COLUMN IF NOT EXISTS recipient_name TEXT,
  ADD COLUMN IF NOT EXISTS company_name TEXT;

CREATE OR REPLACE FUNCTION public._stamp_lms_certificate()
RETURNS TRIGGER AS $$
BEGIN
  SELECT name INTO NEW.recipient_name FROM public.profiles WHERE id = NEW.user_id;
  SELECT name, (NOW() AT TIME ZONE timezone)::date INTO NEW.company_name, NEW.issued_at FROM public.organisations WHERE id = NEW.organisation_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public._stamp_lms_certificate() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_stamp_lms_certificate ON public.lms_certificates;
CREATE TRIGGER trg_stamp_lms_certificate BEFORE INSERT ON public.lms_certificates
  FOR EACH ROW EXECUTE FUNCTION public._stamp_lms_certificate();

UPDATE public.lms_certificates c SET recipient_name = p.name, company_name = o.name
FROM public.profiles p, public.organisations o
WHERE p.id = c.user_id AND o.id = c.organisation_id AND c.recipient_name IS NULL;

NOTIFY pgrst, 'reload schema';
COMMIT;
