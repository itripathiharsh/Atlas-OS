/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export const ONBOARDING_STAGES = [
  { key: 'offer_accepted', label: 'Offer Accepted' },
  { key: 'pre_joining', label: 'Pre-Joining Info' },
  { key: 'document_submission', label: 'Document Submission' },
  { key: 'document_verification', label: 'Document Verification' },
  { key: 'record_creation', label: 'Record Creation' },
  { key: 'it_asset_prep', label: 'IT & Asset Prep' },
  { key: 'dept_intro', label: 'Department Intro' },
  { key: 'orientation', label: 'Orientation & Induction' },
  { key: 'completed', label: 'Completed' },
  { key: 'probation_initiated', label: 'Probation Initiated' },
] as const;

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';

export interface OnboardingDashboard {
  kpis: {
    total: number;
    upcoming: number;
    in_progress: number;
    completed: number;
    overdue_tasks: number;
    pending_documents: number;
    candidate_invites_open?: number;
    completion_pct: number;
    atlas_flow_enabled: boolean;
  };
  journeys: Array<{
    id: string;
    user_id: string;
    employee_name: string;
    email: string;
    title: string;
    department_name: string | null;
    branch_name: string | null;
    manager_name?: string | null;
    start_date: string;
    status: 'upcoming' | 'in_progress' | 'completed';
    stage: string;
    probation_start_date: string | null;
    probation_end_date: string | null;
    probation_value?: number;
    probation_unit?: 'days' | 'months';
    probation_status: string;
    welcome_message?: string | null;
    welcome_sent_at: string | null;
    welcome_resend_count?: number;
    policy_acknowledged_at: string | null;
    orientation_date?: string | null;
    orientation_time?: string | null;
    orientation_meeting_url?: string | null;
    orientation_host_id?: string | null;
    orientation_host_name?: string | null;
    handbook_summary?: string | null;
    day_one_agenda?: Array<{ time: string; title: string; owner: string }>;
    total_tasks: number;
    done_tasks: number;
    verified_docs: number;
    total_docs: number;
  }>;
}

export interface OnboardingTemplate {
  id: string;
  name: string;
  employee_category: string;
  default_probation_months: number;
  default_probation_value?: number;
  default_probation_unit?: 'days' | 'months';
  is_default: boolean;
  items?: Array<{ id: string; title: string; owner_role: string; due_offset_days: number; position: number }>;
}

export interface CandidateInvite {
  id: string;
  token_hint: string;
  candidate_name: string;
  candidate_email: string;
  job_title: string;
  department_id: string | null;
  branch_id: string | null;
  template_id: string | null;
  joining_date: string;
  probation_value: number;
  probation_unit: 'days' | 'months';
  welcome_message: string | null;
  handbook_summary: string | null;
  orientation_date: string | null;
  orientation_time: string | null;
  orientation_meeting_url: string | null;
  status: 'invited' | 'draft' | 'submitted' | 'changes_requested' | 'approved' | 'converted' | 'expired';
  expires_at: string;
  personal_data: Record<string, any>;
  kyc_data: Record<string, any>;
  education_data: Record<string, any>;
  dpdp_consent_at: string | null;
  submitted_at: string | null;
  hr_review_notes: string | null;
  converted_onboarding_id: string | null;
  created_at: string;
  proofs?: CandidateProof[];
}

export interface CandidateProof {
  id: string;
  invite_id: string;
  doc_type: string;
  title: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  storage_path: string;
  doc_number_masked: string | null;
  issuing_authority: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  review_status: 'pending' | 'verified' | 'rejected' | 'resubmission_requested';
  review_comment: string | null;
  uploaded_at: string;
}

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

async function sha256Hex(raw: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function generateSecureToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const onboardingAddonService = {
  async getDashboard(filters?: { deptId?: string; branchId?: string; status?: string; fromDate?: string; toDate?: string }): Promise<OnboardingDashboard> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_onboarding_dashboard', {
      p_dept_id: filters?.deptId || null,
      p_branch_id: filters?.branchId || null,
      p_status: filters?.status || null,
      p_from_date: filters?.fromDate || null,
      p_to_date: filters?.toDate || null,
    });
    if (error) throw error;
    return data as OnboardingDashboard;
  },

  /** Whether this person has an onboarding journey that isn't finished yet. */
  async hasOpenJourney(userId: string): Promise<boolean> {
    if (!isSupabaseConfigured) return false;
    const { data, error } = await supabase.from('hr_onboarding').select('id, status').eq('user_id', userId);
    return !error && (data || []).some((j: { status: string }) => j.status !== 'completed');
  },

  async getTemplates(): Promise<OnboardingTemplate[]> {
    ensureDb();
    const [{ data: tpls, error }, { data: items }] = await Promise.all([
      supabase.from('onboarding_templates').select('*').eq('template_type', 'onboarding').order('is_default', { ascending: false }).order('name'),
      supabase.from('onboarding_template_items').select('*').order('position'),
    ]);
    if (error) throw error;
    return (tpls || []).map((t: any) => ({
      ...t,
      items: (items || []).filter((i: any) => i.template_id === t.id),
    })) as OnboardingTemplate[];
  },

  async createTemplate(input: {
    name: string;
    employee_category: string;
    default_probation_value: number;
    default_probation_unit: 'days' | 'months';
    items: Array<{ title: string; owner_role: string; due_offset_days: number }>;
  }): Promise<void> {
    ensureDb();
    const approxMonths = input.default_probation_unit === 'months' ? input.default_probation_value : Math.max(1, Math.round(input.default_probation_value / 30));
    const { data: tpl, error } = await supabase
      .from('onboarding_templates')
      .insert({
        name: input.name,
        template_type: 'onboarding',
        employee_category: input.employee_category,
        default_probation_months: approxMonths,
        default_probation_value: input.default_probation_value,
        default_probation_unit: input.default_probation_unit,
      })
      .select('id')
      .single();
    if (error) throw error;
    if (input.items.length) {
      const { error: iErr } = await supabase.from('onboarding_template_items').insert(
        input.items.map((it, idx) => ({ template_id: tpl.id, title: it.title, owner_role: it.owner_role, due_offset_days: it.due_offset_days, position: idx + 1 }))
      );
      if (iErr) throw iErr;
    }
  },

  async createJourney(params: { userId: string; startDate: string; templateId?: string | null; probationValue?: number; probationUnit?: 'days' | 'months'; welcomeMessage?: string }): Promise<string> {
    ensureDb();
    const pMonths = params.probationUnit === 'days' ? Math.max(1, Math.round((params.probationValue ?? 90) / 30)) : (params.probationValue ?? 6);
    const { data, error } = await supabase.rpc('create_onboarding_journey', {
      p_user_id: params.userId,
      p_start_date: params.startDate,
      p_template_id: params.templateId || null,
      p_probation_months: pMonths,
      p_welcome_message: params.welcomeMessage || null,
    });
    if (error) throw error;
    const onbId = String(data);
    if (params.probationValue !== undefined) {
      await this.updateProbation({
        onboardingId: onbId,
        startDate: params.startDate,
        value: params.probationValue,
        unit: params.probationUnit || 'months',
      }).catch(() => {});
    }
    return onbId;
  },

  async getJourneyDetails(onboardingId: string, userId: string): Promise<{ items: any[]; documents: any[]; assets: any[]; equipment: any[]; reviews: any[] }> {
    ensureDb();
    const [items, docs, assets, equipment, reviews] = await Promise.all([
      supabase.from('hr_onboarding_items').select('*').eq('onboarding_id', onboardingId).order('due_date').order('created_at').order('title'),
      supabase.from('onboarding_documents').select('*').eq('onboarding_id', onboardingId).order('created_at').order('title'),
      supabase.from('onboarding_asset_allocations').select('*').eq('onboarding_id', onboardingId).order('allocated_at', { ascending: false }),
      supabase.from('it_assets').select('id, tag, name, category, serial').eq('assigned_to', userId).order('name'),
      supabase.from('onboarding_probation_reviews').select('*').eq('onboarding_id', onboardingId).order('created_at', { ascending: false }),
    ]);
    const failed = items.error || docs.error || assets.error || equipment.error || reviews.error;
    if (failed) throw failed;
    const handedOver = new Set((assets.data || []).map((a: any) => a.it_asset_id));
    return {
      items: items.data || [],
      documents: docs.data || [],
      assets: assets.data || [],
      // Things IT gave this person outside the joining checklist.
      equipment: (equipment.data || []).filter((a: any) => !handedOver.has(a.id)),
      reviews: reviews.data || [],
    };
  },

  async getInStockAssets(): Promise<any[]> {
    ensureDb();
    const { data } = await supabase.from('it_assets').select('id, tag, name, category, serial, status, warranty_end').eq('status', 'in_stock').order('name');
    return data || [];
  },

  async uploadProofFile(file: File, folder = 'onboarding'): Promise<{ storagePath: string; fileName: string; mimeType: string; fileSizeBytes: number }> {
    ensureDb();
    const allowed = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type.toLowerCase())) {
      throw new Error('Allowed proof formats: PDF, JPG, PNG, WEBP.');
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      throw new Error('Proof file must be between 1 byte and 10 MB.');
    }
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    const { data: prof } = await supabase.from('profiles').select('organisation_id').eq('id', sessionData.session?.user?.id || '').maybeSingle();
    const orgId = prof?.organisation_id || '00000000-0000-4000-8000-000000000001';
    const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : '.pdf';
    const safeName = file.name.replace(/[^a-zA-Z0-9._ -]/g, '_');
    const storagePath = `${orgId}/${folder}/${crypto.randomUUID()}${ext}`;

    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/atlas-files/${storagePath}`, {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'Content-Type': file.type,
      },
      body: file,
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Upload failed (${res.status}): ${txt}`);
    }
    return { storagePath, fileName: safeName, mimeType: file.type, fileSizeBytes: file.size };
  },

  async fetchProofBlobUrl(storagePath: string): Promise<string> {
    ensureDb();
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/atlas-files/${storagePath}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`Could not fetch proof (${res.status})`);
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  async submitDocumentProof(params: {
    docId: string;
    file?: File | null;
    referenceMasked?: string;
    issuingAuthority?: string;
    issueDate?: string;
    expiryDate?: string;
    proofNotes?: string;
  }): Promise<void> {
    ensureDb();
    let uploaded: { storagePath: string; fileName: string; mimeType: string; fileSizeBytes: number } | null = null;
    if (params.file) {
      uploaded = await this.uploadProofFile(params.file, 'onboarding');
    }
    const { error } = await supabase.rpc('submit_onboarding_document_proof', {
      p_doc_id: params.docId,
      p_reference_masked: params.referenceMasked || null,
      p_file_name: uploaded?.fileName || null,
      p_mime_type: uploaded?.mimeType || null,
      p_file_size_bytes: uploaded?.fileSizeBytes || null,
      p_storage_path: uploaded?.storagePath || null,
      p_issuing_authority: params.issuingAuthority || null,
      p_issue_date: params.issueDate || null,
      p_expiry_date: params.expiryDate || null,
      p_proof_notes: params.proofNotes || null,
    });
    if (error) throw error;
  },

  async toggleTaskItem(itemId: string, completed: boolean): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('set_onboarding_item_done', { p_item_id: itemId, p_done: completed });
    if (error) throw error;
  },

  async updateStage(onboardingId: string, stage: string, status?: string): Promise<void> {
    ensureDb();
    const patch: Record<string, any> = { stage, updated_at: new Date().toISOString() };
    if (status) patch.status = status;
    if (stage === 'completed') {
      patch.status = 'completed';
      patch.completed_at = new Date().toISOString();
    }
    const { error } = await supabase.from('hr_onboarding').update(patch).eq('id', onboardingId);
    if (error) throw error;
  },

  async acknowledgePolicy(onboardingId: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('acknowledge_onboarding_handbook', { p_onboarding_id: onboardingId });
    if (error) throw error;
  },

  /** With a title, asks for that one document. Without, asks for the usual joining documents. */
  async requestDocuments(onboardingId: string, title?: string): Promise<number> {
    ensureDb();
    const { data, error } = await supabase.rpc('request_onboarding_documents', { p_onboarding_id: onboardingId, p_title: title || null });
    if (error) throw error;
    return Number(data) || 0;
  },

  async reviewDocument(docId: string, status: 'verified' | 'rejected' | 'resubmission_requested', comment?: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('review_onboarding_document', {
      p_doc_id: docId,
      p_status: status,
      p_comment: comment || null,
    });
    if (error) throw error;
  },

  async allocateAssetV2(params: {
    onboardingId: string;
    category: string;
    label: string;
    serial?: string;
    itAssetId?: string | null;
    specs?: Record<string, any>;
    condition?: 'new' | 'good' | 'refurbished';
    expectedReturnDate?: string | null;
    notes?: string;
  }): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('allocate_onboarding_asset_v2', {
      p_onboarding_id: params.onboardingId,
      p_asset_category: params.category,
      p_asset_label: params.label,
      p_serial: params.serial || null,
      p_it_asset_id: params.itAssetId || null,
      p_specs: params.specs || {},
      p_condition: params.condition || 'new',
      p_expected_return_date: params.expectedReturnDate || null,
      p_notes: params.notes || null,
    });
    if (error) throw error;
  },

  async returnAsset(allocId: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('return_onboarding_asset', { p_alloc_id: allocId });
    if (error) throw error;
  },

  async acknowledgeAsset(allocId: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('onboarding_asset_allocations').update({ status: 'acknowledged', acknowledged_at: new Date().toISOString() }).eq('id', allocId);
    if (error) throw error;
  },

  async updateProbation(params: { onboardingId: string; startDate: string; value: number; unit: 'days' | 'months'; customEndDate?: string | null; status?: string | null }): Promise<any> {
    ensureDb();
    const { data, error } = await supabase.rpc('update_onboarding_probation', {
      p_onboarding_id: params.onboardingId,
      p_start_date: params.startDate,
      p_value: params.value,
      p_unit: params.unit,
      p_custom_end_date: params.customEndDate || null,
      p_status: params.status || null,
    });
    if (error) throw error;
    return data;
  },

  async updateWelcome(params: {
    onboardingId: string;
    welcomeMessage: string;
    orientationDate?: string | null;
    orientationTime?: string | null;
    orientationMeetingUrl?: string | null;
    orientationHostId?: string | null;
    handbookSummary?: string | null;
    dayOneAgenda?: Array<{ time: string; title: string; owner: string }>;
    resendNotification?: boolean;
  }): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('update_onboarding_welcome', {
      p_onboarding_id: params.onboardingId,
      p_welcome_message: params.welcomeMessage,
      p_orientation_date: params.orientationDate || null,
      p_orientation_time: params.orientationTime || null,
      p_orientation_meeting_url: params.orientationMeetingUrl || null,
      p_orientation_host_id: params.orientationHostId || null,
      p_handbook_summary: params.handbookSummary || null,
      p_day_one_agenda: params.dayOneAgenda || null,
      p_resend_notification: Boolean(params.resendNotification),
    });
    if (error) throw error;
  },

  async submitProbationReview(params: { onboardingId: string; feedback: string; recommendation: 'confirm' | 'extend' | 'terminate'; extensionDays?: number; applyToCore: boolean }): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('submit_probation_review', {
      p_onboarding_id: params.onboardingId,
      p_feedback: params.feedback,
      p_recommendation: params.recommendation,
      p_extension_days: params.extensionDays ?? null,
      p_apply_to_core: params.applyToCore,
    });
    if (error) throw error;
  },

  // --- Candidate Pre-Joining Portal (HR Side) ---
  async getCandidateInvites(): Promise<CandidateInvite[]> {
    ensureDb();
    const [{ data: invs, error }, { data: proofs }] = await Promise.all([
      supabase.from('onboarding_candidate_invites').select('*').order('created_at', { ascending: false }),
      supabase.from('onboarding_candidate_proofs').select('*').order('uploaded_at', { ascending: false }),
    ]);
    if (error) throw error;
    return (invs || []).map((i: any) => ({
      ...i,
      proofs: (proofs || []).filter((p: any) => p.invite_id === i.id),
    })) as CandidateInvite[];
  },

  async createCandidateInvite(params: {
    candidateName: string;
    candidateEmail: string;
    jobTitle: string;
    joiningDate: string;
    departmentId?: string | null;
    branchId?: string | null;
    templateId?: string | null;
    probationValue: number;
    probationUnit: 'days' | 'months';
    welcomeMessage?: string;
    handbookSummary?: string;
    orientationDate?: string;
    orientationTime?: string;
    orientationMeetingUrl?: string;
  }): Promise<{ inviteId: string; rawToken: string; portalUrl: string }> {
    ensureDb();
    const rawToken = generateSecureToken();
    const tokenHash = await sha256Hex(rawToken);
    const { data, error } = await supabase.rpc('create_candidate_invite', {
      p_token_hash: tokenHash,
      p_token_hint: rawToken.slice(-6),
      p_candidate_name: params.candidateName,
      p_candidate_email: params.candidateEmail,
      p_job_title: params.jobTitle,
      p_joining_date: params.joiningDate,
      p_department_id: params.departmentId || null,
      p_branch_id: params.branchId || null,
      p_template_id: params.templateId || null,
      p_probation_value: params.probationValue,
      p_probation_unit: params.probationUnit,
      p_welcome_message: params.welcomeMessage || null,
      p_handbook_summary: params.handbookSummary || null,
      p_orientation_date: params.orientationDate || null,
      p_orientation_time: params.orientationTime || null,
      p_orientation_meeting_url: params.orientationMeetingUrl || null,
      p_expires_days: 14,
    });
    if (error) throw error;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return { inviteId: String(data), rawToken, portalUrl: `${origin}/onboard-invite/${rawToken}` };
  },

  async reviewCandidateProof(proofId: string, status: 'verified' | 'rejected' | 'resubmission_requested', comment?: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('review_candidate_proof', { p_proof_id: proofId, p_status: status, p_comment: comment || null });
    if (error) throw error;
  },

  async convertCandidateInvite(inviteId: string, targetUserId: string): Promise<string> {
    ensureDb();
    const { data, error } = await supabase.rpc('convert_candidate_invite_to_journey', {
      p_invite_id: inviteId,
      p_target_user_id: targetUserId,
    });
    if (error) throw error;
    return String(data);
  },

  // --- Candidate Public Portal Helpers (NO auth session required — token-gated!) ---
  async fetchPublicInvite(token: string): Promise<{ invite: any; proofs: CandidateProof[] }> {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/onboarding-invite?token=${encodeURIComponent(token)}`);
    const j = await res.json();
    if (!res.ok) throw new Error(j.error || 'Could not load pre-joining portal.');
    return j;
  },

  async uploadPublicCandidateProof(params: {
    token: string;
    docType: string;
    title: string;
    file: File;
    docNumber?: string;
    issuingAuthority?: string;
    expiryDate?: string;
  }): Promise<CandidateProof> {
    const b64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(params.file);
    });
    const res = await fetch(`${SUPABASE_URL}/functions/v1/onboarding-invite/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: params.token,
        doc_type: params.docType,
        title: params.title,
        file_name: params.file.name,
        mime_type: params.file.type,
        data_base64: b64,
        doc_number: params.docNumber || null,
        issuing_authority: params.issuingAuthority || null,
        expiry_date: params.expiryDate || null,
      }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error || 'Proof upload failed.');
    return j.proof;
  },

  async savePublicCandidateForm(params: {
    token: string;
    personalData: Record<string, any>;
    kycData: Record<string, any>;
    educationData: Record<string, any>;
    dpdpConsent: boolean;
    submit: boolean;
  }): Promise<{ status: string }> {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/onboarding-invite/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: params.token,
        personal_data: params.personalData,
        kyc_data: params.kycData,
        education_data: params.educationData,
        dpdp_consent: params.dpdpConsent,
        submit: params.submit,
      }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error || 'Could not save onboarding form.');
    return j;
  },
};
