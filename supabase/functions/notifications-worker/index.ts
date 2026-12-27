// ==============================================================================
// Edge Function: notifications-worker
// Drains public.domain_events (transactional outbox), renders org templates,
// respects org_settings.notification_defaults + user notification_preferences,
// writes in-app notifications & notification_deliveries, and dispatches email
// via configured provider (RESEND_API_KEY / EMAIL_FROM).
// Failures are recorded truthfully with exponential backoff retries.
// ==============================================================================
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const WORKER_SECRET = Deno.env.get('NOTIFICATIONS_WORKER_SECRET') ?? '';
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const MAILPIT_URL = (Deno.env.get('MAILPIT_URL') ?? '').replace(/\/+$/, '');
const EMAIL_PROVIDER = (Deno.env.get('EMAIL_PROVIDER') ?? (RESEND_API_KEY ? 'resend' : MAILPIT_URL ? 'mailpit' : '')).toLowerCase();
const EMAIL_FROM = Deno.env.get('EMAIL_FROM') ?? 'Atlas OS <no-reply@atlas.local>';

function renderTemplate(tpl: string, vars: Record<string, unknown>): string {
  return tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) =>
    vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : ''
  );
}

function backoffMinutes(attempts: number): number {
  return Math.min(60, Math.pow(2, Math.max(attempts, 1)));
}

async function sendEmailProvider(to: string, subject: string, text: string): Promise<{ ok: boolean; id?: string; provider?: string; error?: string }> {
  if (EMAIL_PROVIDER === 'mailpit' && MAILPIT_URL) {
    try {
      const m = EMAIL_FROM.match(/^(.*?)<([^>]+)>$/);
      const fromObj = m ? { Name: m[1].trim(), Email: m[2].trim() } : { Email: EMAIL_FROM.trim() };
      const res = await fetch(`${MAILPIT_URL}/api/v1/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          From: fromObj,
          To: [{ Email: to }],
          Subject: subject,
          Text: text,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, provider: 'mailpit_mock', error: body?.Error || `Mailpit HTTP ${res.status}` };
      }
      return { ok: true, id: body?.ID || 'mailpit-captured', provider: 'mailpit_mock' };
    } catch (err) {
      return { ok: false, provider: 'mailpit_mock', error: err instanceof Error ? err.message : 'Mailpit delivery failed' };
    }
  }
  if (!RESEND_API_KEY) {
    return { ok: false, error: 'Email provider not configured (missing RESEND_API_KEY or MAILPIT_URL)' };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, text }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, provider: 'resend', error: body?.message || `HTTP ${res.status}` };
    }
    return { ok: true, id: body?.id, provider: 'resend' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }
  const authHeader = req.headers.get('authorization') ?? '';
  const bearer = authHeader.replace(/^Bearer\s+/i, '');
  const secretValid = WORKER_SECRET && req.headers.get('x-worker-secret') === WORKER_SECRET;
  const serviceValid = SERVICE_ROLE_KEY && bearer === SERVICE_ROLE_KEY;
  if (!secretValid && !serviceValid) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const nowIso = new Date().toISOString();

  const { data: events, error: fetchErr } = await supabase
    .from('domain_events')
    .select('*')
    .in('status', ['pending', 'failed'])
    .lte('next_attempt_at', nowIso)
    .order('created_at', { ascending: true })
    .limit(50);

  if (fetchErr) {
    return new Response(JSON.stringify({ error: fetchErr.message }), { status: 500 });
  }

  let processed = 0;
  let failed = 0;

  for (const ev of events ?? []) {
    if (ev.attempts >= ev.max_attempts) continue;
    await supabase
      .from('domain_events')
      .update({ status: 'processing', attempts: ev.attempts + 1 })
      .eq('id', ev.id);

    try {
      const payload = (ev.payload ?? {}) as Record<string, unknown>;
      // Resolve recipients from explicit payload or workflow step assignments
      const recipientIds = new Set<string>();
      if (typeof payload.recipient_id === 'string') recipientIds.add(payload.recipient_id);
      if (typeof payload.requester_id === 'string' && ev.event_type !== 'workflow.pending_approval') {
        recipientIds.add(payload.requester_id);
      }
      if (ev.event_type === 'workflow.pending_approval' && typeof payload.instance_id === 'string') {
        const { data: steps } = await supabase
          .from('workflow_step_actions')
          .select('assigned_approver_id')
          .eq('instance_id', payload.instance_id)
          .eq('decision', 'pending');
        for (const s of steps ?? []) {
          if (s.assigned_approver_id) recipientIds.add(s.assigned_approver_id);
        }
      }

      const { data: orgSettings } = await supabase
        .from('org_settings')
        .select('notification_defaults')
        .eq('organisation_id', ev.organisation_id)
        .maybeSingle();
      const orgDefaults = (orgSettings?.notification_defaults ?? { in_app: true, email: true }) as Record<string, boolean>;

      const { data: templates } = await supabase
        .from('notification_templates')
        .select('*')
        .eq('organisation_id', ev.organisation_id)
        .eq('event_type', ev.event_type)
        .eq('active', true);

      const inAppTpl = (templates ?? []).find((t) => t.channel === 'in_app');
      const emailTpl = (templates ?? []).find((t) => t.channel === 'email');

      for (const uid of recipientIds) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, name, email, notification_preferences, account_status')
          .eq('id', uid)
          .eq('organisation_id', ev.organisation_id)
          .maybeSingle();
        if (!profile || profile.account_status !== 'active') continue;

        const prefs = (profile.notification_preferences ?? {}) as Record<string, boolean>;
        // "leave_request" is written as "leave request" in the message.
        const vars = { ...payload, entity_type: String(payload.entity_type ?? '').replace(/_/g, ' '), recipient_name: profile.name || profile.email };

        // In-app channel
        if (orgDefaults.in_app !== false && inAppTpl) {
          const title = renderTemplate(inAppTpl.subject_template, vars);
          const subtitle = renderTemplate(inAppTpl.body_template, vars);
          const { data: notif, error: notifErr } = await supabase
            .from('notifications')
            .insert({
              organisation_id: ev.organisation_id,
              user_id: uid,
              title,
              subtitle,
              type: ev.event_type,
              link_url: '/notifications',
            })
            .select('id')
            .single();

          await supabase.from('notification_deliveries').insert({
            organisation_id: ev.organisation_id,
            event_id: ev.id,
            notification_id: notif?.id ?? null,
            recipient_id: uid,
            channel: 'in_app',
            destination: uid,
            status: notifErr ? 'failed' : 'delivered',
            attempts: 1,
            last_error: notifErr?.message ?? null,
            sent_at: notifErr ? null : new Date().toISOString(),
          });
        }

        // Email channel (never reports sent on error or missing config)
        if (orgDefaults.email !== false && prefs.email_alerts !== false && emailTpl && profile.email) {
          const subject = renderTemplate(emailTpl.subject_template, vars);
          const body = renderTemplate(emailTpl.body_template, vars);
          const emailRes = await sendEmailProvider(profile.email, subject, body);
          await supabase.from('notification_deliveries').insert({
            organisation_id: ev.organisation_id,
            event_id: ev.id,
            recipient_id: uid,
            channel: 'email',
            destination: profile.email,
            status: emailRes.ok ? 'sent' : 'failed',
            attempts: 1,
            last_error: emailRes.error ?? null,
            provider_message_id: emailRes.id ?? null,
            sent_at: emailRes.ok ? new Date().toISOString() : null,
            next_retry_at: emailRes.ok ? null : new Date(Date.now() + backoffMinutes(1) * 60_000).toISOString(),
          });
        }
      }

      await supabase
        .from('domain_events')
        .update({ status: 'processed', processed_at: new Date().toISOString(), last_error: null })
        .eq('id', ev.id);
      processed += 1;
    } catch (err) {
      const nextAttempts = ev.attempts + 1;
      await supabase
        .from('domain_events')
        .update({
          status: 'failed',
          last_error: err instanceof Error ? err.message : String(err),
          next_attempt_at: new Date(Date.now() + backoffMinutes(nextAttempts) * 60_000).toISOString(),
        })
        .eq('id', ev.id);
      failed += 1;
    }
  }

  return new Response(JSON.stringify({ processed, failed, scanned: (events ?? []).length }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
