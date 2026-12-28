/** Where every page sits in the left menu. The menu and the search both read this list, so they always agree. */
export const NAV_GROUPS = [
  /** What is on your plate. */
  { title: 'Work', paths: ['/my-work', '/notifications', '/approvals', '/projects', '/calendar', '/meetings', '/files', '/add-ons/standup'] },
  /** The company and the people in it. */
  { title: 'Organisation', paths: ['/people', '/my-team', '/announcements', '/knowledge', '/partnerships', '/add-ons/pulse', '/add-ons/deskly'] },
  /** Time off, papers and help from HR. */
  { title: 'HR', paths: ['/attendance', '/leave', '/documents', '/requests', '/people/hr', '/doc-intel', '/add-ons/duedate'] },
  /** Money and what comes with the job. */
  { title: 'Pay & Benefits', paths: ['/payroll', '/expenses', '/talent', '/payroll-intel'] },
  /** Joining, learning and getting better. */
  { title: 'Hiring & Growth', paths: ['/add-ons/hirewise', '/onboarding', '/performance', '/performance-okrs', '/lms'] },
  /** Numbers to look at. */
  { title: 'Reports', paths: ['/executive', '/insights', '/reports', '/people-intel'] },
  /** How Atlas is set up. */
  { title: 'Settings', paths: ['/settings', '/add-ons', '/integrations', '/import-export', '/admin', '/admin/access-requests'] },
] as const;

export type NavGroupTitle = (typeof NAV_GROUPS)[number]['title'];

/** The heading a page belongs under. It is the same for everyone. */
export function navGroupFor(path: string): NavGroupTitle | undefined {
  return NAV_GROUPS.find((g) => (g.paths as readonly string[]).includes(path))?.title;
}

/** The heading's name for styling: "Pay & Benefits" is pay-benefits. Each one has a map colour in tokens.css. */
export const sectionSlug = (title: string) => title.toLowerCase().replace(/[^a-z]+/g, '-');

/** Puts menu items under their headings, in the order above. An add-on nobody has placed yet goes at the end of Organisation. */
export function groupNav<T extends { path: string }>(items: T[]): { title: NavGroupTitle; items: T[] }[] {
  return NAV_GROUPS.map(({ title, paths }) => {
    const order = paths as readonly string[];
    const placed = items.filter((i) => order.includes(i.path)).sort((a, b) => order.indexOf(a.path) - order.indexOf(b.path));
    return { title, items: title === 'Organisation' ? [...placed, ...items.filter((i) => !navGroupFor(i.path))] : placed };
  }).filter((g) => g.items.length > 0);
}

/** Pages that show one thing, and the menu page they were opened from. */
const DETAIL: Record<string, string> = {
  '': '/my-work', task: '/my-work', project: '/projects', meeting: '/meetings', person: '/people', document: '/knowledge', file: '/files',
  announcement: '/announcements', discussion: '/announcements', discussions: '/announcements', partner: '/partnerships', contact: '/partnerships',
};

/** Which menu item is lit for the page on screen: the closest one, so "HR Operations" does not also light "Directory". */
export function activeNavPath(currentPath: string, menuPaths: string[]): string | undefined {
  const path = DETAIL[currentPath.split('/')[1] ?? ''] ?? currentPath;
  return menuPaths.filter((p) => path === p || path.startsWith(`${p}/`)).sort((a, b) => b.length - a.length)[0];
}

/** Which part of the map a page is on, so its header can wear that colour. Pages outside the menu count as Work. */
export function sectionOf(currentPath: string): string {
  const known = NAV_GROUPS.flatMap((g) => g.paths as readonly string[]);
  const page = activeNavPath(currentPath, known);
  // An add-on nobody has placed yet is listed under Organisation, not under the Add-ons page it starts with.
  if (page === '/add-ons' && currentPath !== '/add-ons') return 'organisation';
  return sectionSlug((page && navGroupFor(page)) || 'Work');
}
