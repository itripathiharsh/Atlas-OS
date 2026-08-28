import React, { useState, useEffect } from 'react';
import {
  Search,
  CheckSquare,
  FolderKanban,
  Users,
  BookOpen,
  Video,
  ArrowRight,
  X,
  Loader2
} from 'lucide-react';
import { ALL_ROUTES } from '../data/routeDirectory';
import { projectsService } from '../services/projectsService';
import { tasksService } from '../services/tasksService';
import { knowledgeService } from '../services/knowledgeService';
import { usersService } from '../services/usersService';
import { Project, Task, KnowledgeDoc, Person } from '../data/atlasData';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  navigate: (path: string) => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  navigate
}) => {
  const [query, setQuery] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setLoading(true);
      setError(null);
      Promise.all([
        projectsService.getActiveProjects(),
        tasksService.getTasks(),
        knowledgeService.getDocs(),
        usersService.getPeopleDirectory()
      ]).then(([pList, tList, dList, uList]) => {
        setProjects(pList || []);
        setTasks(tList || []);
        setDocs(dList || []);
        setPeople(uList || []);
        setLoading(false);
      }).catch((e: any) => {
        setError(e?.message || 'Failed to load search index');
        setLoading(false);
      });
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        if (isOpen) onClose();
      }
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const q = query.toLowerCase();

  const matchedRoutes = ALL_ROUTES.filter(
    (r) => r.title.toLowerCase().includes(q) || r.path.toLowerCase().includes(q)
  ).slice(0, 5);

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
    (p) => p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q)
  );

  const hasResults = matchedRoutes.length > 0 || matchedProjects.length > 0 || matchedTasks.length > 0 || matchedDocs.length > 0 || matchedPeople.length > 0;

  const handleSelect = (path: string) => {
    navigate(path);
    onClose();
  };

  return (
    <div className="glass-overlay" onClick={onClose}>
      <div className="glass-modal" onClick={(e) => e.stopPropagation()} style={{ animation: 'fadeIn 120ms ease-out', maxWidth: 640 }}>
        {/* Search Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 20px', borderBottom: '1px solid var(--atlas-grey)' }}>
          {loading ? <Loader2 size={20} className="animate-spin" color="var(--atlas-navy)" /> : <Search size={20} color="var(--atlas-navy)" />}
          <input
            type="text"
            placeholder="Search live tasks, projects, SOPs, teammates, or screens..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ width: '100%', border: 'none', outline: 'none', fontSize: 16, background: 'transparent', fontFamily: 'var(--font-ui)' }}
            autoFocus
          />
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 4 }}>
            <X size={18} color="var(--atlas-text-secondary)" />
          </button>
        </div>

        {/* Results List */}
        <div style={{ maxHeight: 420, overflowY: 'auto', padding: '12px 14px' }}>
          {/* Error State */}
          {error && (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <p style={{ fontSize: 13, color: 'var(--atlas-danger-strong)' }}>{error}</p>
            </div>
          )}

          {!error && (
            <>
              {/* Routes */}
              {matchedRoutes.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', padding: '4px 10px', marginBottom: 4 }}>Navigation & Screens</div>
                  {matchedRoutes.map((route) => (
                    <div key={route.path} onClick={() => handleSelect(route.path)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 6, cursor: 'pointer' }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'var(--atlas-bg)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <ArrowRight size={14} color="var(--atlas-text-muted)" />
                        <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--atlas-navy)' }}>{route.title}</span>
                      </div>
                      <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)' }}>{route.category}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Projects */}
              {matchedProjects.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', padding: '4px 10px', marginBottom: 4 }}>Projects ({matchedProjects.length})</div>
                  {matchedProjects.map((p) => (
                    <div key={p.id} onClick={() => handleSelect(`/project/${p.id}`)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 6, cursor: 'pointer' }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'var(--atlas-bg)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <FolderKanban size={14} color="#3B82F6" />
                        <span style={{ fontSize: 13.5, fontWeight: 600 }}>{p.name}</span>
                      </div>
                      <span className="badge badge-navy" style={{ fontSize: 10 }}>{p.category}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Tasks */}
              {matchedTasks.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', padding: '4px 10px', marginBottom: 4 }}>Tasks ({matchedTasks.length})</div>
                  {matchedTasks.map((t) => (
                    <div key={t.id} onClick={() => handleSelect(`/task/${t.id}`)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 6, cursor: 'pointer' }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'var(--atlas-bg)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <CheckSquare size={14} color="#FCA311" />
                        <span style={{ fontSize: 13.5, fontWeight: 600 }}>{t.title}</span>
                      </div>
                      <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>{t.projectName}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Knowledge Docs */}
              {matchedDocs.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', padding: '4px 10px', marginBottom: 4 }}>Knowledge SOPs ({matchedDocs.length})</div>
                  {matchedDocs.map((d) => (
                    <div key={d.id} onClick={() => handleSelect(`/document/${d.id}`)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 6, cursor: 'pointer' }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'var(--atlas-bg)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <BookOpen size={14} color="var(--status-active)" />
                        <span style={{ fontSize: 13.5, fontWeight: 600 }}>{d.code}: {d.title}</span>
                      </div>
                      <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>{d.category}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* People */}
              {matchedPeople.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', padding: '4px 10px', marginBottom: 4 }}>Teammates ({matchedPeople.length})</div>
                  {matchedPeople.map((peep) => (
                    <div key={peep.id} onClick={() => handleSelect(`/person/${peep.id}`)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: 6, cursor: 'pointer' }}
                      onMouseEnter={(e) => e.currentTarget.style.background = 'var(--atlas-bg)'}
                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <img src={peep.avatar} alt="" style={{ width: 22, height: 22, borderRadius: '50%' }} />
                        <span style={{ fontSize: 13.5, fontWeight: 600 }}>{peep.name}</span>
                      </div>
                      <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>{peep.role}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Empty State */}
              {!hasResults && query.trim() && (
                <div style={{ padding: '30px 20px', textAlign: 'center', color: 'var(--atlas-text-secondary)', fontSize: 13.5 }}>
                  No matches found for "{query}"
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
