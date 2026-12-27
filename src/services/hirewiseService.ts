import { supabase } from '../lib/supabase';
import { ExtensionError, invokeFunction } from './extensionsService';

/** Hirewise runs the hiring. Atlas shows a copy, and the server keeps both in step. */
export interface HirewiseState {
  connected: boolean;
  /** HR, admins, the CEO, and anyone who is hiring manager for a job. */
  can_open: boolean;
  can_connect: boolean;
  /** Works on every job, not only the ones they are hiring for. */
  all_jobs?: boolean;
  careers_url?: string | null;
  last_sync_at?: string | null;
  sync_error?: string | null;
  interviews_ahead?: number | null;
  offers_waiting?: number | null;
}

const call = <T,>(body: Record<string, unknown>) => invokeFunction<T>('hirewise', body);

export const hirewiseService = {
  async getState(): Promise<HirewiseState> {
    const { data, error } = await supabase.rpc('hirewise_state');
    if (error) throw new Error(error.message || 'Could not check the link with Hirewise');
    return data as HirewiseState;
  },

  /** Fetches the latest. A problem is saved with the company and shown to HR, so it never blocks the page. */
  async sync(): Promise<void> {
    await call({ action: 'sync' }).catch(() => {});
  },

  async connect(own?: { workspaceUrl: string; apiKey: string }): Promise<void> {
    await call({ action: 'connect', ...own });
  },

  async disconnect(): Promise<void> {
    await call({ action: 'disconnect' });
  },

  /** Opens Hirewise in its own tab, already signed in. The tab opens at once, or the browser would block it. */
  async open(next = '/app/pipeline'): Promise<void> {
    const tab = window.open('about:blank', '_blank');
    try {
      const { url } = await call<{ url: string }>({ action: 'open', next });
      if (tab) {
        tab.opener = null;
        tab.location.replace(url);
      } else window.location.assign(url);
    } catch (e) {
      tab?.close();
      throw e;
    }
  },
};

export const needsKey = (e: unknown) => e instanceof ExtensionError && e.code === 'NEEDS_KEY';
