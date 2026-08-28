import { supabase } from '../lib/supabase';

/**
 * Phase 2 frontend abstraction for the google-integration Edge Function.
 *
 * SECURITY: this module only ever receives connection status / event ids /
 * Meet URLs. Client secrets, refresh tokens and access tokens never leave the
 * Edge Function runtime.
 */

export type GoogleConnectionState = 'not_connected' | 'connected' | 'connection_failed';

export interface GoogleConnectionInfo {
  state: GoogleConnectionState;
  googleEmail?: string;
}

export interface ConnectGoogleResult {
  authUrl: string;
  redirectUri: string;
}

export interface SyncMeetingToGoogleResult {
  meetingId: string;
  integrationStatus: 'synced';
  googleCalendarEventId: string;
  googleMeetConferenceId: string | null;
  googleMeetLink: string | null;
}

export type GoogleIntegrationErrorCode =
  | 'NOT_CONFIGURED'
  | 'UNAUTHENTICATED'
  | 'INACTIVE_USER'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'INVALID_STATE'
  | 'OAUTH_EXCHANGE_FAILED'
  | 'GOOGLE_CONNECTION_FAILED'
  | 'GOOGLE_API_FAILED'
  | 'INVALID_MEETING'
  | 'INTERNAL'
  | 'REQUEST_FAILED';

export class GoogleIntegrationError extends Error {
  constructor(public code: GoogleIntegrationErrorCode, message: string) {
    super(message);
    this.name = 'GoogleIntegrationError';
  }
}

const FN = 'google-integration';

async function invokeAction<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(FN, { body });
  if (error) {
    // FunctionsHttpError carries the function's JSON response in context.
    const ctx = (error as any)?.context;
    let code: GoogleIntegrationErrorCode = 'REQUEST_FAILED';
    let message = error.message;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const payload = await ctx.json();
        if (payload?.code) code = payload.code;
        if (payload?.message) message = payload.message;
      } catch {
        /* keep defaults */
      }
    }
    throw new GoogleIntegrationError(code, message);
  }
  return data as T;
}

/** Step 1 of connecting: obtain the Google consent URL and open/redirect to it. */
export async function connectGoogle(): Promise<ConnectGoogleResult> {
  const res = await invokeAction<{ ok: boolean; authUrl: string; redirectUri: string }>({ action: 'auth_url' });
  if (!res?.authUrl) throw new GoogleIntegrationError('REQUEST_FAILED', 'No authorization URL returned');
  return { authUrl: res.authUrl, redirectUri: res.redirectUri };
}

/** Current stored connection state for the signed-in user. */
export async function getGoogleConnectionStatus(): Promise<GoogleConnectionInfo> {
  const res = await invokeAction<{ ok: boolean; state: GoogleConnectionState; googleEmail?: string }>({ action: 'status' });
  return { state: res.state, googleEmail: res.googleEmail };
}

/** Removes the stored Google credential server-side. */
export async function disconnectGoogle(): Promise<GoogleConnectionInfo> {
  const res = await invokeAction<{ ok: boolean; state: GoogleConnectionState }>({ action: 'disconnect' });
  return { state: res.state };
}

/**
 * Creates or updates the Google Calendar event (+ real Meet conference) for a
 * Sentio Mind meeting. Server-side the caller's JWT enforces every RLS rule;
 * on failure the meeting's integration_status is set to 'failed'.
 */
export async function syncMeetingToGoogle(meetingId: string): Promise<SyncMeetingToGoogleResult> {
  const res = await invokeAction<{
    ok: boolean;
    meetingId: string;
    integrationStatus: 'synced';
    googleCalendarEventId: string;
    googleMeetConferenceId: string | null;
    googleMeetLink: string | null;
  }>({ action: 'sync_meeting', meetingId });

  return {
    meetingId: res.meetingId,
    integrationStatus: res.integrationStatus,
    googleCalendarEventId: res.googleCalendarEventId,
    googleMeetConferenceId: res.googleMeetConferenceId,
    googleMeetLink: res.googleMeetLink
  };
}

export const googleIntegrationService = {
  connectGoogle,
  getGoogleConnectionStatus,
  disconnectGoogle,
  syncMeetingToGoogle
};
