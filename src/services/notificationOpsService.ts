import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface NotificationTemplate {
  id: string;
  event_type: string;
  channel: 'in_app' | 'email' | 'push' | 'sms' | 'whatsapp';
  subject_template: string;
  body_template: string;
  active: boolean;
}

export interface NotificationDelivery {
  id: string;
  event_id?: string | null;
  recipient_id: string;
  channel: string;
  destination?: string | null;
  status: 'queued' | 'sent' | 'delivered' | 'failed' | 'suppressed';
  attempts: number;
  last_error?: string | null;
  provider_message_id?: string | null;
  sent_at?: string | null;
  created_at: string;
}

export interface DomainEventItem {
  id: string;
  event_type: string;
  entity_type: string;
  entity_id: string;
  status: 'pending' | 'processing' | 'processed' | 'failed';
  attempts: number;
  last_error?: string | null;
  created_at: string;
  processed_at?: string | null;
}

function ensureDb(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const notificationOpsService = {
  async getTemplates(): Promise<NotificationTemplate[]> {
    ensureDb();
    const { data, error } = await supabase
      .from('notification_templates')
      .select('*')
      .order('event_type')
      .order('channel');
    if (error) throw error;
    return (data || []) as NotificationTemplate[];
  },

  async saveTemplate(tpl: Omit<NotificationTemplate, 'id'> & { id?: string }): Promise<NotificationTemplate> {
    ensureDb();
    const payload = {
      event_type: tpl.event_type,
      channel: tpl.channel,
      subject_template: tpl.subject_template,
      body_template: tpl.body_template,
      active: tpl.active,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from('notification_templates')
      .upsert(payload, { onConflict: 'organisation_id,event_type,channel' })
      .select('*')
      .single();
    if (error) throw error;
    return data as NotificationTemplate;
  },

  async getDeliveries(limit = 100): Promise<NotificationDelivery[]> {
    ensureDb();
    const { data, error } = await supabase
      .from('notification_deliveries')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data || []) as NotificationDelivery[];
  },

  async getOutboxEvents(limit = 100): Promise<DomainEventItem[]> {
    ensureDb();
    const { data, error } = await supabase
      .from('domain_events')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw error;
    return (data || []) as DomainEventItem[];
  },

  async registerPushSubscription(sub: { endpoint: string; p256dh: string; auth_secret: string; user_id: string }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('push_subscriptions').upsert(
      { ...sub, user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null, active: true },
      { onConflict: 'user_id,endpoint' }
    );
    if (error) throw error;
  },
};
