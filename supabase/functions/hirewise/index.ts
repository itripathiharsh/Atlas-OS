/**
 * hirewise: connects a company to its Hirewise workspace and keeps both in step.
 *
 * POST with the person's session: { action: 'connect' | 'disconnect' | 'sync' | 'open' }
 * POST with "x-cron-secret: <HIREWISE_CRON_SECRET>": syncs every connected company. Schedule it once a minute.
 *
 * Secrets: EXTENSIONS_ENCRYPTION_KEY (32 bytes, base64), HIREWISE_URL and HIREWISE_PROVISION_SECRET (the same value as on the
 * Hirewise server), HIREWISE_CRON_SECRET, plus the standard SUPABASE_* ones. Deploy together with migration 086.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleHirewise, HirewiseError, syncEveryCompany } from '../_shared/hirewise.mjs';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const env = {
  url: Deno.env.get('HIREWISE_URL') ?? '',
  provisionSecret: Deno.env.get('HIREWISE_PROVISION_SECRET') ?? '',
  encryptionKey: Deno.env.get('EXTENSIONS_ENCRYPTION_KEY') ?? '',
  allowLocal: false,
};

async function same(a: string, b: string) {
  const [x, y] = (await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))).map((d) => new Uint8Array(d));
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const rpc = async (name: string, args: Record<string, unknown>) => {
      const { data, error } = await service.rpc(name, args);
      if (error) throw new Error(`${name}: ${error.message}`);
      return data;
    };

    const cron = req.headers.get('x-cron-secret');
    if (cron !== null) {
      const secret = Deno.env.get('HIREWISE_CRON_SECRET') ?? '';
      if (secret.length < 32 || !(await same(cron, secret))) throw new HirewiseError('UNAUTHENTICATED', 'Not allowed', 401);
      return json({ ok: true, synced: await syncEveryCompany({ rpc, env }) });
    }

    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data, error } = await service.auth.getUser(token);
    if (error || !data?.user?.id) throw new HirewiseError('UNAUTHENTICATED', 'Sign in again.', 401);
    return json(await handleHirewise({ userId: data.user.id, body: await req.json().catch(() => ({})), rpc, env }));
  } catch (err) {
    if (err instanceof HirewiseError) return json({ code: err.code, message: err.message }, err.status);
    console.error('[hirewise]', err instanceof Error ? err.message : err);
    return json({ code: 'INTERNAL', message: 'Something went wrong. Please try again.' }, 500);
  }
});
