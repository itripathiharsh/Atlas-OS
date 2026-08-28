import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  authService,
  AuthResolution,
  AUTH_NOT_CONFIGURED_MESSAGE,
  AUTH_PROFILE_MISSING_MESSAGE
} from '../services/authService';
import { ProfileRow } from '../types/database';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

/**
 * ==========================================================================
 * AUTH CONTEXT — mirrors Supabase auth state, never invents it
 * ==========================================================================
 *
 * `user` is non-null only when ALL of the following hold:
 *   1. a valid Supabase session exists and validates server-side,
 *   2. a `profiles` row exists for that authenticated user id,
 *   3. the role / account_status on `user` came from that row.
 *
 * There is deliberately no `switchRole`, `signInAsRole` or `signInLocal`:
 * the browser cannot choose or change an authorization identity.
 */
interface AuthContextType {
  user: ProfileRow | null;
  loading: boolean;
  /** Configuration or provisioning problem worth surfacing on the auth screen. */
  authNotice: string | null;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, name: string) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  updateProfile: (updates: Partial<ProfileRow>) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  /** Re-read the authoritative session + profile (e.g. after admin approval). */
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  authNotice: null,
  signIn: async () => ({ error: null }),
  signUp: async () => ({ error: null, needsConfirmation: false }),
  updateProfile: async () => ({ error: null }),
  signOut: async () => {},
  refresh: async () => {}
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<ProfileRow | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const mountedRef = useRef(true);
  /** Monotonic counter: only the newest resolution may write state. */
  const resolutionSeqRef = useRef(0);

  /**
   * Single code path that turns Supabase state into context state.
   * Every entry point (boot, login, signup, token refresh, tab focus) funnels
   * through here, so there is exactly one way `user` can become non-null.
   */
  const resolve = useCallback(async (options?: { silent?: boolean }): Promise<AuthResolution> => {
    const seq = ++resolutionSeqRef.current;
    if (!options?.silent) setLoading(true);

    let resolution: AuthResolution;
    try {
      resolution = await authService.resolveAuthenticatedProfile();
    } catch (err) {
      console.warn('[Atlas Auth] Resolution error:', err);
      resolution = { state: 'unauthenticated' };
    }

    // A newer resolution already landed (or we unmounted) — discard this one.
    if (!mountedRef.current || seq !== resolutionSeqRef.current) {
      return resolution;
    }

    switch (resolution.state) {
      case 'authenticated':
        setUser(resolution.profile);
        setAuthNotice(null);
        break;

      case 'unconfigured':
        setUser(null);
        setAuthNotice(AUTH_NOT_CONFIGURED_MESSAGE);
        break;

      case 'profile_missing':
        // Authenticated against Supabase but not provisioned in the workspace.
        // Drop the half-state rather than guessing a role for them.
        setUser(null);
        setAuthNotice(AUTH_PROFILE_MISSING_MESSAGE);
        await authService.signOut();
        break;

      case 'unauthenticated':
      default:
        setUser(null);
        break;
    }

    if (mountedRef.current && seq === resolutionSeqRef.current) {
      setLoading(false);
    }
    return resolution;
  }, []);

  // --- Bootstrap + Supabase auth state listener -----------------------------
  useEffect(() => {
    mountedRef.current = true;

    // Remove any legacy client-side session object before the first render
    // decision, so stale/hand-crafted data can never influence startup.
    authService.purgeLegacyLocalSession();

    void resolve();

    if (!isSupabaseConfigured) {
      return () => {
        mountedRef.current = false;
      };
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mountedRef.current) return;

      // Session gone (sign-out, revoked, refresh failed / expired):
      // clear immediately and synchronously — no local fallback lookup.
      if (event === 'SIGNED_OUT' || !session) {
        resolutionSeqRef.current++;
        setUser(null);
        setLoading(false);
        return;
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        // Deferred: Supabase warns against awaiting its client inside this callback.
        setTimeout(() => {
          if (mountedRef.current) void resolve({ silent: true });
        }, 0);
      }
    });

    // Catch sessions revoked/expired while the tab was in the background.
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (!mountedRef.current) return;
      void resolve({ silent: true });
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [resolve]);

  const signIn = useCallback(async (email: string, password: string): Promise<{ error: string | null }> => {
    const result = await authService.signIn(email, password);
    if (result.error) {
      return { error: result.error };
    }

    const resolution = await resolve({ silent: true });
    if (resolution.state === 'authenticated') {
      return { error: null };
    }
    if (resolution.state === 'profile_missing') {
      return { error: AUTH_PROFILE_MISSING_MESSAGE };
    }
    if (resolution.state === 'unconfigured') {
      return { error: AUTH_NOT_CONFIGURED_MESSAGE };
    }
    return { error: 'Sign in could not be completed. Please try again.' };
  }, [resolve]);

  const signUp = useCallback(async (
    email: string,
    password: string,
    name: string
  ): Promise<{ error: string | null; needsConfirmation: boolean }> => {
    const result = await authService.signUp(email, password, name);
    if (result.error) {
      return { error: result.error, needsConfirmation: false };
    }
    if (result.needsConfirmation) {
      return { error: null, needsConfirmation: true };
    }

    const resolution = await resolve({ silent: true });
    if (resolution.state === 'authenticated') {
      return { error: null, needsConfirmation: false };
    }
    if (resolution.state === 'profile_missing') {
      return { error: AUTH_PROFILE_MISSING_MESSAGE, needsConfirmation: false };
    }
    return { error: 'Account created, but the session could not be established. Please sign in.', needsConfirmation: false };
  }, [resolve]);

  const updateProfile = useCallback(async (updates: Partial<ProfileRow>): Promise<{ error: string | null }> => {
    if (!user) return { error: 'No user signed in.' };

    const result = await authService.updateProfile(user.id, updates);
    if (result.error) return result;

    // Re-read from the authoritative row instead of trusting the local merge,
    // so role / account_status can never drift from the database.
    await resolve({ silent: true });
    return { error: null };
  }, [user, resolve]);

  const signOut = useCallback(async () => {
    setLoading(true);
    // Invalidate first, then clear — the listener may also fire SIGNED_OUT.
    await authService.signOut();
    resolutionSeqRef.current++;
    if (mountedRef.current) {
      setUser(null);
      setAuthNotice(null);
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    await resolve({ silent: true });
  }, [resolve]);

  return (
    <AuthContext.Provider
      value={{ user, loading, authNotice, signIn, signUp, updateProfile, signOut, refresh }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
