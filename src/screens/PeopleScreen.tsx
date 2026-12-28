import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { AlertCircle, ArrowLeft, Inbox, LayoutGrid, Loader2, Network, Search, Settings } from 'lucide-react';
import { OrgChart } from '../components/people/OrgChart';
import { UserAvatar } from '../components/UserAvatar';
import { Person, Project, KnowledgeDoc } from '../data/atlasData';
import { usersService } from '../services/usersService';
import { projectsService } from '../services/projectsService';
import { knowledgeService } from '../services/knowledgeService';
import { usePageLabel } from '../lib/pageLabel';
import { useAuth } from '../context/AuthContext';
import { roleName } from '../lib/pageAccess';
import { formatDay } from '../lib/dateUtils';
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

    const facts: [string, string | undefined][] = [
      ['Department', currentPerson.department],
      ['Team', currentPerson.team],
      ['Based in', currentPerson.location],
      ['Time zone', currentPerson.timezone],
      ['Working hours', currentPerson.workHours],
      ['Phone', currentPerson.phone],
      ['Joined', currentPerson.joinedDate && formatDay(currentPerson.joinedDate)],
      ['Role in Atlas', roleName(currentPerson.role)],
    ];

    return (
      <div>
        <section className="hero-band">
          <button type="button" className="project-back" onClick={() => navigate(addressOf(lastView))}><ArrowLeft size={14} /> Directory</button>
          <div className="hero-row">
            <div className="person-head">
              <UserAvatar name={currentPerson.name} src={currentPerson.avatar} size={84} status={currentPerson.status} showStatus />
              <div>
                <h1 className="hero-title">{currentPerson.name}</h1>
                <p className="hero-subtitle">{currentPerson.title || 'Team member'}{currentPerson.statusText ? `. ${currentPerson.statusText}.` : ''}</p>
              </div>
            </div>
            {isMe && <button type="button" className="btn btn-outline" onClick={() => navigate('/settings')}><Settings size={15} /> Edit my profile</button>}
          </div>
        </section>

        <div className="page-container">
          <dl className="person-facts">
            {facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>

          {(currentPerson.bio || !!currentPerson.skills?.length) && (
            <div className="person-about">
              {currentPerson.bio && <p>{currentPerson.bio}</p>}
              {!!currentPerson.skills?.length && <p className="person-skills"><strong>Good at</strong> {currentPerson.skills.join(', ')}</p>}
            </div>
          )}

          <div className="panel-grid-2">
            <section className="atlas-card card-body stack">
              <h2>Projects ({personProjects.length})</h2>
              {personProjects.length === 0 ? <p className="card-sub">Not on any project you can see.</p> : personProjects.map((p) => (
                <button key={p.id} type="button" className="list-row" onClick={() => navigate(`/project/${p.id}`)}>
                  <span className="list-row-main"><span className="list-row-title" style={{ display: 'block' }}>{p.name}</span><span className="list-row-meta">{p.category}</span></span>
                  <span className="badge badge-outline">{p.status.replace(/_/g, ' ')}</span>
                </button>
              ))}
            </section>
            <section className="atlas-card card-body stack">
              <h2>Documents written ({personDocs.length})</h2>
              {personDocs.length === 0 ? <p className="card-sub">Nothing published yet.</p> : personDocs.map((d) => (
                <button key={d.id} type="button" className="list-row" onClick={() => navigate(`/document/${d.id}`)}>
                  <span className="list-row-main"><span className="list-row-title" style={{ display: 'block' }}>{d.title}</span><span className="list-row-meta">{d.code}</span></span>
                </button>
              ))}
            </section>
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
              <span className="badge badge-indigo">{staff.length} people</span>
            </div>
            <h1 className="hero-title">Directory</h1>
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
        <div className="dir-filter" role="group" aria-label="Department">
          <button
            type="button"
            onClick={() => setDeptFilter('all')}
            aria-pressed={deptFilter === 'all'}
          >
            All departments ({staff.length})
          </button>
          {uniqueDepts.map((d) => (
            <button
              type="button"
              key={d}
              onClick={() => setDeptFilter(d)}
              aria-pressed={deptFilter === d}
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
        <ul className="dir">
          {filteredPeople.map((person) => (
            <li key={person.id}>
              <button type="button" className="dir-row" onClick={() => navigate(`/person/${person.id}`)}>
                <span className="person-photo" style={photoStyle(person.id)}><UserAvatar name={person.name} src={person.avatar} size={44} status={person.status} showStatus /></span>
                <span className="dir-who"><strong>{person.name}</strong><span>{person.title || roleName(person.role)}</span></span>
                <span className="dir-dept"><strong>{person.department}</strong><span>{person.team}</span></span>
                <span className="dir-place">{person.location}</span>
                <span className="dir-status">{person.statusText}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      </div>
    </div>
  );
};

