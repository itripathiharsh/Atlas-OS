import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Announcement } from '../data/atlasData';
import { auditService } from './auditService';
import { notificationsService } from './notificationsService';

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access announcements');
}

export const announcementsService = {
  async getAnnouncements(): Promise<Announcement[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('announcements')
      .select('*, author:profiles!author_id(name, avatar_url)')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map((a: any) => ({
      id: a.id,
      title: a.title,
      authorId: a.author_id,
      authorName: a.author?.name || 'Company Leadership',
      authorAvatar: a.author?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
      date: new Date(a.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
      priority: a.priority || 'normal',
      category: a.category || 'General',
      content: a.content || '',
      reactions: [],
      commentsCount: 0
    }));
  },

  async publishAnnouncement(ann: Partial<Announcement>): Promise<{ error: string | null; data?: any }> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) {
      return { error: 'Not authenticated: cannot publish announcement' };
    }
    const { data, error } = await supabase
      .from('announcements')
      .insert({
        title: ann.title || 'Untitled Announcement',
        content: ann.content || '',
        category: ann.category || 'General',
        priority: ann.priority || 'normal',
        author_id: user.id
      })
      .select()
      .single();

    if (error) return { error: error.message };
    if (!data) return { error: 'Announcement creation failed: no data returned' };

    await auditService.logAuditEvent({
      action: 'ANNOUNCEMENT_PUBLISHED',
      entityType: 'announcement',
      entityId: data.id,
      details: { title: data.title }
    });

    // Notify all active users except author via the secure RPC.
    // Exactly-once per recipient via dedupeKey; partial failures are aggregated
    // and surfaced without rolling back the published announcement.
    const failures: string[] = [];
    const { data: activeUsers, error: auErr } = await supabase.from('profiles').select('id').eq('account_status', 'active');
    if (!auErr) {
      for (const u of activeUsers || []) {
        if (u.id === user.id) continue;
        try {
          await notificationsService.createNotification({
            userId: u.id,
            title: `New announcement: ${data.title}`,
            subtitle: data.content.slice(0, 80),
            linkUrl: `/announcement/${data.id}`,
            type: 'announcement',
            contextType: 'announcement',
            contextId: data.id,
            dedupeKey: `announcement:${data.id}:${u.id}`
          });
        } catch (nErr: any) {
          console.warn('[Announcements] notification delivery failed for', u.id, nErr?.message);
          failures.push(u.id);
        }
      }
    }
    if (failures.length > 0) {
      return { error: `Announcement published, but ${failures.length} notification(s) could not be delivered.` };
    }

    return { error: null, data };
  }
};
