/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type DocIntelType =
  | 'pan'
  | 'aadhaar'
  | 'passport'
  | 'driving_licence'
  | 'education'
  | 'employment'
  | 'bank'
  | 'certification'
  | 'contract'
  | 'custom';

export interface DocIntelJob {
  id: string;
  user_id: string;
  employee_name: string;
  doc_type: DocIntelType;
  source_module: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  page_count: number;
  status: 'uploaded' | 'processing' | 'extracted' | 'requires_review' | 'verified' | 'rejected' | 'expired' | 'failed';
  confidence_score: number;
  ocr_engine: string;
  issue_date: string | null;
  expiry_date: string | null;
  retry_count: number;
  error_message: string | null;
  review_notes: string | null;
  created_at: string;
  fields: Array<{ field_key: string; field_label: string; value: string; corrected: boolean; confidence: number; is_sensitive: boolean }>;
  validations: Array<{ check_key: string; status: 'pass' | 'warn' | 'fail'; message: string }>;
}

export interface DocIntelDashboard {
  kpis: {
    total: number;
    requires_review: number;
    extracted: number;
    verified: number;
    rejected: number;
    expired: number;
    expiring_soon: number;
    failed: number;
  };
  jobs: DocIntelJob[];
  expiring: Array<{ id: string; employee_name: string; doc_type: string; file_name: string; expiry_date: string; status: string }>;
}

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export async function sha256HexFile(file: File | string): Promise<string> {
  const buf = typeof file === 'string'
    ? new TextEncoder().encode(file)
    : new Uint8Array(await file.arrayBuffer());
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const docIntelService = {
  async getDashboard(filters?: { docType?: string; status?: string; search?: string }): Promise<DocIntelDashboard> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_doc_intel_dashboard', {
      p_doc_type: filters?.docType || null,
      p_status: filters?.status || null,
      p_search: filters?.search || null,
    });
    if (error) throw error;
    return data as DocIntelDashboard;
  },

  async submitAndProcess(params: {
    userId: string;
    docType: DocIntelType;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    fileHash: string;
    extractedText?: string;
    sourceModule?: 'documents' | 'onboarding' | 'direct_upload';
    sourceRecordId?: string | null;
    storagePath?: string | null;
    issueDate?: string | null;
    expiryDate?: string | null;
    pageCount?: number;
  }): Promise<{ job_id: string; duplicate_skipped: boolean; status: string; confidence?: number }> {
    ensureDb();
    const { data, error } = await supabase.rpc('register_and_process_doc_intel', {
      p_user_id: params.userId,
      p_doc_type: params.docType,
      p_file_name: params.fileName,
      p_mime_type: params.mimeType,
      p_file_size_bytes: params.fileSizeBytes,
      p_file_hash: params.fileHash,
      p_extracted_text: params.extractedText || null,
      p_source_module: params.sourceModule || 'documents',
      p_source_record_id: params.sourceRecordId || null,
      p_storage_path: params.storagePath || null,
      p_issue_date: params.issueDate || null,
      p_expiry_date: params.expiryDate || null,
      p_page_count: params.pageCount ?? 1,
    });
    if (error) throw error;
    return data as any;
  },

  async reviewJob(jobId: string, status: 'verified' | 'rejected' | 'requires_review' | 'expired', notes?: string, corrections?: Record<string, string>): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('review_doc_intel_job', {
      p_job_id: jobId,
      p_status: status,
      p_notes: notes || null,
      p_corrections: corrections || {},
    });
    if (error) throw error;
  },

  async reprocessJob(jobId: string, extractedText?: string): Promise<{ job_id: string; status: string; retry_count: number }> {
    ensureDb();
    const { data, error } = await supabase.rpc('reprocess_doc_intel_job', {
      p_job_id: jobId,
      p_extracted_text: extractedText || null,
    });
    if (error) throw error;
    return data as any;
  },

  async scanExpiries(): Promise<{ reminders_sent: number; integration_events: number; workflows_started: number }> {
    ensureDb();
    const { data, error } = await supabase.rpc('scan_doc_intel_expiries');
    if (error) throw error;
    return data as any;
  },

  async getCategories(): Promise<Array<{ id: string; doc_type: string; display_name: string; required_fields: string[]; default_expiry_reminder_days: number; requires_hr_verification: boolean; active: boolean }>> {
    ensureDb();
    const { data, error } = await supabase.from('doc_intel_categories').select('*').order('display_name');
    if (error) throw error;
    return (data || []) as any[];
  },

  async upsertCategory(input: { docType: string; displayName: string; requiredFields: string[]; reminderDays: number; requiresHrVerification?: boolean }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('doc_intel_categories').upsert({
      doc_type: input.docType.toLowerCase().trim(),
      display_name: input.displayName.trim(),
      required_fields: input.requiredFields,
      default_expiry_reminder_days: input.reminderDays,
      requires_hr_verification: input.requiresHrVerification ?? true,
      active: true,
    }, { onConflict: 'organisation_id,doc_type' });
    if (error) throw error;
  },
};
