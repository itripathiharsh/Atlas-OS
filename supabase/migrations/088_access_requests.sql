-- 088: The public contact page. Anyone can ask for access to Atlas; only the owner of the product reads it.
--      The owner is not a role: the admins of a customer's company must never see who else is asking.

BEGIN;

CREATE TABLE IF NOT EXISTS public.product_owners (
  user_id  UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.product_owners ENABLE ROW LEVEL SECURITY;
-- Filled in from the SQL editor only (see the deployment guide). No policy, so nobody reads or writes it from the app.
REVOKE ALL ON public.product_owners FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_product_owner()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.product_owners o JOIN public.profiles p ON p.id = o.user_id
    WHERE o.user_id = auth.uid() AND p.account_status = 'active');
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.is_product_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_product_owner() TO authenticated;

CREATE TABLE IF NOT EXISTS public.access_requests (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  email      TEXT NOT NULL CHECK (char_length(email) <= 200 AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  company    TEXT NOT NULL CHECK (char_length(company) BETWEEN 1 AND 160),
  country    TEXT CHECK (char_length(country) <= 80),
  team_size  TEXT CHECK (team_size IN ('1-10', '11-50', '51-200', '201-1000', '1000+')),
  product    TEXT NOT NULL CHECK (product IN ('Atlas', 'Deskly', 'Duedate', 'Hirewise', 'Pulse', 'Standup', 'More than one')),
  message    TEXT NOT NULL CHECK (char_length(message) BETWEEN 10 AND 3000),
  status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'talking', 'signed', 'declined')),
  -- They ticked that nothing may be used or shared before an agreement is signed.
  understood_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS access_requests_created_idx ON public.access_requests (created_at DESC);
ALTER TABLE public.access_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.access_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.access_requests TO authenticated;
DROP POLICY IF EXISTS access_requests_read ON public.access_requests;
CREATE POLICY access_requests_read ON public.access_requests FOR SELECT TO authenticated USING (public.is_product_owner());
DROP POLICY IF EXISTS access_requests_delete ON public.access_requests;
CREATE POLICY access_requests_delete ON public.access_requests FOR DELETE TO authenticated USING (public.is_product_owner());

-- What someone wrote stays as they wrote it. Only where the talk stands can change.
CREATE OR REPLACE FUNCTION public.set_access_request_status(p_id UUID, p_status TEXT)
RETURNS VOID AS $$
BEGIN
  IF NOT public.is_product_owner() THEN RAISE EXCEPTION 'Only the owner of Atlas can do this.'; END IF;
  UPDATE public.access_requests SET status = p_status WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'This request is no longer here.'; END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.set_access_request_status(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_access_request_status(UUID, TEXT) TO authenticated;

-- The only way in from outside. It returns nothing, so it tells nobody what is already there.
CREATE OR REPLACE FUNCTION public.request_access(
  p_name TEXT, p_email TEXT, p_company TEXT, p_country TEXT, p_team_size TEXT, p_product TEXT, p_message TEXT, p_understood BOOLEAN)
RETURNS VOID AS $$
DECLARE
  v_name TEXT := trim(COALESCE(p_name, '')); v_email TEXT := lower(trim(COALESCE(p_email, '')));
  v_company TEXT := trim(COALESCE(p_company, '')); v_message TEXT := trim(COALESCE(p_message, ''));
BEGIN
  IF p_understood IS NOT TRUE THEN RAISE EXCEPTION 'Please confirm that you understand an agreement comes first.'; END IF;
  IF char_length(v_name) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Please write your name.'; END IF;
  IF char_length(v_email) > 200 OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'That email address does not look right.'; END IF;
  IF char_length(v_company) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION 'Please write your company or organisation.'; END IF;
  IF char_length(v_message) NOT BETWEEN 10 AND 3000 THEN RAISE EXCEPTION 'Please write a little about what you need, up to 3,000 characters.'; END IF;

  -- One at a time, so a burst cannot slip past the limits.
  PERFORM pg_advisory_xact_lock(hashtext('request_access'));
  IF (SELECT count(*) FROM public.access_requests WHERE email = v_email AND created_at > NOW() - INTERVAL '1 day') >= 3 THEN
    RAISE EXCEPTION 'You have already written three times today. Your messages have arrived.';
  END IF;
  IF (SELECT count(*) FROM public.access_requests WHERE created_at > NOW() - INTERVAL '1 hour') >= 60 THEN
    RAISE EXCEPTION 'Too many messages are coming in right now. Please try again in an hour.';
  END IF;

  INSERT INTO public.access_requests (name, email, company, country, team_size, product, message)
  VALUES (v_name, v_email, v_company, left(NULLIF(trim(p_country), ''), 80), NULLIF(p_team_size, ''), p_product, v_message);

  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read)
  SELECT p.organisation_id, p.id, left(v_company || ' is asking for access', 200), left(v_name || ' · ' || p_product, 160), '/admin/access-requests', 'access_request', FALSE
  FROM public.product_owners o JOIN public.profiles p ON p.id = o.user_id WHERE p.account_status = 'active';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.request_access(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_access(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
