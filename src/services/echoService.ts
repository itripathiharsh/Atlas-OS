/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured, isLocalMock } from '../lib/supabase';
import { formatDay } from '../lib/dateUtils';
import { leaveName } from '../lib/leaveTypes';
import { leaveService } from './calendarLeaveService';
import { expensesService } from './expensesService';
import { tasksService } from './tasksService';

export interface EchoSource {
  kind: 'live_data' | 'company_document';
  label: string;
  section?: string;
}

export interface EchoStatusEvent {
  phase?: 'thinking' | 'tool_start' | 'tool_done' | 'synthesising';
  tool?: string;
  message: string;
}

export interface EchoPendingAction {
  type: 'leave_request' | 'expense_claim' | 'task_creation' | 'attendance_regularisation' | 'document_request' | 'report_export' | 'draft_communication';
  title: string;
  summary: string;
  payload: Record<string, any>;
}

export interface EchoConversation {
  id: string;
  title: string;
  context_route?: string | null;
  created_at: string;
  updated_at: string;
}

export interface EchoMessage {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string;
  sources: EchoSource[];
  pending_action?: EchoPendingAction | null;
  action_status: 'none' | 'awaiting_confirmation' | 'confirmed' | 'cancelled' | 'failed';
  created_at: string;
}

export interface EchoUserPreferences {
  response_style: 'concise' | 'balanced' | 'detailed';
  preferred_format: 'auto' | 'bullets' | 'tables';
  remember_context: boolean;
  notes: string;
}

export interface EchoFeedbackRow {
  message_id: string;
  rating: -1 | 1;
  comment?: string | null;
}

export interface EchoOrgSettings {
  organisation_id?: string;
  primary_model: string;
  fallback_model: string;
  daily_token_limit: number;
  monthly_request_limit: number;
  enabled_capabilities: Record<string, boolean>;
  role_access: Record<string, boolean>;
  notify_on_action: boolean;
  cost_per_1k_input_usd: number;
  cost_per_1k_output_usd: number;
  updated_at?: string;
}

export interface EchoLimit { daily_tokens: number; monthly_chats: number }
export interface EchoUse { today_tokens: number; month_chats: number }

/** Whose AI key Echo uses. The key itself never comes back from the server. */
export interface EchoKeyStatus {
  own: { last4: string; added_at: string; added_by: string | null; refused_at: string | null } | null;
  /** The key that comes with Atlas is there, and this company may use it. */
  included: boolean;
  /** The server has a key from the owner of Atlas at all. */
  owner_key: boolean;
  maximum: EchoLimit;
  /** What the company used of the key it is on now. */
  used: EchoUse;
}

/** One company, as the owner of Atlas sees it. */
export interface EchoCompany {
  id: string;
  name: string;
  echo_on: boolean;
  own_key: boolean;
  maximum: EchoLimit & { included: boolean };
  used: EchoUse;
}

export interface EchoPromptVersion {
  id: string;
  version: number;
  label: string;
  prompt_text: string;
  is_active: boolean;
  created_at: string;
}

export interface EchoAnalytics {
  days: number;
  totals: {
    chats: number;
    tool_calls: number;
    actions_confirmed: number;
    actions_cancelled: number;
    errors: number;
    total_tokens: number;
    total_cost_usd: number;
    avg_latency_ms: number;
    unique_users: number;
    today_tokens: number;
    month_chats: number;
  };
  daily: Array<{ day: string; chats: number; errors: number; tokens: number }>;
  top_tools: Array<{ tool_name: string; calls: number }>;
  recent_errors: Array<{ error_code: string; error_message: string; created_at: string }>;
  feedback: {
    positive: number;
    negative: number;
    recent: Array<{ id: string; rating: number; comment: string | null; created_at: string }>;
  };
}

export const ECHO_MODEL_OPTIONS = [
  { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B (Balanced / Primary)' },
  { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B (Fast / Low cost)' },
  { id: 'qwen/qwen3.8-27b', label: 'Qwen 3.8 27B (Reasoning)' },
];

export const ECHO_CAPABILITY_LIST = [
  { key: 'briefing', label: 'Workspace Briefing', desc: 'Single-call overview of projects, HR & approvals' },
  { key: 'projects', label: 'Projects & Milestones', desc: 'Active projects, progress, owners & milestones' },
  { key: 'tasks', label: 'Tasks & Deadlines', desc: 'Open, blocked, urgent & project tasks' },
  { key: 'updates', label: 'Announcements & Meetings', desc: 'Announcements, meetings, decisions, calendar & partners' },
  { key: 'directory', label: 'Org Directory & Health', desc: 'People, departments, teams, branches, shifts & setup' },
  { key: 'hr', label: 'HR, Leave & Attendance', desc: 'Leave balances, attendance, holidays, tickets & audits' },
  { key: 'payroll', label: 'Payroll & Payslips', desc: 'Own validated payslips & aggregate HR/admin run totals' },
  { key: 'documents', label: 'Knowledge Base (RAG)', desc: 'Ranked search across policies & SOP chunks' },
  { key: 'actions', label: 'Action Cards & Drafts', desc: 'Confirm-gated leave, expense, task cards & HR drafts' },
  { key: 'reports', label: 'CSV Report Exports', desc: 'Manager/HR downloadable live CSV reports' },
];

export const ECHO_ROLE_LIST = ['employee', 'team_lead', 'manager', 'ceo', 'hr', 'admin', 'super_admin'];

const DEFAULT_PREFS: EchoUserPreferences = {
  response_style: 'balanced',
  preferred_format: 'auto',
  remember_context: true,
  notes: '',
};

const ECHO_EVENT = 'atlas:echo-entitlement-changed';
const MOCK_ECHO_KEY = 'atlas_dev_mock_echo_enabled';

export function emitEchoEntitlementChange(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ECHO_EVENT));
}

export function onEchoEntitlementChange(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(ECHO_EVENT, cb);
  return () => window.removeEventListener(ECHO_EVENT, cb);
}

export const echoService = {
  async isEnabled(): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    if (isLocalMock) {
      try { return localStorage.getItem(MOCK_ECHO_KEY) === 'true'; } catch { return false; }
    }
    const { data, error } = await supabase.rpc('is_echo_enabled');
    if (error) return false;
    return Boolean(data);
  },

  async toggleEnabled(enabled: boolean): Promise<boolean> {
    if (!isSupabaseConfigured) throw new Error('Supabase not configured');
    if (isLocalMock) {
      try { localStorage.setItem(MOCK_ECHO_KEY, String(enabled)); } catch {}
      emitEchoEntitlementChange();
      return enabled;
    }
    const { data, error } = await supabase.rpc('toggle_atlas_echo', { p_enabled: enabled });
    if (error) throw error;
    emitEchoEntitlementChange();
    return Boolean(data);
  },

  async getConversations(): Promise<EchoConversation[]> {
    if (isLocalMock) return [];
    const { data, error } = await supabase.from('echo_conversations').select('*').order('updated_at', { ascending: false }).limit(30);
    if (error) throw error;
    return (data || []) as EchoConversation[];
  },

  async createConversation(userId: string, title: string, contextRoute: string): Promise<EchoConversation> {
    if (isLocalMock) {
      return { id: `mock-${Date.now()}`, title, context_route: contextRoute, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    }
    const { data, error } = await supabase
      .from('echo_conversations')
      .insert({ user_id: userId, title: title.slice(0, 80) || 'New conversation', context_route: contextRoute })
      .select('*')
      .single();
    if (error) throw error;
    return data as EchoConversation;
  },

  async deleteConversation(id: string): Promise<void> {
    if (isLocalMock) return;
    const { error } = await supabase.from('echo_conversations').delete().eq('id', id);
    if (error) throw error;
  },

  async clearAllMyHistory(userId: string): Promise<void> {
    if (isLocalMock) return;
    const { error } = await supabase.from('echo_conversations').delete().eq('user_id', userId);
    if (error) throw error;
  },

  async getMessages(conversationId: string): Promise<EchoMessage[]> {
    if (isLocalMock) return [];
    const { data, error } = await supabase
      .from('echo_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return (data || []) as EchoMessage[];
  },

  async saveMessage(msg: Omit<EchoMessage, 'id' | 'created_at'> & { user_id: string }): Promise<EchoMessage | null> {
    if (isLocalMock) return null;
    const { data, error } = await supabase.from('echo_messages').insert(msg).select('*').single();
    if (error) throw error;
    return data as EchoMessage;
  },

  async updateMessageActionStatus(messageId: string, status: EchoMessage['action_status']): Promise<void> {
    if (isLocalMock || messageId.startsWith('tmp-')) return;
    const { error } = await supabase.from('echo_messages').update({ action_status: status }).eq('id', messageId);
    if (error) throw error;
  },

  // --- Memory & Personalisation (strictly own-user RLS) ---
  async getUserPreferences(userId: string): Promise<EchoUserPreferences> {
    if (isLocalMock || !isSupabaseConfigured) return DEFAULT_PREFS;
    const { data, error } = await supabase
      .from('echo_user_preferences')
      .select('response_style, preferred_format, remember_context, notes')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data) return DEFAULT_PREFS;
    return {
      response_style: data.response_style || 'balanced',
      preferred_format: data.preferred_format || 'auto',
      remember_context: data.remember_context !== false,
      notes: data.notes || '',
    };
  },

  async saveUserPreferences(userId: string, prefs: EchoUserPreferences): Promise<EchoUserPreferences> {
    if (isLocalMock) return prefs;
    const { data, error } = await supabase
      .from('echo_user_preferences')
      .upsert({
        user_id: userId,
        response_style: prefs.response_style,
        preferred_format: prefs.preferred_format,
        remember_context: prefs.remember_context,
        notes: prefs.notes.slice(0, 600),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'organisation_id,user_id' })
      .select('response_style, preferred_format, remember_context, notes')
      .single();
    if (error) throw error;
    return data as EchoUserPreferences;
  },

  // --- Feedback System ---
  async getFeedbackForConversation(conversationId: string): Promise<Record<string, EchoFeedbackRow>> {
    if (isLocalMock) return {};
    const { data, error } = await supabase
      .from('echo_feedback')
      .select('message_id, rating, comment')
      .eq('conversation_id', conversationId);
    if (error || !data) return {};
    const map: Record<string, EchoFeedbackRow> = {};
    for (const r of data) map[r.message_id] = r as EchoFeedbackRow;
    return map;
  },

  async submitFeedback(params: {
    userId: string;
    conversationId: string;
    messageId: string;
    rating: -1 | 1;
    comment?: string;
  }): Promise<void> {
    if (isLocalMock || params.messageId.startsWith('tmp-')) return;
    const { error } = await supabase
      .from('echo_feedback')
      .upsert({
        user_id: params.userId,
        conversation_id: params.conversationId,
        message_id: params.messageId,
        rating: params.rating,
        comment: params.comment ? params.comment.slice(0, 500) : null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'message_id,user_id' });
    if (error) throw error;
  },

  // --- The API key ---
  async keyAction(action: 'key_status' | 'key_save' | 'key_remove', apiKey?: string): Promise<EchoKeyStatus> {
    if (isLocalMock) throw new Error('The API key needs the Atlas server. It is not part of this preview.');
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) throw new Error('Please sign in again.');
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL || ''}/functions/v1/atlas-echo`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, apiKey }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body) throw new Error(body?.error || 'The server did not answer. Please try again.');
    return body as EchoKeyStatus;
  },

  /** Only answers for the owner of Atlas. Everyone else gets null. */
  async getCompanies(): Promise<EchoCompany[] | null> {
    const { data: owner } = await supabase.rpc('is_product_owner');
    if (owner !== true) return null;
    const { data, error } = await supabase.rpc('echo_companies');
    if (error) throw new Error(error.message);
    return (data ?? []) as EchoCompany[];
  },

  async setMaximum(companyId: string, max: EchoCompany['maximum']): Promise<void> {
    const { error } = await supabase.rpc('echo_set_maximum', { p_org: companyId, p_included: max.included, p_daily_tokens: max.daily_tokens, p_monthly_chats: max.monthly_chats });
    if (error) throw new Error(error.message);
  },

  // --- Admin Console: Settings, Prompts & Analytics ---
  async getOrgSettings(): Promise<EchoOrgSettings> {
    const { data, error } = await supabase.from('echo_org_settings').select('*').limit(1).maybeSingle();
    if (error) throw error;
    return (data || {
      primary_model: 'openai/gpt-oss-120b',
      fallback_model: 'openai/gpt-oss-20b',
      daily_token_limit: 250000,
      monthly_request_limit: 5000,
      enabled_capabilities: Object.fromEntries(ECHO_CAPABILITY_LIST.map((c) => [c.key, true])),
      role_access: Object.fromEntries(ECHO_ROLE_LIST.map((r) => [r, true])),
      notify_on_action: true,
      cost_per_1k_input_usd: 0.00015,
      cost_per_1k_output_usd: 0.0006,
    }) as EchoOrgSettings;
  },

  async saveOrgSettings(settings: EchoOrgSettings): Promise<EchoOrgSettings> {
    const { data, error } = await supabase
      .from('echo_org_settings')
      .update({
        primary_model: settings.primary_model,
        fallback_model: settings.fallback_model,
        daily_token_limit: Number(settings.daily_token_limit),
        monthly_request_limit: Number(settings.monthly_request_limit),
        enabled_capabilities: settings.enabled_capabilities,
        role_access: settings.role_access,
        notify_on_action: settings.notify_on_action,
        cost_per_1k_input_usd: Number(settings.cost_per_1k_input_usd),
        cost_per_1k_output_usd: Number(settings.cost_per_1k_output_usd),
        updated_at: new Date().toISOString(),
      })
      .eq('organisation_id', settings.organisation_id)
      .select('*')
      .single();
    if (error) throw error;
    return data as EchoOrgSettings;
  },

  async getPromptVersions(): Promise<EchoPromptVersion[]> {
    const { data, error } = await supabase
      .from('echo_prompt_versions')
      .select('id, version, label, prompt_text, is_active, created_at')
      .order('version', { ascending: false });
    if (error) throw error;
    return (data || []) as EchoPromptVersion[];
  },

  async createPromptVersion(label: string, promptText: string, nextVersion: number, activateNow: boolean): Promise<EchoPromptVersion> {
    const { data, error } = await supabase
      .from('echo_prompt_versions')
      .insert({ version: nextVersion, label: label.trim() || `Version ${nextVersion}`, prompt_text: promptText.trim(), is_active: false })
      .select('id, version, label, prompt_text, is_active, created_at')
      .single();
    if (error) throw error;
    if (activateNow) {
      await this.activatePromptVersion(data.id);
      return { ...(data as EchoPromptVersion), is_active: true };
    }
    return data as EchoPromptVersion;
  },

  async activatePromptVersion(versionId: string): Promise<void> {
    const { error } = await supabase.rpc('activate_echo_prompt_version', { p_version_id: versionId });
    if (error) throw error;
  },

  async getAnalytics(days = 30): Promise<EchoAnalytics> {
    const { data, error } = await supabase.rpc('get_echo_analytics', { p_days: days });
    if (error) throw error;
    return data as EchoAnalytics;
  },

  async emitActionNotification(title: string, subtitle: string, linkUrl = '/my-work'): Promise<void> {
    if (isLocalMock) return;
    await supabase.rpc('emit_echo_action_notification', { p_title: title, p_subtitle: subtitle, p_link_url: linkUrl }).then(() => {}, () => {});
  },

  async logUsageEvent(userId: string, eventKind: 'action_confirmed' | 'action_cancelled', conversationId?: string | null, toolName?: string): Promise<void> {
    if (isLocalMock) return;
    await supabase.from('echo_usage_events').insert({
      user_id: userId,
      conversation_id: conversationId || null,
      event_kind: eventKind,
      tool_name: toolName || null,
    }).then(() => {}, () => {});
  },

  async streamChat(params: {
    conversationId: string | null;
    contextRoute: string;
    entityContext?: string;
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    onStatus?: (ev: EchoStatusEvent) => void;
    onSources?: (sources: EchoSource[]) => void;
    onPendingAction?: (action: EchoPendingAction) => void;
    onDelta: (chunk: string) => void;
    /** The server has no AI key, so there will be no answer. */
    onNeedsKey?: () => void;
  }): Promise<void> {
    if (isLocalMock) {
      throw new Error('Atlas Echo needs the Atlas server. It is not part of this preview.');
    }
    const baseUrl = import.meta.env.VITE_SUPABASE_URL || '';
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) throw new Error('Not authenticated. Please sign in again.');

    const res = await fetch(`${baseUrl}/functions/v1/atlas-echo`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        conversationId: params.conversationId,
        contextRoute: params.contextRoute,
        entityContext: params.entityContext || '',
        messages: params.messages,
      }),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      throw new Error(errBody?.error || `Echo error (${res.status})`);
    }
    if (!res.body) throw new Error('Streaming response body unavailable.');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';
      for (const block of blocks) {
        const lines = block.split('\n');
        const ev = lines.find((l) => l.startsWith('event:'))?.slice(6).trim();
        const dataStr = lines.find((l) => l.startsWith('data:'))?.slice(5).trim();
        if (!ev || !dataStr) continue;
        const parsed = JSON.parse(dataStr);
        if (ev === 'status' && params.onStatus) params.onStatus(parsed as EchoStatusEvent);
        else if (ev === 'sources' && params.onSources) params.onSources(parsed);
        else if (ev === 'pending_action' && params.onPendingAction) params.onPendingAction(parsed);
        else if (ev === 'needs_key') params.onNeedsKey?.();
        else if (ev === 'delta') params.onDelta(parsed.text || '');
        else if (ev === 'error') throw new Error(parsed.message || 'Streaming error');
      }
    }
  },

  /**
   * Executes a user-CONFIRMED action strictly through existing Atlas Core services,
   * logs an immutable audit event, and emits an in-app notification when enabled.
   */
  async confirmPendingAction(action: EchoPendingAction, userId: string): Promise<string> {
    if (action.type === 'leave_request') {
      const p = action.payload;
      const res = await leaveService.submitLeave({
        leaveType: p.leave_type,
        startDate: p.start_date,
        endDate: p.end_date,
        reason: p.reason,
      });
      if (!isLocalMock) {
        await supabase.rpc('log_echo_action_audit', {
          p_action: 'leave_request_submitted',
          p_entity_type: 'leave_request',
          p_entity_id: res.id,
          p_details: p,
        });
        await this.emitActionNotification('Echo submitted leave request', `${leaveName(p.leave_type)}, ${formatDay(p.start_date)}${p.end_date !== p.start_date ? ` to ${formatDay(p.end_date)}` : ''}`, '/leave');
      }
      return 'Leave request submitted for approval through Atlas Core.';
    }
    if (action.type === 'expense_claim') {
      const p = action.payload;
      const claim = await expensesService.submitClaim({
        userId,
        title: p.title,
        category: p.category,
        amount: Number(p.amount),
        expenseDate: p.expense_date,
      });
      if (!isLocalMock) {
        await supabase.rpc('log_echo_action_audit', {
          p_action: 'expense_claim_submitted',
          p_entity_type: 'expense_claim',
          p_entity_id: claim.id,
          p_details: p,
        });
        await this.emitActionNotification('Echo submitted expense claim', `${p.title} · ₹${p.amount}`, '/expenses');
      }
      return 'Expense claim submitted for approval through Atlas Core.';
    }
    if (action.type === 'task_creation') {
      const p = action.payload;
      const created = await tasksService.createTask({
        title: p.title,
        priority: p.priority || 'medium',
        dueDate: p.due_date,
        projectId: p.project_id || undefined,
        assigneeId: userId,
        status: 'todo',
      });
      if (!isLocalMock) {
        await supabase.rpc('log_echo_action_audit', {
          p_action: 'task_created',
          p_entity_type: 'task',
          p_entity_id: created.id || '',
          p_details: p,
        });
        await this.emitActionNotification('Echo created task', `${p.title} (Due ${p.due_date})`, '/my-work');
      }
      return `Task "${p.title}" created in Atlas Core.`;
    }
    if (action.type === 'attendance_regularisation') {
      const p = action.payload;
      const { data: row, error } = await supabase
        .from('attendance_regularisations')
        .insert({
          user_id: userId,
          work_date: p.work_date,
          requested_clock_in: p.requested_clock_in || '09:30',
          requested_clock_out: p.requested_clock_out || '18:30',
          reason: p.reason,
          status: 'pending',
        })
        .select('id')
        .single();
      if (error) throw error;
      if (!isLocalMock) {
        await supabase.rpc('log_echo_action_audit', {
          p_action: 'attendance_regularisation_submitted',
          p_entity_type: 'attendance_regularisation',
          p_entity_id: row?.id || '',
          p_details: p,
        });
        await this.emitActionNotification('Echo submitted attendance correction', `${p.work_date} (${p.requested_clock_in || '09:30'}–${p.requested_clock_out || '18:30'})`, '/attendance');
      }
      return 'Attendance regularisation request submitted for manager/HR approval.';
    }
    if (action.type === 'document_request') {
      const p = action.payload;
      const { data: reqRow, error } = await supabase
        .from('hr_requests')
        .insert({
          requester_id: userId,
          subject: p.title,
          description: p.description || p.title,
          priority: 'normal',
          status: 'open',
        })
        .select('id')
        .single();
      if (error) throw error;
      if (!isLocalMock) {
        await supabase.rpc('log_echo_action_audit', {
          p_action: 'document_request_submitted',
          p_entity_type: 'hr_request',
          p_entity_id: reqRow?.id || '',
          p_details: p,
        });
        await this.emitActionNotification('Echo raised HR document request', String(p.title), '/requests');
      }
      return 'HR document request raised via Atlas Core Helpdesk.';
    }
    if (action.type === 'report_export') {
      const p = action.payload;
      if (typeof window !== 'undefined' && p.csv) {
        const blob = new Blob([String(p.csv)], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = String(p.filename || 'atlas-report.csv');
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
      if (!isLocalMock) {
        await supabase.rpc('log_echo_action_audit', {
          p_action: 'report_exported',
          p_entity_type: 'report',
          p_entity_id: String(p.filename || 'csv'),
          p_details: { row_count: p.row_count },
        });
        await this.emitActionNotification('Echo report downloaded', `${p.filename} (${p.row_count} rows)`, '/reports');
      }
      return `Downloaded ${p.filename} (${p.row_count} rows).`;
    }
    return 'Draft is ready to copy or edit.';
  },
};
