import { describe, expect, it } from 'vitest';
import { canOpenPage, pageRuleFor, showInMenu } from '../../src/lib/pageAccess';
import { ALL_ROUTES } from '../../src/data/routeDirectory';
import { ADDON_ROUTE_MAP } from '../../src/services/addonsService';

const ROLES = ['super_admin', 'ceo', 'admin', 'hr', 'manager', 'team_lead', 'employee', 'intern', 'guest'];
const who = (path: string) => ROLES.filter((role) => canOpenPage({ role }, path)).join(' ');

describe('page access', () => {
  it('has a rule for every page, so a new page cannot be forgotten', () => {
    const paths = [...ALL_ROUTES.filter((r) => r.category !== 'Authentication').map((r) => r.path), ...ADDON_ROUTE_MAP.map((m) => m.prefix)];
    expect(paths.filter((p) => !pageRuleFor(p))).toEqual([]);
  });

  it('limits sensitive pages to the right people', () => {
    expect(who('/admin')).toBe('super_admin admin');
    expect(who('/executive')).toBe('super_admin ceo');
    expect(who('/people/hr')).toBe('super_admin admin hr');
    expect(who('/import-export')).toBe('super_admin admin hr');
    expect(who('/people-intel')).toBe('super_admin ceo admin hr');
    expect(who('/integrations/tally')).toBe('super_admin admin hr');
    expect(who('/my-team')).toBe('super_admin ceo admin hr manager team_lead');
    expect(who('/partnerships')).toBe('super_admin ceo admin manager');
    expect(who('/payroll-intel')).toBe('super_admin ceo admin hr manager');
    expect(who('/add-ons')).toBe('super_admin ceo admin');
    expect(who('/add-ons/duedate')).toBe('super_admin ceo admin');
  });

  it('keeps guests to what they were invited to', () => {
    for (const p of ['/people', '/person/x', '/payroll', '/leave', '/files', '/knowledge', '/add-ons/hirewise', '/onboarding', '/approvals', '/partnerships', '/partner/x']) expect(canOpenPage({ role: 'guest' }, p)).toBe(false);
    for (const p of ['/my-work', '/meeting/x', '/settings']) expect(canOpenPage({ role: 'guest' }, p)).toBe(true);
  });

  it('leaves everyday pages open to staff', () => {
    for (const p of ['/attendance', '/leave', '/payroll', '/expenses', '/lms', '/performance-okrs', '/add-ons/hirewise']) expect(showInMenu({ role: 'employee' }, p)).toBe(true);
  });

  it('keeps pages employees reach from notifications open but out of the menu', () => {
    for (const p of ['/doc-intel', '/onboarding']) {
      expect(canOpenPage({ role: 'employee' }, p)).toBe(true);
      expect(showInMenu({ role: 'employee' }, p)).toBe(false);
      expect(showInMenu({ role: 'hr' }, p)).toBe(true);
    }
  });

  it('puts Approvals in the menu only for people who approve', () => {
    const inMenu = ROLES.filter((role) => showInMenu({ role }, '/approvals')).join(' ');
    expect(inMenu).toBe('super_admin ceo admin hr manager team_lead');
    expect(canOpenPage({ role: 'employee' }, '/approvals')).toBe(true);
  });

  it('matches whole path segments and refuses signed-out visitors', () => {
    expect(canOpenPage({ role: 'employee' }, '/administrator')).toBe(true); // unknown: goes to the 404 page
    expect(canOpenPage({ role: 'employee' }, '/admin/users')).toBe(false);
    expect(canOpenPage(null, '/my-work')).toBe(false);
  });
});
