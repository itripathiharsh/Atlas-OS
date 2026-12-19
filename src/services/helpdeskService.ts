import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface HrRequestCategory {
  id: string;
  code: string;
  name: string;
  sla_hours: number;
  default_owner_role: string;
  active: boolean;
}

export interface HrRequestTicket {
  id: string;
  ticket_code: string;
  requester_id: string;
  category_id?: string | null;
  subject: string;
  description: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'waiting_on_employee' | 'resolved' | 'closed' | 'escalated';
  assigned_to?: string | null;
  due_at?: string | null;
  resolved_at?: string | null;
  resolution_note?: string | null;
  created_at: string;
}

export interface HrRequestComment {
  id: string;
  request_id: string;
  author_id: string;
  body: string;
  is_internal: boolean;
  created_at: string;
}

function ensureDb(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const helpdeskService = {
  async getCategories(): Promise<HrRequestCategory[]> {
    ensureDb();
    const { data, error } = await supabase.from('hr_request_categories').select('*').order('name');
    if (error) throw error;
    return (data || []) as HrRequestCategory[];
  },

  async getRequests(): Promise<HrRequestTicket[]> {
    ensureDb();
    const { data, error } = await supabase.from('hr_requests').select('*').order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    return (data || []) as HrRequestTicket[];
  },

  async createRequest(payload: { requesterId: string; categoryId?: string | null; subject: string; description: string; priority: 'low' | 'normal' | 'high' | 'urgent' }): Promise<HrRequestTicket> {
    ensureDb();
    const { data, error } = await supabase
      .from('hr_requests')
      .insert({
        requester_id: payload.requesterId,
        category_id: payload.categoryId || null,
        subject: payload.subject.trim(),
        description: payload.description.trim(),
        priority: payload.priority,
        status: 'open',
      })
      .select('*')
      .single();
    if (error) throw error;
    return data as HrRequestTicket;
  },

  async updateRequestStatus(id: string, status: HrRequestTicket['status'], resolutionNote?: string): Promise<void> {
    ensureDb();
    const { error } = await supabase
      .from('hr_requests')
      .update({
        status,
        resolution_note: resolutionNote ?? null,
        resolved_at: status === 'resolved' || status === 'closed' ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);
    if (error) throw error;
  },

  async getComments(requestId: string): Promise<HrRequestComment[]> {
    ensureDb();
    const { data, error } = await supabase.from('hr_request_comments').select('*').eq('request_id', requestId).order('created_at');
    if (error) throw error;
    return (data || []) as HrRequestComment[];
  },

  async addComment(requestId: string, authorId: string, body: string, isInternal = false): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('hr_request_comments').insert({ request_id: requestId, author_id: authorId, body: body.trim(), is_internal: isInternal });
    if (error) throw error;
  },
};
