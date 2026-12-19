import React, { useState, useEffect } from 'react';
import {
  Search,
  BookOpen,
  FolderKanban,
  CheckSquare,
  Users,
  Video,
  Loader2,
  AlertCircle,
  Inbox
} from 'lucide-react';
import { projectsService } from '../services/projectsService';
import { tasksService } from '../services/tasksService';
import { knowledgeService } from '../services/knowledgeService';
import { meetingsService } from '../services/meetingsService';
import { usersService } from '../services/usersService';
import { Project, Task, KnowledgeDoc, Meeting, Person } from '../data/atlasData';

interface SearchScreenProps {
  navigate: (path: string) => void;
  openAI: () => void;
}

export const SearchScreen: React.FC<SearchScreenProps> = ({ navigate }) => {
  const [query, setQuery] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSearchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [pList, tList, dList, mList, uList] = await Promise.all([
        projectsService.getActiveProjects(),
        tasksService.getTasks(),
        knowledgeService.getDocs(),
        meetingsService.getMeetings(),
        usersService.getPeopleDirectory()
      ]);
      setProjects(pList || []);
      setTasks(tList || []);
      setDocs(dList || []);
      setMeetings(mList || []);
      setPeople(uList || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load search index');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSearchData();
  }, []);

  const q = query.toLowerCase();

  const matchedProjects = query.trim() ? projects.filter(p =>
    p.name.toLowerCase().includes(q) ||
    (p.description && p.description.toLowerCase().includes(q))
  ) : [];

  const matchedTasks = query.trim() ? tasks.filter(t =>
    t.title.toLowerCase().includes(q) ||
    (t.description && t.description.toLowerCase().includes(q)) ||
    t.tags.some(tag => tag.toLowerCase().includes(q))
  ) : [];

  const matchedDocs = query.trim() ? docs.filter(d =>
    d.title.toLowerCase().includes(q) ||
    d.code.toLowerCase().includes(q) ||
    d.category.toLowerCase().includes(q) ||
    (d.content && d.content.toLowerCase().includes(q))
  ) : [];

  const matchedMeetings = query.trim() ? meetings.filter(m =>
    m.title.toLowerCase().includes(q) ||
    (m.summary && m.summary.toLowerCase().includes(q)) ||
    m.leadName.toLowerCase().includes(q)
  ) : [];

  const matchedPeople = query.trim() ? people.filter(p =>
    p.name.toLowerCase().includes(q) ||
    p.role.toLowerCase().includes(q) ||
    p.title?.toLowerCase().includes(q) ||
    p.department.toLowerCase().includes(q)
  ) : [];

  const totalResults = matchedProjects.length + matchedTasks.length + matchedDocs.length + matchedMeetings.length + matchedPeople.length;

  return (
    <div className="page-container">
      <div style={{ maxWidth: 780, margin: '0 auto 28px' }}>
        <h1 style={{ fontSize: 24, marginBottom: 12, textAlign: 'center' }}>Global Search</h1>
        <div style={{ position: 'relative', marginBottom: 16 }}>
          <Search size={18} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--atlas-text-secondary)' }} />
          <input
            type="text"
            aria-label="Global search"
            className="atlas-input"
            placeholder="Search projects, tasks, SOPs, meetings, teammates…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              padding: '12px 14px 12px 44px',
              borderRadius: 10,
              fontSize: 15,
              boxShadow: 'var(--shadow-md)',
            }}
            autoFocus
          />
        </div>
      </div>

      <div style={{ maxWidth: 780, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Error State */}
        {error && (
          <div className="atlas-card" style={{ padding: 32, textAlign: 'center', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', background: 'color-mix(in oklab, var(--status-danger) 4%, transparent)' }}>
            <AlertCircle size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-danger-strong)' }} />
            <h3 style={{ fontSize: 16, color: 'var(--atlas-danger-strong)', marginBottom: 8 }}>Search Failed</h3>
            <p style={{ fontSize: 13, color: 'var(--atlas-text-secondary)', marginBottom: 16 }}>{error}</p>
            <button className="btn btn-primary btn-sm" onClick={loadSearchData}>Retry</button>
          </div>
        )}

        {/* Loading State */}
        {!error && loading && (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
            <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Indexing workspace…</p>
          </div>
        )}

        {/* Empty Query */}
        {!error && !loading && !query.trim() && (
          <div className="atlas-card" style={{ padding: 40, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
            <Search size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
            <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>Search Atlas</h3>
            <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)' }}>
              Type keywords above to search live database records across projects, tasks, documents, meetings, and teammates.
            </p>
          </div>
        )}

        {/* No Results */}
        {!error && !loading && query.trim() && totalResults === 0 && (
          <div className="atlas-card" style={{ padding: 40, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
            <Inbox size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
            <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>No Results Found</h3>
            <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)' }}>
              No matches found for "{query}". Try checking your spelling or searching for broader terms.
            </p>
          </div>
        )}

        {/* Results */}
        {!error && !loading && totalResults > 0 && (
          <>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-text-secondary)', textAlign: 'center' }}>
              {totalResults} result{totalResults === 1 ? '' : 's'} for "{query}"
            </div>

            {matchedProjects.map((p) => (
              <div key={p.id} onClick={() => navigate(`/project/${p.id}`)} className="atlas-card" style={{ padding: 18, cursor: 'pointer' }}
                onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--atlas-navy)'}
                onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--atlas-grey)'}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <FolderKanban size={15} color="var(--status-info)" />
                  <span className="badge badge-navy">Project</span>
                  <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>Lead: {p.ownerName}</span>
                </div>
                <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>{p.name}</h3>
                <p style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)' }}>{p.description}</p>
              </div>
            ))}

            {matchedTasks.map((t) => (
              <div key={t.id} onClick={() => navigate(`/task/${t.id}`)} className="atlas-card" style={{ padding: 18, cursor: 'pointer' }}
                onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--atlas-yellow)'}
                onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--atlas-grey)'}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <CheckSquare size={15} color="var(--accent-gold-bright)" />
                  <span className="badge badge-yellow">Task</span>
                  <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>Project: {t.projectName}</span>
                </div>
                <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>{t.title}</h3>
                <p style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)' }}>Assignee: {t.assigneeName} · Due: {t.dueDate}</p>
              </div>
            ))}

            {matchedDocs.map((d) => (
              <div key={d.id} onClick={() => navigate(`/document/${d.id}`)} className="atlas-card" style={{ padding: 18, cursor: 'pointer' }}
                onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--status-active)'}
                onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--atlas-grey)'}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <BookOpen size={15} color="var(--status-active)" />
                  <span className="badge badge-success">SOP Document</span>
                  <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>{d.code}</span>
                </div>
                <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>{d.title}</h3>
                <p style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)' }}>{d.content?.slice(0, 140)}...</p>
              </div>
            ))}

            {matchedMeetings.map((m) => (
              <div key={m.id} onClick={() => navigate(`/meeting/${m.id}`)} className="atlas-card" style={{ padding: 18, cursor: 'pointer' }}
                onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--accent-indigo)'}
                onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--atlas-grey)'}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <Video size={15} color="var(--accent-indigo)" />
                  <span className="badge badge-navy">Meeting</span>
                  <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>📅 {m.date} · 🕒 {m.time}</span>
                </div>
                <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>{m.title}</h3>
                <p style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)' }}>Host: {m.leadName}</p>
              </div>
            ))}

            {matchedPeople.map((peep) => (
              <div key={peep.id} onClick={() => navigate(`/person/${peep.id}`)} className="atlas-card" style={{ padding: 18, cursor: 'pointer' }}
                onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--atlas-navy)'}
                onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--atlas-grey)'}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <Users size={15} color="var(--status-active)" />
                  <span className="badge badge-success">Teammate</span>
                  <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>{peep.department}</span>
                </div>
                <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>{peep.name}</h3>
                <p style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)' }}>{peep.title} · {peep.location}</p>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
};
