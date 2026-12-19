export interface RouteMeta {
  id: number;
  title: string;
  path: string;
  category: string;
  isBold?: boolean;
}

export const ALL_ROUTES: RouteMeta[] = [
  // Authentication (1-5)
  { id: 1, title: 'Login', path: '/login', category: 'Authentication' },
  { id: 2, title: 'Forgot Password', path: '/forgot', category: 'Authentication' },
  { id: 3, title: 'Reset Password', path: '/reset', category: 'Authentication' },
  { id: 4, title: 'Account Setup', path: '/setup', category: 'Authentication' },
  { id: 5, title: 'Invite Acceptance', path: '/invite', category: 'Authentication' },

  // Core (6-10)
  { id: 6, title: 'My Work', path: '/my-work', category: 'Core', isBold: true },
  { id: 7, title: 'My Tasks', path: '/my-work/tasks', category: 'Core' },
  { id: 8, title: 'Task Detail', path: '/task/task-1', category: 'Core', isBold: true },
  { id: 9, title: 'My Projects', path: '/my-work/projects', category: 'Core' },
  { id: 10, title: 'Leave', path: '/leave', category: 'HRMS', isBold: true },

  // 2026 HRMS Modules
  { id: 80, title: 'HR Operations', path: '/people/hr', category: 'HRMS', isBold: true },
  { id: 81, title: 'Attendance', path: '/attendance', category: 'HRMS', isBold: true },
  { id: 82, title: 'Payroll', path: '/payroll', category: 'HRMS', isBold: true },
  { id: 83, title: 'Performance', path: '/performance', category: 'HRMS', isBold: true },
  { id: 84, title: 'Hiring & Assets', path: '/talent', category: 'HRMS', isBold: true },
  { id: 85, title: 'Command Centre', path: '/executive', category: 'Executive', isBold: true },
  { id: 86, title: 'Intern Workspace', path: '/people/intern', category: 'HRMS' },
  { id: 87, title: 'Approvals Inbox', path: '/approvals', category: 'HRMS', isBold: true },
  { id: 88, title: 'My Team', path: '/my-team', category: 'HRMS', isBold: true },
  { id: 89, title: 'Expenses', path: '/expenses', category: 'HRMS', isBold: true },
  { id: 90, title: 'HR Documents', path: '/documents', category: 'HRMS', isBold: true },
  { id: 91, title: 'Reports', path: '/reports', category: 'Insights', isBold: true },
  { id: 92, title: 'HR Requests', path: '/requests', category: 'HRMS', isBold: true },
  { id: 93, title: 'Import & Export', path: '/import-export', category: 'Administration', isBold: true },

  // Projects (11-19)
  { id: 11, title: 'Projects', path: '/projects', category: 'Projects', isBold: true },
  { id: 12, title: 'Project', path: '/project/p-atlas-core', category: 'Projects', isBold: true },

  // People (20-24)
  { id: 20, title: 'Directory', path: '/people', category: 'People', isBold: true },
  { id: 21, title: 'Employee Profile', path: '/person/u-hr-02', category: 'People' },
  { id: 22, title: 'Organisation', path: '/organisation', category: 'People' },

  // Calendar & Meetings (25-26)
  { id: 25, title: 'Calendar', path: '/calendar', category: 'Calendar & Meetings' },
  { id: 26, title: 'Meetings', path: '/meetings', category: 'Calendar & Meetings', isBold: true },

  // Knowledge (31-36)
  { id: 31, title: 'Knowledge Hub', path: '/knowledge', category: 'Knowledge', isBold: true },

  // Files (37-40)
  { id: 37, title: 'File Hub', path: '/files', category: 'Files' },

  // Communication (41-45)
  { id: 41, title: 'Announcements & Discussions', path: '/announcements', category: 'Communication' },

  // Partnerships (46-47)
  { id: 46, title: 'Partnerships', path: '/partnerships', category: 'Partnerships', isBold: true },

  // Availability (51-54)
  { id: 51, title: 'Team Availability', path: '/availability', category: 'HRMS' },

  // Notifications (55-56)
  { id: 55, title: 'Notifications', path: '/notifications', category: 'System' },

  // Insights (57-59)
  { id: 57, title: 'Insights', path: '/insights', category: 'Insights', isBold: true },

  // Administration (60-68)
  { id: 60, title: 'Administration', path: '/admin', category: 'Administration' },

  // Search & AI (69-72)
  { id: 69, title: 'Search', path: '/search', category: 'Search & AI', isBold: true },

  // System (73-76)
  { id: 73, title: 'Settings', path: '/settings', category: 'System' },
  { id: 74, title: 'Add-ons', path: '/add-ons', category: 'System' },

  // Optional Add-ons (dynamically entitlement-gated)
  { id: 102, title: 'Duedate', path: '/add-ons/duedate', category: 'Add-ons' },
  { id: 103, title: 'Hirewise', path: '/add-ons/hirewise', category: 'Add-ons' },
  { id: 104, title: 'Pulse', path: '/add-ons/pulse', category: 'Add-ons' },
  { id: 105, title: 'Deskly', path: '/add-ons/deskly', category: 'Add-ons' },
  { id: 106, title: 'Standup', path: '/add-ons/standup', category: 'Add-ons' },
  { id: 107, title: 'LMS', path: '/add-ons/lms', category: 'Add-ons' },
  { id: 108, title: 'Workforce Analytics', path: '/add-ons/analytics', category: 'Add-ons' },
  { id: 109, title: 'Employee Onboarding', path: '/onboarding', category: 'Add-ons', isBold: true },
  { id: 110, title: 'Payroll & Expense Intel', path: '/payroll-intel', category: 'Add-ons', isBold: true },
  { id: 111, title: 'People Intelligence', path: '/people-intel', category: 'Add-ons', isBold: true },
  { id: 112, title: 'Document Intelligence', path: '/doc-intel', category: 'Add-ons', isBold: true },
  { id: 113, title: 'Performance & OKRs', path: '/performance-okrs', category: 'Add-ons', isBold: true },
  { id: 114, title: 'Learning Management', path: '/lms', category: 'Add-ons', isBold: true },
  { id: 115, title: 'Integration Hub', path: '/integrations', category: 'Add-ons', isBold: true },
];
