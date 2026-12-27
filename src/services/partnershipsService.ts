import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Partner, PartnerComment, PartnerRequirement } from '../data/atlasData';
import { auditService } from './auditService';

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access partnerships');
}

export interface PartnerContactItem {
  id: string;
  partnerId: string;
  name: string;
  role: string;
  email: string;
  phone?: string | null;
}

function mapPartner(p: any): Partner {
  const firstContact = p.partner_contacts?.[0];
  // No synthetic fallbacks: absent data stays absent so the UI never
  // renders placeholder partnership information as if it were real.
  return {
    id: p.id,
    name: p.name,
    tier: p.tier || null,
    stage: p.stage || 'Prospect',
    domain: p.domain || '',
    website: p.website || '',
    partnershipPriority: p.partnership_priority || '',
    professionalsCount: p.professionals_count ?? null,
    contactPerson: firstContact?.name || '',
    contactRole: firstContact?.role || '',
    contactEmail: firstContact?.email || '',
    ownerId: p.owner_id || '',
    ownerName: p.owner?.name || '',
    scope: p.scope || '',
    statusText: p.status_text || '',
    nextAction: p.next_action || '',
    nextActionDate: p.next_action_date || '',
    connectedProjectId: p.project_id || '',
    endedReason: p.ended_reason || '',
    requirements: (p.partner_requirements || []).map((r: any): PartnerRequirement => ({
      id: r.id, kind: r.kind, title: r.title, details: r.details || '', status: r.status, dueDate: r.due_date || null,
      createdBy: r.created_by, createdByName: r.author?.name || 'Former colleague', createdAt: r.created_at
    })),
    comments: (p.partner_comments || []).map((c: any): PartnerComment => ({
      id: c.id, kind: c.kind, body: c.body, authorId: c.author_id, authorName: c.author?.name || 'Former colleague', createdAt: c.created_at
    })).sort((a: PartnerComment, b: PartnerComment) => b.createdAt.localeCompare(a.createdAt))
  };
}

const PARTNER_SELECT = '*, partner_contacts(*), owner:profiles!owner_id(name), partner_requirements(*, author:profiles!created_by(name)), partner_comments(*, author:profiles!author_id(name))';

export const partnershipsService = {
  async getPartners(): Promise<Partner[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('partners')
      .select(PARTNER_SELECT)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map(mapPartner);
  },

  async getPartnerById(id: string): Promise<Partner | null> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('partners')
      .select(PARTNER_SELECT)
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    return data ? mapPartner(data) : null;
  },

  async createPartner(partner: Partial<Partner>): Promise<{ error: string | null; data?: any }> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) return { error: 'Not authenticated: cannot create partner' };
    if (!partner.name?.trim()) return { error: 'Organization name is required' };

    // Only persist values the user actually provided — no invented defaults
    // and no automatic next-action text for newly created partners.
    const insertPayload: any = {
      name: partner.name.trim(),
      stage: partner.stage || 'Prospect',
      owner_id: partner.ownerId || user.id,
      next_action: partner.nextAction?.trim() || null,
      next_action_date: partner.nextActionDate || null,
      project_id: partner.connectedProjectId || null,
      website: partner.website?.trim() || null,
      partnership_priority: partner.partnershipPriority || null,
      professionals_count: partner.professionalsCount ?? null,
      scope: partner.scope?.trim() || null,
      status_text: partner.statusText?.trim() || null
    };
    if (partner.domain?.trim()) insertPayload.domain = partner.domain.trim();

    const { data, error } = await supabase
      .from('partners')
      .insert(insertPayload)
      .select()
      .single();

    if (error) return { error: error.message };
    if (!data) return { error: 'Partner creation failed: no data returned' };

    await auditService.logAuditEvent({
      action: 'PARTNER_CREATED',
      entityType: 'partner',
      entityId: data.id,
      details: { name: data.name, stage: data.stage }
    });

    return { error: null, data };
  },

  async updatePartner(id: string, p: Pick<Partner, 'name' | 'domain' | 'website' | 'partnershipPriority' | 'professionalsCount' | 'scope' | 'ownerId' | 'nextAction' | 'nextActionDate' | 'connectedProjectId'>): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase.from('partners').update({
      name: p.name.trim(),
      domain: p.domain.trim(),
      website: p.website.trim() || null,
      partnership_priority: p.partnershipPriority || null,
      professionals_count: p.professionalsCount,
      scope: p.scope.trim() || null,
      owner_id: p.ownerId,
      next_action: p.nextAction.trim() || null,
      next_action_date: p.nextActionDate || null,
      project_id: p.connectedProjectId || null,
      updated_at: new Date().toISOString()
    }).eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('You cannot change this partner.');
    await auditService.logAuditEvent({ action: 'PARTNER_UPDATED', entityType: 'partner', entityId: id, details: { name: p.name.trim() } });
  },

  async updateStage(partnerId: string, stage: Partner['stage'], endedReason?: string): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('partners')
      .update({ stage, ended_reason: stage === 'Ended' ? endedReason?.trim() || null : null, updated_at: new Date().toISOString() })
      .eq('id', partnerId)
      .select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Partner not found or not authorized');

    await auditService.logAuditEvent({
      action: 'PARTNER_STAGE_UPDATED',
      entityType: 'partner',
      entityId: partnerId,
      details: { stage }
    });
  },

  async deletePartner(id: string): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase.from('partners').delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Partner not found or not authorized');

    await auditService.logAuditEvent({
      action: 'PARTNER_DELETED',
      entityType: 'partner',
      entityId: id
    });
  },

  // ---- Requirements, technical changes and comments (084) ----
  async saveRequirement(partnerId: string, r: { id?: string; kind: PartnerRequirement['kind']; title: string; details: string; dueDate: string }): Promise<void> {
    ensureSupabase();
    const row = { kind: r.kind, title: r.title.trim(), details: r.details.trim() || null, due_date: r.dueDate || null };
    const { data, error } = r.id
      ? await supabase.from('partner_requirements').update(row).eq('id', r.id).select('id')
      : await supabase.from('partner_requirements').insert({ ...row, partner_id: partnerId }).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('You cannot change this.');
  },

  async setRequirementStatus(id: string, status: PartnerRequirement['status']): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase.from('partner_requirements').update({ status }).eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('You cannot change this.');
  },

  async removeRequirement(id: string): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase.from('partner_requirements').delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('You cannot delete this.');
  },

  async addComment(partnerId: string, body: string): Promise<void> {
    ensureSupabase();
    const { error } = await supabase.from('partner_comments').insert({ partner_id: partnerId, body: body.trim() });
    if (error) throw error;
  },

  async removeComment(id: string): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase.from('partner_comments').delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('You can only delete your own comments.');
  },

  // ---- Contacts ----
  async getContacts(partnerId: string): Promise<PartnerContactItem[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('partner_contacts')
      .select('*')
      .eq('partner_id', partnerId)
      .order('created_at', { ascending: true });

    if (error) throw error;
    return (data || []).map((c: any) => ({
      id: c.id,
      partnerId: c.partner_id,
      name: c.name,
      role: c.role,
      email: c.email,
      phone: c.phone
    }));
  },

  async addContact(partnerId: string, contact: { name: string; role: string; email: string; phone?: string }): Promise<void> {
    ensureSupabase();
    if (!contact.name?.trim()) throw new Error('Contact name is required');
    if (!contact.email?.trim()) throw new Error('Contact email is required');

    const { error } = await supabase.from('partner_contacts').insert({
      partner_id: partnerId,
      name: contact.name.trim(),
      role: contact.role?.trim() || 'Contact',
      email: contact.email.trim(),
      phone: contact.phone?.trim() || null
    });
    if (error) throw error;
  },

  async removeContact(contactId: string): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase.from('partner_contacts').delete().eq('id', contactId).select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Contact not found or not authorized');
  }
};
