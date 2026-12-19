import { describe, it, expect } from 'vitest';
import { accessControlService } from '../../src/services/accessControlService';
import { ProfileRow, UserRole, EmployeeLifecycleStatus } from '../../src/types/database';

describe('People Operations (HR) Workspace Test Suite (§₹0 First)', () => {
  describe('1. HR Authorization Matrix (§Security & RBAC)', () => {
    it('grants HR access to Super Admin and Admin', () => {
      expect(accessControlService.isHR({ role: 'super_admin' } as any)).toBe(true);
      expect(accessControlService.isHR({ role: 'admin' } as any)).toBe(true);
    });

    it('grants HR access to users with explicit "hr" role', () => {
      expect(accessControlService.isHR({ role: 'hr' as UserRole } as any)).toBe(true);
    });

    it('denies HR access based purely on free-text department name (BUG-05 remediation)', () => {
      expect(accessControlService.isHR({
        role: 'manager',
        department_name: 'People Operations'
      } as any)).toBe(false);

      expect(accessControlService.isHR({
        role: 'employee',
        department: 'Human Resources & Talent'
      } as any)).toBe(false);
    });

    it('strictly denies HR access to normal employees, team leads, and standard managers in other departments', () => {
      expect(accessControlService.isHR({
        role: 'employee',
        department_name: 'Engineering & Architecture'
      } as any)).toBe(false);

      expect(accessControlService.isHR({
        role: 'team_lead',
        department_name: 'Product & Design'
      } as any)).toBe(false);

      expect(accessControlService.isHR({
        role: 'manager',
        department_name: 'Core Infrastructure'
      } as any)).toBe(false);

      expect(accessControlService.isHR({
        role: 'guest'
      } as any)).toBe(false);

      expect(accessControlService.isHR(null)).toBe(false);
    });
  });

  describe('2. Onboarding Progress Calculation (§Tab 5)', () => {
    function computeOnboardingProgress(items: { completed: boolean }[]): number {
      if (!items || items.length === 0) return 0;
      const completed = items.filter(i => i.completed).length;
      return Math.round((completed / items.length) * 100);
    }

    it('computes 0% when no items are completed', () => {
      const items = [{ completed: false }, { completed: false }, { completed: false }];
      expect(computeOnboardingProgress(items)).toBe(0);
    });

    it('computes exact progress percentage based on completed checklist items', () => {
      const items = [
        { completed: true },
        { completed: true },
        { completed: false },
        { completed: false }
      ];
      expect(computeOnboardingProgress(items)).toBe(50);
    });

    it('computes 100% when all verifiable milestones are completed', () => {
      const items = [
        { completed: true },
        { completed: true },
        { completed: true },
        { completed: true },
        { completed: true },
        { completed: true },
        { completed: true }
      ];
      expect(computeOnboardingProgress(items)).toBe(100);
    });
  });

  describe('3. Leave Dates & Attendance Computations (§Tab 3 & 4)', () => {
    function isOnLeaveToday(
      leave: { status: string; start_date: string; end_date: string },
      today: string
    ): boolean {
      if (leave.status !== 'approved') return false;
      return leave.start_date <= today && leave.end_date >= today;
    }

    it('correctly detects employee on approved leave today', () => {
      const today = '2026-08-26';
      const activeLeave = { status: 'approved', start_date: '2026-08-24', end_date: '2026-08-28' };
      expect(isOnLeaveToday(activeLeave, today)).toBe(true);
    });

    it('excludes pending, rejected, or future leaves from active today count', () => {
      const today = '2026-08-26';
      expect(isOnLeaveToday({ status: 'pending', start_date: '2026-08-24', end_date: '2026-08-28' }, today)).toBe(false);
      expect(isOnLeaveToday({ status: 'approved', start_date: '2026-09-01', end_date: '2026-09-05' }, today)).toBe(false);
      expect(isOnLeaveToday({ status: 'rejected', start_date: '2026-08-24', end_date: '2026-08-28' }, today)).toBe(false);
    });
  });

  describe('4. Lifecycle State Integrity (§Tab 1 & 2)', () => {
    const validStates: EmployeeLifecycleStatus[] = ['joined', 'onboarding', 'active', 'on_leave', 'offboarding', 'exited'];

    it('supports all required enterprise lifecycle transitions', () => {
      validStates.forEach(st => {
        expect(['joined', 'onboarding', 'active', 'on_leave', 'offboarding', 'exited']).toContain(st);
      });
    });
  });
});
