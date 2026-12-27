import React, { useState, useEffect } from 'react';
import {
  CheckSquare,
  FolderKanban,
  Users,
  Calendar,
  Video,
  BookOpen,
  BookUser,
  Folder,
  Radio,
  Handshake,
  Building2,
  BarChart3,
  Bell,
  Settings,
  Blocks,
  Shield,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  LogOut,
  Sun,
  Moon,
  Laptop,
  Plane,
  UserCheck,
  Clock,
  Wallet,
  Target,
  Briefcase,
  X,
  ChevronDown,
  Inbox,
  Receipt,
  FileSpreadsheet,
  FileText,
  Gauge,
  LifeBuoy,
  Upload,
  CalendarClock,
  HeartPulse,
  GraduationCap,
  LineChart,
  MessageSquareText,
  ShieldAlert,
  ScanSearch,
  Plug,
  Mailbox,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { AtlasLogo } from './AtlasLogo';
import { UserAvatar } from './UserAvatar';
import { tasksService } from '../services/tasksService';
import { notificationsService } from '../services/notificationsService';
import { usersService } from '../services/usersService';
import { accessRequestsService } from '../services/accessRequestsService';
import { workflowService } from '../services/workflowService';
import { waitsFor } from '../lib/approvalText';
import { AddonCatalogItem, addonsService, onAddonsChange } from '../services/addonsService';
import { BrandNavMark } from './extensions/ExtensionLogo';
import { AddonGlyph } from './extensions/AddonGlyph';
import { activeNavPath, groupNav } from '../lib/navGroups';
import { canOpenPage, roleName, showInMenu } from '../lib/pageAccess';
import { organisationService } from '../services/organisationService';
import { onboardingAddonService } from '../services/onboardingAddonService';
import { upcomingHolidays } from '../lib/indiaLocale';

/** Add-ons with their own logo show it in the nav instead of a generic icon. */
const ADDON_NAV_LOGOS: Record<string, React.FC> = {
  employee_onboarding: () => <AddonGlyph id="employee_onboarding" size={20} bare />,
  document_intelligence: () => <AddonGlyph id="document_intelligence" size={20} bare />,
  performance_okrs: () => <AddonGlyph id="performance_okrs" size={20} bare />,
  payroll_expense_intel: () => <AddonGlyph id="payroll_expense_intel" size={20} bare />,
  integration_hub: () => <AddonGlyph id="integration_hub" size={20} bare />,
  people_intelligence: () => <AddonGlyph id="people_intelligence" size={20} bare />,
  atlas_learn: () => <AddonGlyph id="atlas_learn" size={20} bare />,
  duedate: () => <BrandNavMark id="duedate" />,
  hirewise: () => <BrandNavMark id="hirewise" />,
  pulse: () => <BrandNavMark id="pulse" />,
  deskly: () => <BrandNavMark id="deskly" />,
  standup: () => <BrandNavMark id="standup" />,
};

interface SidebarProps {
  currentPath: string;
  navigate: (path: string) => void;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onOpenSearch?: () => void;
}

interface NavItemDef {
  label: string;
  icon: React.ComponentType<{ size?: number; color?: string }>;
  path: string;
  badge?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentPath,
  navigate,
  collapsed,
  setCollapsed,
  mobileOpen = false,
  onCloseMobile,
  onOpenSearch,
}) => {
  const { user, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const [activeTaskCount, setActiveTaskCount] = useState<number>(0);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState<number>(0);
  const [pendingUserCount, setPendingUserCount] = useState<number>(0);
  const [approvalCount, setApprovalCount] = useState(0);
  const [activeAddons, setActiveAddons] = useState<AddonCatalogItem[]>([]);
  const [isJoining, setIsJoining] = useState(false);

  useEffect(() => {
    if (!user?.id) {
      setActiveAddons([]);
      return;
    }
    let cancelled = false;
    const loadAddons = () => {
      addonsService.getCatalog().then((list) => {
        if (!cancelled) setActiveAddons(list.filter((a) => a.runtime_access && a.nav_label && a.route_paths?.[0]));
      }).catch(() => {
        if (!cancelled) setActiveAddons([]);
      });
    };
    loadAddons();
    const unsub = onAddonsChange(loadAddons);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [user?.id]);

  // New joiners get the Onboarding link while their own journey is open.
  useEffect(() => {
    let cancelled = false;
    if (!user?.id) return;
    void onboardingAddonService.hasOpenJourney(user.id).then((open) => {
      if (!cancelled) setIsJoining(open || user.lifecycle_status === 'onboarding');
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.lifecycle_status]);

  /** How many people are waiting for an answer from the contact page. Null for everyone but the owner of Atlas. */
  const [newAccessRequests, setNewAccessRequests] = useState<number | null>(null);

  const canSee = (item: NavItemDef) =>
    // Being the owner of Atlas is not a role, so this link follows the owner and nobody else.
    (item.path === '/admin/access-requests' ? newAccessRequests !== null : showInMenu(user, item.path)) ||
    (user?.role !== 'guest' && ((item.path === '/onboarding' && isJoining) || (item.path === '/approvals' && approvalCount > 0)));

  const addonNavIcon = (iconKey: string): React.ComponentType<{ size?: number; color?: string }> => {
    const map: Record<string, React.ComponentType<{ size?: number; color?: string }>> = {
      'calendar-clock': CalendarClock,
      'heart-pulse': HeartPulse,
      'graduation-cap': GraduationCap,
      'line-chart': LineChart,
      'message-square-text': MessageSquareText,
      building: Building2,
      'user-plus': Users,
      'shield-alert': ShieldAlert,
      'scan-search': ScanSearch,
      target: Target,
      plug: Plug,
    };
    return map[iconKey] || Blocks;
  };

  const [hasReports, setHasReports] = useState(false);
  useEffect(() => {
    setHasReports(false);
    if (!canOpenPage(user, '/my-team')) return;
    organisationService.getReportingSubtree().then((r) => setHasReports(r.some((x) => x.depth > 0))).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role]);

  const fetchBadgeCounts = async () => {
    if (!user?.id) return;
    void accessRequestsService.isOwner().then(async (yes) => setNewAccessRequests(yes ? await accessRequestsService.countNew() : null)).catch(() => undefined);
    const results = await Promise.allSettled([
      tasksService.getTasks(user.id),
      notificationsService.getUnreadCount(),
      ['super_admin', 'admin'].includes(user.role) ? usersService.getAllUsers() : Promise.resolve([] as any),
      user.role === 'guest' ? Promise.resolve([]) : workflowService.getInstances(),
    ]);
    if (results[0].status === 'fulfilled') {
      const tasks = results[0].value as any[];
      setActiveTaskCount((tasks || []).filter((t: any) => t.status !== 'completed').length);
    }
    if (results[1].status === 'fulfilled') {
      setUnreadNotificationCount(results[1].value as number);
    } else {
      setUnreadNotificationCount(0);
    }
    if (results[2].status === 'fulfilled' && ['super_admin', 'admin'].includes(user.role)) {
      const users = results[2].value as any[];
      setPendingUserCount((users || []).filter((u: any) => u.account_status === 'pending').length);
    }
    if (results[3].status === 'fulfilled') setApprovalCount(results[3].value.filter((i) => waitsFor(i, user)).length);
  };

  useEffect(() => {
    fetchBadgeCounts();
    if (!user?.id) return;

    const unsubNotifications = notificationsService.subscribeToNotifications(user.id, () => {
      fetchBadgeCounts();
    });
    const unsubTasks = tasksService.subscribeToTasks(() => {
      fetchBadgeCounts();
    });
    const handler = () => fetchBadgeCounts();
    window.addEventListener('atlas:refresh-data', handler);

    return () => {
      unsubNotifications();
      unsubTasks();
      window.removeEventListener('atlas:refresh-data', handler);
    };
  }, [user?.id, user?.role, currentPath]);

  useEffect(() => {
    if (!mobileOpen || !onCloseMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  const handleNav = (path: string) => {
    navigate(path);
    onCloseMobile?.();
  };

  const count = (n: number) => (n > 0 ? String(n) : undefined);
  /** Every page the menu can offer. Who sees it is decided by canSee, and its heading by navGroups. */
  const pages: NavItemDef[] = [
    { label: 'My Work', icon: CheckSquare, path: '/my-work', badge: count(activeTaskCount) },
    { label: 'Notifications', icon: Bell, path: '/notifications', badge: count(unreadNotificationCount) },
    { label: 'Projects', icon: FolderKanban, path: '/projects' },
    { label: 'Calendar', icon: Calendar, path: '/calendar' },
    { label: 'Meetings', icon: Video, path: '/meetings' },
    { label: 'Files', icon: Folder, path: '/files' },
    { label: 'Attendance', icon: Clock, path: '/attendance' },
    { label: 'Leave', icon: Plane, path: '/leave' },
    { label: 'Payroll', icon: Wallet, path: '/payroll' },
    { label: 'Expenses', icon: Receipt, path: '/expenses' },
    { label: 'Documents', icon: FileText, path: '/documents' },
    { label: 'Requests', icon: LifeBuoy, path: '/requests' },
    { label: 'Performance', icon: Target, path: '/performance' },
    { label: 'Benefits & Assets', icon: Briefcase, path: '/talent' },
    { label: 'Directory', icon: BookUser, path: '/people' },
    { label: 'Announcements', icon: Radio, path: '/announcements' },
    { label: 'Knowledge', icon: BookOpen, path: '/knowledge' },
    { label: 'Approvals', icon: Inbox, path: '/approvals', badge: count(approvalCount) },
    ...(hasReports ? [{ label: 'My Team', icon: Users, path: '/my-team' }] : []),
    { label: 'HR Operations', icon: UserCheck, path: '/people/hr' },
    { label: 'Partnerships', icon: Handshake, path: '/partnerships' },
    { label: 'Command Centre', icon: Gauge, path: '/executive' },
    { label: 'Insights', icon: BarChart3, path: '/insights' },
    { label: 'Reports', icon: FileSpreadsheet, path: '/reports' },
    { label: 'Settings', icon: Settings, path: '/settings' },
    { label: 'Add-ons', icon: Blocks, path: '/add-ons' },
    { label: 'Import / Export', icon: Upload, path: '/import-export' },
    { label: 'Administration', icon: Shield, path: '/admin', badge: count(pendingUserCount) },
    { label: 'Access requests', icon: Mailbox, path: '/admin/access-requests', badge: count(newAccessRequests ?? 0) },
    ...activeAddons.map((a) => ({
      label: a.nav_label || a.name,
      icon: ADDON_NAV_LOGOS[a.id] || addonNavIcon(a.icon),
      path: a.route_paths[0],
    })),
  ];
  const sections = groupNav(pages.filter(canSee));
  const activePath = activeNavPath(currentPath, sections.flatMap((g) => g.items.map((i) => i.path)));

  // One heading is open at a time, starting with the one the current page is under.
  const activeSection = sections.find((g) => g.items.some((i) => i.path === activePath))?.title;
  const [openSection, setOpenSection] = useState<string | null>(activeSection ?? 'Work');
  useEffect(() => {
    if (activeSection) setOpenSection(activeSection);
  }, [activeSection, currentPath]);

  const isActive = (item: NavItemDef) => item.path === activePath;

  const renderSection = (title: string, items: NavItemDef[]) => {
    // In the icon-only rail every section stays expanded; dropdowns only make sense with labels.
    // A heading over a single page of the same name says nothing, so that page stands alone.
    const plain = items.length === 1 && items[0].label === title;
    const open = collapsed || plain || openSection === title;
    const hasActive = items.some(isActive);
    const badgeTotal = items.reduce((sum, i) => sum + (Number(i.badge) || 0), 0);
    const listId = `nav-section-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`;
    const waiting = items.filter((i) => i.badge).map((i) => `${i.label}: ${i.badge}`).join(', ');
    return (
      <div key={title} className={`nav-section ${open ? 'open' : ''}`}>
        {!collapsed && !plain && (
          <button
            type="button"
            className="nav-section-toggle"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpenSection(open ? null : title)}
          >
            <span className="nav-section-title">{title}</span>
            {!open && (hasActive || badgeTotal > 0) && (
              <span className={badgeTotal > 0 ? 'nav-badge' : 'nav-section-dot'} title={waiting || undefined} aria-label={waiting || 'Contains current page'}>
                {badgeTotal > 0 ? badgeTotal : null}
              </span>
            )}
            <ChevronDown size={14} className="nav-section-chevron" aria-hidden="true" />
          </button>
        )}
        <div className="nav-section-body" id={listId} inert={!open ? true : undefined}>
          <div className="nav-section-items">
            {items.map((item) => {
              const Icon = item.icon;
              const active = isActive(item);
              return (
                <button
                  key={item.path}
                  type="button"
                  className={`nav-item ${active ? 'active' : ''}`}
                  onClick={() => handleNav(item.path)}
                  aria-current={active ? 'page' : undefined}
                  title={collapsed ? item.label : undefined}
                >
                  <span className="nav-icon"><Icon size={17} /></span>
                  {!collapsed && (
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
                  )}
                  {!collapsed && item.badge && <span className="nav-badge">{item.badge}</span>}
                  {collapsed && item.badge && <span className="nav-badge-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const displayName = user?.name || user?.email?.split('@')[0] || 'Teammate';
  const displayRole = user?.is_finance && user.role === 'employee' ? 'Finance' : roleName(user?.role);
  const nextHoliday = upcomingHolidays(new Date(), 1)[0];

  return (
    <>
      <div className={`sidebar-backdrop ${mobileOpen ? 'mobile-open' : ''}`} onClick={onCloseMobile} aria-hidden="true" />
      <aside
        className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
        aria-label="Workspace sidebar"
      >
        <div className="sidebar-header">
          <AtlasLogo size="sm" theme="auto" showWordmark={!collapsed} showBadge={!collapsed} onClick={() => handleNav('/my-work')} />

          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>

          {mobileOpen && onCloseMobile && (
            <button type="button" className="icon-btn" onClick={onCloseMobile} aria-label="Close navigation menu">
              <X size={18} />
            </button>
          )}
        </div>

        {!collapsed && onOpenSearch && (
          <button type="button" className="sidebar-search" onClick={onOpenSearch} aria-label="Search Atlas (Ctrl+K)">
            <Search size={15} />
            <span>Search people, tasks…</span>
            <span className="kbd-badge">⌘K</span>
          </button>
        )}

        <nav className="sidebar-nav" aria-label="Primary">
          {sections.map((g) => renderSection(g.title, g.items))}
        </nav>

        <div className="sidebar-footer">
          {!collapsed && nextHoliday && (
            <button type="button" className="sidebar-promo" onClick={() => handleNav('/calendar')} style={{ border: 'none', textAlign: 'left', cursor: 'pointer' }}>
              <span style={{ display: 'block', fontSize: '0.7rem', color: 'rgba(255,255,255,0.6)', marginBottom: 4 }}>
                Next holiday · {nextHoliday.daysAway === 0 ? 'Today' : `in ${nextHoliday.daysAway} day${nextHoliday.daysAway === 1 ? '' : 's'}`}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.92rem', fontWeight: 600, letterSpacing: '-0.02em' }}>
                <span aria-hidden="true" style={{ fontSize: '1.1rem' }}>{nextHoliday.emoji}</span>
                {nextHoliday.name}
              </span>
              <span style={{ display: 'block', fontSize: '0.72rem', color: 'rgba(255,255,255,0.55)', marginTop: 2 }}>
                {new Date(nextHoliday.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
              </span>
            </button>
          )}

          {!collapsed && (
            <div className="sidebar-theme-row" role="group" aria-label="Colour theme">
              {([
                { key: 'light', label: 'Light', Icon: Sun },
                { key: 'dark', label: 'Dark', Icon: Moon },
                { key: 'system', label: 'Auto', Icon: Laptop },
              ] as const).map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  className="sidebar-theme-btn"
                  aria-pressed={theme === key}
                  aria-label={`${label} theme`}
                  onClick={() => setTheme(key)}
                >
                  <Icon size={13} />
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="user-profile-bar">
            <button
              type="button"
              className="user-profile-trigger"
              onClick={() => handleNav(user?.id ? `/person/${user.id}` : '/people')}
              title="View profile"
            >
              <UserAvatar name={displayName} src={user?.avatar_url} size={32} status={user?.status || 'available'} showStatus />
              {!collapsed && (
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span
                    style={{
                      display: 'block',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      letterSpacing: '-0.01em',
                    }}
                  >
                    {displayName}
                  </span>
                  <span
                    style={{
                      display: 'block',
                      fontSize: '0.72rem',
                      color: 'var(--text-muted)',
                      textTransform: 'capitalize',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {displayRole}
                  </span>
                </span>
              )}
            </button>

            {!collapsed && (
              <button type="button" className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out">
                <LogOut size={15} />
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
};
