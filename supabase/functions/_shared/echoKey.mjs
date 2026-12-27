/**
 * Whose AI key Atlas Echo uses, and how much of it. One copy of the logic, used by the hosted Edge Functions
 * (atlas-echo, nexus-ai) and by the local server (scripts/local-supabase-server.mjs).
 *
 * rpc(name, args) must run as the service role. userId comes from the session, never from the request.
 * env: { sharedKey, encryptionKey, apiUrl? }
 */
export const GROQ_URL = 'https://api.groq.com';

export class EchoKeyError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/* ---------- Keeping the key safe (AES-256-GCM). The company is part of the lock, so a key cannot be moved to another one. ---------- */
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const text = (s) => new TextEncoder().encode(s);
async function lock(env) {
  let bytes = new Uint8Array();
  try { bytes = Uint8Array.from(atob(env.encryptionKey || ''), (c) => c.charCodeAt(0)); } catch { /* reported below */ }
  if (bytes.length !== 32) throw new EchoKeyError('NOT_CONFIGURED', 'This server cannot keep keys safe yet. EXTENSIONS_ENCRYPTION_KEY is missing.', 503);
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function lockKey(key, org, env) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const out = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text(`echo:${org}`) }, await lock(env), text(key));
  return `v1.${b64url(iv)}.${b64url(new Uint8Array(out))}`;
}
export async function unlockKey(stored, org, env) {
  const by = await lock(env);
  try {
    const [v, iv, ct] = String(stored || '').split('.');
    if (v !== 'v1') throw new Error('format');
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64url(iv), additionalData: text(`echo:${org}`) }, by, fromB64url(ct)));
  } catch {
    throw new EchoKeyError('KEY_UNREADABLE', 'The saved API key cannot be read any more. An admin has to add it again in Add-ons, Configure Echo.', 409);
  }
}

/* ---------- Choosing the key for one question ---------- */
const reached = (used, daily, monthly) => (Number(used.today_tokens) >= Number(daily) ? 'today' : Number(used.month_chats) >= Number(monthly) ? 'this month' : null);

/**
 * { key, own, org, encrypted } for a question, or { needsKey: true } when there is no key at all.
 * A company with its own key never falls back to the owner's key: that would move its bill without anyone knowing.
 */
export async function pickKey({ userId, rpc, env }) {
  const me = await rpc('echo_access', { p_user: userId });
  if (!me) throw new EchoKeyError('INACTIVE', 'Account is not active.', 403);
  if (!me.on) throw new EchoKeyError('SWITCHED_OFF', 'Atlas Echo is switched off for your company. An admin can turn it on in Add-ons.', 403);
  const own = me.key ? await unlockKey(me.key.encrypted, me.org, env) : null;
  if (!own && (!env.sharedKey || !me.maximum.included)) return { needsKey: true };

  const max = !own && reached(me.used_owner_key, me.maximum.daily_tokens, me.maximum.monthly_chats);
  if (max) throw new EchoKeyError('MAXIMUM', `Your company has used all of the Echo that is included for ${max}. An admin can add your company's own API key in Add-ons, Configure Echo.`, 429);
  const ownLimit = reached(own ? me.used_own_key : me.used_owner_key, me.limits.daily_tokens, me.limits.monthly_chats);
  if (ownLimit) throw new EchoKeyError('LIMIT', `Your company has reached the Echo limit it set for ${ownLimit}. An admin can change it in Add-ons, Configure Echo.`, 429);
  return { key: own || env.sharedKey, own: Boolean(own), org: me.org, encrypted: me.key?.encrypted };
}

/** Writes down what one question used. The limits count these rows, so only the server may write them. */
export async function recordUse(rpc, userId, u) {
  await rpc('echo_record_use', {
    p_user: userId, p_kind: u.kind, p_conversation: /^[0-9a-f-]{36}$/i.test(u.conversationId ?? '') ? u.conversationId : null, p_ms: u.ms ?? null,
    p_prompt_tokens: u.promptTokens ?? 0, p_completion_tokens: u.completionTokens ?? 0, p_tokens: u.tokens ?? 0, p_cost: u.cost ?? 0, p_model: u.model ?? null,
    p_own_key: Boolean(u.own), p_error_code: u.errorCode ?? null, p_error: u.error ?? null,
  }).catch((err) => console.error('[echo] usage was not written down:', err?.message));
}

/** Groq answered 401: say so in plain words, and remember it when it was the company's own key. */
export async function keyRefused(picked, rpc) {
  if (picked.own) await rpc('echo_key_refused', { p_org: picked.org, p_key_encrypted: picked.encrypted }).catch(() => {});
  return new EchoKeyError('KEY_REFUSED', picked.own
    ? 'Groq does not accept your company\'s API key any more. An admin can add a new one in Add-ons, Configure Echo.'
    : 'Echo cannot answer right now. The owner of Atlas has to renew the API key.', 502);
}

/* ---------- The API key page ---------- */
async function testKey(key, env) {
  let res;
  try {
    res = await fetch(`${env.apiUrl || GROQ_URL}/openai/v1/models`, { headers: { Authorization: `Bearer ${key}` }, redirect: 'manual', signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new EchoKeyError('UNREACHABLE', 'Groq is not answering, so the key could not be tested. Nothing was saved. Please try again.', 502);
  }
  await res.body?.cancel();
  if (res.status === 403) throw new EchoKeyError('NOT_ALLOWED', 'Groq knows this key but does not allow it here. Check in Groq that your account and the key are active.', 422);
  if (res.status === 401) throw new EchoKeyError('KEY_REFUSED', 'Groq does not accept this key. Copy it again from Groq and make sure nothing is missing.', 422);
  if (!res.ok) throw new EchoKeyError('UNREACHABLE', 'Groq could not test the key just now. Nothing was saved. Please try again in a minute.', 502);
}

export const isKeyAction = (action) => ['key_status', 'key_save', 'key_remove'].includes(action);

/** What an admin sees and does with the key. The key itself is never sent back. */
export async function handleEchoKey({ userId, body, rpc, env }) {
  const me = await rpc('echo_access', { p_user: userId });
  if (!me?.admin) throw new EchoKeyError('FORBIDDEN', 'Only an admin can see or change the API key.', 403);

  if (body.action === 'key_save') {
    const key = String(body.apiKey ?? '').trim();
    if (!/^[\x21-\x7e]{20,300}$/.test(key)) throw new EchoKeyError('INVALID', 'That does not look like an API key. Paste the whole key, without spaces.', 422);
    await lock(env); // Before the key is sent anywhere.
    await testKey(key, env);
    await rpc('echo_save_key', { p_user: userId, p_key_encrypted: await lockKey(key, me.org, env), p_last4: key.slice(-4) });
    return handleEchoKey({ userId, body: { action: 'key_status' }, rpc, env });
  }
  if (body.action === 'key_remove') {
    await rpc('echo_remove_key', { p_user: userId });
    return handleEchoKey({ userId, body: { action: 'key_status' }, rpc, env });
  }
  const { encrypted: _hidden, ...own } = me.key ?? {};
  return {
    own: me.key ? own : null,
    included: Boolean(env.sharedKey) && me.maximum.included,
    owner_key: Boolean(env.sharedKey),
    maximum: { daily_tokens: me.maximum.daily_tokens, monthly_chats: me.maximum.monthly_chats },
    used: me.key ? me.used_own_key : me.used_owner_key,
  };
}
