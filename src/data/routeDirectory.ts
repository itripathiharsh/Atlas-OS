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
  { id: 6, title: 'My Work — Personal Workspace', path: '/my-work', category: 'Core', isBold: true },
  { id: 7, title: 'My Tasks — List / Kanban', path: '/my-work/tasks', category: 'Core' },
  { id: 8, title: 'Task Detail', path: '/task/task-101', category: 'Core', isBold: true },
  { id: 9, title: 'My Projects View', path: '/my-work/projects', category: 'Core' },
  { id: 10, title: 'Leave — Personal Workspace', path: '/leave', category: 'Core', isBold: true },

  // Projects (11-19)
  { id: 11, title: 'Projects Overview', path: '/projects', category: 'Projects', isBold: true },
  { id: 12, title: 'Project Detail — Overview', path: '/project/atlas-core', category: 'Projects', isBold: true },
  { id: 13, title: 'Project — Tasks Board', path: '/project/atlas-core/tasks', category: 'Projects' },
  { id: 14, title: 'Project — Timeline', path: '/project/atlas-core/timeline', category: 'Projects' },
  { id: 15, title: 'Project — Files', path: '/project/atlas-core/files', category: 'Projects' },
  { id: 16, title: 'Project — Meetings', path: '/project/atlas-core/meetings', category: 'Projects' },
  { id: 17, title: 'Project — Team', path: '/project/atlas-core/team', category: 'Projects' },
  { id: 18, title: 'Project — Activity', path: '/project/atlas-core/activity', category: 'Projects' },
  { id: 19, title: 'Project Settings', path: '/project/atlas-core/settings', category: 'Projects' },

  // People (20-24)
  { id: 20, title: 'People Directory', path: '/people', category: 'People', isBold: true },
  { id: 21, title: 'Employee Profile', path: '/person/sarah-chen', category: 'People' },
  { id: 22, title: 'Organisation Structure', path: '/organisation', category: 'People' },
  { id: 23, title: 'Department Detail', path: '/department/engineering', category: 'People' },
  { id: 24, title: 'Team Detail', path: '/team/core-infra', category: 'People' },

  // Calendar & Meetings (25-26)
  { id: 25, title: 'Calendar', path: '/calendar', category: 'Calendar & Meetings' },
  { id: 26, title: 'Meetings Overview', path: '/meetings', category: 'Calendar & Meetings', isBold: true },

  // Knowledge (31-36)
  { id: 31, title: 'Knowledge Hub', path: '/knowledge', category: 'Knowledge', isBold: true },
  { id: 32, title: 'Knowledge Category', path: '/knowledge/category/engineering', category: 'Knowledge' },
  { id: 33, title: 'Knowledge Search', path: '/knowledge/search', category: 'Knowledge' },
  { id: 34, title: 'Knowledge Document', path: '/document/sop-104', category: 'Knowledge', isBold: true },
  { id: 35, title: 'Document Editor', path: '/document/sop-104/edit', category: 'Knowledge' },
  { id: 36, title: 'Version History', path: '/document/sop-104/history', category: 'Knowledge' },

  // Files (37-40)
  { id: 37, title: 'File Hub', path: '/files', category: 'Files' },
  { id: 38, title: 'Folder View', path: '/files/folder/atlas-core', category: 'Files' },
  { id: 39, title: 'File Preview', path: '/file/f-1', category: 'Files' },
  { id: 40, title: 'Shared Files', path: '/files/shared', category: 'Files' },

  // Communication (41-45)
  { id: 41, title: 'Announcements', path: '/announcements', category: 'Communication' },
  { id: 42, title: 'Announcement Detail', path: '/announcement/ann-1', category: 'Communication' },
  { id: 43, title: 'Create Announcement', path: '/announcements/new', category: 'Communication' },
  { id: 44, title: 'Team Discussions', path: '/discussions', category: 'Communication' },
  { id: 45, title: 'Discussion Detail', path: '/discussion/core-arch', category: 'Communication' },

  // Partnerships (46-47)
  { id: 46, title: 'Partnership Dashboard', path: '/partnerships', category: 'Partnerships', isBold: true },
  { id: 47, title: 'Partnership Pipeline', path: '/partnerships/pipeline', category: 'Partnerships' },

  // Availability (51-54)
  { id: 51, title: 'My Availability', path: '/availability', category: 'Availability' },
  { id: 52, title: 'Team Availability', path: '/availability/team', category: 'Availability' },
  { id: 54, title: 'Leave Detail', path: '/leave/req-101', category: 'Availability' },

  // Notifications (55-56)
  { id: 55, title: 'Notification Centre', path: '/notifications', category: 'Notifications' },
  { id: 56, title: 'Notification Settings', path: '/notifications/settings', category: 'Notifications' },

  // Insights (57-59)
  { id: 57, title: 'Organisation Dashboard', path: '/insights', category: 'Insights', isBold: true },
  { id: 58, title: 'Project Insights', path: '/insights/projects', category: 'Insights' },
  { id: 59, title: 'Partnership Insights', path: '/insights/partnerships', category: 'Insights' },

  // Administration (60-68)
  { id: 60, title: 'Admin Dashboard', path: '/admin', category: 'Administration' },
  { id: 61, title: 'Users Directory', path: '/admin/users', category: 'Administration' },
  { id: 62, title: 'User Detail', path: '/admin/user/sarah-chen', category: 'Administration' },
  { id: 63, title: 'Departments Admin', path: '/admin/departments', category: 'Administration' },
  { id: 64, title: 'Teams Admin', path: '/admin/teams', category: 'Administration' },
  { id: 65, title: 'Roles & Permissions', path: '/admin/roles', category: 'Administration' },
  { id: 66, title: 'Audit Log', path: '/admin/audit', category: 'Administration' },
  { id: 67, title: 'Organisation Settings', path: '/admin/organisation', category: 'Administration' },
  { id: 68, title: 'Security Settings', path: '/admin/security', category: 'Administration' },

  // Search & AI (69-72)
  { id: 69, title: 'Global Search', path: '/search', category: 'Search & AI', isBold: true },
  { id: 70, title: 'Search Results', path: '/search/results', category: 'Search & AI' },
  { id: 71, title: 'AI Assistant', path: '/assistant', category: 'Search & AI', isBold: true },
  { id: 72, title: 'AI Response with Sources', path: '/assistant/answer/ans-1', category: 'Search & AI' },

  // System (73-76)
  { id: 73, title: 'Personal Settings', path: '/settings', category: 'System' },
  { id: 74, title: '404 Not Found', path: '/404', category: 'System' },
  { id: 75, title: 'Permission Denied', path: '/denied', category: 'System' },
  { id: 76, title: 'Error State', path: '/error', category: 'System' }
];
