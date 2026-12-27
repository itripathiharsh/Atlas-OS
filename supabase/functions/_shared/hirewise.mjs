/**
 * The link between Atlas and Hirewise. One copy of the logic, used by the hosted Edge Function
 * (supabase/functions/hirewise) and by the local server (scripts/local-supabase-server.mjs).
 *
 * rpc(name, args) must run as the service role: every permission is checked here or in the database first.
 * env: { url, provisionSecret, encryptionKey, allowLocal }
 */
export class HirewiseError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/* ---------- Keeping the key safe (AES-256-GCM) ---------- */
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function aesKey(env) {
  const bytes = env.encryptionKey ? Uint8Array.from(atob(env.encryptionKey), (c) => c.charCodeAt(0)) : new Uint8Array();
  if (bytes.length !== 32) throw new HirewiseError('NOT_CONFIGURED', 'This server is not set up to connect add-ons yet. EXTENSIONS_ENCRYPTION_KEY is missing.', 503);
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function encrypt(plain, env) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return `v1.${b64url(iv)}.${b64url(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), new TextEncoder().encode(plain))))}`;
}
async function decrypt(stored, env) {
  const [v, iv, ct] = String(stored || '').split('.');
  try {
    if (v !== 'v1') throw new Error('format');
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv) }, await aesKey(env), fromB64url(ct)));
  } catch (e) {
    if (e instanceof HirewiseError) throw e;
    throw new HirewiseError('RECONNECT', 'The saved key cannot be read any more. Ask an admin to connect Hirewise again.', 409);
  }
}

/* ---------- Talking to Hirewise ---------- */
export function cleanUrl(raw, env) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw new HirewiseError('INVALID_URL', 'Enter the full Hirewise address, starting with https://', 422); }
  const local = env.allowLocal && u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
  if (u.protocol !== 'https:' && !local) throw new HirewiseError('INVALID_URL', 'The Hirewise address has to start with https://', 422);
  return u.origin;
}

async function call(origin, key, method, path, body) {
  let res;
  try {
    res = await fetch(origin + path, {
      method,
      redirect: 'manual',
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new HirewiseError('UNREACHABLE', 'Hirewise is not answering right now. Nothing is lost: Atlas tries again on its own.', 502);
  }
  const out = await res.json().catch(() => null);
  if (res.ok && out) return out;
  if (res.status === 401) throw new HirewiseError('KEY_REFUSED', 'Hirewise does not accept the saved key any more. Ask an admin to connect it again.', 409);
  if (res.status === 403) throw new HirewiseError('NOT_ALLOWED', 'Hirewise is only for HR, the CEO and the hiring managers of a job.', 403);
  if (res.status === 503 && out?.error?.code === 'NOT_CONFIGURED') throw new HirewiseError('NOT_CONFIGURED', 'Hirewise is not set up to be connected from Atlas yet. HIREWISE_PROVISION_SECRET is missing there.', 503);
  throw new HirewiseError('HIREWISE_ERROR', 'Hirewise could not answer. Please try again in a moment.', 502);
}

/** "₹32–45 LPA" -> { salary_min_lpa: 32, salary_max_lpa: 45 }. Null when it says something else. */
export function readPay(text) {
  const m = /^\s*₹?\s*(\d+(?:\.\d+)?)\s*(?:(?:-|–|—|to)\s*₹?\s*(\d+(?:\.\d+)?)\s*)?(?:LPA|lakhs?(?: a year)?)\s*$/i.exec(text || '');
  if (!m) return null;
  const [min, max] = [Number(m[1]), Number(m[2] || m[1])];
  return max >= min ? { salary_min_lpa: min, salary_max_lpa: max } : null;
}

function jobForHirewise({ pay_range, description, ...job }) {
  const pay = readPay(pay_range);
  // Pay written in some other way is kept in the text, so nothing is lost.
  const text = [description, pay_range?.trim() && !pay ? `Pay: ${pay_range.trim()}` : null].filter(Boolean).join('\n\n');
  return { ...job, description: text, ...pay };
}

/** Sends what is waiting and brings back where everyone stands. False when someone else is already on it. */
export async function syncCompany(org, { rpc, env, everySeconds = 0 }) {
  const out = await rpc('hirewise_start_sync', { p_org: org, p_every_seconds: everySeconds });
  if (!out) return false;
  try {
    const { url, key, people, jobs, candidates } = out;
    const got = await call(cleanUrl(url, env), await decrypt(key, env), 'POST', '/api/v1/atlas/sync', { people, jobs: jobs.map(jobForHirewise), candidates });
    await rpc('hirewise_finish_sync', { p_org: org, p_sent: { candidates }, p_got: got.data });
    return true;
  } catch (e) {
    const known = e instanceof HirewiseError;
    if (!known) console.error('[hirewise] sync failed:', e?.message || e);
    await rpc('hirewise_sync_failed', { p_org: org, p_message: known ? e.message : 'The last update from Hirewise did not work. Atlas tries again on its own.' });
    throw e;
  }
}

export async function syncEveryCompany({ rpc, env, everySeconds = 20 }) {
  let done = 0;
  for (const org of await rpc('hirewise_companies', {})) {
    try { if (await syncCompany(org, { rpc, env, everySeconds })) done++; } catch { /* saved with the company; the next one still gets its turn */ }
  }
  return done;
}

/** One request from a signed-in person. userId comes from their session, never from the request itself. */
export async function handleHirewise({ userId, body, rpc, env }) {
  const me = await rpc('hirewise_caller', { p_user: userId });
  if (!me?.staff) throw new HirewiseError('FORBIDDEN', 'Hirewise is only for people who work here.', 403);
  if (!me.addon) throw new HirewiseError('SWITCHED_OFF', 'Hirewise is switched off. An admin can turn it on in Add-ons.', 403);
  const needAdmin = () => { if (!me.admin) throw new HirewiseError('FORBIDDEN', 'Only an admin can do this.', 403); };
  const connection = () => rpc('hirewise_connection', { p_org: me.org });

  switch (body?.action) {
    case 'connect': {
      needAdmin();
      let origin, key, workspace, careers = null;
      if (body.apiKey) {
        origin = cleanUrl(body.workspaceUrl, env);
        key = String(body.apiKey).trim();
        workspace = (await call(origin, key, 'GET', '/api/v1/me')).data?.organisation?.id;
        if (!workspace) throw new HirewiseError('HIREWISE_ERROR', 'That address answered, but not like Hirewise does.', 502);
      } else {
        if (!env.url || !env.provisionSecret) throw new HirewiseError('NEEDS_KEY', 'Enter your Hirewise address and API key.', 422);
        origin = cleanUrl(env.url, env);
        await aesKey(env); // Before a workspace is made whose key we could not keep.
        const res = await call(origin, env.provisionSecret, 'POST', '/api/v1/atlas/workspace', { ref: me.org, name: me.org_name });
        ({ api_key: key, workspace_id: workspace, careers_url: careers } = res.data);
      }
      await rpc('hirewise_save_connection', { p_org: me.org, p_user: userId, p_url: origin, p_workspace: workspace, p_key_encrypted: await encrypt(key, env), p_careers_url: careers });
      await syncCompany(me.org, { rpc, env });
      return { ok: true };
    }
    case 'disconnect':
      needAdmin();
      await rpc('hirewise_disconnect', { p_org: me.org });
      return { ok: true };
    case 'sync':
      await syncCompany(me.org, { rpc, env, everySeconds: 2 });
      return { ok: true };
    case 'open': {
      if (!me.can_open) throw new HirewiseError('NOT_ALLOWED', 'Hirewise is only for HR, the CEO and the hiring managers of a job.', 403);
      // First bring access up to date: someone may have become a hiring manager a moment ago.
      await syncCompany(me.org, { rpc, env });
      const saved = await connection();
      if (!saved) throw new HirewiseError('NOT_CONNECTED', 'Hirewise is not connected yet. Ask an admin to connect it.', 409);
      const res = await call(cleanUrl(saved.url, env), await decrypt(saved.key, env), 'POST', '/api/v1/atlas/sign-in', { email: me.email, next: body.next });
      return { ok: true, url: res.data.url };
    }
    default:
      throw new HirewiseError('UNKNOWN_ACTION', 'Unknown action', 400);
  }
}
