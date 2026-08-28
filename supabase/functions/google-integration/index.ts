/**
 * google-integration — Supabase Edge Function (Phase 2 backend)
 *
 * Routes:
 *   POST { action: 'auth_url' }                -> { authUrl }            (JWT required)
 *   GET  ?action=callback&code&state           -> 302 redirect to APP_URL (browser flow)
 *   POST { action: 'status' }                  -> connection status      (JWT required)
 *   POST { action: 'disconnect' }              -> removes credential     (JWT required)
 *   POST { action: 'sync_meeting', meetingId } -> Calendar+Meet sync     (JWT required)
 *
 * SECURITY:
 *   - Caller identity comes exclusively from the Supabase JWT (never from the
 *     request body). Pending/deactivated accounts are rejected.
 *   - Business data (meetings, participants) is accessed with the CALLER's JWT
 *     so every existing RLS policy applies unchanged.
 *   - The service-role client is used ONLY for the deny-all token vault
 *     (public.google_oauth_tokens), always scoped to the verified user_id.
 *   - Refresh tokens are AES-256-GCM encrypted at rest and never returned.
 */

import {
  GoogleIntegrationError,
  buildConsentUrl,
  createCalendarEventWithMeet,
  decryptSecret,
  encryptSecret,
  exchangeCodeForTokens,
  fetchUserEmail,
  getCredential,
  getFreshAccessToken,
  getRedirectUri,
  isGoogleConfigured,
  signState,
  updateCalendarEvent,
  verifyState
} from './google.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

function errorResponse(err: unknown): Response {
  if (err instanceof GoogleIntegrationError) {
    return json({ ok: false, code: err.code, message: err.message }, err.httpStatus);
  }
  console.error('[google-integration] unexpected error:', err instanceof Error ? err.message : err);
  return json({ ok: false, code: 'INTERNAL', message: 'Unexpected server error' }, 500);
}

/** Create a client that acts AS THE CALLER (RLS applies). */
function callerClient(req: Request) {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: req.headers.get('authorization') ?? '' } } }
  );
}

/** Service-role client restricted to the deny-all token vault. */
function vaultClient() {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );
}

async function requireUser(req: Request): Promise<{ userId: string; caller: ReturnType<typeof callerClient> }> {
  const caller = callerClient(req);
  const { data: userData, error } = await caller.auth.getUser();
  if (error || !userData?.user?.id) {
    throw new GoogleIntegrationError('UNAUTHENTICATED', 'Valid Supabase session required', 401);
  }
  const userId = userData.user.id;

  // Existing authorization rule: only active accounts may use integrations.
  const { data: profile, error: pErr } = await caller
    .from('profiles')
    .select('account_status')
    .eq('id', userId)
    .maybeSingle();
  if (pErr || !profile || profile.account_status !== 'active') {
    throw new GoogleIntegrationError('INACTIVE_USER', 'Account is not active', 403);
  }
  return { userId, caller };
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

async function handleSyncMeeting(userId: string, caller: ReturnType<typeof callerClient>, meetingId: string) {
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!meetingId || !uuidRe.test(meetingId)) {
    throw new GoogleIntegrationError('INVALID_MEETING', 'A valid meetingId is required', 422);
  }

  // RLS-scoped read: the caller must be able to see the meeting at all.
  const { data: meeting, error: mErr } = await caller.from('meetings').select('*').eq('id', meetingId).maybeSingle();
  if (mErr) throw new GoogleIntegrationError('FORBIDDEN', mErr.message, 403);
  if (!meeting) throw new GoogleIntegrationError('NOT_FOUND', 'Meeting not found or not accessible', 404);

  // Authorisation pre-check: only someone allowed to UPDATE the meeting may
  // sync it. Flip to 'pending' FIRST so an unauthorised caller can never cause
  // a Google-side write they couldn't record.
  const nowIso = new Date().toISOString();
  const { error: pendErr } = await caller
    .from('meetings')
    .update({ integration_status: 'pending', updated_at: nowIso })
    .eq('id', meetingId)
    .select('id');
  if (pendErr) throw new GoogleIntegrationError('FORBIDDEN', 'You are not allowed to modify this meeting', 403);

  const failMeeting = async (message: string, httpStatus: number, code: GoogleIntegrationError['code']) => {
    await caller.from('meetings')
      .update({ integration_status: 'failed', last_synced_at: nowIso, updated_at: new Date().toISOString() })
      .eq('id', meetingId);
    throw new GoogleIntegrationError(code, message, httpStatus);
  };

  if (!isGoogleConfigured()) {
    await failMeeting('Google integration is not configured on the server', 503, 'NOT_CONFIGURED');
  }
  if (!meeting.starts_at) {
    await failMeeting('Meeting has no canonical start time (starts_at missing)', 422, 'INVALID_MEETING');
  }

  // Participant emails (read under caller's JWT; RLS governs visibility).
  const { data: parts, error: pErr } = await caller
    .from('meeting_participants')
    .select('profiles!user_id(email)')
    .eq('meeting_id', meetingId);
  if (pErr) console.warn('[google-integration] participant lookup warning:', pErr.message);
  const attendeeEmails: string[] = [...new Set(
    (parts ?? [])
      .map((row: any) => row.profiles?.email)
      .filter((e: unknown): e is string => typeof e === 'string' && e.length > 3)
  )];

  const descriptionLines: string[] = [];
  if (meeting.summary) descriptionLines.push(meeting.summary);
  if (Array.isArray(meeting.agenda) && meeting.agenda.length > 0) {
    descriptionLines.push('', ...meeting.agenda.map((a: string) => `• ${a}`));
  }
  descriptionLines.push('', 'Scheduled via Sentio Mind.');

  try {
    const { accessToken } = await getFreshAccessToken(vaultClient(), userId);

    let result;
    if (meeting.google_calendar_event_id) {
      await updateCalendarEvent(accessToken, meeting.google_calendar_event_id, {
        title: meeting.title,
        startsAtIso: meeting.starts_at,
        durationMinutes: meeting.duration_minutes ?? 45,
        description: descriptionLines.join('\n'),
        attendeeEmails
      });
      result = {
        googleCalendarEventId: meeting.google_calendar_event_id,
        googleMeetConferenceId: meeting.google_meet_conference_id ?? null,
        googleMeetLink: meeting.meeting_link ?? null
      };
    } else {
      result = await createCalendarEventWithMeet(
        accessToken,
        {
          title: meeting.title,
          startsAtIso: meeting.starts_at,
          durationMinutes: meeting.duration_minutes ?? 45,
          description: descriptionLines.join('\n'),
          attendeeEmails
        },
        meetingId
      );
      if (!result.googleCalendarEventId) {
        throw new GoogleIntegrationError('GOOGLE_API_FAILED', 'Google did not return an event id', 502);
      }
    }

    // Persist real identifiers + synced state under the caller's authority.
    const { error: upErr } = await caller
      .from('meetings')
      .update({
        google_calendar_event_id: result.googleCalendarEventId,
        google_meet_conference_id: result.googleMeetConferenceId,
        ...(result.googleMeetLink ? { meeting_link: result.googleMeetLink } : {}),
        integration_status: 'synced',
        last_synced_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .eq('id', meetingId)
      .select('id');
    if (upErr) throw new GoogleIntegrationError('FORBIDDEN', `Could not save sync result: ${upErr.message}`, 403);

    return json({
      ok: true,
      meetingId,
      integrationStatus: 'synced',
      googleCalendarEventId: result.googleCalendarEventId,
      googleMeetConferenceId: result.googleMeetConferenceId,
      googleMeetLink: result.googleMeetLink
    });
  } catch (err) {
    if (err instanceof GoogleIntegrationError && ['NOT_CONFIGURED', 'INVALID_MEETING'].includes(err.code)) {
      // Configuration/validation problems are not credential failures.
      await caller.from('meetings').update({ integration_status: 'failed', updated_at: new Date().toISOString() }).eq('id', meetingId);
      throw err;
    }
    await failMeeting(
      err instanceof GoogleIntegrationError ? err.message : 'Google API request failed',
      err instanceof GoogleIntegrationError ? err.httpStatus : 502,
      err instanceof GoogleIntegrationError ? err.code : 'GOOGLE_API_FAILED'
    );
  }
}

async function handleCallback(url: URL): Promise<Response> {
  const appUrl = (Deno.env.get('APP_URL') ?? 'http://localhost:5174').replace(/\/$/, '');
  const oauthError = url.searchParams.get('error');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');

  if (oauthError) return Response.redirect(`${appUrl}/meetings?google=denied`, 302);
  if (!code || !state) return Response.redirect(`${appUrl}/meetings?google=invalid_response`, 302);

  const verified = await verifyState(state).catch(() => null);
  if (!verified) return Response.redirect(`${appUrl}/meetings?google=invalid_state`, 302);
  const { userId } = verified;

  try {
    const tokens = await exchangeCodeForTokens(code);
    if (!tokens.refresh_token) {
      return Response.redirect(`${appUrl}/meetings?google=no_refresh_token`, 302);
    }
    const googleEmail = await fetchUserEmail(tokens.access_token);
    const encrypted = await encryptSecret(tokens.refresh_token);

    const { error } = await vaultClient().from('google_oauth_tokens').upsert({
      user_id: userId,
      google_email: googleEmail,
      refresh_token_encrypted: encrypted,
      token_expiry: new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString(),
      connection_state: 'connected'
    }, { onConflict: 'user_id' });
    if (error) {
      console.error('[google-integration] credential store write failed:', error.message);
      return Response.redirect(`${appUrl}/meetings?google=storage_error`, 302);
    }
    return Response.redirect(`${appUrl}/meetings?google=connected`, 302);
  } catch (err) {
    console.error('[google-integration] callback failed:', err instanceof Error ? err.message : err);
    return Response.redirect(`${appUrl}/meetings?google=exchange_failed`, 302);
  }
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const url = new URL(req.url);
  try {
    if (req.method === 'GET' && url.searchParams.get('action') === 'callback') {
      return await handleCallback(url);
    }

    if (req.method !== 'POST') {
      return json({ ok: false, code: 'NOT_FOUND', message: 'Unsupported method' }, 404);
    }

    const body = await req.json().catch(() => ({}) as Record<string, unknown>);
    const action = String((body as any).action ?? '');

    // Connection status works even when OAuth is not yet configured.
    if (action === 'status') {
      const { userId } = await requireUser(req);
      const cred = await getCredential(vaultClient(), userId);
      if (!cred) return json({ ok: true, state: 'not_connected' });
      return json({
        ok: true,
        state: cred.connection_state === 'failed' ? 'connection_failed' : 'connected',
        googleEmail: cred.google_email
      });
    }

    if (action === 'disconnect') {
      const { userId } = await requireUser(req);
      const { error } = await vaultClient().from('google_oauth_tokens').delete().eq('user_id', userId);
      if (error) throw new GoogleIntegrationError('GOOGLE_API_FAILED', `Could not disconnect: ${error.message}`, 500);
      return json({ ok: true, state: 'not_connected' });
    }

    if (action === 'auth_url') {
      const { userId } = await requireUser(req);
      if (!isGoogleConfigured()) {
        return json({ ok: false, code: 'NOT_CONFIGURED', message: 'Google OAuth is not configured on the server. Set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_TOKEN_ENCRYPTION_KEY.' }, 503);
      }
      const state = await signState(userId);
      return json({ ok: true, authUrl: buildConsentUrl(state), redirectUri: getRedirectUri() });
    }

    if (action === 'sync_meeting') {
      const { userId, caller } = await requireUser(req);
      return await handleSyncMeeting(userId, caller, String((body as any).meetingId ?? ''));
    }

    return json({ ok: false, code: 'NOT_FOUND', message: `Unknown action: ${action}` }, 404);
  } catch (err) {
    return errorResponse(err);
  }
});
