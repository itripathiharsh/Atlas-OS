// ==============================================================================
// Edge Function: api-v1
// Versioned REST API (/v1/*) + OpenAPI 3.1 spec (/v1/openapi.json)
// Authenticates callers via SHA-256 hashed API keys (public.api_keys), enforces
// per-key scopes, org isolation, and basic in-memory sliding-window rate limit.
// ==============================================================================
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const rateBuckets = new Map<string, number[]>();

async function sha256Hex(raw: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function checkRateLimit(keyId: string, limitPerMin: number): boolean {
  const now = Date.now();
  const windowStart = now - 60_000;
  const hits = (rateBuckets.get(keyId) ?? []).filter((t) => t > windowStart);
  if (hits.length >= limitPerMin) return false;
  hits.push(now);
  rateBuckets.set(keyId, hits);
  return true;
}

const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: { title: 'Atlas OS Core API', version: '1.0.0', description: 'Tenant-scoped REST API authenticated with hashed X-Atlas-API-Key.' },
  paths: {
    '/v1/employees': { get: { summary: 'List organisation employees', security: [{ ApiKeyAuth: [] }] } },
    '/v1/departments': { get: { summary: 'List departments', security: [{ ApiKeyAuth: [] }] } },
    '/v1/attendance': { get: { summary: 'List attendance logs', security: [{ ApiKeyAuth: [] }] } },
    '/v1/leave': { get: { summary: 'List leave requests', security: [{ ApiKeyAuth: [] }] } },
  },
  components: {
    securitySchemes: { ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-Atlas-API-Key' } },
  },
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

serve(async (req: Request) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api-v1/, '') || '/';

  if (path === '/v1/openapi.json' || path === '/openapi.json') {
    return json(OPENAPI_SPEC);
  }

  const rawKey = req.headers.get('x-atlas-api-key') ?? '';
  if (!rawKey) return json({ error: 'Missing X-Atlas-API-Key header' }, 401);

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const hash = await sha256Hex(rawKey);
  const { data: keyRow, error: kErr } = await supabase
    .from('api_keys')
    .select('*')
    .eq('key_hash', hash)
    .is('revoked_at', null)
    .maybeSingle();

  if (kErr || !keyRow) return json({ error: 'Invalid or revoked API key' }, 401);
  if (keyRow.expires_at && new Date(keyRow.expires_at).getTime() < Date.now()) {
    return json({ error: 'API key expired' }, 401);
  }
  if (!checkRateLimit(keyRow.id, keyRow.rate_limit_per_min || 60)) {
    return json({ error: 'Rate limit exceeded' }, 429);
  }

  const scopes: string[] = keyRow.scopes || [];
  const orgId: string = keyRow.organisation_id;
  await supabase.from('api_keys').update({ last_used_at: new Date().toISOString() }).eq('id', keyRow.id);

  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 50)));

  if (path.endsWith('/employees')) {
    if (!scopes.includes('employees:read')) return json({ error: 'Missing scope employees:read' }, 403);
    const { data, error } = await supabase
      .from('employees')
      .select('id, employee_code, employment_type, joining_date, lifecycle_status, department_id, branch_id')
      .eq('organisation_id', orgId)
      .limit(limit);
    return error ? json({ error: error.message }, 500) : json({ data });
  }

  if (path.endsWith('/departments')) {
    if (!scopes.includes('org:read')) return json({ error: 'Missing scope org:read' }, 403);
    const { data, error } = await supabase
      .from('departments')
      .select('id, name, code, parent_id, active')
      .eq('organisation_id', orgId)
      .limit(limit);
    return error ? json({ error: error.message }, 500) : json({ data });
  }

  if (path.endsWith('/attendance')) {
    if (!scopes.includes('attendance:read')) return json({ error: 'Missing scope attendance:read' }, 403);
    const { data, error } = await supabase
      .from('attendance_logs')
      .select('id, user_id, work_date, clock_in, clock_out, work_mode, hours_worked, status, attendance_status')
      .eq('organisation_id', orgId)
      .order('work_date', { ascending: false })
      .limit(limit);
    return error ? json({ error: error.message }, 500) : json({ data });
  }

  if (path.endsWith('/leave')) {
    if (!scopes.includes('leave:read')) return json({ error: 'Missing scope leave:read' }, 403);
    const { data, error } = await supabase
      .from('leave_requests')
      .select('id, user_id, leave_type, start_date, end_date, total_days, status')
      .eq('organisation_id', orgId)
      .order('start_date', { ascending: false })
      .limit(limit);
    return error ? json({ error: error.message }, 500) : json({ data });
  }

  return json({ error: 'Not found', available: Object.keys(OPENAPI_SPEC.paths) }, 404);
});
