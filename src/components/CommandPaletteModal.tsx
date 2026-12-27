import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  CheckSquare,
  FolderKanban,
  BookOpen,
  ArrowRight,
  X,
  Loader2,
} from 'lucide-react';
import { ALL_ROUTES } from '../data/routeDirectory';
import { navGroupFor } from '../lib/navGroups';
import { showInMenu } from '../lib/pageAccess';
import { addonsService } from '../services/addonsService';
import { projectsService } from '../services/projectsService';
import { tasksService } from '../services/tasksService';
import { knowledgeService } from '../services/knowledgeService';
import { usersService } from '../services/usersService';
import { Project, Task, KnowledgeDoc, Person } from '../data/atlasData';
import { UserAvatar } from './UserAvatar';
import { useAuth } from '../context/AuthContext';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  navigate: (path: string) => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  navigate,
}) => {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [offAddonPaths, setOffAddonPaths] = useState<string[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (isOpen) {
      if (!el.open && typeof el.showModal === 'function') el.showModal();
      setLoading(true);
      setError(null);
      // Add-ons that are switched off shouldn't come up in search.
      addonsService.getCatalog()
        .then((list) => setOffAddonPaths(list.filter((a) => !a.runtime_access).flatMap((a) => a.route_paths || [])))
        .catch(() => setOffAddonPaths([]));
      Promise.all([
        projectsService.getActiveProjects(),
        tasksService.getTasks(),
        knowledgeService.getDocs(),
        usersService.getPeopleDirectory(),
      ])
        .then(([pList, tList, dList, uList]) => {
          setProjects(pList || []);
          setTasks(tList || []);
          setDocs(dList || []);
          setPeople(uList || []);
          setLoading(false);
        })
        .catch((e: any) => {
          setError(e?.message || 'Failed to load search index');
          setLoading(false);
        });
    } else if (el.open) {
      el.close();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const q = query.toLowerCase();

  // Signed-in users never need the auth screens, and dynamic ':id' routes aren't navigable directly.
  const matchedRoutes = ALL_ROUTES.filter(
    (r) =>
      r.category !== 'Authentication' &&
      !r.path.includes(':') &&
      !/^\/(task|project|person)\//.test(r.path) && // sample records, not pages
      showInMenu(user, r.path) &&
      !offAddonPaths.includes(r.path) &&
      (r.title.toLowerCase().includes(q) || r.path.toLowerCase().includes(q) || r.category.toLowerCase().includes(q) || (r.keywords ?? '').includes(q))
  ).slice(0, 7);

  const matchedProjects = projects.filter(
    (p) => p.name.toLowerCase().includes(q) || (p.description && p.description.toLowerCase().includes(q))
  );

  const matchedTasks = tasks.filter(
    (t) => t.title.toLowerCase().includes(q) || (t.projectName && t.projectName.toLowerCase().includes(q))
  );

  const matchedDocs = docs.filter(
    (d) => d.title.toLowerCase().includes(q) || d.code.toLowerCase().includes(q)
  );

  const matchedPeople = people.filter(
    (p) => p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q) || (p.title && p.title.toLowerCase().includes(q))
  );

  const hasResults =
    matchedRoutes.length > 0 ||
    matchedProjects.length > 0 ||
    matchedTasks.length > 0 ||
    matchedDocs.length > 0 ||
    matchedPeople.length > 0;

  const handleSelect = (path: string) => {
    navigate(path);
    onClose();
  };

  const rowButtonStyle: React.CSSProperties = {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '0.55rem 0.75rem',
    borderRadius: 8,
    border: 'none',
    background: 'transparent',
    color: 'var(--text-primary)',
    cursor: 'pointer',
    textAlign: 'left',
  };

  return (
    <dialog
      ref={dialogRef}
      className="atlas-dialog"
      style={{ width: 'min(640px, calc(100dvw - 1.5rem))', marginTop: 'min(5rem, 10dvh)' }}
      aria-label="Global workspace search"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '0.9rem 1.2rem',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--surface-subtle)',
        }}
      >
        {loading ? (
          <Loader2 size={18} className="animate-spin" color="var(--text-primary)" />
        ) : (
          <Search size={18} color="var(--text-secondary)" />
        )}
        <input
          type="search"
          aria-label="Search Atlas tasks, projects, HRMS modules, SOPs, and teammates"
          placeholder="Jump to HRMS modules, teammates, tasks, or SOPs..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{
            width: '100%',
            border: 'none',
            outline: 'none',
            boxShadow: 'none',
            background: 'transparent',
            color: 'var(--text-primary)',
            fontSize: '0.95rem',
            fontFamily: 'var(--font-ui)',
          }}
          autoFocus
        />
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onClose}
          aria-label="Close search"
          style={{ padding: 4, minWidth: 30, minHeight: 30 }}
        >
          <X size={18} />
        </button>
      </div>

      <div style={{ maxHeight: 420, overflowY: 'auto', padding: '0.75rem 0.875rem' }}>
        {error && (
          <div style={{ textAlign: 'center', padding: 24 }}>
            <p style={{ fontSize: '0.84rem', color: 'var(--atlas-danger-strong)' }}>{error}</p>
          </div>
        )}

        {!error && (
          <>
            {matchedRoutes.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div className="atlas-label" style={{ padding: '0.25rem 0.65rem' }}>
                  Navigation &amp; Screens
                </div>
                {matchedRoutes.map((route) => (
                  <button
                    type="button"
                    key={route.path}
                    onClick={() => handleSelect(route.path)}
                    style={rowButtonStyle}
                    className="btn-ghost"
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <ArrowRight size={14} color="var(--accent-gold-bright)" />
                      <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{route.title}</span>
                    </span>
                    <span className="badge badge-navy">{navGroupFor(route.path) || route.category}</span>
                  </button>
                ))}
              </div>
            )}

            {matchedPeople.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div className="atlas-label" style={{ padding: '0.25rem 0.65rem' }}>
                  Teammates ({matchedPeople.length})
                </div>
                {matchedPeople.map((peep) => (
                  <button
                    type="button"
                    key={peep.id}
                    onClick={() => handleSelect(`/person/${peep.id}`)}
                    style={rowButtonStyle}
                    className="btn-ghost"
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <UserAvatar name={peep.name} src={peep.avatar} size={24} />
                      <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{peep.name}</span>
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{peep.title || peep.role}</span>
                  </button>
                ))}
              </div>
            )}

            {matchedProjects.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div className="atlas-label" style={{ padding: '0.25rem 0.65rem' }}>
                  Projects ({matchedProjects.length})
                </div>
                {matchedProjects.map((p) => (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => handleSelect(`/project/${p.id}`)}
                    style={rowButtonStyle}
                    className="btn-ghost"
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <FolderKanban size={14} color="var(--status-info)" />
                      <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{p.name}</span>
                    </span>
                    <span className="badge badge-navy">{p.category}</span>
                  </button>
                ))}
              </div>
            )}

            {matchedTasks.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div className="atlas-label" style={{ padding: '0.25rem 0.65rem' }}>
                  Tasks ({matchedTasks.length})
                </div>
                {matchedTasks.map((t) => (
                  <button
                    type="button"
                    key={t.id}
                    onClick={() => handleSelect(`/task/${t.id}`)}
                    style={rowButtonStyle}
                    className="btn-ghost"
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <CheckSquare size={14} color="var(--accent-gold-bright)" />
                      <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{t.title}</span>
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{t.projectName}</span>
                  </button>
                ))}
              </div>
            )}

            {matchedDocs.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div className="atlas-label" style={{ padding: '0.25rem 0.65rem' }}>
                  Knowledge SOPs ({matchedDocs.length})
                </div>
                {matchedDocs.map((d) => (
                  <button
                    type="button"
                    key={d.id}
                    onClick={() => handleSelect(`/document/${d.id}`)}
                    style={rowButtonStyle}
                    className="btn-ghost"
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <BookOpen size={14} color="var(--status-active)" />
                      <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                        {d.code}: {d.title}
                      </span>
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{d.category}</span>
                  </button>
                ))}
              </div>
            )}

            {!hasResults && query.trim() && (
              <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                No matches found for &ldquo;{query}&rdquo;
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
};
