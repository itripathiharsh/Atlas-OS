-- 082: The CEO, managers and team leads can hand out tasks.
--
--  1. The CEO could already open every task, and add one anywhere, but could not change it afterwards:
--     not the owner, not the parts, not a comment. Now they can, like an admin.
--  2. Someone who leads people can give a project task to a person who is not on the project yet, and that
--     person joins the project in the same step. Managers and team leads: people who report to them.
--     The CEO and admins: anyone on staff. Before, it said "Add them to the project first".
--     It works only on projects they can open themselves.
--  3. A task without a project: the CEO sees everyone on staff, managers and team leads see their whole line,
--     not only the people directly under them.
--
--  For everyone else the list stays the project's own team.

BEGIN;

/* Can this person be brought onto the project by giving them a task? */
CREATE OR REPLACE FUNCTION public._can_bring_in(p_project UUID, p_user UUID)
RETURNS BOOLEAN AS $$
  SELECT p_project IS NOT NULL AND p_user <> auth.uid()
    AND EXISTS (SELECT 1 FROM public.projects pr WHERE pr.id = p_project AND pr.organisation_id = public.current_org_id())
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user AND p.organisation_id = public.current_org_id() AND p.account_status = 'active' AND p.role <> 'guest')
    AND (public.is_ceo_or_admin()
      OR (public.is_team_lead_or_above() AND (public.is_project_member(p_project) OR public.is_project_owner(p_project)) AND p_user IN (SELECT public.my_people())));
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public._can_bring_in(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- can_add: not on the project, but joins it when they get the task.
DROP FUNCTION IF EXISTS public.people_for_task(UUID, UUID);
CREATE FUNCTION public.people_for_task(p_project UUID, p_task UUID DEFAULT NULL)
RETURNS TABLE (id UUID, name TEXT, email TEXT, avatar_url TEXT, is_guest BOOLEAN, on_project BOOLEAN, can_add BOOLEAN) AS $$
DECLARE v_meeting UUID; v_owner UUID; v_project UUID; v_me public.profiles; v_all BOOLEAN := public.is_ceo_or_admin(); v_leads BOOLEAN := public.is_team_lead_or_above();
BEGIN
  IF NOT public.is_active_user() THEN RETURN; END IF;
  IF p_task IS NOT NULL THEN
    SELECT t.project_id, t.meeting_id, t.assignee_id INTO v_project, v_meeting, v_owner
    FROM public.tasks t WHERE t.id = p_task AND t.organisation_id = public.current_org_id();
    IF NOT FOUND OR v_project IS DISTINCT FROM p_project THEN RETURN; END IF;
  END IF;

  IF p_project IS NULL THEN
    -- A task without a project: the people you work with and lead. HR, admins and the CEO can hand it to anyone on staff.
    IF NOT public.is_staff() THEN RETURN; END IF;
    SELECT * INTO v_me FROM public.profiles p WHERE p.id = auth.uid();
    RETURN QUERY
      SELECT p.id, p.name::text, p.email::text, p.avatar_url::text, FALSE, TRUE, FALSE FROM public.profiles p
      WHERE p.organisation_id = v_me.organisation_id AND p.account_status = 'active' AND p.role <> 'guest'
        AND (public.sees_everyone() OR p.id IN (v_me.id, v_me.manager_id, v_owner) OR p.manager_id = v_me.id OR p.team_id = v_me.team_id
             OR (v_leads AND p.id IN (SELECT public.my_people())))
      ORDER BY 2;
    RETURN;
  END IF;

  -- The same people who can open the project (032).
  IF NOT EXISTS (SELECT 1 FROM public.projects pr WHERE pr.id = p_project AND pr.organisation_id = public.current_org_id()) THEN RETURN; END IF;
  v_leads := v_leads AND (public.is_project_member(p_project) OR public.is_project_owner(p_project));
  IF NOT (v_all OR public.is_project_member(p_project) OR public.is_project_owner(p_project)
          OR EXISTS (SELECT 1 FROM public.tasks t WHERE t.project_id = p_project AND t.assignee_id = auth.uid())) THEN RETURN; END IF;
  RETURN QUERY
    WITH team AS (SELECT a.user_id, a.on_project FROM public._task_people(p_project, p_task, v_meeting) a)
    SELECT p.id, p.name::text, p.email::text, p.avatar_url::text, p.role = 'guest', COALESCE(a.on_project, FALSE), a.user_id IS NULL
    FROM public.profiles p LEFT JOIN team a ON a.user_id = p.id
    WHERE a.user_id IS NOT NULL
       -- The same rule as _can_bring_in, asked once for the whole list.
       OR ((v_all OR v_leads) AND p.organisation_id = public.current_org_id() AND p.account_status = 'active' AND p.role <> 'guest'
           AND p.id <> auth.uid() AND (v_all OR p.id IN (SELECT public.my_people())))
    ORDER BY 2;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.people_for_task(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.people_for_task(UUID, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.check_task_person()
RETURNS TRIGGER AS $$
DECLARE v_project UUID; v_task UUID; v_meeting UUID;
BEGIN
  IF NEW.assignee_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.assignee_id IS NOT DISTINCT FROM OLD.assignee_id THEN RETURN NEW; END IF;
  END IF;
  IF TG_TABLE_NAME = 'tasks' THEN
    -- Anyone who may save the task may take it themselves.
    IF NEW.assignee_id = auth.uid() THEN RETURN NEW; END IF;
    v_project := NEW.project_id; v_meeting := NEW.meeting_id;
  ELSE
    v_task := NEW.task_id;
    SELECT project_id INTO v_project FROM public.tasks WHERE id = v_task;
  END IF;
  IF v_project IS NULL OR EXISTS (SELECT 1 FROM public._task_people(v_project, v_task, v_meeting) a WHERE a.user_id = NEW.assignee_id) THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'tasks' AND public._can_bring_in(v_project, NEW.assignee_id) THEN
    -- If the task itself is refused, this is undone with it.
    INSERT INTO public.project_members (organisation_id, project_id, user_id) VALUES (public.current_org_id(), v_project, NEW.assignee_id) ON CONFLICT (project_id, user_id) DO NOTHING;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION '% is not on this project. Add them to the project first.',
    COALESCE((SELECT name FROM public.profiles WHERE id = NEW.assignee_id AND organisation_id = public.current_org_id()), 'This person');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.check_task_person() FROM PUBLIC, anon, authenticated;

-- The CEO opens every task already. These let them work with it too.
DROP POLICY IF EXISTS ceo_changes_tasks ON public.tasks;
CREATE POLICY ceo_changes_tasks ON public.tasks FOR UPDATE TO authenticated
  USING ((SELECT public.is_ceo_or_admin())) WITH CHECK ((SELECT public.is_ceo_or_admin()));
DROP POLICY IF EXISTS ceo_works_on_checklists ON public.task_checklists;
CREATE POLICY ceo_works_on_checklists ON public.task_checklists FOR ALL TO authenticated
  USING ((SELECT public.is_ceo_or_admin())) WITH CHECK ((SELECT public.is_ceo_or_admin()));
DROP POLICY IF EXISTS ceo_works_on_dependencies ON public.task_dependencies;
CREATE POLICY ceo_works_on_dependencies ON public.task_dependencies FOR ALL TO authenticated
  USING ((SELECT public.is_ceo_or_admin())) WITH CHECK ((SELECT public.is_ceo_or_admin()));
DROP POLICY IF EXISTS ceo_reads_comments ON public.task_comments;
CREATE POLICY ceo_reads_comments ON public.task_comments FOR SELECT TO authenticated USING ((SELECT public.is_ceo_or_admin()));
DROP POLICY IF EXISTS ceo_writes_comments ON public.task_comments;
CREATE POLICY ceo_writes_comments ON public.task_comments FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_ceo_or_admin()) AND author_id = auth.uid());

NOTIFY pgrst, 'reload schema';
COMMIT;
