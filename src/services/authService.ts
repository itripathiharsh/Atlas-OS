import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { AccountStatus, ProfileRow, UserRole } from '../types/database';

/**
 * ==========================================================================
 * ATLAS AUTHENTICATION SERVICE — SINGLE SOURCE OF AUTHENTICATION TRUTH
 * ==========================================================================
 *
 * Authoritative identity  : the Supabase Auth session (`supabase.auth`).
 * Authoritative role      : `profiles.role`, read back for the authenticated
 *                           user id, enforced by database RLS + triggers.
 * Authoritative status    : `profiles.account_status`, same source.
 *
 * localStorage is NEVER consulted to decide whether somebody is signed in,
 * who they are, what role they hold, or whether their account is active.
 * The only thing this module does with localStorage is *delete* legacy keys.
 */

/**
 * Keys written by the previous (insecure) client-side session implementation.
 * Nothing reads them any more; they are purged on every auth resolution and on
 * sign-out so a hand-crafted object can never linger and confuse the app.
 */
const LEGACY_SESSION_KEYS = ['atlas_active_user', 'nexus_active_user', 'atlas_demo_role'];

export const AUTH_NOT_CONFIGURED_MESSAGE =
  'Authentication is unavailable: this workspace is not connected to Supabase. ' +
  'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then reload.';

export const AUTH_PROFILE_MISSING_MESSAGE =
  'Your workspace profile could not be loaded. An administrator must provision your ' +
  'account before you can sign in.';

/**
 * Fields a user may never set on themselves from the client. Role, account
 * status and org placement are administrative decisions made through
 * `usersService` (admin-only) and guarded by database policy.
 */
const PRIVILEGED_PROFILE_FIELDS = [
  'id',
  'email',
  'role',
  'account_status',
  'lifecycle_status',
  'department_id',
  'team_id',
  'manager_id',
  'title',
  'joined_date',
  'work_hours',
  'created_at'
] as const;

/** Result of resolving "who is signed in right now?" against Supabase. */
export type AuthResolution =
  | { state: 'unconfigured' }
  | { state: 'unauthenticated' }
  | { state: 'profile_missing'; userId: string; email: string }
  | { state: 'authenticated'; profile: ProfileRow };

const VALID_ROLES: UserRole[] = [
  'super_admin',
  'ceo',
  'admin',
  'hr',
  'manager',
  'team_lead',
  'employee',
  'intern',
  'guest'
];
const VALID_STATUSES: AccountStatus[] = ['pending', 'active', 'rejected', 'deactivated'];

/**
 * Normalise a `profiles` row coming off the database.
 *
 * Role and account status are taken *only* from the row. Anything unexpected
 * fails closed (`employee` / `pending`) — we never infer privilege from an
 * email address, from user metadata, or from any client-controlled value.
 */
function normalizeProfile(row: any): ProfileRow {
  const role: UserRole = VALID_ROLES.includes(row?.role) ? row.role : 'employee';
  const accountStatus: AccountStatus = VALID_STATUSES.includes(row?.account_status)
    ? row.account_status
    : 'pending';

  return {
    ...row,
    role,
    account_status: accountStatus,
    skills: Array.isArray(row?.skills) ? row.skills : []
  } as ProfileRow;
}

function purgeLegacyLocalSession(): void {
  try {
    for (const key of LEGACY_SESSION_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    /* storage unavailable — nothing to purge */
  }
}

/** True for retryable transport failures, as opposed to "you are not signed in". */
function isNetworkAuthError(error: any): boolean {
  if (!error) return false;
  const name = String(error.name || '');
  const message = String(error.message || '').toLowerCase();
  return (
    name === 'AuthRetryableFetchError' ||
    message.includes('failed to fetch') ||
    message.includes('network') ||
    error.status === 0
  );
}

export const authService = {
  /** Exposed so callers (app bootstrap, sign-out) can wipe legacy client state. */
  purgeLegacyLocalSession,

  /**
   * Sign in with email + password.
   *
   * The password is verified by Supabase Auth and nowhere else. There is no
   * demo-email shortcut, no local fallback session, and no path in which a
   * matching email alone produces an authenticated user.
   */
  async signIn(email: string, password: string): Promise<{ error: string | null }> {
    purgeLegacyLocalSession();

    if (!isSupabaseConfigured) {
      return { error: AUTH_NOT_CONFIGURED_MESSAGE };
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });

      if (error) {
        return { error: error.message };
      }
      if (!data?.session || !data?.user) {
        // No session means not authenticated — never synthesise one locally.
        return { error: 'Sign in failed: no authenticated session was returned.' };
      }
      return { error: null };
    } catch (err: any) {
      return { error: err?.message || 'Authentication failed.' };
    }
  },

  /**
   * Register a new account through Supabase Auth.
   *
   * Role and account status are decided by the database (`handle_new_user`
   * trigger / column defaults) — never by this client.
   */
  async signUp(
    email: string,
    password: string,
    name: string
  ): Promise<{ error: string | null; needsConfirmation: boolean }> {
    purgeLegacyLocalSession();

    if (!isSupabaseConfigured) {
      return { error: AUTH_NOT_CONFIGURED_MESSAGE, needsConfirmation: false };
    }

    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { name, full_name: name } }
      });

      if (error) {
        return { error: error.message, needsConfirmation: false };
      }

      // Session issued immediately (email confirmation disabled).
      if (data.user && data.session) {
        await this.ensureProfileExists(data.user.id, data.user.email || email, name);
        return { error: null, needsConfirmation: false };
      }

      // User created but no session: the project requires email confirmation.
      // We do NOT attempt a password sign-in here — Supabase will reject it
      // until the address is confirmed, and any "success" would be a bypass.
      return { error: null, needsConfirmation: true };
    } catch (err: any) {
      return { error: err?.message || 'Signup failed.', needsConfirmation: false };
    }
  },

  /**
   * Make sure the authenticated user has a `profiles` row.
   *
   * Only ever called for a real, authenticated Supabase user id. Role and
   * account_status are deliberately omitted so the database defaults
   * (`employee` / `pending`) and the `handle_new_user` trigger stay
   * authoritative — the client cannot pick its own privilege level, and the
   * INSERT policy rejects it if it tries.
   */
  async ensureProfileExists(userId: string, email: string, name?: string): Promise<ProfileRow | null> {
    if (!isSupabaseConfigured) return null;

    try {
      const { data: existing } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (existing) return normalizeProfile(existing);

      const { data: newProfile, error } = await supabase
        .from('profiles')
        .insert({
          id: userId,
          email,
          name: name || email.split('@')[0],
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          location: 'Remote',
          status: 'available',
          status_text: 'Available',
          bio: '',
          skills: []
        })
        .select()
        .single();

      if (error) {
        console.warn('[Atlas Auth] Profile provisioning failed:', error.message);
        return null;
      }

      return normalizeProfile(newProfile);
    } catch (e) {
      return null;
    }
  },

  async resendVerification(email: string): Promise<{ error: string | null }> {
    if (!isSupabaseConfigured) return { error: AUTH_NOT_CONFIGURED_MESSAGE };
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email });
      if (error) return { error: error.message };
      return { error: null };
    } catch (err: any) {
      return { error: err?.message || 'Failed to resend verification email.' };
    }
  },

  async sendPasswordReset(email: string): Promise<{ error: string | null }> {
    if (!isSupabaseConfigured) return { error: AUTH_NOT_CONFIGURED_MESSAGE };
    try {
      const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/reset` : undefined;
      const { error } = await supabase.auth.resetPasswordForEmail(email, redirectTo ? { redirectTo } : undefined);
      if (error) return { error: error.message };
      return { error: null };
    } catch (err: any) {
      return { error: err?.message || 'Failed to send password reset email.' };
    }
  },

  async updatePassword(newPassword: string): Promise<{ error: string | null }> {
    if (!isSupabaseConfigured) return { error: AUTH_NOT_CONFIGURED_MESSAGE };
    if (!newPassword || newPassword.length < 8) {
      return { error: 'Password must be at least 8 characters.' };
    }
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return { error: error.message };
      return { error: null };
    } catch (err: any) {
      return { error: err?.message || 'Failed to update password.' };
    }
  },

  /** Invalidate the real Supabase session and drop every local remnant. */
  async signOut(): Promise<{ error: string | null }> {
    let errorMessage: string | null = null;

    if (isSupabaseConfigured) {
      try {
        const { error } = await supabase.auth.signOut();
        if (error) errorMessage = error.message;
      } catch (err: any) {
        errorMessage = err?.message || 'Sign out failed.';
      }
    }

    purgeLegacyLocalSession();
    return { error: errorMessage };
  },

  /**
   * Self-service profile update.
   *
   * Privileged columns are stripped before the request leaves the browser, and
   * the database rejects them anyway (see 006_auth_hardening.sql). The update
   * is scoped to the *authenticated* user id, not to a caller-supplied one.
   */
  async updateProfile(userId: string, updates: Partial<ProfileRow>): Promise<{ error: string | null }> {
    if (!isSupabaseConfigured) {
      return { error: AUTH_NOT_CONFIGURED_MESSAGE };
    }

    const safeUpdates: Record<string, any> = { ...updates };
    for (const field of PRIVILEGED_PROFILE_FIELDS) {
      delete safeUpdates[field];
    }
    if (Object.keys(safeUpdates).length === 0) {
      return { error: null };
    }

    try {
      const { data: sessionUser, error: userError } = await supabase.auth.getUser();
      const authenticatedId = sessionUser?.user?.id;

      if (userError || !authenticatedId) {
        return { error: 'Your session has expired. Please sign in again.' };
      }
      if (authenticatedId !== userId) {
        return { error: 'Profile updates are limited to the signed-in account.' };
      }

      const { error } = await supabase
        .from('profiles')
        .update({ ...safeUpdates, updated_at: new Date().toISOString() })
        .eq('id', authenticatedId);

      if (error) {
        console.warn('[Atlas Auth] updateProfile error:', error.message);
        return { error: error.message };
      }
      return { error: null };
    } catch (err: any) {
      return { error: err?.message || 'Failed to update profile.' };
    }
  },

  /**
   * Resolve the current authentication state.
   *
   * Supabase session → authenticated user → `profiles` row for that user id.
   * There is no other input to this decision.
   */
  async resolveAuthenticatedProfile(): Promise<AuthResolution> {
    purgeLegacyLocalSession();

    if (!isSupabaseConfigured) {
      return { state: 'unconfigured' };
    }

    try {
      // 1. Is there a Supabase session at all? (cheap, also settles any
      //    magic-link / OAuth fragment before we continue)
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) {
        return { state: 'unauthenticated' };
      }

      // 2. Validate that session server-side and get the authenticated user.
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData?.user) {
        if (userError && isNetworkAuthError(userError)) {
          // Transport failure: treat as "not signed in" for this render, but
          // leave the stored session alone so a retry can recover it.
          console.warn('[Atlas Auth] Session validation unreachable:', userError.message);
        }
        return { state: 'unauthenticated' };
      }

      const authUser = userData.user;

      // 3. Authoritative profile, keyed strictly by the authenticated user id.
      const [{ data: profile, error: profileError }, finance] = await Promise.all([
        supabase
          .from('profiles')
          .select('*')
          .eq('id', authUser.id)
          .maybeSingle(),
        supabase.rpc('is_finance'),
      ]);

      if (profileError) {
        console.warn('[Atlas Auth] Profile fetch error:', profileError.message);
        return { state: 'profile_missing', userId: authUser.id, email: authUser.email || '' };
      }

      if (profile) {
        return { state: 'authenticated', profile: { ...normalizeProfile(profile), is_finance: finance?.data === true } };
      }

      // 4. No row yet (trigger not applied / first login) — provision one with
      //    database-decided role and status, then re-read it.
      const created = await this.ensureProfileExists(
        authUser.id,
        authUser.email || '',
        (authUser.user_metadata?.name as string) || undefined
      );
      if (created) {
        return { state: 'authenticated', profile: created };
      }

      return { state: 'profile_missing', userId: authUser.id, email: authUser.email || '' };
    } catch (err) {
      console.warn('[Atlas Auth] Session resolution failed:', err);
      return { state: 'unauthenticated' };
    }
  },

  /**
   * Convenience accessor used by feature services that just need the current
   * actor. Returns a profile only for a fully authenticated Supabase session.
   */
  async getCurrentProfile(): Promise<ProfileRow | null> {
    const resolution = await this.resolveAuthenticatedProfile();
    return resolution.state === 'authenticated' ? resolution.profile : null;
  },

  /** Authenticated Supabase user id, or null. Never a synthesised id. */
  async getAuthenticatedUserId(): Promise<string | null> {
    if (!isSupabaseConfigured) return null;
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data?.user) return null;
      return data.user.id;
    } catch {
      return null;
    }
  }
};
