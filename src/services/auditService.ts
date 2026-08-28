import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { AuditLogRow } from '../types/database';

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access audit logs');
}

export const auditService = {
  async getAuditLogs(limit: number = 50): Promise<AuditLogRow[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;
    return data || [];
  },

  async logAuditEvent(event: {
    action: string;
    entityType: string;
    entityId: string;
    details?: Record<string, any>;
  }): Promise<void> {
    if (!isSupabaseConfigured) return;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase.from('audit_logs').insert({
        actor_id: user?.id || null,
        action: event.action,
        entity_type: event.entityType,
        entity_id: event.entityId,
        details: event.details || null,
        ip_address: '127.0.0.1'
      });
      if (error) throw error;
    } catch (e) {
      // Audit is best-effort; log but do not throw to caller to avoid hiding main operation success
      console.warn('[AuditService] logAuditEvent failed:', e);
    }
  }
};
