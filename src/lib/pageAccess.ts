import type { UserRole } from '../types/database';
import { ROUTE_ROLES } from '../services/accessControlService';

/**
 * Who may open which page. The router guard, the sidebar and search all read this list,
 * so nobody is shown a link they can't open. This decides what people SEE; what data they
 * can read is enforced separately in the database.
 */
interface PageRule {
  /** Matches the path itself and anything beneath it. The longest match wins. */
  path: string;
  roles: readonly UserRole[];
  /** Who gets a menu and search link, when that is narrower than who may open the page. */
  menu?: readonly UserRole[];
  /** Finance works here too, whatever their role. */
  finance?: boolean;
}

/** Everyone who works here. Guests are outside partners. */
const STAFF: readonly UserRole[] = ['super_admin', 'ceo', 'admin', 'hr', 'manager', 'team_lead', 'employee', 'intern'];
const EVERYONE: readonly UserRole[] = [...STAFF, 'guest'];
const HR: readonly UserRole[] = ['super_admin', 'admin', 'hr'];
const HR_AND_CEO: readonly UserRole[] = [...HR, 'ceo'];
const MANAGERS: readonly UserRole[] = ['super_admin', 'ceo', 'admin', 'manager'];
const MANAGERS_AND_HR: readonly UserRole[] = [...MANAGERS, 'hr'];
const TEAM_HEADS: readonly UserRole[] = [...MANAGERS, 'team_lead'];
const OWNERS: readonly UserRole[] = ['super_admin', 'admin', 'ceo'];

export const PAGE_RULES: readonly PageRule[] = [
  // Everyone, including guests (who see only what they were invited to)
  ...['/', '/my-work', '/task', '/projects', '/project', '/calendar', '/meetings', '/meeting', '/notifications', '/search', '/settings', '/denied', '/error']
    .map((path) => ({ path, roles: EVERYONE })),
  // Pipeline stage and next steps are ours, not the partner's.
  ...['/partnerships', '/partner', '/contact'].map((path) => ({ path, roles: ROUTE_ROLES.partnerships })),

  // Staff
  ...['/people', '/person', '/organisation', '/department', '/team', '/attendance', '/leave', '/availability', '/payroll', '/expenses',
    '/documents', '/requests', '/performance', '/talent', '/knowledge', '/document', '/files', '/file', '/announcements', '/announcement',
    '/discussions', '/discussion', '/assistant']
    .map((path) => ({ path, roles: STAFF })),

  // Anyone can follow their own requests here, but it is only in the menu for people who approve things.
  // Someone else with an approval waiting (a stand-in) gets the link too; see the sidebar.
  { path: '/approvals', roles: STAFF, menu: [...TEAM_HEADS, 'hr'], finance: true },

  // Leadership and HR
  { path: '/my-team', roles: [...TEAM_HEADS, 'hr'] },
  { path: '/insights', roles: ROUTE_ROLES.insights },
  { path: '/reports', roles: MANAGERS_AND_HR, finance: true },
  { path: '/people/hr', roles: HR },
  { path: '/import-export', roles: HR },
  { path: '/executive', roles: ['super_admin', 'ceo'] },
  { path: '/people/ceo', roles: ['super_admin', 'ceo'] },
  { path: '/admin', roles: ROUTE_ROLES.admin },

  // Add-ons
  { path: '/add-ons', roles: OWNERS },
  { path: '/add-ons/hirewise', roles: STAFF },
  { path: '/add-ons/lms', roles: STAFF },
  { path: '/lms', roles: STAFF },
  { path: '/performance-okrs', roles: STAFF },
  // Employees reach their own records from a notification or while joining, not from the menu.
  { path: '/onboarding', roles: STAFF, menu: MANAGERS_AND_HR },
  { path: '/doc-intel', roles: STAFF, menu: HR },
  // Managers see team spending only, and reach it from an alert given to them.
  { path: '/payroll-intel', roles: MANAGERS_AND_HR, menu: HR_AND_CEO, finance: true },
  { path: '/people-intel', roles: HR_AND_CEO },
  { path: '/integrations', roles: HR },
];

/** "team_lead" as people write it. */
export const roleName = (role?: string): string => (role === 'hr' || role === 'ceo' ? role.toUpperCase() : (role || 'employee').split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '));

type Viewer = { role?: string; title?: string; is_finance?: boolean } | null | undefined;

const isUnder = (path: string, base: string) => path === base || (base !== '/' && path.startsWith(`${base}/`));

export function pageRuleFor(path: string): PageRule | undefined {
  return PAGE_RULES.filter((r) => isUnder(path, r.path)).sort((a, b) => b.path.length - a.path.length)[0];
}

/** May this person open the page? Unknown paths are allowed through to the 404 screen. */
export function canOpenPage(user: Viewer, path: string): boolean {
  if (!user?.role) return false;
  const rule = pageRuleFor(path);
  return !rule || (rule.roles as readonly string[]).includes(user.role) || Boolean(rule.finance && user.is_finance);
}

/** Should this person be offered a link to the page? */
export function showInMenu(user: Viewer, path: string): boolean {
  if (!canOpenPage(user, path)) return false;
  const rule = pageRuleFor(path);
  const menu = rule?.menu;
  return !menu || Boolean(rule?.finance && user!.is_finance) || (menu as readonly string[]).includes(user!.role!);
}
