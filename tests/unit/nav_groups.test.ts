import { describe, expect, it } from 'vitest';
import { ALL_ROUTES } from '../../src/data/routeDirectory';
import { activeNavPath, groupNav, NAV_GROUPS, navGroupFor } from '../../src/lib/navGroups';
import { showInMenu } from '../../src/lib/pageAccess';
import { ADDON_ROUTE_MAP } from '../../src/services/addonsService';

const ALL = [...new Set(NAV_GROUPS.flatMap((g) => [...g.paths] as string[]))];
const menu = (role: string) => Object.fromEntries(groupNav(ALL.filter((path) => showInMenu({ role }, path)).map((path) => ({ path }))).map((g) => [g.title, g.items.map((i) => i.path)]));

describe('left menu', () => {
  it('shows every page once, whoever is looking', () => {
    for (const role of ['super_admin', 'ceo', 'admin', 'hr', 'manager', 'team_lead', 'employee', 'intern', 'guest']) {
      const shown = Object.values(menu(role)).flat();
      expect(shown.sort(), role).toEqual(ALL.filter((path) => showInMenu({ role }, path)).sort());
    }
  });

  it('keeps every heading short', () => {
    expect(Object.keys(menu('super_admin'))).toEqual(['Work', 'Organisation', 'HR', 'Pay & Benefits', 'Hiring & Growth', 'Reports', 'Settings']);
    for (const g of NAV_GROUPS) expect(g.paths.length, g.title).toBeLessThanOrEqual(8);
    expect(ALL.length).toBe(NAV_GROUPS.flatMap((g) => [...g.paths]).length);
  });

  it('gives each person the headings they need', () => {
    expect(Object.keys(menu('employee'))).toEqual(['Work', 'Organisation', 'HR', 'Pay & Benefits', 'Hiring & Growth', 'Settings']);
    expect(menu('employee').HR).toEqual(['/attendance', '/leave', '/documents', '/requests']);
    expect(menu('employee')['Pay & Benefits']).toEqual(['/payroll', '/expenses', '/talent']);
    expect(menu('hr').HR).toEqual(expect.arrayContaining(['/requests', '/people/hr', '/doc-intel']));
    expect(menu('manager').Reports).toEqual(['/insights', '/reports']);
    expect(menu('guest')).toEqual({ Work: ['/my-work', '/notifications', '/projects', '/calendar', '/meetings'], Settings: ['/settings'] });
  });

  it('has a place for every add-on page, and never loses a new one', () => {
    for (const { prefix } of ADDON_ROUTE_MAP.filter((m) => !['/assistant', '/add-ons/lms'].includes(m.prefix))) expect(navGroupFor(prefix), prefix).toBeTruthy();
    expect(groupNav([{ path: '/brand-new' }])).toEqual([{ title: 'Organisation', items: [{ path: '/brand-new' }] }]);
  });

  it('lights one item, also when a single project, person or meeting is open', () => {
    const at = (path: string) => activeNavPath(path, ALL);
    expect(['/', '/task/1', '/project/1', '/meeting/1', '/person/1', '/document/1', '/discussions', '/people/hr', '/people', '/add-ons/hirewise', '/add-ons'].map(at))
      .toEqual(['/my-work', '/my-work', '/projects', '/meetings', '/people', '/knowledge', '/announcements', '/people/hr', '/people', '/add-ons/hirewise', '/add-ons']);
    expect(at('/availability')).toBeUndefined();
  });

  it('calls pages the same in search as in the menu', () => {
    const title = (path: string) => ALL_ROUTES.find((r) => r.path === path)?.title;
    expect(['/documents', '/requests', '/approvals', '/knowledge', '/files', '/announcements', '/import-export'].map(title)).toEqual(['Documents', 'Requests', 'Approvals', 'Knowledge', 'Files', 'Announcements', 'Import / Export']);
  });
});
