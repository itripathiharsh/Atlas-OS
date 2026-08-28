import React from 'react';
import {
  Search,
  Sparkles
} from 'lucide-react';
import { ALL_ROUTES } from '../data/routeDirectory';
import { useAuth } from '../context/AuthContext';

interface TopBarProps {
  currentPath: string;
  navigate: (path: string) => void;
  openSearch: () => void;
  openAI: () => void;
  openCreate?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  currentPath,
  navigate,
  openSearch,
  openAI
}) => {
  const { user } = useAuth();
  const statusText = user?.status_text || 'Available';

  // Generate breadcrumb items
  const pathParts = currentPath.split('/').filter(Boolean);
  const currentRouteMeta = ALL_ROUTES.find((r) => r.path === currentPath);

  return (
    <header className="topbar">
      <div className="topbar-left">
        {/* Breadcrumb trail */}
        <div className="breadcrumbs">
          <span
            style={{ cursor: 'pointer', color: 'var(--atlas-text-secondary)' }}
            onClick={() => navigate('/my-work')}
          >
            Atlas
          </span>
          {pathParts.length === 0 ? (
            <>
              <span>/</span>
              <span className="breadcrumb-active">My Work</span>
            </>
          ) : (
            pathParts.map((part, index) => {
              const url = `/${pathParts.slice(0, index + 1).join('/')}`;
              const isLast = index === pathParts.length - 1;
              return (
                <React.Fragment key={url}>
                  <span>/</span>
                  <span
                    className={isLast ? 'breadcrumb-active' : ''}
                    style={{
                      cursor: isLast ? 'default' : 'pointer',
                      textTransform: 'capitalize'
                    }}
                    onClick={() => !isLast && navigate(url)}
                  >
                    {isLast && currentRouteMeta ? currentRouteMeta.title : part.replace(/-/g, ' ')}
                  </span>
                </React.Fragment>
              );
            })
          )}
        </div>
      </div>

      <div className="topbar-right">
        {/* Global Search ⌘K */}
        <button className="topbar-search-btn" onClick={openSearch}>
          <Search size={15} />
          <span>Search Atlas...</span>
          <span className="kbd-badge">⌘K</span>
        </button>

        {/* Atlas AI Assistant Button */}
        <button
          className="btn btn-sm"
          onClick={openAI}
          style={{
            background: 'var(--atlas-navy)',
            color: 'var(--atlas-white)',
            border: '1px solid rgba(252, 163, 17, 0.4)',
            gap: 6
          }}
        >
          <Sparkles size={14} color="#FCA311" />
          <span>Atlas AI</span>
        </button>

        {/* Availability Badge */}
        <div
          onClick={() => navigate('/availability')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 10px',
            borderRadius: 6,
            background: 'var(--atlas-surface-muted)',
            border: '1px solid var(--atlas-grey)',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer'
          }}
          title="Change availability status"
        >
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--status-active)' }} />
          <span>{statusText}</span>
        </div>
      </div>
    </header>
  );
};
