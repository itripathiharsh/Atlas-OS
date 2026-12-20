import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import type { IntelForecastSnapshot, PayrollExpenseIntelV2Dashboard } from './types';

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const forecastingService = {
  isDataSufficient(dash: PayrollExpenseIntelV2Dashboard): boolean {
    if (dash.access_scope === 'department') {
      return Number(dash.forecast.expense_months_available || 0) >= 2;
    }
    return (
      Number(dash.forecast.payroll_periods_available || 0) >= 2 ||
      Number(dash.forecast.expense_months_available || 0) >= 2
    );
  },

  async saveSnapshot(input: {
    targetPeriod: string;
    forecastPayroll: number;
    forecastExpense: number;
    confidence: string;
    methodology: string;
  }): Promise<IntelForecastSnapshot> {
    ensureDb();
    const { data, error } = await supabase.rpc('save_intel_forecast_snapshot', {
      p_target_period: input.targetPeriod,
      p_forecast_payroll: input.forecastPayroll,
      p_forecast_expense: input.forecastExpense,
      p_confidence: input.confidence,
      p_methodology: input.methodology,
    });
    if (error) throw error;
    return data as IntelForecastSnapshot;
  },

  compareActualVsForecast(dash: PayrollExpenseIntelV2Dashboard) {
    const actualPayrollByYm = new Map<string, number>();
    for (const r of dash.runs) {
      const ym = r.pay_date ? r.pay_date.slice(0, 7) : r.period;
      actualPayrollByYm.set(ym, (actualPayrollByYm.get(ym) || 0) + Number(r.gross_total || 0));
    }
    const actualExpenseByYm = new Map<string, number>();
    for (const e of dash.expense_monthly) {
      actualExpenseByYm.set(e.ym, Number(e.total || 0));
    }

    return dash.forecast_snapshots.map((s) => {
      const actualPayroll = actualPayrollByYm.get(s.target_period);
      const actualExpense = actualExpenseByYm.get(s.target_period);
      const totalForecast = Number(s.forecast_payroll || 0) + Number(s.forecast_expense || 0);
      const hasActual = actualPayroll !== undefined || actualExpense !== undefined;
      const totalActual = (actualPayroll || 0) + (actualExpense || 0);
      const variance = hasActual ? totalActual - totalForecast : null;
      return {
        ...s,
        actualPayroll: actualPayroll ?? null,
        actualExpense: actualExpense ?? null,
        totalForecast,
        totalActual: hasActual ? totalActual : null,
        variance,
      };
    });
  },
};
