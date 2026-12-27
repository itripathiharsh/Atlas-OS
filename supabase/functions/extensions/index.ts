/**
 * extensions — Supabase Edge Function for Atlas premium add-ons.
 *
 * Routes (all POST, Supabase JWT required):
 *   { action: 'status' }                                   -> { extensions: [...] }
 *   { action: 'connect', extensionId, workspaceUrl, apiKey? } (admin)
 *   { action: 'disconnect', extensionId }                  (admin)
 *   { action: 'leadwise_pipeline' }                        -> summarised Leadwise pipeline
 *
 * SECURITY:
 *   - Caller identity, role and company come from the JWT + profiles row, never the body.
 *   - Every read and write is limited to the caller's company: each has its own connection and key.
 *   - The Leadwise API key is verified against Leadwise, then stored AES-256-GCM
 *     encrypted (EXTENSIONS_ENCRYPTION_KEY) in public.extension_secrets, which the
 *     browser cannot read. The key is never returned.
 *   - Only https workspace URLs are accepted, so the key is never sent in clear text.
 *
 * Secrets: EXTENSIONS_ENCRYPTION_KEY (32-byte base64), plus the standard SUPABASE_* vars.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type ExtensionId = 'leadwise' | 'recap';
const EXTENSIONS: ExtensionId[] = ['leadwise', 'recap'];

class ExtError extends Error {
  constructor(public code: string, message: string, public httpStatus = 400) {
    super(message);
  }
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

// ---------------------------------------------------------------------------
// Crypto (AES-256-GCM)
// ---------------------------------------------------------------------------
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function aesKey(): Promise<CryptoKey> {
  const raw = Deno.env.get('EXTENSIONS_ENCRYPTION_KEY');
  if (!raw) throw new ExtError('NOT_CONFIGURED', 'EXTENSIONS_ENCRYPTION_KEY is not set on the server', 503);
  const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  if (bytes.length !== 32) throw new ExtError('NOT_CONFIGURED', 'EXTENSIONS_ENCRYPTION_KEY must be 32 bytes (base64)', 503);
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function encrypt(plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(), new TextEncoder().encode(plain));
  return `v1.${b64url(iv)}.${b64url(new Uint8Array(ct))}`;
}

async function decrypt(stored: string): Promise<string> {
  const [v, iv, ct] = stored.split('.');
  if (v !== 'v1' || !iv || !ct) throw new ExtError('BAD_SECRET', 'Stored key has an unknown format', 502);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) }, await aesKey(), fromB64url(ct));
  return new TextDecoder().decode(pt);
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
function callerClient(req: Request) {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('authorization') ?? '' } },
  });
}

function serviceClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}

async function requireUser(req: Request) {
  const caller = callerClient(req);
  const { data, error } = await caller.auth.getUser();
  if (error || !data?.user?.id) throw new ExtError('UNAUTHENTICATED', 'Valid session required', 401);
  const { data: profile } = await caller.from('profiles').select('role, account_status, organisation_id').eq('id', data.user.id).maybeSingle();
  if (!profile || profile.account_status !== 'active') throw new ExtError('INACTIVE_USER', 'Account is not active', 403);
  if (!profile.organisation_id) throw new ExtError('NO_COMPANY', 'Your account is not linked to a company', 403);
  return { userId: data.user.id, role: profile.role as string, orgId: profile.organisation_id as string, caller };
}

const isAdmin = (role: string) => role === 'super_admin' || role === 'admin';

function normaliseUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) throw new ExtError('INVALID_URL', 'Workspace URL is required', 422);
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new ExtError('INVALID_URL', 'Workspace URL is not a valid URL', 422);
  }
  if (u.protocol !== 'https:') throw new ExtError('INVALID_URL', 'Workspace URL must use https', 422);
  return u.origin;
}

// ---------------------------------------------------------------------------
// Leadwise
// ---------------------------------------------------------------------------
interface LeadwiseOrg {
  id: string;
  name: string;
  status: string;
  priority?: string;
  category?: string | null;
  location?: string | null;
  nextFollowupAt?: string | null;
  lastContactedAt?: string | null;
  partnershipStage?: string | null;
  assignedTo?: { name?: string | null } | null;
  contacts?: { name: string; designation?: string | null; isDecisionMaker?: boolean }[];
}

async function fetchLeadwisePage(origin: string, apiKey: string, offset: number, limit: number): Promise<{ data: LeadwiseOrg[]; total: number }> {
  const res = await fetch(`${origin}/api/v1/organisations?limit=${limit}&offset=${offset}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
  });
  if (res.status === 401) throw new ExtError('LEADWISE_UNAUTHORIZED', 'Leadwise rejected the API key', 401);
  if (!res.ok) throw new ExtError('LEADWISE_UNAVAILABLE', `Leadwise returned ${res.status}`, 502);
  const body = await res.json();
  return { data: Array.isArray(body?.data) ? body.data : [], total: Number(body?.pagination?.total ?? 0) };
}

/** Reads every account, 100 at a time, so counts by stage add up to the total. */
async function fetchLeadwise(origin: string, apiKey: string): Promise<{ data: LeadwiseOrg[]; total: number }> {
  const PAGE = 100;
  const MAX_PAGES = 50;
  const byId = new Map<string, LeadwiseOrg>();
  let total = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await fetchLeadwisePage(origin, apiKey, page * PAGE, PAGE);
    total = res.total;
    const before = byId.size;
    for (const o of res.data) byId.set(o.id, o);
    // Stop at the end, or if the server ignores the offset and repeats itself.
    if (res.data.length < PAGE || byId.size >= total || byId.size === before) break;
  }
  return { data: [...byId.values()], total: Math.max(total, byId.size) };
}

function summarisePipeline(origin: string, orgs: LeadwiseOrg[], total: number) {
  const byStatus: Record<string, number> = {};
  for (const o of orgs) byStatus[o.status] = (byStatus[o.status] || 0) + 1;
  const now = Date.now();
  const followUps = orgs
    .filter((o) => o.nextFollowupAt && o.status !== 'REJECTED' && o.status !== 'PARTNERSHIP')
    .sort((a, b) => (a.nextFollowupAt! < b.nextFollowupAt! ? -1 : 1))
    .slice(0, 8)
    .map((o) => {
      const dm = o.contacts?.find((c) => c.isDecisionMaker) || o.contacts?.[0];
      return {
        id: o.id,
        name: o.name,
        status: o.status,
        priority: o.priority ?? 'MEDIUM',
        nextFollowupAt: o.nextFollowupAt,
        overdue: new Date(o.nextFollowupAt!).getTime() < now,
        owner: o.assignedTo?.name ?? null,
        contact: dm ? `${dm.name}${dm.designation ? ` · ${dm.designation}` : ''}` : null,
        url: `${origin}/organisations/${encodeURIComponent(o.id)}`,
      };
    });
  return { total, byStatus, followUps, workspaceUrl: origin, syncedAt: new Date().toISOString() };
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const { userId, role, orgId } = await requireUser(req);
    const body = await req.json().catch(() => ({}));
    const svc = serviceClient();

    switch (body?.action) {
      case 'status': {
        const { data, error } = await svc.from('org_extensions').select('extension_id, enabled, workspace_url, connected_at, last_sync_at, last_sync_count').eq('organisation_id', orgId);
        if (error) throw new ExtError('DB', error.message, 500);
        return json({ ok: true, extensions: data ?? [] });
      }

      case 'connect': {
        if (!isAdmin(role)) throw new ExtError('FORBIDDEN', 'Only admins can connect add-ons', 403);
        const id = body.extensionId as ExtensionId;
        if (!EXTENSIONS.includes(id)) throw new ExtError('UNKNOWN_EXTENSION', 'Unknown add-on', 422);
        const origin = normaliseUrl(body.workspaceUrl);

        let encryptedKey: string | null = null;
        if (id === 'leadwise') {
          const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
          if (!apiKey) throw new ExtError('API_KEY_REQUIRED', 'A Leadwise API key is required', 422);
          // Prove the key works before storing it.
          await fetchLeadwisePage(origin, apiKey, 0, 1);
          encryptedKey = await encrypt(apiKey);
        }

        // The connection row comes first: the stored key points at it.
        const now = new Date().toISOString();
        const { error } = await svc.from('org_extensions').upsert({
          organisation_id: orgId,
          extension_id: id,
          enabled: true,
          workspace_url: origin,
          connected_by: userId,
          connected_at: now,
          updated_at: now,
        }, { onConflict: 'organisation_id,extension_id' });
        if (error) throw new ExtError('DB', error.message, 500);

        if (encryptedKey) {
          const { error: keyError } = await svc.from('extension_secrets').upsert(
            { organisation_id: orgId, extension_id: id, api_key_encrypted: encryptedKey, updated_at: now },
            { onConflict: 'organisation_id,extension_id' },
          );
          if (keyError) throw new ExtError('DB', keyError.message, 500);
        }
        return json({ ok: true });
      }

      case 'disconnect': {
        if (!isAdmin(role)) throw new ExtError('FORBIDDEN', 'Only admins can disconnect add-ons', 403);
        const id = body.extensionId as ExtensionId;
        if (!EXTENSIONS.includes(id)) throw new ExtError('UNKNOWN_EXTENSION', 'Unknown add-on', 422);
        const { error: keyError } = await svc.from('extension_secrets').delete().eq('organisation_id', orgId).eq('extension_id', id);
        if (keyError) throw new ExtError('DB', keyError.message, 500);
        const { error } = await svc.from('org_extensions')
          .update({ enabled: false, connected_by: null, connected_at: null, last_sync_at: null, last_sync_count: null, updated_at: new Date().toISOString() })
          .eq('organisation_id', orgId)
          .eq('extension_id', id);
        if (error) throw new ExtError('DB', error.message, 500);
        return json({ ok: true });
      }

      case 'leadwise_pipeline': {
        // Pipeline data is for people who already see Partnerships.
        if (!['super_admin', 'ceo', 'admin', 'manager'].includes(role)) throw new ExtError('FORBIDDEN', 'Not allowed', 403);
        const { data: ext } = await svc.from('org_extensions').select('enabled, workspace_url').eq('organisation_id', orgId).eq('extension_id', 'leadwise').maybeSingle();
        if (!ext?.enabled || !ext.workspace_url) throw new ExtError('NOT_CONNECTED', 'Leadwise is not connected', 409);
        const { data: secret } = await svc.from('extension_secrets').select('api_key_encrypted').eq('organisation_id', orgId).eq('extension_id', 'leadwise').maybeSingle();
        if (!secret) throw new ExtError('NOT_CONNECTED', 'Leadwise key is missing; reconnect it', 409);

        const { data, total } = await fetchLeadwise(ext.workspace_url, await decrypt(secret.api_key_encrypted));
        await svc.from('org_extensions').update({ last_sync_at: new Date().toISOString(), last_sync_count: total }).eq('organisation_id', orgId).eq('extension_id', 'leadwise');
        return json({ ok: true, pipeline: summarisePipeline(ext.workspace_url, data, total) });
      }

      default:
        throw new ExtError('UNKNOWN_ACTION', 'Unknown action', 400);
    }
  } catch (err) {
    if (err instanceof ExtError) return json({ ok: false, code: err.code, message: err.message }, err.httpStatus);
    console.error('[extensions] unexpected error:', err instanceof Error ? err.message : err);
    return json({ ok: false, code: 'INTERNAL', message: 'Unexpected server error' }, 500);
  }
});
