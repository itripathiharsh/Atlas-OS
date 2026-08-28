import React, { useState, useEffect, useRef } from 'react';
import {
  Users,
  Search,
  Mail,
  MapPin,
  Clock,
  Briefcase,
  BookOpen,
  FolderKanban,
  CheckSquare,
  Sparkles,
  ArrowLeft,
  ChevronRight,
  Filter,
  Shield,
  Layers,
  Inbox,
  Loader2,
  Settings,
  Phone,
  Calendar,
  Crown,
  Building2,
  GitBranch,
  GraduationCap,
  Network,
  Check,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Info,
  ExternalLink,
  UserCheck
} from 'lucide-react';
import { Person, Project, KnowledgeDoc } from '../data/atlasData';
import { usersService } from '../services/usersService';
import { projectsService } from '../services/projectsService';
import { knowledgeService } from '../services/knowledgeService';
import { useAuth } from '../context/AuthContext';

interface PeopleScreenProps {
  personId?: string;
  subView?: 'directory' | 'org' | 'profile';
  viewMode?: string;
  navigate: (path: string) => void;
}

export const PeopleScreen: React.FC<PeopleScreenProps> = ({
  personId,
  subView = 'directory',
  viewMode,
  navigate
}) => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'directory' | 'org'>(
    subView === 'org' || viewMode === 'org_chart' ? 'org' : 'directory'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [people, setPeople] = useState<Person[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [hoveredNodeKey, setHoveredNodeKey] = useState<string | null>(null);

  const loadPeople = async () => {
    setLoading(true);
    setError(null);
    try {
      const [uList, pList, dList] = await Promise.all([
        usersService.getPeopleDirectory(),
        projectsService.getActiveProjects(),
        knowledgeService.getDocs()
      ]);
      setPeople(uList || []);
      setProjects(pList || []);
      setDocs(dList || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load directory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPeople();
  }, []);



  const currentPerson = personId
    ? people.find((p) => p.id === personId) || (user?.id === personId ? {
        id: user.id,
        name: user.name || user.email.split('@')[0] || 'Teammate',
        role: user.role,
        title: user.title || 'Member',
        phone: user.phone || '',
        workHours: user.work_hours || '09:00 AM – 06:00 PM',
        joinedDate: user.joined_date || user.created_at?.split('T')[0] || '',
        department: (user as any).department_name || 'General',
        team: (user as any).team_name || 'General',
        email: user.email,
        timezone: user.timezone || 'UTC',
        location: user.location || 'Remote',
        localTime: 'Active Now',
        status: user.status || 'available',
        statusText: user.status_text || 'Available',
        avatar: user.avatar_url || `https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80`,
        bio: user.bio || '',
        skills: user.skills || [],
        activeProjects: [] as string[],
        authoredDocs: [] as string[],
        decisionsOwned: [] as string[]
      } : null)
    : null;

  const isMe = user?.id === currentPerson?.id;

  const filteredPeople = people.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.role.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.title && p.title.toLowerCase().includes(searchQuery.toLowerCase())) ||
      p.department.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.team.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesDept = deptFilter === 'all' || p.department === deptFilter;
    return matchesSearch && matchesDept;
  });

  const uniqueDepts = Array.from(new Set(people.map((p) => p.department).filter(Boolean)));

  // Profile View
  if (currentPerson) {
    const personProjects = projects.filter((pr) => pr.ownerId === currentPerson.id || currentPerson.activeProjects.includes(pr.id));
    const personDocs = docs.filter((d) => d.authorId === currentPerson.id || currentPerson.authoredDocs.includes(d.id));

    return (
      <div className="page-container">
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => navigate('/people')}
          style={{ marginBottom: 16, gap: 6 }}
        >
          <ArrowLeft size={14} />
          <span>Back to Directory</span>
        </button>

        {/* Profile Card Header */}
        <div className="atlas-card" style={{ padding: 28, marginBottom: 24, position: 'relative' }}>
          {isMe && (
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => navigate('/settings')}
              style={{
                position: 'absolute',
                top: 24,
                right: 24,
                gap: 6,
                background: 'var(--atlas-navy)',
                color: 'var(--atlas-white)',
                border: '1px solid rgba(252, 163, 17, 0.4)'
              }}
            >
              <Settings size={14} color="#FCA311" />
              <span>Edit My Profile</span>
            </button>
          )}

          <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative' }}>
              <img
                src={currentPerson.avatar}
                alt={currentPerson.name}
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: '50%',
                  objectFit: 'cover',
                  border: '3px solid var(--atlas-navy)',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.08)'
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  bottom: 4,
                  right: 4,
                  width: 16,
                  height: 16,
                  borderRadius: '50%',
                  background: currentPerson.status === 'available' ? 'var(--status-active)' : 'var(--atlas-yellow)',
                  border: '2px solid #FFFFFF'
                }}
                title={currentPerson.statusText}
              />
            </div>

            <div style={{ flex: 1, minWidth: 260 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                <h1 style={{ fontSize: 24, margin: 0, color: 'var(--atlas-navy)' }}>{currentPerson.name}</h1>
                <span className="badge badge-navy" style={{ textTransform: 'capitalize' }}>
                  {currentPerson.role.replace('_', ' ')}
                </span>
                {isMe && (
                  <span className="badge badge-yellow" style={{ fontSize: 10 }}>You</span>
                )}
              </div>

              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--atlas-navy)', marginBottom: 8 }}>
                {currentPerson.title || 'Software Engineer'}
              </div>

              <div style={{ fontSize: 13, color: 'var(--atlas-text-secondary)', display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 12 }}>
                <span>Dept: <strong>{currentPerson.department}</strong></span>
                <span>Team: <strong>{currentPerson.team}</strong></span>
                <span>📍 {currentPerson.location}</span>
                <span>🕒 {currentPerson.timezone}</span>
              </div>

              {currentPerson.phone && (
                <div style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <Phone size={13} color="var(--atlas-text-secondary)" />
                  <span>{currentPerson.phone}</span>
                </div>
              )}

              {currentPerson.workHours && (
                <div style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <Clock size={13} color="var(--atlas-text-secondary)" />
                  <span>Working Hours: <strong>{currentPerson.workHours}</strong></span>
                </div>
              )}

              {currentPerson.joinedDate && (
                <div style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12 }}>
                  <Calendar size={13} color="var(--atlas-text-secondary)" />
                  <span>Joined Date: <strong>{currentPerson.joinedDate}</strong></span>
                </div>
              )}

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', background: 'var(--atlas-surface-muted)', borderRadius: 6, fontSize: 12 }}>
                <Clock size={13} color="#FCA311" />
                <span>{currentPerson.statusText}</span>
              </div>
            </div>
          </div>

          {currentPerson.bio && (
            <p style={{ marginTop: 20, fontSize: 14, color: 'var(--atlas-text-body)', lineHeight: 1.6, borderTop: '1px solid var(--atlas-grey)', paddingTop: 16 }}>
              {currentPerson.bio}
            </p>
          )}

          {currentPerson.skills && currentPerson.skills.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 14 }}>
              {currentPerson.skills.map((s, idx) => (
                <span key={idx} style={{ padding: '3px 8px', borderRadius: 4, background: 'var(--atlas-grey-light)', border: '1px solid var(--atlas-grey)', fontSize: 11, color: 'var(--atlas-text-body-muted)', fontWeight: 600 }}>
                  {s}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Assigned Projects & Authored Docs */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
          <div className="atlas-card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 16, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
              <FolderKanban size={16} color="#FCA311" />
              <span>Assigned Initiatives ({personProjects.length})</span>
            </h3>
            {personProjects.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', color: 'var(--atlas-text-secondary)', fontSize: 13 }}>
                No active strategic projects assigned.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {personProjects.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => navigate(`/project/${p.id}`)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 6,
                      background: 'var(--atlas-bg)',
                      border: '1px solid var(--atlas-grey)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--atlas-navy)' }}>{p.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>{p.category}</div>
                    </div>
                    <span className="badge badge-navy" style={{ fontSize: 10 }}>{p.status.replace('_', ' ')}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="atlas-card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 16, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
              <BookOpen size={16} color="#FCA311" />
              <span>Authored Architecture Specs ({personDocs.length})</span>
            </h3>
            {personDocs.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', color: 'var(--atlas-text-secondary)', fontSize: 13 }}>
                No published engineering documentation.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {personDocs.map((d) => (
                  <div
                    key={d.id}
                    onClick={() => navigate(`/document/${d.id}`)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 6,
                      background: 'var(--atlas-bg)',
                      border: '1px solid var(--atlas-grey)',
                      cursor: 'pointer'
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--atlas-navy)' }}>{d.code}</div>
                    <div style={{ fontSize: 13, color: 'var(--atlas-text-body)' }}>{d.title}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Directory & Graph View
  return (
    <div className="page-container">
      {/* Top Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 24, marginBottom: 4 }}>Organisation Hierarchy Tree</h1>
          <p style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)' }}>
            Interactive reporting structure: Owner (Parent) ➔ Department Managers ➔ Team Leads ➔ Employees ➔ Interns.
          </p>
        </div>

        <div style={{ display: 'flex', background: 'var(--atlas-surface-muted)', borderRadius: 6, padding: 3, border: '1px solid var(--atlas-grey)' }}>
          <button
            className={`btn btn-sm ${activeTab === 'directory' ? 'btn-secondary' : 'btn-ghost'}`}
            onClick={() => setActiveTab('directory')}
            style={{ gap: 6 }}
          >
            <Users size={14} />
            <span>Directory</span>
          </button>
          <button
            className={`btn btn-sm ${activeTab === 'org' ? 'btn-secondary' : 'btn-ghost'}`}
            onClick={() => setActiveTab('org')}
            style={{ gap: 6 }}
          >
            <Network size={14} />
            <span>Organisation Graph</span>
          </button>
        </div>
      </div>

      {activeTab === 'directory' ? (
        <>
          {/* Search & Dept Filters */}
          <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 260, position: 'relative' }}>
              <Search size={16} style={{ position: 'absolute', left: 12, top: 11, color: 'var(--atlas-text-secondary)' }} />
              <input
                type="text"
                placeholder="Search by name, role, title, or department..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ width: '100%', padding: '8px 12px 8px 36px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, outline: 'none' }}
              />
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                onClick={() => setDeptFilter('all')}
                className={`btn btn-sm ${deptFilter === 'all' ? 'btn-secondary' : 'btn-outline'}`}
                style={{ fontSize: 11.5 }}
              >
                All Departments ({people.length})
              </button>
              {uniqueDepts.map((d) => (
                <button
                  key={d}
                  onClick={() => setDeptFilter(d)}
                  className={`btn btn-sm ${deptFilter === d ? 'btn-secondary' : 'btn-outline'}`}
                  style={{ fontSize: 11.5 }}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          {/* People Grid */}
          {loading ? (
            <div style={{ textAlign: 'center', padding: 40 }}>
              <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
              <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading directory…</p>
            </div>
          ) : filteredPeople.length === 0 ? (
            <div className="atlas-card" style={{ padding: 48, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
              <Inbox size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
              <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>No Teammates Found</h3>
              <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)' }}>No active team members match the selected filter.</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
              {filteredPeople.map((person) => (
                <div
                  key={person.id}
                  onClick={() => navigate(`/person/${person.id}`)}
                  className="atlas-card"
                  style={{ padding: 20, cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
                      <img
                        src={person.avatar}
                        alt={person.name}
                        style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover' }}
                      />
                      <div>
                        <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', margin: '0 0 2px' }}>{person.name}</h3>
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--atlas-navy)' }}>
                          {person.title || 'Software Engineer'}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', textTransform: 'capitalize' }}>
                          {person.role.replace('_', ' ')}
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: 12, color: 'var(--atlas-text-body-muted)', display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 14 }}>
                      <div>Dept: <strong>{person.department}</strong></div>
                      <div>Team: <strong>{person.team}</strong></div>
                      <div>📍 {person.location} · 🕒 {person.timezone}</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: 'var(--atlas-text-secondary)', paddingTop: 8, borderTop: '1px solid var(--atlas-grey-light)' }}>
                    <span>Status: <strong>{person.statusText}</strong></span>
                    <span>View Profile →</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        /* ========================================================================= */
        /* PREMIUM VISUAL TREE GRAPH (AVATAR FACES + CLEAN TEXT LABELS ABOVE EDGES)   */
        /* ========================================================================= */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Controls Bar */}
          <div className="atlas-card" style={{ padding: '12px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase' }}>Filter:</span>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5, background: 'var(--atlas-white)' }}
                >
                  <option value="all">Entire Organisation ({people.length} members)</option>
                  {uniqueDepts.map(d => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              {/* Legend */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 11.5, color: 'var(--atlas-text-body-muted)', flexWrap: 'wrap' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#FCA311' }} />
                  <span>Owner / CEO</span>
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#1E3A8A' }} />
                  <span>Managers</span>
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#0284C7' }} />
                  <span>Team Leads</span>
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--atlas-success-strong)' }} />
                  <span>Engineers</span>
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#D97706' }} />
                  <span>Interns</span>
                </span>
              </div>
            </div>

            {/* Zoom Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                className="btn btn-sm btn-outline"
                onClick={() => setZoomLevel(Math.max(0.7, zoomLevel - 0.1))}
                title="Zoom Out"
                style={{ padding: '4px 8px' }}
              >
                <ZoomOut size={13} />
              </button>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--atlas-text-secondary)', minWidth: 40, textAlign: 'center' }}>
                {Math.round(zoomLevel * 100)}%
              </span>
              <button
                className="btn btn-sm btn-outline"
                onClick={() => setZoomLevel(Math.min(1.3, zoomLevel + 0.1))}
                title="Zoom In"
                style={{ padding: '4px 8px' }}
              >
                <ZoomIn size={13} />
              </button>
              <button
                className="btn btn-sm btn-ghost"
                onClick={() => setZoomLevel(1)}
                title="Reset Zoom"
                style={{ padding: '4px 8px', fontSize: 11 }}
              >
                Reset
              </button>
            </div>
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: 60 }}>
              <Loader2 size={28} className="animate-spin" style={{ margin: '0 auto 10px', color: 'var(--atlas-navy)' }} />
              <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Rendering tree hierarchy graph…</p>
            </div>
          ) : (
            <VisualOrgTreeCanvas
              people={filteredPeople}
              zoomLevel={zoomLevel}
              navigate={navigate}
              hoveredKey={hoveredNodeKey}
              setHoveredKey={setHoveredNodeKey}
            />
          )}
        </div>
      )}
    </div>
  );
};


// ===========================================================================
// VISUAL ORG TREE CANVAS (100% REAL DATABASE DATA)
// Pure dynamic hierarchy: Groups real registered members by roles and connects tiers
// ===========================================================================
interface OrgNodeDef {
  key: string;
  x: number;
  y: number;
  person: Person;
  tierRole: string;
  tierLevel: 1 | 2 | 3 | 4 | 5;
  badgeBg: string;
  badgeBorder: string;
  badgeColor: string;
}

const VisualOrgTreeCanvas: React.FC<{
  people: Person[];
  zoomLevel: number;
  navigate: (path: string) => void;
  hoveredKey: string | null;
  setHoveredKey: (k: string | null) => void;
}> = ({ people, zoomLevel, navigate, hoveredKey, setHoveredKey }) => {
  if (!people || people.length === 0) {
    return (
      <div
        className="atlas-card"
        style={{
          padding: '60px 20px',
          textAlign: 'center',
          background: 'var(--atlas-white)',
          borderRadius: 12,
          border: '1px solid var(--atlas-grey)'
        }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            background: 'var(--atlas-surface-muted)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 16px'
          }}
        >
          <Network size={28} color="var(--atlas-navy)" />
        </div>
        <h3 style={{ fontSize: 18, color: 'var(--atlas-navy)', margin: '0 0 6px' }}>
          No Organisation Members Registered Yet
        </h3>
        <p style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)', maxWidth: 480, margin: '0 auto 20px', lineHeight: 1.5 }}>
          Once users register in your database and are assigned roles (Owner/CEO, Managers, Team Leads, Employees, Interns), they will be dynamically mapped into this hierarchy graph.
        </p>
        <button
          className="btn btn-secondary btn-sm"
          onClick={() => navigate('/admin')}
          style={{ gap: 6 }}
        >
          <Users size={14} />
          <span>Manage Users & Roles</span>
        </button>
      </div>
    );
  }

  // Pure dynamic tiers from real members only
  const tier1Members = people.filter(p => p.role === 'super_admin' || p.role === 'admin');
  const tier2Members = people.filter(p => p.role === 'manager');
  const tier3Members = people.filter(p => p.role === 'team_lead');
  const tier4Members = people.filter(p => p.role === 'employee');
  const tier5Members = people.filter(p => p.role === 'guest');

  // If all people have default role without super_admin, put first member in top tier
  const effectiveTier1 = tier1Members.length > 0 ? tier1Members : (people.length > 0 ? [people[0]] : []);
  const effectiveTier4 = tier1Members.length === 0 && people.length > 0 ? tier4Members.filter(p => p.id !== people[0].id) : tier4Members;

  const canvasWidth = 1100;
  const activeTiers: { level: 1 | 2 | 3 | 4 | 5; members: Person[]; title: string; badgeBg: string; badgeBorder: string; badgeColor: string }[] = [];

  if (effectiveTier1.length > 0) {
    activeTiers.push({
      level: 1,
      members: effectiveTier1,
      title: 'Owner / CEO',
      badgeBg: 'rgba(252, 163, 17, 0.1)',
      badgeBorder: '#FCA311',
      badgeColor: 'var(--atlas-warning-strong)'
    });
  }
  if (tier2Members.length > 0) {
    activeTiers.push({
      level: 2,
      members: tier2Members,
      title: 'Management',
      badgeBg: 'var(--status-info-bg)',
      badgeBorder: '#93C5FD',
      badgeColor: 'var(--atlas-info-strong)'
    });
  }
  if (tier3Members.length > 0) {
    activeTiers.push({
      level: 3,
      members: tier3Members,
      title: 'Team Lead',
      badgeBg: '#F0FDF4',
      badgeBorder: '#86EFAC',
      badgeColor: '#15803D'
    });
  }
  if (effectiveTier4.length > 0) {
    activeTiers.push({
      level: 4,
      members: effectiveTier4,
      title: 'Employee',
      badgeBg: '#F5F3FF',
      badgeBorder: '#C4B5FD',
      badgeColor: '#6D28D9'
    });
  }
  if (tier5Members.length > 0) {
    activeTiers.push({
      level: 5,
      members: tier5Members,
      title: 'Guest / Intern',
      badgeBg: '#FEF3C7',
      badgeBorder: '#FCD34D',
      badgeColor: 'var(--atlas-warning-strong)'
    });
  }

  const nodes: OrgNodeDef[] = [];
  const edges: { from: string; to: string }[] = [];
  const tierYSpacing = 180;
  const startY = 70;

  activeTiers.forEach((tier, tierIdx) => {
    const y = startY + tierIdx * tierYSpacing;
    const count = tier.members.length;
    tier.members.forEach((person, idx) => {
      const x = (canvasWidth / (count + 1)) * (idx + 1);
      const key = person.id || `node-${tier.level}-${idx}`;
      nodes.push({
        key,
        x,
        y,
        person,
        tierRole: person.role.replace('_', ' ').toUpperCase(),
        tierLevel: tier.level,
        badgeBg: tier.badgeBg,
        badgeBorder: tier.badgeBorder,
        badgeColor: tier.badgeColor
      });
    });
  });

  // Dynamically generate connecting lines between adjacent tiers
  for (let t = 0; t < activeTiers.length - 1; t++) {
    const parentTierNodes = nodes.filter(n => n.tierLevel === activeTiers[t].level);
    const childTierNodes = nodes.filter(n => n.tierLevel === activeTiers[t + 1].level);

    if (parentTierNodes.length > 0 && childTierNodes.length > 0) {
      childTierNodes.forEach((childNode, cIdx) => {
        // Connect to closest parent node horizontally
        const closestParent = parentTierNodes.reduce((prev, curr) =>
          Math.abs(curr.x - childNode.x) < Math.abs(prev.x - childNode.x) ? curr : prev
        , parentTierNodes[0]);

        edges.push({
          from: closestParent.key,
          to: childNode.key
        });
      });
    }
  }

  const nodeMap = new Map(nodes.map(n => [n.key, n]));
  const getNodeAnchorTop = (n: OrgNodeDef) => ({ x: n.x, y: n.y - 36 });
  const getNodeAnchorBottom = (n: OrgNodeDef) => ({ x: n.x, y: n.y + 60 });
  const canvasHeight = Math.max(500, startY + activeTiers.length * tierYSpacing);

  return (
    <div
      className="atlas-card"
      style={{
        padding: '30px 10px 40px',
        background: 'var(--atlas-white)',
        borderRadius: 12,
        boxShadow: '0 4px 20px rgba(0,0,0,0.04)',
        border: '1px solid var(--atlas-grey)',
        overflowX: 'auto',
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center'
      }}
    >
      <div
        style={{
          transform: `scale(${zoomLevel})`,
          transformOrigin: 'top center',
          transition: 'transform 0.2s ease',
          width: canvasWidth,
          minHeight: canvasHeight,
          position: 'relative'
        }}
      >
        {/* SVG Connector Edges Layer */}
        <svg
          width={canvasWidth}
          height={canvasHeight}
          style={{ position: 'absolute', top: 0, left: 0, zIndex: 1, pointerEvents: 'none' }}
        >
          <defs>
            <linearGradient id="edgeGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--atlas-text-secondary)" />
              <stop offset="100%" stopColor="var(--atlas-text-muted)" />
            </linearGradient>
            <filter id="edgeGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="1" stdDeviation="2" floodColor="var(--atlas-text-primary)" floodOpacity="0.15" />
            </filter>
          </defs>

          {edges.map(({ from, to }) => {
            const nFrom = nodeMap.get(from);
            const nTo = nodeMap.get(to);
            if (!nFrom || !nTo) return null;

            const start = getNodeAnchorBottom(nFrom);
            const end = getNodeAnchorTop(nTo);
            const isHighlighted = hoveredKey === from || hoveredKey === to;

            return (
              <g key={`${from}-${to}`}>
                <line
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                  stroke={isHighlighted ? '#FCA311' : '#CBD5E1'}
                  strokeWidth={isHighlighted ? 3 : 2}
                  strokeLinecap="round"
                  style={{ transition: 'stroke 0.2s ease, stroke-width 0.2s ease' }}
                />
                <circle
                  cx={(start.x + end.x) / 2}
                  cy={(start.y + end.y) / 2}
                  r={isHighlighted ? 3.5 : 2.5}
                  fill={isHighlighted ? '#FCA311' : 'var(--atlas-text-muted)'}
                />
              </g>
            );
          })}
        </svg>

        {/* Tree Nodes Layer */}
        {nodes.map((node) => {
          const isHovered = hoveredKey === node.key;
          const statusColor =
            node.person.status === 'available' ? 'var(--status-active)' :
            node.person.status === 'focus' ? '#8B5CF6' :
            node.person.status === 'meeting' ? '#FCA311' : 'var(--atlas-text-muted)';

          return (
            <div
              key={node.key}
              onClick={() => navigate(`/person/${node.person.id}`)}
              onMouseEnter={() => setHoveredKey(node.key)}
              onMouseLeave={() => setHoveredKey(null)}
              style={{
                position: 'absolute',
                left: node.x - 90,
                top: node.y - 36,
                width: 180,
                zIndex: 10,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                transition: 'transform 0.18s ease'
              }}
            >
              {/* Top Avatar Circle */}
              <div
                style={{
                  position: 'relative',
                  width: 68,
                  height: 68,
                  marginBottom: -8,
                  zIndex: 12
                }}
              >
                <img
                  src={node.person.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'}
                  alt={node.person.name}
                  style={{
                    width: 68,
                    height: 68,
                    borderRadius: '50%',
                    objectFit: 'cover',
                    border: node.tierLevel === 1 ? '3.5px solid #FCA311' : node.tierLevel === 2 ? '3px solid #1E3A8A' : '3px solid #0284C7',
                    boxShadow: isHovered ? '0 8px 24px rgba(0,0,0,0.2)' : '0 4px 12px rgba(0,0,0,0.12)',
                    background: 'var(--atlas-white)',
                    transition: 'all 0.18s ease',
                    transform: isHovered ? 'scale(1.08)' : 'scale(1)'
                  }}
                />

                {/* Status Dot */}
                <div
                  style={{
                    position: 'absolute',
                    bottom: 2,
                    right: 2,
                    width: 13,
                    height: 13,
                    borderRadius: '50%',
                    background: statusColor,
                    border: '2.5px solid #FFFFFF',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                  }}
                  title={`Status: ${node.person.status}`}
                />

                {/* Crown for Owner / CEO */}
                {node.tierLevel === 1 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: -10,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      background: 'var(--atlas-navy)',
                      borderRadius: '50%',
                      padding: 4,
                      border: '1.5px solid #FCA311',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.2)'
                    }}
                  >
                    <Crown size={12} color="#FCA311" />
                  </div>
                )}
              </div>

              {/* Name & Title Card */}
              <div
                style={{
                  width: '100%',
                  background: 'var(--atlas-white)',
                  borderRadius: 10,
                  padding: '12px 10px 8px',
                  border: isHovered ? '1.5px solid #FCA311' : '1px solid var(--atlas-grey)',
                  boxShadow: isHovered ? '0 8px 24px rgba(0,0,0,0.12)' : '0 3px 10px rgba(0,0,0,0.06)',
                  textAlign: 'center',
                  zIndex: 11,
                  transition: 'all 0.18s ease'
                }}
              >
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: 'var(--atlas-navy)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    marginBottom: 2
                  }}
                >
                  {node.person.name}
                </div>

                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    color: 'var(--atlas-text-body-muted)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    marginBottom: 6
                  }}
                >
                  {node.person.title || node.tierRole}
                </div>

                <span
                  style={{
                    display: 'inline-block',
                    fontSize: 9.5,
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 10,
                    background: node.badgeBg,
                    border: `1px solid ${node.badgeBorder}`,
                    color: node.badgeColor,
                    letterSpacing: 0.2
                  }}
                >
                  {node.tierRole}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
