-- ==============================================================================
-- 070: Who sees a calendar event.
--   personal  -> only the person who added it (not even an admin)
--   company   -> all staff; only HR, admins and the CEO can add one
--   deadline  -> the people on its project; with no project it is an HR and finance date
-- Until now every active user could read every event, personal ones included.
-- ==============================================================================
BEGIN;

-- HR, admins, the CEO, and anyone given the right to run payroll (finance).
CREATE OR REPLACE FUNCTION public.sees_hr_finance_dates()
RETURNS BOOLEAN AS $$
  SELECT public.is_active_user() AND (public.sees_everyone() OR public.has_permission('payroll.process'));
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.can_publish_event(p_type public.calendar_event_type, p_project UUID)
RETURNS BOOLEAN AS $$
  SELECT CASE p_type::text
    WHEN 'personal' THEN TRUE
    WHEN 'company' THEN public.sees_everyone()
    WHEN 'deadline' THEN
      CASE WHEN p_project IS NULL THEN public.sees_hr_finance_dates()
           ELSE public.is_project_member(p_project) OR public.is_project_owner(p_project) OR public.is_ceo_or_admin() END
    ELSE FALSE
  END;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

REVOKE ALL ON FUNCTION public.sees_hr_finance_dates() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_publish_event(public.calendar_event_type, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sees_hr_finance_dates() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_publish_event(public.calendar_event_type, UUID) TO authenticated;

DROP POLICY IF EXISTS "Active users can view calendar events" ON public.calendar_events;
DROP POLICY IF EXISTS "People see the events meant for them" ON public.calendar_events;
CREATE POLICY "People see the events meant for them"
  ON public.calendar_events FOR SELECT TO authenticated
  USING (
    (SELECT public.is_active_user()) AND (
      owner_id = auth.uid()
      OR event_type = 'company'
      OR (event_type = 'deadline' AND project_id IS NULL AND (SELECT public.sees_hr_finance_dates()))
      OR (event_type = 'deadline' AND project_id IS NOT NULL AND (
        (SELECT public.is_ceo_or_admin()) OR public.is_project_member(project_id) OR public.is_project_owner(project_id)
      ))
    )
  );

DROP POLICY IF EXISTS "Active users can create own events" ON public.calendar_events;
CREATE POLICY "Active users can create own events"
  ON public.calendar_events FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user() AND owner_id = auth.uid() AND public.can_publish_event(event_type, project_id));

DROP POLICY IF EXISTS "Owners can update own events" ON public.calendar_events;
CREATE POLICY "Owners can update own events"
  ON public.calendar_events FOR UPDATE TO authenticated
  USING (public.is_active_user() AND (owner_id = auth.uid() OR public.is_admin_or_super()))
  WITH CHECK (public.is_active_user() AND (owner_id = auth.uid() OR public.is_admin_or_super()) AND public.can_publish_event(event_type, project_id));

COMMIT;
