-- ==============================================================================
-- ATLAS AUTHENTICATION HARDENING: 006_auth_hardening.sql
-- ==============================================================================
-- Closes the server-side half of the P0-1 authentication findings.
--
-- Without this migration the frontend fixes are cosmetic: the anon key is
-- public, so anyone can call PostgREST directly. Before this migration the
-- "Users can update own basic profile" policy allowed
--     UPDATE profiles SET role = 'super_admin' WHERE id = auth.uid()
-- which is exactly the ISS-004 escalation, executed one layer below the UI.
--
-- What this migration establishes:
--   1. profiles.role / account_status are immutable to their owner. Only an
--      active admin/super_admin may change them (self-promotion blocked).
--   2. New profile rows are always created as employee/pending regardless of
--      what the client sends on INSERT.
--   3. The handle_new_user() trigger is actually attached to auth.users (it
--      was defined in 004 but never wired up), so profile provisioning and
--      initial role assignment happen server-side at signup.
--   4. Role/status changes are audit-logged with the acting user.
-- ==============================================================================

-- ------------------------------------------------------------------------
-- 1. Guard trigger: nobody may change their own role or account_status
-- ------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_profile_privilege_rules()
RETURNS TRIGGER AS $$
DECLARE
  acting_uid   UUID := auth.uid();
  is_privileged BOOLEAN;
BEGIN
  -- Server-side / service-role contexts (no JWT) bypass: migrations, triggers,
  -- edge functions with the service key. Those are already trusted.
  IF acting_uid IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = acting_uid
      AND role IN ('admin', 'super_admin')
      AND account_status = 'active'
  ) INTO is_privileged;

  IF TG_OP = 'INSERT' THEN
    -- Self-provisioning always lands on the lowest privilege tier. An admin
    -- assigns the real role afterwards through the admin console.
    IF NOT is_privileged THEN
      NEW.role := 'employee';
      NEW.account_status := 'pending';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE ------------------------------------------------------------------
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Profile id is immutable.';
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.account_status IS DISTINCT FROM OLD.account_status THEN

    IF NOT is_privileged THEN
      RAISE EXCEPTION
        'Insufficient privileges: role and account_status may only be changed by an administrator.';
    END IF;

    -- Even an admin may not promote or reinstate themselves.
    IF acting_uid = OLD.id THEN
      RAISE EXCEPTION
        'Administrators cannot change their own role or account status.';
    END IF;

    -- Only a super_admin may mint another super_admin.
    IF NEW.role = 'super_admin' AND NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = acting_uid AND role = 'super_admin' AND account_status = 'active'
    ) THEN
      RAISE EXCEPTION 'Only a super administrator can grant the super_admin role.';
    END IF;

    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, details)
    VALUES (
      acting_uid,
      'PROFILE_PRIVILEGE_CHANGED',
      'profile',
      OLD.id::text,
      jsonb_build_object(
        'from_role', OLD.role, 'to_role', NEW.role,
        'from_status', OLD.account_status, 'to_status', NEW.account_status
      )
    );
  END IF;

  -- Email is owned by auth.users; keep the mirror column in sync only there.
  IF NEW.email IS DISTINCT FROM OLD.email AND NOT is_privileged THEN
    NEW.email := OLD.email;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS enforce_profile_privilege_rules_ins ON public.profiles;
CREATE TRIGGER enforce_profile_privilege_rules_ins
  BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_privilege_rules();

DROP TRIGGER IF EXISTS enforce_profile_privilege_rules_upd ON public.profiles;
CREATE TRIGGER enforce_profile_privilege_rules_upd
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_privilege_rules();

-- ------------------------------------------------------------------------
-- 2. Tighten the profile policies themselves
-- ------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can update own basic profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert self profile" ON public.profiles;

-- A user may only insert a row keyed to their own authenticated id. The
-- BEFORE INSERT trigger forces role/status to employee/pending.
CREATE POLICY "Users can insert self profile"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

-- A user may update their own row; the BEFORE UPDATE trigger rejects any
-- attempt to touch role / account_status / id.
CREATE POLICY "Users can update own basic profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id OR public.is_admin_or_super())
  WITH CHECK (auth.uid() = id OR public.is_admin_or_super());

-- ------------------------------------------------------------------------
-- 3. Attach handle_new_user() to auth.users (defined in 004, never wired up)
-- ------------------------------------------------------------------------
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ------------------------------------------------------------------------
-- 4. Audit log integrity — an actor may only write log lines as themselves
-- ------------------------------------------------------------------------
DROP POLICY IF EXISTS "Any authenticated user/system can insert audit log" ON public.audit_logs;
CREATE POLICY "Authenticated users can append audit logs as themselves"
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (actor_id IS NULL OR actor_id = auth.uid());
