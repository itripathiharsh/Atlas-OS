/**
 * Server-side helpers for the google-integration Edge Function.
 *
 * SECURITY INVARIANTS:
 *   - GOOGLE_CLIENT_SECRET, refresh tokens and the encryption key live ONLY in
 *     this server runtime (Supabase secrets). Nothing here is ever returned to
 *     a client.
 *   - Refresh tokens are encrypted at rest with AES-256-GCM before being stored
 *     in public.google_oauth_tokens (deny-all RLS; service-role access only,
 *     always scoped to the JWT-verified caller's user_id).
 */

export interface GoogleTokensResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
}

export class GoogleIntegrationError extends Error {
  constructor(
    public code:
      | 'NOT_CONFIGURED'
      | 'UNAUTHENTICATED'
      | 'INACTIVE_USER'
      | 'FORBIDDEN'
      | 'NOT_FOUND'
      | 'INVALID_STATE'
      | 'OAUTH_EXCHANGE_FAILED'
      | 'GOOGLE_CONNECTION_FAILED'
      | 'GOOGLE_API_FAILED'
      | 'INVALID_MEETING',
    message: string,
    public httpStatus = 400
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export function getGoogleClientId(): string | null {
  return Deno.env.get('GOOGLE_CLIENT_ID') ?? null;
}

export function getGoogleClientSecret(): string | null {
  return Deno.env.get('GOOGLE_CLIENT_SECRET') ?? null;
}

export function isGoogleConfigured(): boolean {
  const encKey = Deno.env.get('GOOGLE_TOKEN_ENCRYPTION_KEY');
  return Boolean(getGoogleClientId() && getGoogleClientSecret() && encKey);
}

function getAppUrl(): string {
  return (Deno.env.get('APP_URL') ?? 'http://localhost:5174').replace(/\/$/, '');
}

export function getRedirectUri(): string {
  const override = Deno.env.get('GOOGLE_REDIRECT_URI');
  if (override) return override;
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
  return `${supabaseUrl}/functions/v1/google-integration?action=callback`;
}

// ---------------------------------------------------------------------------
// base64url (no external deps)
// ---------------------------------------------------------------------------

export function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

// ---------------------------------------------------------------------------
// AES-256-GCM encryption for refresh tokens at rest
// ---------------------------------------------------------------------------

async function importAesKey(): Promise<CryptoKey> {
  const rawB64 = Deno.env.get('GOOGLE_TOKEN_ENCRYPTION_KEY');
  if (!rawB64) throw new GoogleIntegrationError('NOT_CONFIGURED', 'GOOGLE_TOKEN_ENCRYPTION_KEY is not set', 503);
  const raw = base64UrlToBytes(rawB64);
  if (raw.length !== 32) {
    throw new GoogleIntegrationError('NOT_CONFIGURED', 'GOOGLE_TOKEN_ENCRYPTION_KEY must be 32 bytes (base64url)', 503);
  }
  return crypto.subtle.importKey('raw', raw as unknown as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** Returns "v1.<iv_base64url>.<ciphertext_base64url>" */
export async function encryptSecret(plaintext: string): Promise<string> {
  const key = await importAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, utf8(plaintext) as unknown as BufferSource);
  return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ct))}`;
}

export async function decryptSecret(stored: string): Promise<string> {
  const parts = stored.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') {
    throw new GoogleIntegrationError('GOOGLE_CONNECTION_FAILED', 'Stored credential has unknown format', 502);
  }
  const key = await importAesKey();
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64UrlToBytes(parts[1]) as unknown as BufferSource },
    key,
    base64UrlToBytes(parts[2]) as unknown as BufferSource
  );
  return new TextDecoder().decode(pt);
}

// ---------------------------------------------------------------------------
// OAuth state signing (CSRF protection without a state store)
// ---------------------------------------------------------------------------

async function hmacKey(): Promise<CryptoKey> {
  // Derive the signing key from material that already exists server-side.
  const secret = `${getGoogleClientSecret() ?? ''}|${Deno.env.get('GOOGLE_TOKEN_ENCRYPTION_KEY') ?? ''}|state`;
  if (!getGoogleClientSecret()) {
    throw new GoogleIntegrationError('NOT_CONFIGURED', 'Google OAuth is not configured', 503);
  }
  return crypto.subtle.importKey(
    'raw',
    utf8(secret) as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

/** Signed, short-lived state binding the consent flow to the initiating user. */
export async function signState(userId: string, ttlSeconds = 600): Promise<string> {
  const key = await hmacKey();
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${userId}.${exp}`;
  const sig = await crypto.subtle.sign('HMAC', key, utf8(payload) as unknown as BufferSource);
  return `${payload}.${bytesToBase64Url(new Uint8Array(sig))}`;
}

export async function verifyState(state: string): Promise<{ userId: string } | null> {
  const key = await hmacKey();
  const parts = state.split('.');
  if (parts.length !== 3) return null;
  const [userId, expRaw, sig] = parts;
  const exp = parseInt(expRaw, 10);
  if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return null;
  const ok = await crypto.subtle.verify('HMAC', key, base64UrlToBytes(sig) as unknown as BufferSource, utf8(`${userId}.${expRaw}`) as unknown as BufferSource);
  return ok ? { userId } : null;
}

// ---------------------------------------------------------------------------
// Google OAuth endpoints
// ---------------------------------------------------------------------------

export const GOOGLE_SCOPE = 'openid email https://www.googleapis.com/auth/calendar.events';

export function buildConsentUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: getGoogleClientId() ?? '',
    redirect_uri: getRedirectUri(),
    response_type: 'code',
    scope: GOOGLE_SCOPE,
    access_type: 'offline',          // required to receive a refresh_token
    prompt: 'consent',               // force refresh_token issuance on re-connect
    include_granted_scopes: 'true',
    state
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeCodeForTokens(code: string): Promise<GoogleTokensResponse> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: getGoogleClientId() ?? '',
      client_secret: getGoogleClientSecret() ?? '',
      redirect_uri: getRedirectUri(),
      grant_type: 'authorization_code'
    })
  });
  if (!res.ok) {
    throw new GoogleIntegrationError('OAUTH_EXCHANGE_FAILED', `Token exchange failed (${res.status})`, 502);
  }
  return res.json();
}

async function refreshAccessToken(refreshToken: string): Promise<GoogleTokensResponse> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: getGoogleClientId() ?? '',
      client_secret: getGoogleClientSecret() ?? '',
      grant_type: 'refresh_token'
    })
  });
  if (!res.ok) {
    // 400 invalid_grant => user revoked access or token invalidated.
    throw new GoogleIntegrationError('GOOGLE_CONNECTION_FAILED', `Google rejected the stored credential (${res.status})`, 401);
  }
  return res.json();
}

export async function fetchUserEmail(accessToken: string): Promise<string> {
  const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!res.ok) throw new GoogleIntegrationError('OAUTH_EXCHANGE_FAILED', `Could not read Google account email (${res.status})`, 502);
  const info = await res.json();
  return String(info?.email ?? '');
}

// ---------------------------------------------------------------------------
// Vault access — service-role ONLY, always scoped to the verified user_id
// ---------------------------------------------------------------------------

export interface StoredGoogleCredential {
  user_id: string;
  google_email: string;
  refresh_token_encrypted: string;
  token_expiry: string | null;
  connection_state: 'connected' | 'failed';
}

export type ServiceClient = {
  from: (table: string) => any;
};

export async function getCredential(serviceClient: ServiceClient, userId: string): Promise<StoredGoogleCredential | null> {
  const { data, error } = await serviceClient
    .from('google_oauth_tokens')
    .select('user_id, google_email, refresh_token_encrypted, token_expiry, connection_state')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new GoogleIntegrationError('GOOGLE_API_FAILED', `Credential store unavailable: ${error.message}`, 500);
  return data ?? null;
}

/**
 * Returns a fresh Google access token for the user, transparently refreshing
 * (and persisting rotation / failure state) as needed. Never logs or returns
 * the refresh token itself.
 */
export async function getFreshAccessToken(serviceClient: ServiceClient, userId: string): Promise<{ accessToken: string; googleEmail: string }> {
  const cred = await getCredential(serviceClient, userId);
  if (!cred) throw new GoogleIntegrationError('GOOGLE_CONNECTION_FAILED', 'Google account is not connected', 409);

  let refreshToken: string;
  try {
    refreshToken = await decryptSecret(cred.refresh_token_encrypted);
  } catch {
    await markConnectionFailed(serviceClient, userId);
    throw new GoogleIntegrationError('GOOGLE_CONNECTION_FAILED', 'Stored Google credential could not be decrypted', 401);
  }

  const expMs = cred.token_expiry ? new Date(cred.token_expiry).getTime() : 0;
  if (Number.isFinite(expMs) && expMs - 60_000 > Date.now()) {
    // Reuse unexpired access token is intentionally NOT possible: we never
    // persist access tokens. Refresh cheaply instead (documented trade-off).
  }

  let tokens: GoogleTokensResponse;
  try {
    tokens = await refreshAccessToken(refreshToken);
  } catch (err) {
    await markConnectionFailed(serviceClient, userId);
    throw err instanceof GoogleIntegrationError ? err : new GoogleIntegrationError('GOOGLE_CONNECTION_FAILED', 'Could not refresh Google credential', 401);
  }

  const expiryIso = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString();
  const patch: Record<string, unknown> = { connection_state: 'connected', token_expiry: expiryIso };
  if (tokens.refresh_token) {
    // Google rotates refresh tokens in rare cases — persist encrypted.
    patch.refresh_token_encrypted = await encryptSecret(tokens.refresh_token);
  }
  await serviceClient.from('google_oauth_tokens').update(patch).eq('user_id', userId);

  return { accessToken: tokens.access_token, googleEmail: cred.google_email };
}

export async function markConnectionFailed(serviceClient: ServiceClient, userId: string): Promise<void> {
  await serviceClient.from('google_oauth_tokens').update({ connection_state: 'failed' }).eq('user_id', userId);
}

// ---------------------------------------------------------------------------
// Calendar API (Meet is provisioned via conferenceData — no separate Meet API)
// ---------------------------------------------------------------------------

function toRfc3339(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) {
    throw new GoogleIntegrationError('INVALID_MEETING', `Invalid start time: ${iso}`, 422);
  }
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export interface CalendarEventInput {
  title: string;
  startsAtIso: string;
  durationMinutes: number;
  description?: string;
  attendeeEmails: string[];
}

export interface CalendarEventResult {
  googleCalendarEventId: string;
  googleMeetConferenceId: string | null;
  googleMeetLink: string | null;
}

interface GEvent {
  id?: string;
  hangoutLink?: string;
  conferenceData?: {
    conferenceId?: string;
    entryPoints?: { entryPointType: string; uri?: string }[];
  };
}

function extractMeet(ev: GEvent): { conferenceId: string | null; meetLink: string | null } {
  const videoEntry = ev.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video');
  return {
    conferenceId: ev.conferenceData?.conferenceId ?? null,
    meetLink: videoEntry?.uri ?? ev.hangoutLink ?? null
  };
}

async function callCalendar(
  method: 'POST' | 'PATCH' | 'DELETE',
  path: string,
  accessToken: string,
  body?: unknown
): Promise<Response> {
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events${path}${method === 'POST' ? '?conferenceDataVersion=1&sendUpdates=all' : ''}`;
  return fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
}

export async function createCalendarEventWithMeet(
  accessToken: string,
  input: CalendarEventInput,
  idempotencyKey: string
): Promise<CalendarEventResult> {
  const endIso = new Date(new Date(input.startsAtIso).getTime() + input.durationMinutes * 60_000).toISOString();
  const body = {
    summary: input.title,
    description: input.description ?? '',
    start: { dateTime: toRfc3339(input.startsAtIso), timeZone: 'UTC' },
    end: { dateTime: toRfc3339(endIso), timeZone: 'UTC' },
    attendees: input.attendeeEmails.map((email) => ({ email })),
    conferenceData: {
      createRequest: {
        requestId: `sentio-${idempotencyKey}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' }
      }
    }
  };

  const res = await callCalendar('POST', '', accessToken, body);
  if (!res.ok) {
    throw new GoogleIntegrationError('GOOGLE_API_FAILED', `Google Calendar event creation failed (${res.status})`, 502);
  }
  const ev: GEvent = await res.json();
  const meet = extractMeet(ev);
  return {
    googleCalendarEventId: ev.id ?? '',
    googleMeetConferenceId: meet.conferenceId,
    googleMeetLink: meet.meetLink
  };
}

export async function updateCalendarEvent(
  accessToken: string,
  eventId: string,
  input: Omit<CalendarEventInput, never>
): Promise<void> {
  const endIso = new Date(new Date(input.startsAtIso).getTime() + input.durationMinutes * 60_000).toISOString();
  const body = {
    summary: input.title,
    description: input.description ?? '',
    start: { dateTime: toRfc3339(input.startsAtIso), timeZone: 'UTC' },
    end: { dateTime: toRfc3339(endIso), timeZone: 'UTC' },
    attendees: input.attendeeEmails.map((email) => ({ email }))
  };
  const res = await callCalendar('PATCH', `/${encodeURIComponent(eventId)}`, accessToken, body);
  if (!res.ok) throw new GoogleIntegrationError('GOOGLE_API_FAILED', `Google Calendar event update failed (${res.status})`, 502);
}

export async function deleteCalendarEvent(accessToken: string, eventId: string): Promise<void> {
  const res = await callCalendar('DELETE', `/${encodeURIComponent(eventId)}`, accessToken);
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new GoogleIntegrationError('GOOGLE_API_FAILED', `Google Calendar event deletion failed (${res.status})`, 502);
  }
}
