/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured, isLocalMock } from '../lib/supabase';
import { echoService, emitEchoEntitlementChange } from './echoService';
import { mockAddonCatalog, mockSetAddonEnabled, mockUpdateAddonConfig } from '../lib/mockAddons';

export type AddonAvailability = 'available' | 'beta' | 'coming_soon' | 'deprecated';
export type AddonSubscriptionStatus = 'manual_dev' | 'active' | 'trialing' | 'past_due' | 'cancelled' | 'expired';

export interface AddonCatalogItem {
  id: string;
  name: string;
  category: string;
  description: string;
  tagline: string;
  icon: string;
  version: string;
  is_core: boolean;
  requires_secret: boolean;
  availability_status: AddonAvailability;
  dependencies: string[];
  features: string[];
  config_schema: Record<string, any>;
  route_paths: string[];
  nav_label: string | null;
  sort_order: number;
  enabled: boolean;
  entitlement_source: 'dev_manual' | 'subscription' | 'trial';
  subscription_status: AddonSubscriptionStatus;
  expires_at: string | null;
  config: Record<string, any>;
  connected_at: string | null;
  disabled_at: string | null;
  updated_at: string | null;
  runtime_access: boolean;
}

const ADDONS_EVENT = 'atlas:addons-changed';

export function emitAddonsChange(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ADDONS_EVENT));
  emitEchoEntitlementChange();
}

export function onAddonsChange(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(ADDONS_EVENT, cb);
  return () => window.removeEventListener(ADDONS_EVENT, cb);
}

/** Canonical mapping for route guards -> plugin_registry.id */
export const ADDON_ROUTE_MAP: Array<{ prefix: string; pluginId: string; name: string }> = [
  { prefix: '/assistant', pluginId: 'atlas_echo', name: 'Atlas Echo' },
  { prefix: '/onboarding', pluginId: 'employee_onboarding', name: 'Employee Onboarding' },
  { prefix: '/payroll-intel', pluginId: 'payroll_expense_intel', name: 'Payroll & Expense Intelligence' },
  { prefix: '/people-intel', pluginId: 'people_intelligence', name: 'People Intelligence' },
  { prefix: '/doc-intel', pluginId: 'document_intelligence', name: 'Document Intelligence' },
  { prefix: '/performance-okrs', pluginId: 'performance_okrs', name: 'Performance & OKRs' },
  { prefix: '/lms', pluginId: 'atlas_learn', name: 'Learning Management (LMS)' },
  { prefix: '/integrations', pluginId: 'integration_hub', name: 'Integration Hub' },
  { prefix: '/add-ons/duedate', pluginId: 'duedate', name: 'Duedate' },
  { prefix: '/add-ons/hirewise', pluginId: 'hirewise', name: 'Hirewise' },
  { prefix: '/add-ons/pulse', pluginId: 'pulse', name: 'Pulse' },
  { prefix: '/add-ons/deskly', pluginId: 'deskly', name: 'Deskly' },
  { prefix: '/add-ons/standup', pluginId: 'standup', name: 'Standup' },
  { prefix: '/add-ons/lms', pluginId: 'atlas_learn', name: 'LMS' },
];

export const addonsService = {
  async getCatalog(): Promise<AddonCatalogItem[]> {
    if (!isSupabaseConfigured) return [];
    if (isLocalMock) return mockAddonCatalog(await echoService.isEnabled());
    const { data, error } = await supabase.rpc('get_org_addons_catalog');
    if (error) throw error;
    return (Array.isArray(data) ? data : []) as AddonCatalogItem[];
  },

  async isEnabled(pluginId: string): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    if (isLocalMock) return (await this.getCatalog()).some((a) => a.id === pluginId && a.runtime_access);
    const { data, error } = await supabase.rpc('is_addon_enabled', { p_plugin_id: pluginId });
    if (error) return false;
    return Boolean(data);
  },

  async setEnabled(pluginId: string, enabled: boolean): Promise<{ plugin_id: string; enabled: boolean; runtime_access: boolean }> {
    if (!isSupabaseConfigured) throw new Error('Supabase not configured');
    if (isLocalMock) {
      mockSetAddonEnabled(pluginId, enabled);
      emitAddonsChange();
      return { plugin_id: pluginId, enabled, runtime_access: enabled };
    }
    const { data, error } = await supabase.rpc('set_addon_enabled', {
      p_plugin_id: pluginId,
      p_enabled: enabled,
    });
    if (error) throw error;
    emitAddonsChange();
    return data as any;
  },

  async updateConfig(pluginId: string, config: Record<string, any>): Promise<Record<string, any>> {
    if (!isSupabaseConfigured) throw new Error('Supabase not configured');
    if (isLocalMock) {
      const saved = mockUpdateAddonConfig(pluginId, config);
      emitAddonsChange();
      return saved as Record<string, any>;
    }
    const { data, error } = await supabase.rpc('update_addon_config', {
      p_plugin_id: pluginId,
      p_config: config,
    });
    if (error) throw error;
    emitAddonsChange();
    return (data || {}) as Record<string, any>;
  },
};
