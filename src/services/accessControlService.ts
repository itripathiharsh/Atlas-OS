import { UserRole, ProfileRow } from '../types/database';

export const ADMIN_ROLES: UserRole[] = ['super_admin', 'ceo', 'admin', 'manager', 'team_lead'];

/**
 * Single source of truth for role-gated screens. The router guard and the sidebar both read this,
 * so a link is only ever shown to people who can open it.
 */
export const ROUTE_ROLES = {
  insights: ['super_admin', 'ceo', 'admin', 'manager'],
  partnerships: ['super_admin', 'ceo', 'admin', 'manager', 'guest'],
  admin: ['super_admin', 'admin'],
} as const satisfies Record<string, readonly UserRole[]>;
export type GatedRoute = keyof typeof ROUTE_ROLES;

export const accessControlService = {
  /** Whether this user may open a role-gated screen (see ROUTE_ROLES). */
  canAccessRoute(user: { role?: string } | null | undefined, route: GatedRoute): boolean {
    return !!user?.role && (ROUTE_ROLES[route] as readonly string[]).includes(user.role);
  },

  /**
   * Check if user is in an administrative / lead role
   */
  isAdminOrLead(role?: UserRole): boolean {
    if (!role) return false;
    return ADMIN_ROLES.includes(role);
  },

  /**
   * Check if user is manager, admin, or super_admin
   */
  isManagerOrAbove(role?: UserRole): boolean {
    if (!role) return false;
    return ['super_admin', 'ceo', 'admin', 'manager'].includes(role);
  },

  /**
   * Check if user has CEO / Executive authority
   */
  isCEO(user?: ProfileRow | { role?: string; title?: string } | null): boolean {
    if (!user) return false;
    if (user.role === 'super_admin' || user.role === 'ceo') return true;
    if (/CEO|Chief Executive|Founder|Managing Director/i.test((user as any).title || '')) return true;
    return false;
  },

  /**
   * Reusable authorization check for navigating and accessing CEO Command Center
   */
  canAccessCEOWorkspace(user?: ProfileRow | null): boolean {
    return this.isCEO(user);
  },

  /**
   * Check if user has HR operational permissions (HR role, People Operations dept, or Admin/SuperAdmin)
   */
  isHR(user?: ProfileRow | { role?: string; department?: string; department_name?: string } | null): boolean {
    if (!user) return false;
    const role = user.role;
    if (role === 'super_admin' || role === 'admin' || role === 'hr') return true;
    const dept = (user as any).department_name || (user as any).department || '';
    if (/People Operations|Human Resources|People & Talent|People/i.test(dept)) {
      return role === 'manager' || role === 'team_lead' || role === 'employee' || role === 'hr';
    }
    return false;
  },

  /**
   * Reusable authorization check for navigating and accessing People Operations workspace
   */
  canAccessHROperations(user?: ProfileRow | null): boolean {
    return this.isHR(user);
  },

  /**
   * Check if user is an Intern (by role or title)
   */
  isIntern(user?: ProfileRow | { role?: string; title?: string } | null): boolean {
    if (!user) return false;
    if (user.role === 'intern') return true;
    if (user.role === 'employee' && /intern/i.test((user as any).title || '')) return true;
    return false;
  },

  /**
   * Check if user can access the dedicated Intern Workspace (Interns, and Admins/Leads for mentoring)
   */
  canAccessInternWorkspace(user?: ProfileRow | null): boolean {
    if (!user) return false;
    return this.isIntern(user) || this.isAdminOrLead(user.role);
  },

  /**
   * Only Super Admins, Admins, Managers, and Team Leads can create new projects.
   * Standard employees and guests cannot create projects.
   */
  canCreateProject(user?: ProfileRow | null): boolean {
    if (!user) return false;
    return this.isAdminOrLead(user.role);
  },

  /**
   * Creating a task requires being an admin/lead OR being assigned to at least 1 project.
   */
  canCreateTask(user?: ProfileRow | null, assignedProjectCount: number = 0): boolean {
    if (!user) return false;
    if (this.isAdminOrLead(user.role)) return true;
    return assignedProjectCount > 0;
  },

  /**
   * Scheduling meetings requires admin/lead OR being assigned to at least 1 project.
   */
  canCreateMeeting(user?: ProfileRow | null, assignedProjectCount: number = 0): boolean {
    if (!user) return false;
    if (this.isAdminOrLead(user.role)) return true;
    return assignedProjectCount > 0;
  },

  /**
   * Creating knowledge base docs / SOPs requires admin/lead OR being assigned to at least 1 project.
   */
  canCreateDoc(user?: ProfileRow | null, assignedProjectCount: number = 0): boolean {
    if (!user) return false;
    if (this.isAdminOrLead(user.role)) return true;
    return assignedProjectCount > 0;
  },

  /**
   * Publishing company broadcasts / announcements requires admin/lead role.
   */
  canCreateAnnouncement(user?: ProfileRow | null): boolean {
    if (!user) return false;
    return this.isAdminOrLead(user.role);
  },

  /**
   * Only Super Admins, Admins, Managers, and Team Leads can create, edit, or delete decisions.
   */
  canManageDecisions(user?: ProfileRow | null): boolean {
    if (!user) return false;
    return this.isAdminOrLead(user.role);
  },

  /**
   * Only Admins, Leads, Managers, or the Meeting Host can create or edit meeting notes and agenda.
   */
  canManageNotes(user?: ProfileRow | null, meetingLeadId?: string): boolean {
    if (!user) return false;
    if (this.isAdminOrLead(user.role)) return true;
    return !!meetingLeadId && user.id === meetingLeadId;
  },

  /**
   * Only Admins, Leads, Managers, or the Meeting Host can create, edit, or delete action items.
   */
  canManageActionItems(user?: ProfileRow | null, meetingLeadId?: string): boolean {
    if (!user) return false;
    if (this.isAdminOrLead(user.role)) return true;
    return !!meetingLeadId && user.id === meetingLeadId;
  },

  /**
   * Users can complete their own assigned action item; Admins/Leads/Hosts can complete any.
   */
  canCompleteActionItem(user?: ProfileRow | null, taskAssigneeId?: string, meetingLeadId?: string): boolean {
    if (!user) return false;
    if (this.isAdminOrLead(user.role)) return true;
    if (taskAssigneeId && user.id === taskAssigneeId) return true;
    return !!meetingLeadId && user.id === meetingLeadId;
  }
};

