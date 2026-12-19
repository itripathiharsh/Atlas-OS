/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured, isLocalMock } from '../lib/supabase';
import { leaveService } from './calendarLeaveService';
import { expensesService } from './expensesService';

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
  type: 'leave_request' | 'expense_claim' | 'draft_communication';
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

  async streamChat(params: {
    conversationId: string | null;
    contextRoute: string;
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    onStatus?: (ev: EchoStatusEvent) => void;
    onSources?: (sources: EchoSource[]) => void;
    onPendingAction?: (action: EchoPendingAction) => void;
    onDelta: (chunk: string) => void;
  }): Promise<void> {
    if (isLocalMock) {
      throw new Error('Atlas Echo requires a deployed Supabase Edge Function ("atlas-echo") with server-side GROQ_API_KEY configured.');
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
        else if (ev === 'delta') params.onDelta(parsed.text || '');
        else if (ev === 'error') throw new Error(parsed.message || 'Streaming error');
      }
    }
  },

  /**
   * Executes a user-CONFIRMED action strictly through existing Atlas Core services
   * and RLS/workflow rules, then logs an immutable audit event.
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
          p_entity_id: res.request?.id || '',
          p_details: p,
        });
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
      }
      return 'Expense claim submitted for approval through Atlas Core.';
    }
    return 'Draft is ready to copy or edit.';
  },
};
