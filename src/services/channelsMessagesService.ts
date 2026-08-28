import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { ChannelRow, MessageRow } from '../types/database';
import { createChannelName, safeUnsubscribe, RealtimeEventType } from '../lib/realtime';

export interface MessageItem {
  id: string;
  channelId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface MessageRealtimeEvent {
  eventType: RealtimeEventType;
  new: MessageItem | null;
  old: { id: string } | null;
}

export interface ChannelRealtimeEvent {
  eventType: RealtimeEventType;
  new: any | null;
  old: { id: string } | null;
}

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access channels/messages');
}

export const channelsService = {
  async getChannels(): Promise<any[]> {
    const { data, error } = await supabase
      .from('channels')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;
    return data || [];
  },

  async getChannelById(id: string): Promise<any | null> {
    const { data, error } = await supabase
      .from('channels')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    return data;
  },

  async createChannel(channel: { name: string; description?: string; category?: string }): Promise<any> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) throw new Error('Not authenticated: cannot create channel');

    const { data, error } = await supabase
      .from('channels')
      .insert({
        name: channel.name,
        description: channel.description || '',
        category: channel.category || 'General',
        created_by: user.id
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async updateChannel(id: string, updates: { name?: string; description?: string; category?: string }): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data: channel } = await supabase
      .from('channels')
      .select('created_by')
      .eq('id', id)
      .maybeSingle();

    if (!channel) throw new Error('Channel not found');
    if (channel.created_by !== (await supabase.auth.getUser()).data?.user?.id) {
      throw new Error('Only the creator can update this channel');
    }

    const { error } = await supabase
      .from('channels')
      .update({
        name: updates.name,
        description: updates.description,
        category: updates.category,
        updated_at: new Date().toISOString()
      })
      .eq('id', id);

    if (error) throw error;
  },

  /**
   * Subscribe to live channel list changes (INSERT, UPDATE, DELETE).
   */
  subscribeToChannels(onEvent: (event: ChannelRealtimeEvent) => void): () => void {
    if (!isSupabaseConfigured) return () => {};

    const channelName = createChannelName('channels-list');
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'channels'
        },
        (payload: any) => {
          const eventType = payload.eventType as RealtimeEventType;
          onEvent({
            eventType,
            new: payload.new?.id ? payload.new : null,
            old: payload.old?.id ? { id: payload.old.id } : null
          });
        }
      )
      .subscribe();

    return () => {
      safeUnsubscribe(channel);
    };
  }
};

export const messagesService = {
  async getMessages(channelId: string): Promise<MessageItem[]> {
    const { data, error } = await supabase
      .from('messages')
      .select('*, author:profiles!author_id(name, avatar_url)')
      .eq('channel_id', channelId)
      .order('created_at', { ascending: true });

    if (error) throw error;
    return (data || []).map((m: any) => ({
      id: m.id,
      channelId: m.channel_id,
      authorId: m.author_id,
      authorName: m.author?.name || 'Unknown',
      authorAvatar: m.author?.avatar_url || '',
      content: m.content,
      createdAt: m.created_at,
      updatedAt: m.updated_at
    }));
  },

  async sendMessage(channelId: string, content: string): Promise<MessageItem> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) throw new Error('Not authenticated: cannot send message');

    // Validate channel exists
    const { data: channel, error: channelErr } = await supabase
      .from('channels')
      .select('id')
      .eq('id', channelId)
      .maybeSingle();

    if (channelErr) throw channelErr;
    if (!channel) throw new Error('Channel not found or not accessible');

    const trimmed = content.trim();
    if (!trimmed) throw new Error('Message content cannot be empty');
    if (trimmed.length > 2000) throw new Error('Message too long (max 2000 characters)');

    const { data, error } = await supabase
      .from('messages')
      .insert({
        channel_id: channelId,
        author_id: user.id,
        content: content.trim()
      })
      .select('*, author:profiles!author_id(name, avatar_url)')
      .single();

    if (error) throw error;
    if (!data) throw new Error('Message creation failed: no data returned');

    return {
      id: data.id,
      channelId: data.channel_id,
      authorId: data.author_id,
      authorName: data.author?.name || 'Unknown',
      authorAvatar: data.author?.avatar_url || '',
      content: data.content,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  },

  async updateMessage(id: string, content: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) throw new Error('Not authenticated');

    const { data: message } = await supabase
      .from('messages')
      .select('author_id')
      .eq('id', id)
      .maybeSingle();

    if (!message) throw new Error('Message not found');
    if (message.author_id !== user.id) {
      throw new Error('You can only edit your own messages');
    }

    const trimmed = content.trim();
    if (!trimmed) throw new Error('Message content cannot be empty');

    const { error } = await supabase
      .from('messages')
      .update({ content: content.trim(), updated_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw error;
  },

  async deleteMessage(id: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');

    const { data: message } = await supabase
      .from('messages')
      .select('author_id')
      .eq('id', id)
      .maybeSingle();

    if (!message) throw new Error('Message not found');
    if (message.author_id !== user.id) {
      throw new Error('You can only delete your own messages');
    }

    const { error } = await supabase.from('messages').delete().eq('id', id);
    if (error) throw error;
  },

  /**
   * Subscribe to real-time message changes (INSERT, UPDATE, DELETE) for a channel.
   */
  subscribeToMessages(
    channelId: string,
    onEvent: (event: MessageRealtimeEvent) => void
  ): () => void {
    if (!isSupabaseConfigured || !channelId) return () => {};

    const channelName = createChannelName('messages', channelId);
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: `channel_id=eq.${channelId}`
        },
        async (payload: any) => {
          const eventType = payload.eventType as RealtimeEventType;
          if (eventType === 'DELETE') {
            onEvent({
              eventType: 'DELETE',
              new: null,
              old: payload.old?.id ? { id: payload.old.id } : null
            });
            return;
          }

          if (payload.new?.id) {
            const { data: author } = await supabase
              .from('profiles')
              .select('name, avatar_url')
              .eq('id', payload.new.author_id)
              .maybeSingle();

            const messageItem: MessageItem = {
              id: payload.new.id,
              channelId: payload.new.channel_id,
              authorId: payload.new.author_id,
              authorName: author?.name || 'Teammate',
              authorAvatar: author?.avatar_url || '',
              content: payload.new.content,
              createdAt: payload.new.created_at,
              updatedAt: payload.new.updated_at
            };

            onEvent({
              eventType,
              new: messageItem,
              old: payload.old?.id ? { id: payload.old.id } : null
            });
          }
        }
      )
      .subscribe();

    return () => {
      safeUnsubscribe(channel);
    };
  }
};