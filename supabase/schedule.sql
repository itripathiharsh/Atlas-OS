-- Turns on the background jobs of a hosted Atlas. Run it once, after the functions are deployed. Running it again is safe.
-- It is not a migration: the local copy has no scheduler.
-- Before this, save three values in Supabase Vault: atlas_functions_url (https://<ref>.supabase.co/functions/v1),
-- atlas_notifications_secret and atlas_webhooks_secret (the same values as NOTIFICATIONS_WORKER_SECRET and
-- WEBHOOK_DISPATCHER_SECRET of the functions). With Hirewise, also atlas_hirewise_secret (the same as HIREWISE_CRON_SECRET).
-- No secret is written in this file or in the job list.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.schedule('atlas-notifications', '*/2 * * * *', $job$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'atlas_functions_url') || '/notifications-worker',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-secret',
      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'atlas_notifications_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 20000)
  WHERE EXISTS (SELECT 1 FROM public.domain_events WHERE status IN ('pending', 'failed') AND next_attempt_at <= now() AND attempts < max_attempts);
$job$);

SELECT cron.schedule('atlas-webhooks', '*/5 * * * *', $job$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'atlas_functions_url') || '/webhooks-dispatcher',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-worker-secret',
      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'atlas_webhooks_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 20000)
  WHERE EXISTS (SELECT 1 FROM public.webhook_deliveries WHERE status IN ('queued', 'failed') AND attempts < 5);
$job$);

-- Does nothing until a company has connected Hirewise.
SELECT cron.schedule('atlas-hirewise', '* * * * *', $job$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'atlas_functions_url') || '/hirewise',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret',
      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'atlas_hirewise_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 50000)
  WHERE public.hirewise_companies() <> '[]'::jsonb;
$job$);

SELECT cron.schedule('atlas-approvals-overdue', '7 * * * *', 'SELECT public.escalate_overdue_workflow_steps()');
SELECT cron.schedule('atlas-requests-overdue', '12 * * * *', 'SELECT public.escalate_overdue_hr_requests()');
SELECT cron.schedule('daily-overdue-tasks', '0 3 * * *', 'SELECT public.process_overdue_tasks()');
