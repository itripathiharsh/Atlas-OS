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

export interface OnboardingDashboard {
  kpis: {
    total: number;
    upcoming: number;
    in_progress: number;
    completed: number;
    overdue_tasks: number;
    pending_documents: number;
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
    start_date: string;
    status: 'upcoming' | 'in_progress' | 'completed';
    stage: string;
    probation_start_date: string | null;
    probation_end_date: string | null;
    probation_status: string;
    welcome_sent_at: string | null;
    policy_acknowledged_at: string | null;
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
  is_default: boolean;
  items?: Array<{ id: string; title: string; owner_role: string; due_offset_days: number; position: number }>;
}

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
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

  async createTemplate(input: { name: string; employee_category: string; default_probation_months: number; items: Array<{ title: string; owner_role: string; due_offset_days: number }> }): Promise<void> {
    ensureDb();
    const { data: tpl, error } = await supabase
      .from('onboarding_templates')
      .insert({
        name: input.name,
        template_type: 'onboarding',
        employee_category: input.employee_category,
        default_probation_months: input.default_probation_months,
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

  async createJourney(params: { userId: string; startDate: string; templateId?: string | null; probationMonths?: number; welcomeMessage?: string }): Promise<string> {
    ensureDb();
    const { data, error } = await supabase.rpc('create_onboarding_journey', {
      p_user_id: params.userId,
      p_start_date: params.startDate,
      p_template_id: params.templateId || null,
      p_probation_months: params.probationMonths ?? 6,
      p_welcome_message: params.welcomeMessage || null,
    });
    if (error) throw error;
    return String(data);
  },

  async getJourneyDetails(onboardingId: string): Promise<{
    items: any[];
    documents: any[];
    assets: any[];
    reviews: any[];
  }> {
    ensureDb();
    const [items, docs, assets, reviews] = await Promise.all([
      supabase.from('hr_onboarding_items').select('*').eq('onboarding_id', onboardingId).order('due_date'),
      supabase.from('onboarding_documents').select('*').eq('onboarding_id', onboardingId).order('created_at'),
      supabase.from('onboarding_asset_allocations').select('*').eq('onboarding_id', onboardingId).order('allocated_at', { ascending: false }),
      supabase.from('onboarding_probation_reviews').select('*').eq('onboarding_id', onboardingId).order('created_at', { ascending: false }),
    ]);
    return {
      items: items.data || [],
      documents: docs.data || [],
      assets: assets.data || [],
      reviews: reviews.data || [],
    };
  },

  async toggleTaskItem(itemId: string, completed: boolean): Promise<void> {
    ensureDb();
    const { error } = await supabase
      .from('hr_onboarding_items')
      .update({ completed, completed_at: completed ? new Date().toISOString() : null })
      .eq('id', itemId);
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
    const { error } = await supabase
      .from('hr_onboarding')
      .update({ policy_acknowledged_at: new Date().toISOString() })
      .eq('id', onboardingId);
    if (error) throw error;
  },

  async submitDocumentRef(docId: string, referenceMasked: string): Promise<void> {
    ensureDb();
    const { error } = await supabase
      .from('onboarding_documents')
      .update({ status: 'submitted', reference_masked: referenceMasked, submitted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', docId);
    if (error) throw error;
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

  async allocateAsset(params: { onboardingId: string; category: string; label: string; serial?: string; itAssetId?: string; notes?: string }): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('allocate_onboarding_asset', {
      p_onboarding_id: params.onboardingId,
      p_asset_category: params.category,
      p_asset_label: params.label,
      p_serial: params.serial || null,
      p_it_asset_id: params.itAssetId || null,
      p_notes: params.notes || null,
    });
    if (error) throw error;
  },

  async acknowledgeAsset(allocId: string): Promise<void> {
    ensureDb();
    const { error } = await supabase
      .from('onboarding_asset_allocations')
      .update({ status: 'acknowledged', acknowledged_at: new Date().toISOString() })
      .eq('id', allocId);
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
};
