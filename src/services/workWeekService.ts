import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { DEFAULT_WORK_WEEK, type WorkWeek } from '../lib/workWeek';

export const workWeekService = {
  /** Which days I work, with every change and the date it started. */
  async getMine(): Promise<WorkWeek[]> {
    if (!isSupabaseConfigured) return DEFAULT_WORK_WEEK;
    const { data, error } = await supabase.rpc('my_work_week');
    if (error) throw error;
    return data?.length ? (data as WorkWeek[]) : DEFAULT_WORK_WEEK;
  },

  /** HR and admins only; the database checks it. */
  async save(plan: Pick<WorkWeek, 'weekly_off_days' | 'some_weeks_off'>, from: string): Promise<void> {
    const { error } = await supabase.rpc('set_work_week', { p_weekly_off_days: plan.weekly_off_days, p_from: from, p_some_weeks_off: plan.some_weeks_off || {} });
    if (error) throw error;
  },
};
