import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface DocumentCategory {
  id: string;
  code: string;
  name: string;
  scope: 'employee' | 'company';
  requires_expiry: boolean;
  requires_acknowledgement: boolean;
}

export interface CompanyDocument {
  id: string;
  category_id?: string | null;
  title: string;
  summary?: string | null;
  /** The full text. A PDF or picture is in file_id instead. */
  body?: string | null;
  file_id?: string | null;
  version: number;
  requires_ack: boolean;
  effective_date: string;
  active: boolean;
}

export interface DocumentAcknowledgement {
  id: string;
  company_doc_id: string;
  user_id: string;
  version: number;
  acknowledged_at: string;
}

function ensureDb(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const documentsVaultService = {
  async getCategories(): Promise<DocumentCategory[]> {
    ensureDb();
    const { data, error } = await supabase.from('document_categories').select('*').order('name');
    if (error) throw error;
    return (data || []) as DocumentCategory[];
  },

  async getCompanyDocuments(): Promise<CompanyDocument[]> {
    ensureDb();
    const { data, error } = await supabase.from('company_documents').select('*').order('effective_date', { ascending: false });
    if (error) throw error;
    return (data || []) as CompanyDocument[];
  },

  async createCompanyDocument(payload: { title: string; summary?: string; body?: string | null; category_id?: string | null; file_id?: string | null; version?: number; requires_ack: boolean; effective_date: string }): Promise<CompanyDocument> {
    ensureDb();
    const { data, error } = await supabase.from('company_documents').insert({ ...payload, version: payload.version || 1, active: true }).select('*').single();
    if (error) throw error;
    return data as CompanyDocument;
  },

  async updateCompanyDocument(id: string, patch: Partial<Omit<CompanyDocument, 'id'>>): Promise<void> {
    ensureDb();
    const { data, error } = await supabase.from('company_documents').update(patch).eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Only HR can change this document.');
  },

  async getAcknowledgements(): Promise<DocumentAcknowledgement[]> {
    ensureDb();
    const { data, error } = await supabase.from('document_acknowledgements').select('*').order('acknowledged_at', { ascending: false });
    if (error) throw error;
    return (data || []) as DocumentAcknowledgement[];
  },

  async acknowledgePolicy(companyDocId: string, userId: string, version: number): Promise<void> {
    ensureDb();
    const { error } = await supabase
      .from('document_acknowledgements')
      .insert({ company_doc_id: companyDocId, user_id: userId, version });
    if (error) throw error;
  },
};
