import { describe, it, expect } from 'vitest';
import { maskValue } from '../../src/services/employeeCoreService';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Phase 2 — Employee, Attendance, Shifts, OT & Leave', () => {
  it('maskValue preserves only trailing characters for statutory/bank fields', () => {
    expect(maskValue('ABCDE1234F', 4)).toBe('XXXXXX234F');
    expect(maskValue('123456789012', 4)).toBe('XXXXXXXX9012');
    expect(maskValue('4321', 4)).toBe('4321');
  });

  it('migration 034 includes canonical employees, sensitive tables, shifts, OT, regularisation & leave ledger', () => {
    const sql = read('supabase/migrations/034_phase2_hr_attendance_leave.sql');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.employees');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.employee_statutory_ids');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.employee_bank_accounts');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.employment_history');
    expect(sql).toContain('SENSITIVE_PII_VIEWED');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.shifts');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.attendance_regularisations');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.overtime_requests');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.leave_balance_ledger');
    expect(sql).toContain('get_team_leave_calendar');
  });

  it('AttendanceScreen has Field mode, corrections and overtime; LeaveScreen wires LeaveOpsPanel; /my-team routed', () => {
    expect(read('src/screens/AttendanceScreen.tsx')).toContain('submitRegularisation');
    expect(read('src/screens/AttendanceScreen.tsx')).toContain('submitOvertime');
    expect(read('src/screens/AttendanceScreen.tsx')).toContain("'field'");
    expect(read('src/screens/LeaveScreen.tsx')).toContain('LeaveOpsPanel');
    expect(read('src/App.tsx')).toContain('/my-team');
    expect(read('src/components/Sidebar.tsx')).toContain('/my-team');
  });
});
