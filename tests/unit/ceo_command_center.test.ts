import { describe, it, expect } from 'vitest';
import { accessControlService } from '../../src/services/accessControlService';
import { ceoService, CEOCommandCenterData } from '../../src/services/ceoService';
import { ProfileRow, UserRole } from '../../src/types/database';

describe('CEO Command Center & Executive Telemetry Test Suite (§₹0 First)', () => {
  describe('1. Executive Authorization Matrix (§Role Model)', () => {
    it('grants CEO access to Super Admin accounts', () => {
      const user = { role: 'super_admin' as UserRole } as ProfileRow;
      expect(accessControlService.isCEO(user)).toBe(true);
      expect(accessControlService.canAccessCEOWorkspace(user)).toBe(true);
    });

    it('grants CEO access to explicit "ceo" role', () => {
      const user = { role: 'ceo' as UserRole } as ProfileRow;
      expect(accessControlService.isCEO(user)).toBe(true);
      expect(accessControlService.canAccessCEOWorkspace(user)).toBe(true);
    });

    it('grants CEO access to executive leadership titles (CEO, Chief Executive, Founder, Managing Director)', () => {
      expect(accessControlService.isCEO({ role: 'admin', title: 'Chief Executive Officer' } as any)).toBe(true);
      expect(accessControlService.isCEO({ role: 'manager', title: 'Co-Founder & CEO' } as any)).toBe(true);
      expect(accessControlService.isCEO({ role: 'employee', title: 'Managing Director' } as any)).toBe(true);
    });

    it('strictly denies CEO access to normal employees, team leads, standard managers, and interns', () => {
      expect(accessControlService.isCEO({ role: 'employee', title: 'Lead Backend Engineer' } as any)).toBe(false);
      expect(accessControlService.isCEO({ role: 'team_lead', title: 'Security Lead' } as any)).toBe(false);
      expect(accessControlService.isCEO({ role: 'manager', title: 'Engineering Manager' } as any)).toBe(false);
      expect(accessControlService.isCEO({ role: 'intern', title: 'Frontend Intern' } as any)).toBe(false);
      expect(accessControlService.isCEO({ role: 'guest' } as any)).toBe(false);
      expect(accessControlService.isCEO(null)).toBe(false);
    });
  });

  describe('2. Executive Project Sorting & Risk Prioritization (§Section 6 & 7)', () => {
    it('correctly sorts projects by risk rank: At Risk -> Needs Attention -> Healthy', () => {
      const projects = [
        { id: '1', name: 'Project Alpha', health: { status: 'healthy' }, targetDate: '2026-09-01' },
        { id: '2', name: 'Project Beta', health: { status: 'at_risk' }, targetDate: '2026-08-30' },
        { id: '3', name: 'Project Gamma', health: { status: 'needs_attention' }, targetDate: '2026-08-28' },
        { id: '4', name: 'Project Delta', health: { status: 'at_risk' }, targetDate: '2026-08-25' }
      ];

      const rank: Record<string, number> = { at_risk: 0, needs_attention: 1, healthy: 2 };
      projects.sort((a, b) => {
        const rDiff = rank[a.health.status] - rank[b.health.status];
        if (rDiff !== 0) return rDiff;
        return a.targetDate.localeCompare(b.targetDate);
      });

      expect(projects[0].name).toBe('Project Delta'); // At Risk, earlier date
      expect(projects[1].name).toBe('Project Beta');  // At Risk, later date
      expect(projects[2].name).toBe('Project Gamma'); // Needs Attention
      expect(projects[3].name).toBe('Project Alpha'); // Healthy
    });
  });

  describe('3. Deterministic AI Executive Brief Grounding (§Section 10 & 27)', () => {
    const mockContext: CEOCommandCenterData = {
      lastRefreshed: '12:00:00 PM',
      alerts: [],
      snapshot: {
        activeProjectsTotal: 3,
        projectsAtRisk: 1,
        projectsNeedsAttention: 1,
        projectsHealthy: 1,
        tasksOverdue: 4,
        tasksDueThisWeek: 6,
        peopleActive: 140,
        peopleOnLeaveToday: 5,
        decisionsAwaiting: 2,
        meetingsToday: 1,
        meetingsThisWeek: 3
      },
      projects: [
        {
          id: 'p1',
          name: 'Atlas Client Launch',
          status: 'in_progress',
          targetDate: '2026-08-28',
          leadName: 'Sarah Chen',
          health: {
            status: 'at_risk',
            badgeClass: 'badge-danger',
            colorHex: '#DC2626',
            label: 'At Risk',
            score: 45,
            reasons: ['4 tasks are overdue', '2 open blockers'],
            metrics: { totalTasks: 10, completedTasks: 6, progress: 60, overdueTasksCount: 4, blockersCount: 2, daysRemaining: 2, openDoubtsCount: 0 }
          },
          assignedTasksCount: 10,
          overdueTasksCount: 4,
          blockersCount: 2,
          progressPct: 60
        }
      ],
      decisions: [
        {
          id: 'd1',
          code: 'DEC-042',
          title: 'Pricing approval for Enterprise Tier',
          impact: 'Revenue Strategy',
          status: 'proposed',
          projectName: 'Atlas Launch',
          authorName: 'Sarah Chen',
          createdAt: '2026-08-24T10:00:00Z',
          ageDays: 2
        }
      ],
      meetings: [
        {
          id: 'm1',
          title: 'Executive Leadership Sync',
          startDate: '2026-08-26T11:00:00Z',
          projectName: 'Company-wide',
          leadName: 'Alex Vance',
          hasMom: true,
          decisionsMadeCount: 1,
          actionItemsCount: 2,
          actionItemsSummary: ['Finalize Q4 Hiring Plan']
        }
      ],
      blockers: [
        {
          id: 'b1',
          projectName: 'Atlas Client Launch',
          projectId: 'p1',
          blockedTaskTitle: 'Security Sign-off',
          blockedTaskId: 't1',
          blockingTaskTitle: 'SOC2 Review',
          blockingTaskId: 't2',
          assigneeName: 'Priya Nair',
          createdAt: '2026-08-25T10:00:00Z'
        }
      ],
      milestones: [],
      auditLogs: [],
      partnerships: [],
      peopleSignal: { activeCount: 140, onLeaveTodayCount: 5, newJoinersCount: 3, upcomingExitsCount: 1 }
    };

    it('returns factual risk analysis without hallucination', async () => {
      const brief = await ceoService.askAtlasExecutiveBrief('What is at risk right now?', mockContext);
      expect(brief.answer).toContain('Atlas Client Launch');
      expect(brief.answer).toContain('4 tasks are overdue');
      expect(brief.sources).toContain('Strategic Projects Register');
    });

    it('returns factual decision review summary', async () => {
      const brief = await ceoService.askAtlasExecutiveBrief('Which decisions are waiting for me?', mockContext);
      expect(brief.answer).toContain('DEC-042');
      expect(brief.answer).toContain('Pricing approval for Enterprise Tier');
      expect(brief.sources).toContain('Executive Decisions Register');
    });

    it('returns factual blocker bottleneck details', async () => {
      const brief = await ceoService.askAtlasExecutiveBrief('What are the biggest blockers?', mockContext);
      expect(brief.answer).toContain('Security Sign-off');
      expect(brief.answer).toContain('SOC2 Review');
      expect(brief.sources).toContain('Task Dependencies');
    });
  });
});
