import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import type { AnomalyStatus, IntelAnomalyReview, IntelRulesConfig } from './types';

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const anomalyService = {
  async runScan(): Promise<{
    checks_evaluated: number;
    alerts_sent: number;
    workflows_started: number;
    open_anomalies: number;
  }> {
    ensureDb();
    const { data, error } = await supabase.rpc('run_payroll_expense_anomaly_scan');
    if (error) throw error;
    return data as {
      checks_evaluated: number;
      alerts_sent: number;
      workflows_started: number;
      open_anomalies: number;
    };
  },

  async reviewAnomalyV2(input: {
    anomalyId: string;
    status: AnomalyStatus;
    comment?: string;
    assignedReviewerId?: string | null;
    correctiveAction?: string;
  }): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('review_intel_anomaly_v2', {
      p_anomaly_id: input.anomalyId,
      p_status: input.status,
      p_comment: input.comment || null,
      p_assigned_reviewer_id: input.assignedReviewerId || null,
      p_corrective_action: input.correctiveAction || null,
    });
    if (error) throw error;
  },

  async getReviewHistory(anomalyId: string): Promise<IntelAnomalyReview[]> {
    ensureDb();
    const { data, error } = await supabase
      .from('intel_anomaly_reviews')
      .select('*')
      .eq('anomaly_id', anomalyId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []) as IntelAnomalyReview[];
  },

  async getRules(): Promise<IntelRulesConfig | null> {
    ensureDb();
    const { data, error } = await supabase.from('intel_rules_config').select('*').limit(1).maybeSingle();
    if (error) throw error;
    return (data as IntelRulesConfig | null) ?? null;
  },

  async updateRules(patch: Partial<IntelRulesConfig>): Promise<IntelRulesConfig> {
    ensureDb();
    const { data, error } = await supabase.rpc('update_intel_rules_config', { p_patch: patch });
    if (error) throw error;
    return data as IntelRulesConfig;
  },
};
