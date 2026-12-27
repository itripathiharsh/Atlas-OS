import { supabase } from '../lib/supabase';

export const TEAM_SIZES = [['1-10', '1 to 10 people'], ['11-50', '11 to 50 people'], ['51-200', '51 to 200 people'], ['201-1000', '201 to 1,000 people'], ['1000+', 'More than 1,000 people']] as const;
export const PRODUCTS = ['Atlas', 'Hirewise', 'Duedate', 'Pulse', 'Deskly', 'Standup', 'More than one'] as const;
export type AccessStatus = 'new' | 'talking' | 'signed' | 'declined';

export interface AccessRequest {
  id: string;
  name: string;
  email: string;
  company: string;
  country: string | null;
  team_size: string | null;
  product: string;
  message: string;
  status: AccessStatus;
  created_at: string;
}

export interface AccessForm {
  name: string;
  email: string;
  company: string;
  country: string;
  teamSize: string;
  product: string;
  message: string;
  understood: boolean;
}

const check = (error: { message?: string } | null, fallback: string) => {
  if (error) throw new Error(error.message || fallback);
};

/** People asking to use Atlas. Anyone can send one; only the owner of the product can read them. */
export const accessRequestsService = {
  async send(f: AccessForm): Promise<void> {
    const { error } = await supabase.rpc('request_access', {
      p_name: f.name, p_email: f.email, p_company: f.company, p_country: f.country, p_team_size: f.teamSize, p_product: f.product, p_message: f.message, p_understood: f.understood,
    });
    // Our own messages are written for people; anything else is not worth showing them.
    if (error) throw new Error(error.code === 'P0001' && error.message ? error.message : 'Your message could not be sent just now. Please try again in a few minutes.');
  },

  async isOwner(): Promise<boolean> {
    const { data } = await supabase.rpc('is_product_owner');
    return data === true;
  },

  async countNew(): Promise<number> {
    const { count } = await supabase.from('access_requests').select('id', { count: 'exact', head: true }).eq('status', 'new');
    return count ?? 0;
  },

  async list(): Promise<AccessRequest[]> {
    const { data, error } = await supabase.from('access_requests').select('*').order('created_at', { ascending: false });
    check(error, 'Could not load the requests');
    return (data ?? []) as AccessRequest[];
  },

  async setStatus(id: string, status: AccessStatus): Promise<void> {
    const { error } = await supabase.rpc('set_access_request_status', { p_id: id, p_status: status });
    check(error, 'Could not save that');
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from('access_requests').delete().eq('id', id);
    check(error, 'Could not delete the request');
  },
};
