-- 078: A task goes to someone who can really work on it.
--
--  1. One list of the people a task can be given to: the project's members and its lead, the person who already has the
--     task, and, for something agreed in a meeting, the people who were in it.
--  2. The forms show that list, and the database checks it again when a person saves a task or a subtask.
--     Before, everyone in the company was offered, outside guests too, and a subtask could go to someone who cannot open the task.
--
--  Tasks that already have an owner keep them.

BEGIN;

/* on_project: can open the whole project. The others were only in the meeting: they can have the task, not a part of it. */
CREATE OR REPLACE FUNCTION public._task_people(p_project UUID, p_task UUID, p_meeting UUID)
RETURNS TABLE (user_id UUID, on_project BOOLEAN) AS $$
  SELECT x.id, bool_or(x.inside) FROM (
    SELECT m.user_id AS id, TRUE AS inside FROM public.project_members m WHERE m.project_id = p_project
    UNION ALL SELECT owner_id, TRUE FROM public.projects WHERE id = p_project
    UNION ALL SELECT assignee_id, TRUE FROM public.tasks WHERE id = p_task
    UNION ALL SELECT mp.user_id, FALSE FROM public.meeting_participants mp WHERE mp.meeting_id = p_meeting
    UNION ALL SELECT lead_id, FALSE FROM public.meetings WHERE id = p_meeting
    -- The CEO and admins can open every task, so they can always take one themselves.
    UNION ALL SELECT auth.uid(), TRUE WHERE public.is_ceo_or_admin()
  ) x JOIN public.profiles p ON p.id = x.id
  WHERE p.account_status = 'active' AND p.organisation_id = public.current_org_id()
  GROUP BY x.id;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public._task_people(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;

/* The list for a form. p_task: the task being changed, if there is one. Empty for people who cannot open the project. */
CREATE OR REPLACE FUNCTION public.people_for_task(p_project UUID, p_task UUID DEFAULT NULL)
RETURNS TABLE (id UUID, name TEXT, email TEXT, avatar_url TEXT, is_guest BOOLEAN, on_project BOOLEAN) AS $$
DECLARE v_meeting UUID; v_owner UUID; v_project UUID; v_me public.profiles;
BEGIN
  IF NOT public.is_active_user() THEN RETURN; END IF;
  IF p_task IS NOT NULL THEN
    SELECT t.project_id, t.meeting_id, t.assignee_id INTO v_project, v_meeting, v_owner
    FROM public.tasks t WHERE t.id = p_task AND t.organisation_id = public.current_org_id();
    IF NOT FOUND OR v_project IS DISTINCT FROM p_project THEN RETURN; END IF;
  END IF;

  IF p_project IS NULL THEN
    -- A task without a project: the people you work with. HR and admins can hand it to anyone on staff.
    IF NOT public.is_staff() THEN RETURN; END IF;
    SELECT * INTO v_me FROM public.profiles p WHERE p.id = auth.uid();
    RETURN QUERY
      SELECT p.id, p.name::text, p.email::text, p.avatar_url::text, FALSE, TRUE FROM public.profiles p
      WHERE p.organisation_id = v_me.organisation_id AND p.account_status = 'active' AND p.role <> 'guest'
        AND (public.is_hr() OR p.id IN (v_me.id, v_me.manager_id, v_owner) OR p.manager_id = v_me.id OR p.team_id = v_me.team_id)
      ORDER BY 2;
    RETURN;
  END IF;

  -- The same people who can open the project (032).
  IF NOT (public.is_ceo_or_admin() OR public.is_project_member(p_project) OR public.is_project_owner(p_project)
          OR EXISTS (SELECT 1 FROM public.tasks t WHERE t.project_id = p_project AND t.assignee_id = auth.uid())) THEN RETURN; END IF;
  RETURN QUERY
    SELECT p.id, p.name::text, p.email::text, p.avatar_url::text, p.role = 'guest', a.on_project
    FROM public._task_people(p_project, p_task, v_meeting) a JOIN public.profiles p ON p.id = a.user_id
    WHERE EXISTS (SELECT 1 FROM public.projects pr WHERE pr.id = p_project AND pr.organisation_id = public.current_org_id())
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
  RAISE EXCEPTION '% is not on this project. Add them to the project first.',
    COALESCE((SELECT name FROM public.profiles WHERE id = NEW.assignee_id AND organisation_id = public.current_org_id()), 'This person');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.check_task_person() FROM PUBLIC, anon, authenticated;

-- Only what a person saves is checked. Tasks made by onboarding and workflows run as the database owner and are left alone.
DROP TRIGGER IF EXISTS check_task_person ON public.tasks;
CREATE TRIGGER check_task_person BEFORE INSERT OR UPDATE ON public.tasks
  FOR EACH ROW WHEN (current_user = 'authenticated') EXECUTE FUNCTION public.check_task_person();
DROP TRIGGER IF EXISTS check_task_person ON public.task_checklists;
CREATE TRIGGER check_task_person BEFORE INSERT OR UPDATE ON public.task_checklists
  FOR EACH ROW WHEN (current_user = 'authenticated') EXECUTE FUNCTION public.check_task_person();

COMMIT;
