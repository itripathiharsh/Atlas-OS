import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './supabase';

export type RealtimeEventType = 'INSERT' | 'UPDATE' | 'DELETE';

export interface RealtimePayload<T = any> {
  eventType: RealtimeEventType;
  new: T | null;
  old: { id?: string; [key: string]: any } | null;
}

/**
 * Creates a unique channel name with timestamp to avoid collision during rapid mount/unmount.
 */
export function createChannelName(prefix: string, identifier?: string): string {
  const cleanId = identifier ? `:${identifier}` : '';
  const nonce = Math.random().toString(36).substring(2, 7);
  return `atlas:${prefix}${cleanId}:${nonce}`;
}

/**
 * Safely removes and unsubscribes a Supabase Realtime channel.
 */
export function safeUnsubscribe(channel: RealtimeChannel | null): void {
  if (!channel || !isSupabaseConfigured) return;
  try {
    supabase.removeChannel(channel);
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn('[Atlas Realtime] Error removing channel:', err);
    }
  }
}
