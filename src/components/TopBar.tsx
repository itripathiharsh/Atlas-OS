import React from 'react';
import { Bell, Menu, Plus, Search, Sparkles } from 'lucide-react';
import { ALL_ROUTES } from '../data/routeDirectory';
import { useAuth } from '../context/AuthContext';
import { useCurrentPageLabel } from '../lib/pageLabel';

interface TopBarProps {
  currentPath: string;
  navigate: (path: string) => void;
  openSearch: () => void;
  openAI?: () => void;
  echoEnabled?: boolean;
  openCreate?: () => void;
  mobileNavOpen?: boolean;
  onToggleMobileNav?: () => void;
}

const STATUS_DOT: Record<string, string> = {
  available: 'var(--status-active)',
  focus: 'var(--accent-indigo)',
  meeting: 'var(--status-warning)',
  away: 'var(--status-warning)',
  leave: 'var(--status-danger)',
  offline: 'var(--text-muted)',
};

/** Pages that show one thing: which list it belongs to. */
const PARENT: Record<string, [string, string]> = {
  project: ['Projects', '/projects'], task: ['Tasks', '/my-work'], person: ['Directory', '/people'], meeting: ['Meetings', '/meetings'],
  document: ['Knowledge', '/knowledge'], file: ['Files', '/files'], announcement: ['Announcements', '/announcements'], partner: ['Partnerships', '/partnerships'],
  'performance-okrs': ['Performance & OKRs', '/performance-okrs'], lms: ['Learning', '/lms'],
};
const isId = (part: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(part);

/** Strips the long marketing suffix from route titles: "My Work — Personal Workspace" → "My Work". */
function shortTitle(title: string): string {
  return title.split(/\s+[—–|-]\s+/)[0];
}

export const TopBar: React.FC<TopBarProps> = ({
  currentPath,
  navigate,
  openSearch,
  openAI,
  echoEnabled = false,
  openCreate,
  mobileNavOpen = false,
  onToggleMobileNav,
}) => {
  const { user } = useAuth();
  const statusText = user?.status_text || 'Available';
  const pathParts = currentPath.split('/').filter(Boolean);
  const pageLabel = useCurrentPageLabel();
  const currentRouteMeta = ALL_ROUTES.find((r) => r.path === currentPath);

  return (
    <header className="topbar">
      <div className="topbar-left">
        {onToggleMobileNav && (
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={onToggleMobileNav}
            aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileNavOpen}
          >
            <Menu size={18} />
          </button>
        )}

        <nav className="breadcrumbs" aria-label="Breadcrumb">
          <button type="button" className="breadcrumb-btn" onClick={() => navigate('/my-work')}>
            Atlas
          </button>
          {pathParts.length === 0 ? (
            <>
              <span className="crumb-sep" aria-hidden="true">/</span>
              <span className="breadcrumb-active">My Work</span>
            </>
          ) : (
            pathParts.map((part, index) => {
              const parent = index === 0 && pathParts.length > 1 ? PARENT[part] : undefined;
              const url = parent ? parent[1] : `/${pathParts.slice(0, index + 1).join('/')}`;
              const isLast = index === pathParts.length - 1;
              const label = parent ? parent[0] : isId(part) ? pageLabel || 'Details' : part.replace(/-/g, ' ');
              return (
                <React.Fragment key={index}>
                  <span className="crumb-sep" aria-hidden="true">/</span>
                  {isLast ? (
                    <span
                      key={currentPath}
                      className="breadcrumb-active"
                      style={{ textTransform: currentRouteMeta || isId(part) ? 'none' : 'capitalize' }}
                    >
                      {currentRouteMeta ? shortTitle(currentRouteMeta.title) : label}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="breadcrumb-btn"
                      style={{ textTransform: 'capitalize' }}
                      onClick={() => navigate(url)}
                    >
                      {label}
                    </button>
                  )}
                </React.Fragment>
              );
            })
          )}
        </nav>
      </div>

      <div className="topbar-right">
        <button type="button" className="topbar-search-btn" onClick={openSearch} aria-label="Open global search (Ctrl+K)">
          <Search size={15} />
          <span className="topbar-search-label">Search Atlas</span>
          <span className="kbd-badge">⌘K</span>
        </button>

        <button
          type="button"
          className="topbar-status-btn"
          onClick={() => navigate('/availability')}
          title="Manage availability"
          aria-label={`Availability status: ${statusText}`}
        >
          <span className="live-dot" style={{ background: STATUS_DOT[user?.status || 'available'] || STATUS_DOT.available, flexShrink: 0 }} />
          <span>{statusText}</span>
        </button>

        <button
          type="button"
          className="icon-btn"
          style={{ width: 36, height: 36, border: '1px solid var(--border-subtle)', background: 'var(--surface-card)' }}
          onClick={() => navigate('/notifications')}
          aria-label="Notifications"
          title="Notifications"
        >
          <Bell size={16} />
        </button>

        {openCreate && (
          <button type="button" className="btn btn-outline" style={{ minHeight: 36 }} onClick={openCreate} aria-label="Quick create">
            <Plus size={15} />
            <span className="topbar-search-label">New</span>
          </button>
        )}

        {echoEnabled && openAI && (
          <button type="button" className="topbar-ai-btn" onClick={openAI} aria-label="Open Atlas Echo">
            <Sparkles size={14} color="#FFB070" />
            <span>Atlas Echo</span>
          </button>
        )}
      </div>
    </header>
  );
};
