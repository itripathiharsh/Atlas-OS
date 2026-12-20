-- ==============================================================================
-- 056_hr_announcements_rls.sql
-- Grants HR users (`public.is_hr()`) permission to create, update, and manage
-- company announcements alongside team leads, managers, CEO, and admins.
-- Explicit WITH CHECK enforces the same organisation-scoped rule on writes.
-- ==============================================================================

BEGIN;

DROP POLICY IF EXISTS "Leads and admins can create announcements" ON public.announcements;

CREATE POLICY "Leads, HR and admins can create announcements"
  ON public.announcements
  FOR ALL
  TO authenticated
  USING (public.is_team_lead_or_above() OR public.is_hr() OR public.is_admin_or_super())
  WITH CHECK (public.is_team_lead_or_above() OR public.is_hr() OR public.is_admin_or_super());

NOTIFY pgrst, 'reload schema';

COMMIT;
