import React, { useState } from 'react';
import { AlertTriangle, Crown, Plus, Search, UserMinus, Users } from 'lucide-react';
import { Task } from '../../data/atlasData';
import { getLocalDateString, isTaskOverdue } from '../../lib/dateUtils';
import { projectsService } from '../../services/projectsService';
import { UserAvatar } from '../../components/UserAvatar';
import { ProjectEmpty, ProjectError, ProjectPanel } from './ProjectPanel';

export interface ProjectMembersTabProps {
  projectId: string;
  ownerId: string;
  members: { id: string; name: string; avatar: string; role: string }[];
  /** null hides the task counts. */
  projectTasks: Task[] | null;
  error: string | null;
  isLeadOrAdmin: boolean;
  onRefresh: () => void;
}

const roleText = (role: string) => {
  const text = role.replace(/_/g, ' ').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Contributor';
};

export const ProjectMembersTab: React.FC<ProjectMembersTabProps> = ({ projectId, ownerId, members, projectTasks, error, isLeadOrAdmin, onRefresh }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ id: string; name: string; avatar: string; email: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const search = (q: string) => {
    setQuery(q);
    if (q.trim().length < 2) { setResults([]); return; }
    projectsService.searchEmployees(q.trim()).then(setResults).catch(() => setResults([]));
  };
  const run = async (work: () => Promise<unknown>, failed: string) => {
    setBusy(true);
    setProblem(null);
    try { await work(); setQuery(''); setResults([]); onRefresh(); } catch (e: any) { setProblem(e?.message || failed); } finally { setBusy(false); }
  };
  const isIn = new Set(members.map((m) => m.id));
  const options = results.filter((r) => !isIn.has(r.id));

  const today = getLocalDateString();
  const sorted = [...members].sort((a, b) => Number(b.id === ownerId) - Number(a.id === ownerId) || a.name.localeCompare(b.name));

  const picker = (
    <div className="pj-find">
      <Search size={14} />
      <input className="atlas-input" aria-label="Add someone to the project" autoComplete="off" placeholder="Type a name to add someone" value={query} disabled={busy} onChange={(e) => search(e.target.value)} />
      {query.trim().length >= 2 && (
        <div className="project-picker">
          {options.length === 0 ? <p className="project-note" style={{ margin: 0, padding: '8px 10px' }}>{results.length ? 'Already on this project.' : 'No one found with that name.'}</p> : options.map((r) => (
            <button key={r.id} type="button" disabled={busy} onClick={() => run(() => projectsService.addProjectMember(projectId, r.id, 'contributor'), 'They were not added. Please try again.')}>
              <UserAvatar name={r.name} src={r.avatar} size={26} /><span><strong>{r.name}</strong><small>{r.email}</small></span><Plus size={14} style={{ marginLeft: 'auto' }} />
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <ProjectPanel title="Members" hint={`${members.length} ${members.length === 1 ? 'person' : 'people'} on this project`} action={isLeadOrAdmin ? picker : undefined}>
      <ProjectError message={error} onRetry={onRefresh} />
      <ProjectError message={problem} />
      {members.length === 0 ? (
        !error && <ProjectEmpty icon={<Users size={18} />} title="No members yet">{isLeadOrAdmin ? 'Type a name above to add the first person.' : 'Ask the project lead to add you.'}</ProjectEmpty>
      ) : (
        <div className="project-people">
          {sorted.map((m) => {
            const mine = (projectTasks || []).filter((t) => t.assigneeId === m.id);
            const done = mine.filter((t) => t.status === 'completed').length;
            const late = mine.filter((t) => isTaskOverdue(t.dueDate, t.status, today)).length;
            const lead = m.id === ownerId;
            return (
              <article key={m.id} className={`pj-member ${lead ? 'is-lead' : ''}`}>
                <header>
                  <UserAvatar name={m.name} src={m.avatar} size={42} />
                  <div>
                    <strong>{m.name}</strong>
                    <span className={`badge ${lead ? 'badge-yellow' : 'badge-outline'}`}>{lead && <Crown size={11} />}{lead ? 'Project lead' : roleText(m.role)}</span>
                  </div>
                  {isLeadOrAdmin && !lead && (
                    <button type="button" className="icon-btn" aria-label={`Remove ${m.name}`} title="Remove from project" disabled={busy} onClick={() => { if (window.confirm(`Remove ${m.name} from this project?`)) run(() => projectsService.removeProjectMember(projectId, m.id), 'They were not removed. Please try again.'); }}><UserMinus size={15} /></button>
                  )}
                </header>
                {projectTasks && (
                  <footer>
                    {mine.length === 0 ? <span>No tasks here</span> : (
                      <>
                        <span className="project-card-row"><span className="tabular-nums">{done} of {mine.length} {mine.length === 1 ? 'task' : 'tasks'} done</span>{late > 0 && <span className="pj-tag late"><AlertTriangle size={12} /> {late} overdue</span>}</span>
                        <span className="meter ok" style={{ display: 'block' }}><span style={{ width: `${Math.round((done / mine.length) * 100)}%` }} /></span>
                      </>
                    )}
                  </footer>
                )}
              </article>
            );
          })}
        </div>
      )}
    </ProjectPanel>
  );
};
