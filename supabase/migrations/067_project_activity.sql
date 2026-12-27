-- The Activity tab of a project was always empty: the app stopped writing the change history itself
-- (so nobody could forge it) and the database was never told to write it. Now it does, for tasks,
-- milestones and members. Only changes made by a signed-in person are recorded.
CREATE OR REPLACE FUNCTION public.log_project_change()
RETURNS TRIGGER AS $$
DECLARE
  v_new JSONB := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  v_old JSONB := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  v_row JSONB := COALESCE(v_new, v_old);
  v_kind TEXT := CASE TG_TABLE_NAME WHEN 'tasks' THEN 'TASK' WHEN 'project_milestones' THEN 'MILESTONE' ELSE 'MEMBER' END;
  v_person UUID;
  v_details JSONB;
BEGIN
  IF auth.uid() IS NULL OR v_row->>'project_id' IS NULL THEN RETURN NULL; END IF;
  -- A project that is being deleted takes its rows with it; that is not a change to the project.
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = (v_row->>'project_id')::uuid) THEN RETURN NULL; END IF;

  v_person := NULLIF(CASE WHEN v_kind = 'TASK' THEN v_row->>'assignee_id' WHEN v_kind = 'MEMBER' THEN v_row->>'user_id' END, '')::uuid;
  v_details := jsonb_strip_nulls(jsonb_build_object('title', v_row->>'title', 'task_id', CASE WHEN v_kind = 'TASK' THEN v_row->>'id' END, 'person', (SELECT name FROM public.profiles WHERE id = v_person)));

  IF TG_OP = 'INSERT' THEN
    PERFORM public._write_audit_log(v_kind || '_ADDED', 'project', v_row->>'project_id', v_details);
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM public._write_audit_log(v_kind || '_REMOVED', 'project', v_row->>'project_id', v_details);
  ELSE
    IF v_new->>'status' IS DISTINCT FROM v_old->>'status' THEN
      PERFORM public._write_audit_log(v_kind || '_STATUS', 'project', v_row->>'project_id', v_details || jsonb_build_object('status', v_new->>'status'));
    END IF;
    IF v_kind = 'TASK' AND v_new->>'assignee_id' IS DISTINCT FROM v_old->>'assignee_id' THEN
      PERFORM public._write_audit_log('TASK_OWNER', 'project', v_row->>'project_id', v_details);
    END IF;
    IF (v_new->>'title', v_new->>'description', v_new->>'due_date', v_new->>'date', v_new->>'priority')
       IS DISTINCT FROM (v_old->>'title', v_old->>'description', v_old->>'due_date', v_old->>'date', v_old->>'priority') THEN
      PERFORM public._write_audit_log(v_kind || '_EDITED', 'project', v_row->>'project_id', v_details);
    END IF;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.log_project_change() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE v_t TEXT;
BEGIN
  FOREACH v_t IN ARRAY ARRAY['tasks', 'project_milestones', 'project_members'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS log_project_change ON public.%I', v_t);
    EXECUTE format('CREATE TRIGGER log_project_change AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.log_project_change()', v_t);
  END LOOP;
END $$;

-- An outside guest reads the project's tasks and can comment, but changes only a task given to them.
DROP POLICY IF EXISTS guests_change_own_tasks ON public.tasks;
CREATE POLICY guests_change_own_tasks ON public.tasks AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.is_staff()) OR assignee_id = auth.uid());
DROP POLICY IF EXISTS guests_add_no_tasks ON public.tasks;
CREATE POLICY guests_add_no_tasks ON public.tasks AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_staff()));
