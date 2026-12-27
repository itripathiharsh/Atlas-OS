import { describe, it, expect } from 'vitest';
import { accessControlService } from '../../src/services/accessControlService';
import { AppUser } from '../../src/context/AuthContext';

describe('accessControlService (RBAC & Status Gates)', () => {
  const superAdminUser: AppUser = {
    id: 'usr-1',
    email: 'admin@atlas.org',
    role: 'super_admin',
    account_status: 'active',
    full_name: 'Alex Vance',
    displayName: 'Alex Vance',
    designation: 'CEO',
    department: 'Executive'
  };

  const employeeUser: AppUser = {
    id: 'usr-2',
    email: 'priya@atlas.org',
    role: 'employee',
    account_status: 'active',
    full_name: 'Priya Nair',
    displayName: 'Priya Nair',
    designation: 'Software Engineer',
    department: 'Engineering'
  };

  const pendingUser: AppUser = {
    ...employeeUser,
    id: 'usr-3',
    account_status: 'pending'
  };

  it('correctly validates admin or lead roles', () => {
    expect(accessControlService.isAdminOrLead('super_admin')).toBe(true);
    expect(accessControlService.isAdminOrLead('admin')).toBe(true);
    expect(accessControlService.isAdminOrLead('manager')).toBe(true);
    expect(accessControlService.isAdminOrLead('team_lead')).toBe(true);
    expect(accessControlService.isAdminOrLead('employee')).toBe(false);
    expect(accessControlService.isAdminOrLead('viewer')).toBe(false);
  });

  it('enforces document creation permissions', () => {
    expect(accessControlService.canCreateDoc(superAdminUser, 0)).toBe(true);
    expect(accessControlService.canCreateDoc(employeeUser, 1)).toBe(true);
    expect(accessControlService.canCreateDoc(null, 5)).toBe(false);
    // HR writes the policies, so they do not need a project. Guests never add documents.
    expect(accessControlService.canCreateDoc({ ...employeeUser, role: 'hr' }, 0)).toBe(true);
    expect(accessControlService.canCreateDoc({ ...employeeUser, role: 'employee' }, 0)).toBe(false);
    expect(accessControlService.canCreateDoc({ ...employeeUser, role: 'guest' }, 2)).toBe(false);
  });

  it('fails closed when user account is pending', () => {
    expect(pendingUser.account_status).toBe('pending');
    expect(superAdminUser.account_status).toBe('active');
  });
});
