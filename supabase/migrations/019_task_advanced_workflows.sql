-- ==============================================================================
-- 019_task_advanced_workflows.sql
-- Subtasks (assignee, due date), Task Dependencies, and Server-Side Overdue Processing
-- ==============================================================================

BEGIN;

-- 1. Upgrade task_checklists for True Subtasks
ALTER TABLE public.task_checklists 
  ADD COLUMN IF NOT EXISTS assignee_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS due_date DATE;

CREATE INDEX IF NOT EXISTS idx_task_checklists_task ON public.task_checklists(task_id);
CREATE INDEX IF NOT EXISTS idx_task_checklists_assignee ON public.task_checklists(assignee_id);

-- 2. Task Dependencies Table
CREATE TABLE IF NOT EXISTS public.task_dependencies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
    depends_on_task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    CONSTRAINT chk_no_self_dependency CHECK (task_id <> depends_on_task_id),
    CONSTRAINT uq_task_dependency UNIQUE (task_id, depends_on_task_id)
);

CREATE INDEX IF NOT EXISTS idx_task_dependencies_task ON public.task_dependencies(task_id);
CREATE INDEX IF NOT EXISTS idx_task_dependencies_dep ON public.task_dependencies(depends_on_task_id);

-- 3. RLS for task_dependencies
ALTER TABLE public.task_dependencies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view task dependencies" ON public.task_dependencies;
CREATE POLICY "Users can view task dependencies"
  ON public.task_dependencies FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_dependencies.task_id
        AND (
          public.is_admin_or_super()
          OR t.assignee_id = auth.uid()
          OR public.is_project_member(t.project_id)
          OR public.is_project_owner(t.project_id)
        )
    )
  );

DROP POLICY IF EXISTS "Users can manage task dependencies" ON public.task_dependencies;
CREATE POLICY "Users can manage task dependencies"
  ON public.task_dependencies FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_dependencies.task_id
        AND (
          public.is_admin_or_super()
          OR t.assignee_id = auth.uid()
          OR public.is_project_member(t.project_id)
          OR public.is_project_owner(t.project_id)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_dependencies.task_id
        AND (
          public.is_admin_or_super()
          OR t.assignee_id = auth.uid()
          OR public.is_project_member(t.project_id)
          OR public.is_project_owner(t.project_id)
        )
    )
  );

-- 4. Realtime CDC Publication Additions
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.task_dependencies;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.task_checklists;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.audit_logs;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;
END $$;

-- 5. Server-Side Overdue Processing Function (§₹0 Cost Rule)
CREATE OR REPLACE FUNCTION public.process_overdue_tasks()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_task RECORD;
  v_count integer := 0;
  v_today text := to_char(CURRENT_DATE, 'YYYY-MM-DD');
BEGIN
  FOR v_task IN
    SELECT t.id, t.title, to_char(t.due_date, 'YYYY-MM-DD') as due_str, t.assignee_id
    FROM public.tasks t
    JOIN public.profiles p ON p.id = t.assignee_id
    WHERE t.assignee_id IS NOT NULL
      AND t.status NOT IN ('completed', 'done')
      AND t.due_date < CURRENT_DATE
      AND p.account_status = 'active'
  LOOP
    BEGIN
      PERFORM public.send_notification(
        p_user_id := v_task.assignee_id,
        p_title := left('⚠️ Overdue Task: ' || v_task.title, 255),
        p_subtitle := left('Due date was ' || v_task.due_str || '. Please update progress or complete.', 500),
        p_link_url := '/task/' || v_task.id::text,
        p_type := 'task_overdue',
        p_context_type := 'task',
        p_context_id := v_task.id::text,
        p_dedupe_key := 'overdue:' || v_task.id::text || ':' || v_task.due_str
      );
      v_count := v_count + 1;
    EXCEPTION WHEN OTHERS THEN
      -- Skip and continue
    END;
  END LOOP;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.process_overdue_tasks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_overdue_tasks() TO authenticated;

-- 6. Schedule pg_cron daily at 06:00 UTC if pg_cron is enabled in database
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('daily-overdue-tasks');
    PERFORM cron.schedule('daily-overdue-tasks', '0 6 * * *', 'SELECT public.process_overdue_tasks()');
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- Handled gracefully if cron schema is managed by cloud control plane
  NULL;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
