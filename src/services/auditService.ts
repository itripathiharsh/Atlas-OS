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

  /**
   * Client-side audit insertion is intentionally disabled (BUG-13 remediation).
   * Audit entries are written exclusively by server-side SECURITY DEFINER
   * database triggers and trusted Edge Functions so clients cannot forge logs
   * or spoof IP addresses. Kept as a safe no-op for backward compatibility.
   */
  async logAuditEvent(_event: {
    action: string;
    entityType: string;
    entityId: string;
    details?: Record<string, any>;
  }): Promise<void> {
    // No-op: authoritative audit records are emitted by DB triggers.
  }
};
