import React, { useState, useEffect } from 'react';
import {
  CheckSquare,
  FolderKanban,
  Users,
  Calendar,
  Video,
  BookOpen,
  Folder,
  Radio,
  Handshake,
  Building2,
  BarChart3,
  Bell,
  Settings,
  Blocks,
  Shield,
  Sparkles,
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
  FileText,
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
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { AtlasLogo } from './AtlasLogo';
import { UserAvatar } from './UserAvatar';
import { tasksService } from '../services/tasksService';
import { notificationsService } from '../services/notificationsService';
import { usersService } from '../services/usersService';
import { accessControlService } from '../services/accessControlService';
import { AddonCatalogItem, addonsService, onAddonsChange } from '../services/addonsService';
import { upcomingHolidays } from '../lib/indiaLocale';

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
  exact?: boolean;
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
  const [activeAddons, setActiveAddons] = useState<AddonCatalogItem[]>([]);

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

  const fetchBadgeCounts = async () => {
    if (!user?.id) return;
    const results = await Promise.allSettled([
      tasksService.getTasks(user.id),
      notificationsService.getUnreadCount(),
      ['super_admin', 'admin'].includes(user.role) ? usersService.getAllUsers() : Promise.resolve([] as any),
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

  const overviewNav: NavItemDef[] = [
    ...(accessControlService.canAccessCEOWorkspace(user)
      ? [{ label: 'Command Centre', icon: Shield, path: '/executive' }]
      : []),
    ...(accessControlService.isIntern(user)
      ? [{ label: 'Intern Workspace', icon: Sparkles, path: '/people/intern' }]
      : []),
    {
      label: 'My Work',
      icon: CheckSquare,
      path: '/my-work',
      badge: activeTaskCount > 0 ? String(activeTaskCount) : undefined,
    },
  ];

  const hrmsNav: NavItemDef[] = [
    { label: 'Directory', icon: Users, path: '/people', exact: true },
    ...(accessControlService.isHR(user)
      ? [{ label: 'HR Operations', icon: UserCheck, path: '/people/hr' }]
      : []),
    { label: 'Attendance', icon: Clock, path: '/attendance' },
    { label: 'Leave', icon: Plane, path: '/leave' },
    { label: 'Approvals', icon: Inbox, path: '/approvals' },
    ...(accessControlService.isManagerOrAbove(user?.role)
      ? [{ label: 'My Team', icon: Users, path: '/my-team' }]
      : []),
    { label: 'Payroll', icon: Wallet, path: '/payroll' },
    { label: 'Expenses', icon: Receipt, path: '/expenses' },
    { label: 'Documents', icon: FileText, path: '/documents' },
    { label: 'Requests', icon: LifeBuoy, path: '/requests' },
    { label: 'Performance', icon: Target, path: '/performance' },
    { label: 'Hiring & Assets', icon: Briefcase, path: '/talent' },
    { label: 'Organisation', icon: Building2, path: '/organisation' },
  ];

  const workspaceNav: NavItemDef[] = [
    { label: 'Projects', icon: FolderKanban, path: '/projects' },
    { label: 'Calendar', icon: Calendar, path: '/calendar' },
    { label: 'Meetings', icon: Video, path: '/meetings' },
    { label: 'Knowledge', icon: BookOpen, path: '/knowledge' },
    { label: 'Files', icon: Folder, path: '/files' },
    { label: 'Announcements', icon: Radio, path: '/announcements' },
    ...(accessControlService.canAccessRoute(user, 'partnerships')
      ? [{ label: 'Partnerships', icon: Handshake, path: '/partnerships' }]
      : []),
    ...activeAddons.map((a) => ({
      label: a.nav_label || a.name,
      icon: addonNavIcon(a.icon),
      path: a.route_paths[0],
    })),
  ];

  const systemNav: NavItemDef[] = [
    ...(accessControlService.canAccessRoute(user, 'insights')
      ? [{ label: 'Insights', icon: BarChart3, path: '/insights' }]
      : []),
    ...(accessControlService.canAccessRoute(user, 'insights') || accessControlService.isHR(user)
      ? [{ label: 'Reports', icon: FileText, path: '/reports' }]
      : []),
    ...(accessControlService.isHR(user)
      ? [{ label: 'Import / Export', icon: Upload, path: '/import-export' }]
      : []),
    {
      label: 'Notifications',
      icon: Bell,
      path: '/notifications',
      badge: unreadNotificationCount > 0 ? String(unreadNotificationCount) : undefined,
    },
    { label: 'Settings', icon: Settings, path: '/settings' },
    { label: 'Add-ons', icon: Blocks, path: '/add-ons' },
    ...(accessControlService.canAccessRoute(user, 'admin')
      ? [
          {
            label: 'Administration',
            icon: Shield,
            path: '/admin',
            badge:
              ['super_admin', 'admin'].includes(user?.role || '') && pendingUserCount > 0
                ? String(pendingUserCount)
                : undefined,
          },
        ]
      : []),
  ];

  const [closedSections, setClosedSections] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('atlas_nav_closed_sections') || '[]');
      return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const toggleSection = (title: string) => {
    setClosedSections((prev) => {
      const next = prev.includes(title) ? prev.filter((t) => t !== title) : [...prev, title];
      try {
        localStorage.setItem('atlas_nav_closed_sections', JSON.stringify(next));
      } catch {
        /* storage unavailable — keep in-memory state */
      }
      return next;
    });
  };

  const isActive = (item: NavItemDef) => {
    if (item.exact) {
      return currentPath === item.path || currentPath.startsWith('/person/');
    }
    if (item.path === '/my-work' && currentPath === '/') return true;
    if (item.path === '/announcements' && (currentPath.startsWith('/announcement') || currentPath.startsWith('/discussion'))) {
      return true;
    }
    if (item.path === '/projects' && currentPath.startsWith('/project/')) return true;
    return currentPath === item.path || currentPath.startsWith(`${item.path}/`);
  };

  const renderSection = (title: string, items: NavItemDef[]) => {
    if (items.length === 0) return null;
    // In the icon-only rail every section stays expanded; dropdowns only make sense with labels.
    const open = collapsed || !closedSections.includes(title);
    const hasActive = items.some(isActive);
    const badgeTotal = items.reduce((sum, i) => sum + (Number(i.badge) || 0), 0);
    const listId = `nav-section-${title.toLowerCase()}`;
    return (
      <div className={`nav-section ${open ? 'open' : ''}`}>
        {!collapsed && (
          <button
            type="button"
            className="nav-section-toggle"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => toggleSection(title)}
          >
            <span className="nav-section-title">{title}</span>
            {!open && (hasActive || badgeTotal > 0) && (
              <span className={badgeTotal > 0 ? 'nav-badge' : 'nav-section-dot'} aria-label={badgeTotal > 0 ? `${badgeTotal} new` : 'Contains current page'}>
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
                  <Icon size={17} />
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
  const displayRole = user?.role ? user.role.replace(/_/g, ' ') : 'Employee';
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
          {renderSection('Workspace', overviewNav)}
          {renderSection('People', hrmsNav)}
          {renderSection('Operations', workspaceNav)}
          {renderSection('System', systemNav)}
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
