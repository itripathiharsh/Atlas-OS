// ==============================================================================
// Edge Function: webhooks-dispatcher
// Dispatches queued outbound webhook deliveries signed with HMAC-SHA256
// (X-Atlas-Signature). Records truthful delivery status, HTTP code, & backoff.
// ==============================================================================
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const DISPATCHER_SECRET = Deno.env.get('WEBHOOK_DISPATCHER_SECRET') ?? '';

async function hmacSha256Hex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  const bearer = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const okSecret = DISPATCHER_SECRET && req.headers.get('x-worker-secret') === DISPATCHER_SECRET;
  const okService = SERVICE_ROLE_KEY && bearer === SERVICE_ROLE_KEY;
  if (!okSecret && !okService) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const nowIso = new Date().toISOString();

  const { data: queue, error } = await supabase
    .from('webhook_deliveries')
    .select('*, sub:webhook_subscriptions(url, signing_secret_hash, active)')
    .in('status', ['queued', 'failed'])
    .or(`next_retry_at.is.null,next_retry_at.lte.${nowIso}`)
    .lt('attempts', 5)
    .limit(25);

  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

  let delivered = 0;
  let failed = 0;
  for (const row of queue ?? []) {
    const sub = row.sub;
    if (!sub?.active || !sub?.url) continue;
    const body = JSON.stringify({ id: row.id, event_type: row.event_type, organisation_id: row.organisation_id, timestamp: nowIso });
    const signature = await hmacSha256Hex(sub.signing_secret_hash, body);

    try {
      const res = await fetch(sub.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Atlas-Event': row.event_type,
          'X-Atlas-Signature': `sha256=${signature}`,
        },
        body,
      });
      if (res.ok) {
        await supabase.from('webhook_deliveries').update({
          status: 'delivered',
          http_status: res.status,
          attempts: row.attempts + 1,
          delivered_at: new Date().toISOString(),
          last_error: null,
        }).eq('id', row.id);
        delivered += 1;
      } else {
        throw new Error(`HTTP ${res.status}`);
      }
    } catch (err) {
      const attempts = row.attempts + 1;
      const delayMins = Math.min(60, Math.pow(2, attempts));
      await supabase.from('webhook_deliveries').update({
        status: 'failed',
        attempts,
        last_error: err instanceof Error ? err.message : String(err),
        next_retry_at: new Date(Date.now() + delayMins * 60_000).toISOString(),
      }).eq('id', row.id);
      failed += 1;
    }
  }

  return new Response(JSON.stringify({ delivered, failed, scanned: (queue ?? []).length }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
