-- 091: The daily reminder for overdue tasks never worked: it looked for a task status ("done") that does not exist,
--      and the rules for sending a notification refused it, because nobody is signed in when a schedule runs.

BEGIN;

CREATE OR REPLACE FUNCTION public.process_overdue_tasks()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  -- One reminder per task and due date, however often this runs.
  INSERT INTO public.notifications (organisation_id, user_id, title, subtitle, link_url, type, is_read, dedupe_key)
  SELECT t.organisation_id, t.assignee_id,
         left('Overdue task: ' || t.title, 255),
         'It was due on ' || to_char(t.due_date, 'FMDD Mon YYYY') || '. Please update it or mark it complete.',
         '/task/' || t.id::text, 'task_overdue', FALSE,
         'overdue:' || t.id::text || ':' || to_char(t.due_date, 'YYYY-MM-DD')
  FROM public.tasks t
  JOIN public.profiles p ON p.id = t.assignee_id AND p.organisation_id = t.organisation_id
  WHERE t.status <> 'completed'
    AND t.due_date < CURRENT_DATE
    AND p.account_status = 'active'
  ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- Only the schedule runs this.
REVOKE ALL ON FUNCTION public.process_overdue_tasks() FROM PUBLIC, anon, authenticated;

COMMIT;
