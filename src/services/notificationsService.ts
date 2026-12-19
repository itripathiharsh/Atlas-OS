import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { createChannelName, safeUnsubscribe, RealtimeEventType } from '../lib/realtime';

export interface NotificationItem {
  id: string;
  title: string;
  subtitle?: string | null;
  linkUrl?: string | null;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationRealtimeEvent {
  eventType: RealtimeEventType;
  new: NotificationItem | null;
  old: { id: string } | null;
}

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access notifications');
}

export const notificationsService = {
  async getNotifications(): Promise<NotificationItem[]> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated: cannot load notifications');

    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map((n: any) => ({
      id: n.id,
      title: n.title,
      subtitle: n.subtitle,
      linkUrl: n.link_url,
      type: n.type || 'general',
      isRead: n.is_read,
      createdAt: n.created_at
    }));
  },

  async getUnreadCount(): Promise<number> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return 0;

    const { count, error } = await supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_read', false);

    if (error) throw error;
    return count ?? 0;
  },

  async markAsRead(notificationId: string): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase.from('notifications').update({ is_read: true }).eq('id', notificationId).select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Notification not found or not authorized');
  },

  async markAsUnread(notificationId: string): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase.from('notifications').update({ is_read: false }).eq('id', notificationId).select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Notification not found or not authorized');
  },

  async markAllAsRead(): Promise<void> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    const { error } = await supabase.from('notifications').update({ is_read: true }).eq('user_id', user.id);
    if (error) throw error;
  },

  /**
   * Secure notification creation. ALL creation flows through the
   * SECURITY DEFINER RPC public.send_notification(), which enforces:
   *   - caller authenticated + active
   *   - target exists + account active
   *   - workflow-level sender authorization (contextType/contextId)
   *   - exactly-once delivery via dedupeKey
   * Direct table INSERT is revoked at the database level.
   */
  async createNotification(notification: {
    userId: string;
    title: string;
    subtitle?: string;
    linkUrl?: string;
    type?: string;
    /** Workflow linkage enabling per-event sender authorization inside the RPC. */
    contextType?: 'meeting' | 'task' | 'project' | 'leave' | 'leave_requested' | 'expense' | 'hr' | 'announcement';
    contextId?: string;
    /** Stable per-event key; guarantees one notification per recipient per event. */
    dedupeKey?: string;
  }): Promise<string | null> {
    ensureSupabase();
    const { data, error } = await supabase.rpc('send_notification', {
      p_user_id: notification.userId,
      p_title: notification.title,
      p_subtitle: notification.subtitle ?? null,
      p_link_url: notification.linkUrl ?? null,
      p_type: notification.type ?? 'general',
      p_context_type: notification.contextType ?? null,
      p_context_id: notification.contextId ?? null,
      p_dedupe_key: notification.dedupeKey ?? null
    });
    if (error) throw error;
    return (data as string | null) ?? null;
  },

  async deleteNotification(notificationId: string): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase.from('notifications').delete().eq('id', notificationId).select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Notification not found or not authorized');
  },

  /**
   * Subscribe to real-time notification changes (INSERT, UPDATE, DELETE) for a user.
   */
  subscribeToNotifications(
    userId: string,
    onEvent: (event: NotificationRealtimeEvent) => void
  ): () => void {
    if (!isSupabaseConfigured || !userId) return () => {};

    const channelName = createChannelName('notifications', userId);
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`
        },
        (payload: any) => {
          const eventType = payload.eventType as RealtimeEventType;
          let newItem: NotificationItem | null = null;
          if (payload.new && payload.new.id) {
            newItem = {
              id: payload.new.id,
              title: payload.new.title,
              subtitle: payload.new.subtitle,
              linkUrl: payload.new.link_url,
              type: payload.new.type || 'general',
              isRead: payload.new.is_read,
              createdAt: payload.new.created_at
            };
          }
          const oldItem = payload.old?.id ? { id: payload.old.id } : null;
          onEvent({ eventType, new: newItem, old: oldItem });
        }
      )
      .subscribe();

    return () => {
      safeUnsubscribe(channel);
    };
  }
};
