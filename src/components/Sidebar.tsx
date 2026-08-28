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
  Shield,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Sun,
  Moon,
  Laptop,
  Plane
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { AtlasLogo } from './AtlasLogo';
import { tasksService } from '../services/tasksService';
import { notificationsService } from '../services/notificationsService';
import { usersService } from '../services/usersService';
import { accessControlService } from '../services/accessControlService';
import { UserCheck } from 'lucide-react';

interface SidebarProps {
  currentPath: string;
  navigate: (path: string) => void;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentPath,
  navigate,
  collapsed,
  setCollapsed
}) => {
  const { user, signOut } = useAuth();
  const { theme, setTheme } = useTheme();
  const [activeTaskCount, setActiveTaskCount] = useState<number>(0);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState<number>(0);
  const [pendingUserCount, setPendingUserCount] = useState<number>(0);

  const fetchBadgeCounts = async () => {
    if (!user?.id) return;
    const results = await Promise.allSettled([
      tasksService.getTasks(user.id),
      notificationsService.getUnreadCount(),
      (['super_admin', 'admin'].includes(user.role) ? usersService.getAllUsers() : Promise.resolve([] as any))
    ]);
    if (results[0].status === 'fulfilled') {
      const tasks = results[0].value as any[];
      setActiveTaskCount((tasks || []).filter((t: any) => t.status !== 'completed').length);
    }
    if (results[1].status === 'fulfilled') {
      setUnreadNotificationCount(results[1].value as number);
    } else {
      // On error (e.g., not authenticated), keep 0 but don't hide tasks count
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

    // Realtime subscriptions for live badge counters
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

  const mainNav = [
    ...(accessControlService.isIntern(user)
      ? [{ label: 'Intern Workspace', icon: Sparkles, path: '/people/intern' }]
      : []),
    {
      label: 'My Work',
      icon: CheckSquare,
      path: '/my-work',
      badge: activeTaskCount > 0 ? String(activeTaskCount) : undefined
    },
    { label: 'Leave', icon: Plane, path: '/leave' },
    { label: 'Projects', icon: FolderKanban, path: '/projects' },
    { label: 'People', icon: Users, path: '/people' },
    ...(accessControlService.isHR(user)
      ? [{ label: 'HR Operations', icon: UserCheck, path: '/people/hr' }]
      : []),
    { label: 'Calendar', icon: Calendar, path: '/calendar' },
    { label: 'Meetings', icon: Video, path: '/meetings' },
    { label: 'Knowledge', icon: BookOpen, path: '/knowledge' },
    { label: 'Files', icon: Folder, path: '/files' },
    { label: 'Communication', icon: Radio, path: '/announcements' },
    { label: 'Partnerships', icon: Handshake, path: '/partnerships' }
  ];

  const executiveNav = [
    { label: 'CEO Command Center', icon: Shield, path: '/executive' }
  ];

  const orgNav = [
    { label: 'Organisation', icon: Building2, path: '/organisation' },
    { label: 'Insights', icon: BarChart3, path: '/insights' }
  ];

  const systemNav = [
    {
      label: 'Notifications',
      icon: Bell,
      path: '/notifications',
      badge: unreadNotificationCount > 0 ? String(unreadNotificationCount) : undefined
    },
    {
      label: 'Settings',
      icon: Settings,
      path: '/settings'
    },
    ...(['super_admin', 'admin', 'manager'].includes(user?.role || '')
      ? [{
          label: 'Administration',
          icon: Shield,
          path: '/admin',
          badge: (['super_admin', 'admin'].includes(user?.role || '') && pendingUserCount > 0) ? String(pendingUserCount) : undefined
        }]
      : []),
  ];

  const isActive = (path: string) => {
    if (path === '/' && currentPath === '/') return true;
    if (path !== '/' && currentPath.startsWith(path)) return true;
    return false;
  };

  const displayName = user?.name || user?.email?.split('@')[0] || 'Teammate';
  const displayRole = user?.role ? user.role.replace(/_/g, ' ') : 'Employee';
  const avatarUrl = user?.avatar_url || `https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80`;

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      {/* Brand Lockup */}
      <div className="sidebar-header">
        <div onClick={() => navigate('/my-work')} style={{ cursor: 'pointer' }}>
          <AtlasLogo
            size="md"
            theme="dark"
            showWordmark={!collapsed}
            showBadge={true}
          />
        </div>
        <button
          onClick={() => setCollapsed(!collapsed)}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'rgba(255,255,255,0.6)',
            cursor: 'pointer',
            padding: 4,
            borderRadius: 4,
            display: 'flex',
            alignItems: 'center'
          }}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>

      {/* Navigation Sections */}
      <div className="sidebar-nav">
        {accessControlService.isCEO(user) && (
          <>
            {!collapsed && <div className="nav-section-title">Executive</div>}
            {executiveNav.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.path);
              return (
                <div
                  key={item.path}
                  className={`nav-item ${active ? 'active' : ''}`}
                  onClick={() => navigate(item.path)}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon size={18} color={active ? '#FCA311' : 'currentColor'} />
                  {!collapsed && <span>{item.label}</span>}
                </div>
              );
            })}
          </>
        )}

        {!collapsed && <div className="nav-section-title" style={{ marginTop: accessControlService.isCEO(user) ? 8 : 0 }}>Main</div>}
        {mainNav.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path);
          return (
            <div
              key={item.path}
              className={`nav-item ${active ? 'active' : ''}`}
              onClick={() => navigate(item.path)}
              title={collapsed ? item.label : undefined}
            >
              <Icon size={18} color={active ? '#FCA311' : 'currentColor'} />
              {!collapsed && <span>{item.label}</span>}
              {!collapsed && item.badge && <span className="nav-badge">{item.badge}</span>}
            </div>
          );
        })}

        {!collapsed && <div className="nav-section-title" style={{ marginTop: 8 }}>Organisation</div>}
        {orgNav.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path);
          return (
            <div
              key={item.path}
              className={`nav-item ${active ? 'active' : ''}`}
              onClick={() => navigate(item.path)}
              title={collapsed ? item.label : undefined}
            >
              <Icon size={18} color={active ? '#FCA311' : 'currentColor'} />
              {!collapsed && <span>{item.label}</span>}
            </div>
          );
        })}

        {!collapsed && <div className="nav-section-title" style={{ marginTop: 8 }}>System</div>}
        {systemNav.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path);
          return (
            <div
              key={item.path}
              className={`nav-item ${active ? 'active' : ''}`}
              onClick={() => navigate(item.path)}
              title={collapsed ? item.label : undefined}
            >
              <Icon size={18} color={active ? '#FCA311' : 'currentColor'} />
              {!collapsed && <span>{item.label}</span>}
              {!collapsed && item.badge && <span className="nav-badge">{item.badge}</span>}
            </div>
          );
        })}
      </div>

      {/* Current User Profile Bar & Theme Switcher */}
      <div className="sidebar-footer">
        {!collapsed && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '6px 8px',
              marginBottom: 8,
              background: 'rgba(0, 0, 0, 0.2)',
              borderRadius: 6
            }}
          >
            <span style={{ fontSize: 11, color: 'rgba(255, 255, 255, 0.6)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Theme
            </span>
            <div style={{ display: 'flex', gap: 2 }}>
              <button
                type="button"
                onClick={() => setTheme('light')}
                style={{
                  background: theme === 'light' ? 'rgba(252, 163, 17, 0.25)' : 'transparent',
                  color: theme === 'light' ? '#FCA311' : 'rgba(255,255,255,0.6)',
                  border: 'none',
                  borderRadius: 4,
                  padding: '4px 6px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center'
                }}
                title="Light Theme"
              >
                <Sun size={13} />
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                style={{
                  background: theme === 'dark' ? 'rgba(252, 163, 17, 0.25)' : 'transparent',
                  color: theme === 'dark' ? '#FCA311' : 'rgba(255,255,255,0.6)',
                  border: 'none',
                  borderRadius: 4,
                  padding: '4px 6px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center'
                }}
                title="Dark Theme"
              >
                <Moon size={13} />
              </button>
              <button
                type="button"
                onClick={() => setTheme('system')}
                style={{
                  background: theme === 'system' ? 'rgba(252, 163, 17, 0.25)' : 'transparent',
                  color: theme === 'system' ? '#FCA311' : 'rgba(255,255,255,0.6)',
                  border: 'none',
                  borderRadius: 4,
                  padding: '4px 6px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center'
                }}
                title="System Theme"
              >
                <Laptop size={13} />
              </button>
            </div>
          </div>
        )}

        <div
          className="user-profile-bar"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px' }}
        >
          <div
            onClick={() => navigate(user?.id ? `/person/${user.id}` : '/people')}
            style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1, cursor: 'pointer' }}
            title="View profile & availability"
          >
            <div className="avatar-wrapper">
              <img
                src={avatarUrl}
                alt={displayName}
                className="avatar-img"
              />
              <div className="status-dot" />
            </div>
            {!collapsed && (
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#FFF', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {displayName}
                </div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', textTransform: 'capitalize', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {displayRole}
                </div>
              </div>
            )}
          </div>

          {!collapsed && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                signOut();
              }}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'rgba(255,255,255,0.5)',
                cursor: 'pointer',
                padding: '6px',
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'color 0.15s, background 0.15s'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = '#FCA311';
                e.currentTarget.style.background = 'rgba(255,255,255,0.1)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = 'rgba(255,255,255,0.5)';
                e.currentTarget.style.background = 'transparent';
              }}
              title="Sign Out"
            >
              <LogOut size={15} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
