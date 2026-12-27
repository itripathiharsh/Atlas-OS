import { useEffect, useState } from 'react';
import { computeWorkingDays } from '../services/calendarLeaveService';
import { leaveOpsService } from '../services/leaveOpsService';
import type { WorkWeek } from './workWeek';

/** Working days in a leave, counted by the database so the form shows what will be deducted. Holidays are left out. */
export function useLeaveDays(userId: string | undefined, start: string, end: string, week: WorkWeek[]): number {
  const valid = Boolean(start && end && start <= end);
  const key = `${start}|${end}`;
  const [counted, setCounted] = useState<{ key: string; days: number } | null>(null);

  useEffect(() => {
    if (!userId || !valid) return;
    let stale = false;
    leaveOpsService.calculateWorkingDays(userId, start, end)
      .then((days) => { if (!stale) setCounted({ key, days }); })
      .catch((e) => console.warn('[Atlas] Leave days are estimated without holidays.', e));
    return () => { stale = true; };
  }, [userId, start, end, valid, key]);

  if (!valid) return 0;
  return counted?.key === key ? counted.days : computeWorkingDays(start, end, week);
}
