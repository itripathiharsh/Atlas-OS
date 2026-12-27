import { supabase } from '../lib/supabase';

/** The next free number in a list: after DEC-101 and DEC-102 comes DEC-103. Random numbers could already be taken. */
export async function nextCode(table: 'decisions' | 'knowledge_documents', prefix: string): Promise<string> {
  const { data, error } = await supabase.rpc('next_record_code', { p_table: table, p_prefix: prefix });
  if (error) throw error;
  return data as string;
}
