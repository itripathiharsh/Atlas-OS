import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AlertCircle, ArrowLeft, BookOpen, Calendar, Clock, FolderKanban, Inbox, LayoutGrid, Loader2, Network, Phone, Search, Settings } from 'lucide-react';
import { OrgChart } from '../components/people/OrgChart';
import { UserAvatar } from '../components/UserAvatar';
import { Person, Project, KnowledgeDoc } from '../data/atlasData';
import { usersService } from '../services/usersService';
import { projectsService } from '../services/projectsService';
import { knowledgeService } from '../services/knowledgeService';
import { usePageLabel } from '../lib/pageLabel';
import { useAuth } from '../context/AuthContext';
import { roleName } from '../lib/pageAccess';
import { withViewTransition } from '../lib/viewTransition';

type PeopleView = 'list' | 'chart';
const viewInAddress = (): PeopleView => (new URLSearchParams(window.location.search).get('view') === 'chart' ? 'chart' : 'list');
const addressOf = (view: PeopleView) => (view === 'chart' ? '/people?view=chart' : '/people');
/** So that Back on a profile returns to the view the person was opened from. */
let lastView: PeopleView = 'list';

interface PeopleScreenProps {
  personId?: string;
  navigate: (path: string) => void;
}

export const PeopleScreen: React.FC<PeopleScreenProps> = ({ personId, navigate }) => {
  const { user } = useAuth();
  const [view, setView] = useState<PeopleView>(viewInAddress);
  const [switching, setSwitching] = useState(false);
  const switchCount = useRef(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [people, setPeople] = useState<Person[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  // Coming back from a profile, the address decides which view to show.
  useLayoutEffect(() => {
    if (!personId) setView(viewInAddress());
  }, [personId]);

  useEffect(() => {
    if (!personId) lastView = view;
  }, [personId, view]);

  // Each photo travels from its card to its place in the chart, and back.
  const switchView = (next: PeopleView) => {
    if (next === view) return;
    const mine = ++switchCount.current;
    window.history.replaceState({}, '', addressOf(next));
    flushSync(() => setSwitching(true));
    document.documentElement.classList.add('people-switching');
    withViewTransition(
      () => setView(next),
      () => {
        if (mine !== switchCount.current) return; // clicked again before this one finished
        document.documentElement.classList.remove('people-switching');
        setSwitching(false);
      }
    );
  };
  const photoStyle = (id: string): React.CSSProperties | undefined => (switching ? { viewTransitionName: `person-${id}` } : undefined);

  usePageLabel(personId ? people.find((p) => p.id === personId)?.name : undefined);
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
        avatar: user.avatar_url || '',
        bio: user.bio || '',
        skills: user.skills || [],
        activeProjects: [] as string[],
        authoredDocs: [] as string[],
        decisionsOwned: [] as string[]
      } : null)
    : null;

  const isMe = user?.id === currentPerson?.id;

  // Outside guests have a profile page, but they are not colleagues.
  const staff = useMemo(() => people.filter((p) => p.role !== 'guest'), [people]);
  const filteredPeople = staff.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      roleName(p.role).toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.title && p.title.toLowerCase().includes(searchQuery.toLowerCase())) ||
      p.department.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.team.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesDept = deptFilter === 'all' || p.department === deptFilter;
    return matchesSearch && matchesDept;
  });

  const narrowed = searchQuery.trim() !== '' || deptFilter !== 'all';
  const uniqueDepts = Array.from(new Set(staff.map((p) => p.department).filter(Boolean)));

  // Profile View
  if (currentPerson) {
    const personProjects = projects.filter((pr) => pr.ownerId === currentPerson.id || currentPerson.activeProjects.includes(pr.id));
    const personDocs = docs.filter((d) => d.authorId === currentPerson.id || currentPerson.authoredDocs.includes(d.id));

    return (
      <div className="page-container">
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => navigate(addressOf(lastView))}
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
                border: '1px solid color-mix(in oklab, var(--accent-gold-bright) 40%, transparent)'
              }}
            >
              <Settings size={14} color="var(--accent-gold-bright)" />
              <span>Edit My Profile</span>
            </button>
          )}

          <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <UserAvatar
              name={currentPerson.name}
              src={currentPerson.avatar}
              size={92}
              status={currentPerson.status}
              showStatus
            />

            <div style={{ flex: 1, minWidth: 260 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4, flexWrap: 'wrap' }}>
                <h1 style={{ fontSize: 24, margin: 0, color: 'var(--atlas-navy)' }}>{currentPerson.name}</h1>
                <span className="badge badge-navy">
                  {roleName(currentPerson.role)}
                </span>
                {isMe && (
                  <span className="badge badge-yellow" style={{ fontSize: 10 }}>You</span>
                )}
              </div>

              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--atlas-navy)', marginBottom: 8 }}>
                {currentPerson.title || 'Team Member'}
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
                <Clock size={13} color="var(--accent-gold-bright)" />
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
              <FolderKanban size={16} color="var(--accent-gold-bright)" />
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
              <BookOpen size={16} color="var(--accent-gold-bright)" />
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
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <span className="badge badge-yellow">Directory</span>
              <span className="badge badge-indigo">{staff.length} people</span>
            </div>
            <h1 className="hero-title">Your <em>people</em></h1>
            <p className="hero-subtitle">
              Find anyone across teams and cities, see who they report to and how to reach them.
            </p>
          </div>
          <div className="seg" role="group" aria-label="How to show people">
            <button type="button" aria-pressed={view === 'list'} onClick={() => switchView('list')}><LayoutGrid size={14} /> List</button>
            <button type="button" aria-pressed={view === 'chart'} onClick={() => switchView('chart')}><Network size={14} /> Organisation chart</button>
          </div>
        </div>
      </section>

      <div className="page-container">
      {error && (
        <div style={{ padding: '12px 16px', background: 'var(--status-danger-bg)', border: '1px solid color-mix(in oklab, var(--status-danger) 25%, transparent)', borderRadius: 8, color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 18, display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Dept Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 'min(100%, 260px)', position: 'relative' }}>
          <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--atlas-text-secondary)' }} />
          <input
            type="text"
            aria-label="Search directory"
            className="atlas-input"
            placeholder="Search by name, role, title, or department..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: 36 }}
          />
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setDeptFilter('all')}
            className={`btn btn-sm ${deptFilter === 'all' ? 'btn-secondary' : 'btn-outline'}`}
            style={{ fontSize: 11.5 }}
          >
            All departments ({staff.length})
          </button>
          {uniqueDepts.map((d) => (
            <button
              type="button"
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
      {narrowed && !loading && (
        <p className="people-found" role="status">
          {filteredPeople.length} of {staff.length} people match.{view === 'chart' && filteredPeople.length > 0 ? ' The rest are faded.' : ''}{' '}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setSearchQuery(''); setDeptFilter('all'); }}>Show everyone</button>
        </p>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
          <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading directory…</p>
        </div>
      ) : filteredPeople.length === 0 ? (
        <div className="atlas-card" style={{ padding: 48, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
          <Inbox size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
          <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>Nobody found</h3>
          <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)' }}>Try another name or department.</p>
        </div>
      ) : view === 'chart' ? (
        <OrgChart
          people={staff}
          matches={narrowed ? new Set(filteredPeople.map((p) => p.id)) : null}
          meId={user?.id}
          onOpen={(id) => navigate(`/person/${id}`)}
          photoStyle={photoStyle}
        />
      ) : (
        <div className="bento-grid">
          {filteredPeople.map((person) => (
            <button
              type="button"
              key={person.id}
              onClick={() => navigate(`/person/${person.id}`)}
              className="atlas-card interactive-card-btn"
              style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
            >
              <div style={{ width: '100%' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12 }}>
                  <span className="person-photo" style={photoStyle(person.id)}><UserAvatar name={person.name} src={person.avatar} size={48} status={person.status} showStatus /></span>
                  <div>
                    <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', margin: '0 0 2px' }}>{person.name}</h3>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--atlas-navy)' }}>
                      {person.title || 'Team Member'}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', textTransform: 'capitalize' }}>
                      {roleName(person.role)}
                    </div>
                  </div>
                </div>

                <div style={{ fontSize: 12, color: 'var(--atlas-text-body-muted)', display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 14 }}>
                  <div>Dept: <strong>{person.department}</strong></div>
                  <div>Team: <strong>{person.team}</strong></div>
                  <div>📍 {person.location} · 🕒 {person.timezone}</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', fontSize: 11, color: 'var(--atlas-text-secondary)', paddingTop: 8, borderTop: '1px solid var(--atlas-grey-light)' }}>
                <span>Status: <strong>{person.statusText}</strong></span>
                <span>View Profile →</span>
              </div>
            </button>
          ))}
        </div>
      )}
      </div>
    </div>
  );
};

