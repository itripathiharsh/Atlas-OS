/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface IntegrationCatalogItem {
  id: string;
  display_name: string;
  description: string;
  category: 'messaging' | 'accounting' | 'workspace' | 'custom_api';
  provider: string;
  auth_types: string[];
  config_schema: { fields?: string[] };
  supported_events: string[];
  available_actions: string[];
  doc_summary: string;
  requires_external_creds: boolean;
  status: 'disconnected' | 'pending_credentials' | 'connected' | 'error';
  config: Record<string, string>;
  subscribed_events: string[];
  sync_mode: 'event' | 'scheduled' | 'manual';
  conflict_policy: 'atlas_wins' | 'external_wins' | 'manual_review';
  has_credentials: boolean;
  credential_rotated_at: string | null;
  last_sync_at: string | null;
  last_error: string | null;
}

export interface IntegrationHubDashboard {
  catalog: IntegrationCatalogItem[];
  core_api_keys_count: number;
  core_webhooks_count: number;
  jobs: Array<{ id: string; integration_id: string; event_type: string; trigger_mode: string; status: string; attempts: number; max_attempts: number; last_error: string | null; created_at: string }>;
  logs: Array<{ id: string; integration_id: string; event_type: string; outcome: string; http_status: number | null; detail: string | null; created_at: string }>;
  mappings: Array<{ id: string; integration_id: string; entity_type: string; source_field: string; target_field: string; transform_rule: string }>;
}

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const integrationHubService = {
  async getDashboard(): Promise<IntegrationHubDashboard> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_integration_hub_dashboard');
    if (error) throw error;
    return data as IntegrationHubDashboard;
  },

  async configure(params: {
    integrationId: string;
    config: Record<string, string>;
    subscribedEvents: string[];
    syncMode?: 'event' | 'scheduled' | 'manual';
    conflictPolicy?: 'atlas_wins' | 'external_wins' | 'manual_review';
    connect?: boolean;
  }): Promise<{ status: string; has_credentials: boolean }> {
    ensureDb();
    const { data, error } = await supabase.rpc('configure_integration', {
      p_integration_id: params.integrationId,
      p_config: params.config,
      p_subscribed_events: params.subscribedEvents,
      p_sync_mode: params.syncMode || 'event',
      p_conflict_policy: params.conflictPolicy || 'atlas_wins',
      p_connect: params.connect ?? true,
    });
    if (error) throw error;
    return data as any;
  },

  async disconnect(integrationId: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('disconnect_integration', { p_integration_id: integrationId });
    if (error) throw error;
  },

  async queueEvent(integrationId: string, eventType: string, idempotencyKey: string, payloadSummary: Record<string, unknown> = {}): Promise<any> {
    ensureDb();
    const { data, error } = await supabase.rpc('queue_integration_event', {
      p_integration_id: integrationId,
      p_event_type: eventType,
      p_idempotency_key: idempotencyKey,
      p_payload_summary: payloadSummary,
    });
    if (error) throw error;
    return data;
  },

  async retryJob(jobId: string): Promise<any> {
    ensureDb();
    const { data, error } = await supabase.rpc('retry_integration_job', { p_job_id: jobId });
    if (error) throw error;
    return data;
  },

  async generateTallyPayrollXml(runId?: string): Promise<{ period: string; pay_date: string; gross_total: number; net_total: number; tax_total: number; xml: string }> {
    ensureDb();
    const { data, error } = await supabase.rpc('generate_tally_payroll_export', { p_payroll_run_id: runId || null });
    if (error) throw error;
    return data as any;
  },

  async generateTallyExpenseXml(period?: string): Promise<{ period: string; claims_count: number; total_amount: number; xml: string }> {
    ensureDb();
    const { data, error } = await supabase.rpc('generate_tally_expense_export', { p_period: period || null });
    if (error) throw error;
    return data as any;
  },

  async emitAddonEvent(eventType: string, idempotencyKey: string, payload: Record<string, unknown> = {}): Promise<{ event_type: string; jobs_created: number }> {
    ensureDb();
    const { data, error } = await supabase.rpc('emit_addon_integration_event', {
      p_event_type: eventType,
      p_idempotency_key: idempotencyKey,
      p_payload: payload,
    });
    if (error) throw error;
    return data as any;
  },

  downloadXml(filename: string, xml: string): void {
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async addFieldMapping(input: { integrationId: string; entityType: string; sourceField: string; targetField: string; transformRule?: string }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('integration_field_mappings').insert({
      integration_id: input.integrationId,
      entity_type: input.entityType,
      source_field: input.sourceField,
      target_field: input.targetField,
      transform_rule: input.transformRule || 'identity',
    });
    if (error) throw error;
  },
};
