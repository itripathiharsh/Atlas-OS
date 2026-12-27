-- People on a project could only see themselves in its member list, so the page said "1 member".
-- Now everyone on a project sees who else is on it. Nobody sees projects they are not part of.
DROP POLICY IF EXISTS project_members_see_team ON public.project_members;
CREATE POLICY project_members_see_team ON public.project_members FOR SELECT TO authenticated
  USING (public.is_project_member(project_id));

-- A guest also sees the name of whoever holds a task in their project. Without this the task
-- looked "Unassigned" to them although somebody was working on it.
CREATE OR REPLACE FUNCTION public.my_collaborators()
RETURNS SETOF UUID AS $$
  WITH mine AS (
    SELECT project_id FROM public.project_members WHERE user_id = auth.uid()
    UNION SELECT id FROM public.projects WHERE owner_id = auth.uid()
  ), meets AS (
    SELECT meeting_id FROM public.meeting_participants WHERE user_id = auth.uid()
    UNION SELECT id FROM public.meetings WHERE lead_id = auth.uid()
  )
  SELECT user_id FROM public.project_members WHERE project_id IN (SELECT project_id FROM mine)
  UNION SELECT owner_id FROM public.projects WHERE id IN (SELECT project_id FROM mine) AND owner_id IS NOT NULL
  UNION SELECT assignee_id FROM public.tasks WHERE project_id IN (SELECT project_id FROM mine) AND assignee_id IS NOT NULL
  UNION SELECT user_id FROM public.meeting_participants WHERE meeting_id IN (SELECT meeting_id FROM meets)
  UNION SELECT lead_id FROM public.meetings WHERE id IN (SELECT meeting_id FROM meets) AND lead_id IS NOT NULL;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.my_collaborators() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_collaborators() TO authenticated, service_role;
