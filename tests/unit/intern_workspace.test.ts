import { describe, it, expect } from 'vitest';
import { accessControlService } from '../../src/services/accessControlService';
import { ProfileRow, UserRole } from '../../src/types/database';

describe('Intern access (§₹0 First)', () => {
  describe('1. Intern Authorization & Role Detection (§Access Matrix)', () => {
    it('detects intern by explicit "intern" role', () => {
      const user = { role: 'intern' as UserRole } as ProfileRow;
      expect(accessControlService.isIntern(user)).toBe(true);
    });

    it('detects intern by "Intern" in job title for employee accounts', () => {
      const user = { role: 'employee' as UserRole, title: 'Software Engineering Intern' } as ProfileRow;
      expect(accessControlService.isIntern(user)).toBe(true);
    });

    it('returns false for standard non-intern employees', () => {
      const regularEmp = { role: 'employee' as UserRole, title: 'Senior Frontend Engineer' } as ProfileRow;
      expect(accessControlService.isIntern(regularEmp)).toBe(false);
      expect(accessControlService.isIntern(null)).toBe(false);
    });
  });

  describe('2. Strict Intern Capability Restrictions (§Zero Privilege Escalation)', () => {
    const internUser = { id: 'test-intern-id', role: 'intern' as UserRole, title: 'Product Intern' } as ProfileRow;

    it('denies intern from creating projects', () => {
      expect(accessControlService.canCreateProject(internUser)).toBe(false);
    });

    it('denies intern from publishing company broadcasts/announcements', () => {
      expect(accessControlService.canCreateAnnouncement(internUser)).toBe(false);
    });

    it('denies intern from creating or managing company decisions', () => {
      expect(accessControlService.canManageDecisions(internUser)).toBe(false);
    });

    it('denies intern from accessing HR operations', () => {
      expect(accessControlService.isHR(internUser)).toBe(false);
      expect(accessControlService.canAccessHROperations(internUser)).toBe(false);
    });

    it('denies intern from being treated as admin or lead', () => {
      expect(accessControlService.isAdminOrLead(internUser.role)).toBe(false);
      expect(accessControlService.isManagerOrAbove(internUser.role)).toBe(false);
    });
  });
});
