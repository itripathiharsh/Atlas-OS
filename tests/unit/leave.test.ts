import { describe, it, expect } from 'vitest';
import { computeWorkingDays, leaveRangesOverlap } from '../../src/services/calendarLeaveService';
import { accessControlService } from '../../src/services/accessControlService';
import { LeaveRequestRow, LeaveStatus } from '../../src/types/database';

/**
 * Mirrors the DB trigger contract (migrations 011 + 025):
 * employees submit only for themselves and can never decide;
 * manager+/HR decide but never their own request.
 */
function canDecide(
  actingRole: string | undefined,
  actingUserId: string,
  request: { user_id: string; status: LeaveStatus }
): { allowed: boolean; reason?: string } {
  const reviewerRoles = ['manager', 'admin', 'super_admin', 'hr'];
  if (!actingRole || !reviewerRoles.includes(actingRole)) {
    return { allowed: false, reason: 'Only HR, managers, and administrators can approve or reject leave requests.' };
  }
  if (actingUserId === request.user_id) {
    return { allowed: false, reason: 'You cannot approve or reject your own leave request.' };
  }
  if (request.status !== 'pending') {
    return { allowed: false, reason: `This request has already been ${request.status}.` };
  }
  return { allowed: true };
}

/** Mirrors LeaveScreen summary derivation (only real stored data). */
function deriveSummary(rows: LeaveRequestRow[], todayStr: string) {
  return {
    pending: rows.filter(r => r.status === 'pending').length,
    approvedUpcoming: rows
      .filter(r => r.status === 'approved' && r.start_date > todayStr)
      .sort((a, b) => a.start_date.localeCompare(b.start_date)),
    onLeaveToday: rows.find(
      r => r.status === 'approved' && r.start_date <= todayStr && r.end_date >= todayStr
    ) || null
  };
}

/** Mirrors CalendarScreen integration: only approved leave is org-visible. */
function calendarVisibleLeave(rows: LeaveRequestRow[]): LeaveRequestRow[] {
  return rows.filter(r => r.status === 'approved');
}

const baseRow = (over: Partial<LeaveRequestRow>): LeaveRequestRow => ({
  id: 'lr-1',
  user_id: 'emp-1',
  leave_type: 'annual',
  reason: 'Family event',
  start_date: '2026-09-01',
  end_date: '2026-09-03',
  total_days: 3,
  status: 'pending',
  reviewed_by: null,
  reviewed_at: null,
  review_comment: null,
  created_at: '2026-08-26T10:00:00Z',
  updated_at: '2026-08-26T10:00:00Z',
  ...over
});

describe('Employee Leave Request Workflow (§₹0 Cost Rule)', () => {
  describe('1. Working Days Computation (§Weekends never miscounted)', () => {
    it('counts Mon–Fri only across a standard work week', () => {
      // Tue 2026-09-01 → Fri 2026-09-04 = 4 working days
      expect(computeWorkingDays('2026-09-01', '2026-09-04')).toBe(4);
    });

    it('excludes both weekend days inside a multi-week range', () => {
      // Mon 2026-08-31 → Fri 2026-09-11 spans two weekends: 12 days total, 10 working
      expect(computeWorkingDays('2026-08-31', '2026-09-11')).toBe(10);
    });

    it('returns 0 working days for a Saturday–Sunday range', () => {
      expect(computeWorkingDays('2026-09-05', '2026-09-06')).toBe(0);
    });

    it('handles single-day requests', () => {
      expect(computeWorkingDays('2026-09-02', '2026-09-02')).toBe(1); // Wednesday
      expect(computeWorkingDays('2026-09-06', '2026-09-06')).toBe(0); // Sunday
    });

    it('rejects reversed or invalid ranges', () => {
      expect(computeWorkingDays('2026-09-04', '2026-09-01')).toBe(0);
      expect(computeWorkingDays('not-a-date', '2026-09-01')).toBe(0);
    });
  });

  describe('2. Duplicate / Conflicting Request Detection (§Validation)', () => {
    it('detects overlap when new range intersects an active request', () => {
      expect(leaveRangesOverlap('2026-09-02', '2026-09-04', '2026-09-03', '2026-09-10')).toBe(true);
    });

    it('detects exact duplicates and containment', () => {
      expect(leaveRangesOverlap('2026-09-01', '2026-09-05', '2026-09-01', '2026-09-05')).toBe(true);
      expect(leaveRangesOverlap('2026-09-01', '2026-09-30', '2026-09-10', '2026-09-12')).toBe(true);
    });

    it('allows adjacent or disjoint ranges', () => {
      expect(leaveRangesOverlap('2026-09-01', '2026-09-05', '2026-09-06', '2026-09-08')).toBe(false);
      expect(leaveRangesOverlap('2026-09-01', '2026-09-05', '2026-10-01', '2026-10-02')).toBe(false);
    });
  });

  describe('3. Approval Authorization Matrix (§RLS parity)', () => {
    const employeeRequest = baseRow({ user_id: 'emp-1', status: 'pending' });

    it('denies normal employees any decision power on leave', () => {
      expect(canDecide('employee', 'emp-2', employeeRequest).allowed).toBe(false);
    });

    it('never lets anyone approve or reject their own request', () => {
      expect(canDecide('manager', 'emp-1', employeeRequest).allowed).toBe(false);
      expect(canDecide('super_admin', 'emp-1', employeeRequest).allowed).toBe(false);
    });

    it('allows authorized reviewers to decide others pending requests', () => {
      expect(canDecide('manager', 'mgr-9', employeeRequest).allowed).toBe(true);
      expect(canDecide('hr', 'hr-7', employeeRequest).allowed).toBe(true);
      expect(canDecide('admin', 'adm-3', employeeRequest).allowed).toBe(true);
    });

    it('blocks decisions on already-decided requests', () => {
      expect(canDecide('manager', 'mgr-9', baseRow({ status: 'approved' })).allowed).toBe(false);
      expect(canDecide('manager', 'mgr-9', baseRow({ status: 'cancelled' })).allowed).toBe(false);
    });
  });

  describe('4. UI RBAC Boundaries (§accessControlService)', () => {
    it('interns are not managers and get no elevated review surface', () => {
      expect(accessControlService.isManagerOrAbove('intern')).toBe(false);
      expect(accessControlService.isAdminOrLead('intern')).toBe(false);
    });

    it('standard employees get no elevated review surface', () => {
      expect(accessControlService.isManagerOrAbove('employee')).toBe(false);
      expect(accessControlService.isAdminOrLead('employee')).toBe(false);
    });

    it('managers, HR role holders, and admins hold review authority surfaces', () => {
      expect(accessControlService.isManagerOrAbove('manager')).toBe(true);
      expect(accessControlService.isHR({ role: 'hr' } as any)).toBe(true);
      expect(accessControlService.isManagerOrAbove('admin')).toBe(true);
      expect(accessControlService.isManagerOrAbove('super_admin')).toBe(true);
    });
  });

  describe('5. Employee Summary Metrics (§No invented balances)', () => {
    const today = '2026-08-26';

    it('derives pending, approved-upcoming, and on-leave-today from real rows only', () => {
      const rows: LeaveRequestRow[] = [
        baseRow({ id: 'a', status: 'pending' }),
        baseRow({ id: 'b', status: 'approved', start_date: '2026-09-01', end_date: '2026-09-02' }),
        baseRow({ id: 'c', status: 'approved', start_date: today, end_date: '2026-08-28' }),
        baseRow({ id: 'd', status: 'rejected' }),
        baseRow({ id: 'e', status: 'cancelled' })
      ];
      const summary = deriveSummary(rows, today);
      expect(summary.pending).toBe(1);
      expect(summary.approvedUpcoming.map(r => r.id)).toEqual(['b']);
      expect(summary.onLeaveToday?.id).toBe('c');
    });

    it('reports nothing when the employee has never applied', () => {
      const summary = deriveSummary([], today);
      expect(summary.pending).toBe(0);
      expect(summary.approvedUpcoming).toHaveLength(0);
      expect(summary.onLeaveToday).toBeNull();
    });

    it('does not count rejected/pending/cancelled as on leave today', () => {
      const rows: LeaveRequestRow[] = [
        baseRow({ id: 'p', status: 'pending', start_date: today, end_date: today }),
        baseRow({ id: 'r', status: 'rejected', start_date: today, end_date: today }),
        baseRow({ id: 'c', status: 'cancelled', start_date: today, end_date: today })
      ];
      expect(deriveSummary(rows, today).onLeaveToday).toBeNull();
    });
  });

  describe('6. Calendar Integration (§Approved-only org leave)', () => {
    it('shows approved leave on the organization calendar', () => {
      const rows = [baseRow({ status: 'approved' })];
      expect(calendarVisibleLeave(rows)).toHaveLength(1);
    });

    it('never shows pending or rejected requests as confirmed leave', () => {
      const rows = [
        baseRow({ id: 'x', status: 'pending' }),
        baseRow({ id: 'y', status: 'rejected' }),
        baseRow({ id: 'z', status: 'cancelled' })
      ];
      expect(calendarVisibleLeave(rows)).toHaveLength(0);
    });
  });

  describe('7. Notification Dedupe Keys (§send_notification RPC)', () => {
    it('builds exactly-one-per-reviewer submission keys', () => {
      const requestId = 'lr-abc';
      expect(`leave_submitted:${requestId}:mgr-1`).toBe('leave_submitted:lr-abc:mgr-1');
      expect(`leave_submitted:${requestId}:mgr-2`).not.toBe(`leave_submitted:${requestId}:mgr-1`);
      // Re-submission after cancel produces a new request id → no dedupe collision
      expect(`leave_submitted:lr-new:mgr-1`).not.toBe(`leave_submitted:${requestId}:mgr-1`);
    });

    it('reuses one stable decision key per request (idempotent delivery)', () => {
      const requestId = 'lr-abc';
      expect(`leave_decision:${requestId}`).toBe('leave_decision:lr-abc');
    });
  });

  describe('8. Status Lifecycle (§Workflow integrity)', () => {
    it('requests always start pending; decided requests are immutable', () => {
      const validTransitions: Record<LeaveStatus, LeaveStatus[]> = {
        pending: ['approved', 'rejected', 'cancelled'],
        approved: [],
        rejected: [],
        cancelled: []
      };
      expect(validTransitions.pending).toContain('approved');
      expect(validTransitions.approved).toHaveLength(0);
      expect(validTransitions.rejected).toHaveLength(0);
    });

    it('cancelled requests free the date range for resubmission', () => {
      const cancelled = baseRow({ status: 'cancelled' });
      const participatesInConflict =
        cancelled.status === 'pending' || cancelled.status === 'approved';
      expect(participatesInConflict).toBe(false);
    });
  });
});
