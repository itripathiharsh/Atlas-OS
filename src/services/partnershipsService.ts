import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Partner } from '../data/atlasData';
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
    connectedProjectId: p.project_id || ''
  };
}

const PARTNER_SELECT = '*, partner_contacts(*), owner:profiles!owner_id(name)';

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
      owner_id: user.id,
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

  async updatePartner(id: string, updates: Partial<{
    name: string; tier: string; scope: string; status_text: string;
    next_action: string; next_action_date: string; stage: Partner['stage']; project_id: string | null;
  }>): Promise<void> {
    ensureSupabase();
    const payload: any = {};
    if (updates.name !== undefined) payload.name = updates.name.trim();
    if (updates.tier !== undefined) payload.tier = updates.tier;
    if (updates.scope !== undefined) payload.scope = updates.scope.trim();
    if (updates.status_text !== undefined) payload.status_text = updates.status_text.trim();
    if (updates.next_action !== undefined) payload.next_action = updates.next_action.trim();
    if (updates.next_action_date !== undefined) payload.next_action_date = updates.next_action_date || null;
    if (updates.stage !== undefined) payload.stage = updates.stage;
    if (updates.project_id !== undefined) payload.project_id = updates.project_id;
    payload.updated_at = new Date().toISOString();

    const { data, error } = await supabase.from('partners').update(payload).eq('id', id).select('id');
    if (error) throw error;
    if (!data || data.length === 0) throw new Error('Partner not found or not authorized');

    await auditService.logAuditEvent({
      action: 'PARTNER_UPDATED',
      entityType: 'partner',
      entityId: id,
      details: updates
    });
  },

  async updateStage(partnerId: string, stage: Partner['stage']): Promise<void> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('partners')
      .update({ stage, updated_at: new Date().toISOString() })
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
