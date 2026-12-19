import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { buildCsvBlob, triggerDownload } from './payrollEngineService';

export interface ExpenseCategory {
  id: string;
  code: string;
  name: string;
  monthly_cap?: number | null;
  annual_cap?: number | null;
  requires_receipt: boolean;
  active: boolean;
}

export interface FullExpenseClaim {
  id: string;
  user_id: string;
  title: string;
  category: string;
  category_id?: string | null;
  amount: number;
  currency: string;
  submitted_at: string;
  expense_date?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reimbursement_status: 'unpaid' | 'queued_in_payroll' | 'paid';
  receipt_ref?: string | null;
  receipt_file_id?: string | null;
  review_comment?: string | null;
  utr_reference?: string | null;
  paid_at?: string | null;
}

function ensureDb(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const expensesService = {
  async getCategories(): Promise<ExpenseCategory[]> {
    ensureDb();
    const { data, error } = await supabase.from('expense_categories').select('*').order('name');
    if (error) throw error;
    return (data || []) as ExpenseCategory[];
  },

  async getClaims(): Promise<FullExpenseClaim[]> {
    ensureDb();
    const { data, error } = await supabase.from('expense_claims').select('*').order('submitted_at', { ascending: false }).limit(200);
    if (error) throw error;
    return (data || []) as FullExpenseClaim[];
  },

  async submitClaim(payload: {
    userId: string;
    title: string;
    category: string;
    categoryId?: string | null;
    amount: number;
    expenseDate: string;
    receiptFileId?: string | null;
    receiptRef?: string | null;
  }): Promise<FullExpenseClaim> {
    ensureDb();
    const { data, error } = await supabase
      .from('expense_claims')
      .insert({
        user_id: payload.userId,
        title: payload.title,
        category: payload.category,
        category_id: payload.categoryId || null,
        amount: payload.amount,
        expense_date: payload.expenseDate,
        receipt_file_id: payload.receiptFileId || null,
        receipt_ref: payload.receiptRef || null,
        currency: 'INR',
        status: 'pending',
        reimbursement_status: 'unpaid',
      })
      .select('*')
      .single();
    if (error) throw error;
    return data as FullExpenseClaim;
  },

  async decideClaim(id: string, status: 'approved' | 'rejected', comment?: string): Promise<void> {
    ensureDb();
    const { error } = await supabase
      .from('expense_claims')
      .update({ status, review_comment: comment || null })
      .eq('id', id);
    if (error) throw error;
  },

  async markReimbursed(id: string, utrReference: string): Promise<void> {
    ensureDb();
    const { error } = await supabase
      .from('expense_claims')
      .update({ reimbursement_status: 'paid', utr_reference: utrReference, paid_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
  },

  exportFinanceCsv(claims: FullExpenseClaim[]): void {
    const blob = buildCsvBlob(
      ['ID', 'User', 'Title', 'Category', 'Amount (INR)', 'Status', 'Reimbursement', 'UTR', 'Date'],
      claims.map((c) => [c.id, c.user_id, c.title, c.category, c.amount, c.status, c.reimbursement_status, c.utr_reference || '', c.submitted_at])
    );
    triggerDownload(blob, 'atlas-expenses-finance.csv');
  },
};
