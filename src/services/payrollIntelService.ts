/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { anomalyService } from './intel/anomalyService';
import { costAnalyticsService } from './intel/costAnalyticsService';
import { expenseAnalysisService } from './intel/expenseAnalysisService';
import { forecastingService } from './intel/forecastingService';
import { intelReportsService } from './intel/intelReportsService';
import { payrollAnalysisService } from './intel/payrollAnalysisService';
import type { IntelSeries } from '../lib/intelSeries';
import type { AnomalyStatus, PayrollExpenseIntelV2Dashboard } from './intel/types';

export * from './intel/types';
export {
  anomalyService,
  costAnalyticsService,
  expenseAnalysisService,
  forecastingService,
  intelReportsService,
  payrollAnalysisService,
};

/** Backward-compatible alias for earlier single-file consumers */
export type PayrollExpenseIntelDashboard = PayrollExpenseIntelV2Dashboard;

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const payrollIntelService = {
  async getDashboardV2(input?: {
    months?: number;
    departmentId?: string | null;
    branchId?: string | null;
  }): Promise<PayrollExpenseIntelV2Dashboard> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_payroll_expense_intel_v2', {
      p_months: input?.months ?? 6,
      p_dept_id: input?.departmentId || null,
      p_branch_id: input?.branchId || null,
    });
    if (error) throw error;
    return data as PayrollExpenseIntelV2Dashboard;
  },

  /** Month-by-month totals behind the charts, up to two years back. The page does the filtering. */
  async getSeries(): Promise<IntelSeries> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_payroll_intel_series');
    if (error) throw error;
    return data as IntelSeries;
  },

  async getDashboard(months = 6): Promise<PayrollExpenseIntelV2Dashboard> {
    return this.getDashboardV2({ months });
  },

  async runScan() {
    return anomalyService.runScan();
  },

  async reviewAnomaly(anomalyId: string, status: AnomalyStatus, comment?: string): Promise<void> {
    return anomalyService.reviewAnomalyV2({ anomalyId, status, comment });
  },

  async upsertBudget(input: {
    period: string;
    departmentId?: string | null;
    branchId?: string | null;
    payrollBudget: number;
    expenseBudget: number;
    notes?: string;
  }): Promise<void> {
    return costAnalyticsService.upsertBudget(input);
  },

  async getReviewHistory(anomalyId: string) {
    return anomalyService.getReviewHistory(anomalyId);
  },

  exportCsv(dashboard: PayrollExpenseIntelV2Dashboard): void {
    intelReportsService.exportAnomalies(dashboard);
  },
};
