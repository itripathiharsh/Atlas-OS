import React from 'react';
import { Users } from 'lucide-react';
import { Task } from '../../data/atlasData';
import { calculateTeamWorkload } from '../../lib/projectHealth';
import { formatDay, getLocalDateString, isTaskOverdue } from '../../lib/dateUtils';
import { UserAvatar } from '../../components/UserAvatar';
import { dayDistance, dueDay, sortTasks } from '../../lib/projectBoard';
import { ProjectEmpty, ProjectPanel } from './ProjectPanel';

interface ProjectWorkloadTabProps {
  projectTasks: Task[];
  members: { id: string; name: string; avatar: string; role: string }[];
  navigate: (path: string) => void;
}

const LEVEL = { Heavy: { label: 'Heavy', badge: 'badge-danger' }, Moderate: { label: 'Medium', badge: 'badge-yellow' }, Light: { label: 'Light', badge: 'badge-success' } };

export const ProjectWorkloadTab: React.FC<ProjectWorkloadTabProps> = ({ projectTasks, members, navigate }) => {
  const today = getLocalDateString();
  // Everyone who has a task counts, even when nobody added them as a member.
  const people = new Map(members.filter((m) => m.id).map((m) => [m.id, m]));
  for (const t of projectTasks) if (t.assigneeId && !people.has(t.assigneeId)) people.set(t.assigneeId, { id: t.assigneeId, name: t.assigneeName || 'Teammate', avatar: t.assigneeAvatar || '', role: '' });
  const loads = calculateTeamWorkload(projectTasks, [...people.values()], today).sort((a, b) => b.openTasks - a.openTasks || a.name.localeCompare(b.name));

  const busy = loads.filter((w) => w.totalAssigned > 0);
  const free = loads.filter((w) => w.totalAssigned === 0);
  // Bars share one scale. It never goes below 4 tasks, so a single task does not look like a full plate.
  const most = Math.max(4, ...busy.map((w) => w.totalAssigned));
  const open = projectTasks.filter((t) => t.status !== 'completed');
  const noOwner = sortTasks(open.filter((t) => !t.assigneeId));
  const totals = [
    { label: 'Open tasks', value: open.length, tone: '' },
    { label: 'Due in the next 3 days', value: loads.reduce((n, w) => n + w.dueSoonTasks, 0), tone: 'warn' },
    { label: 'Overdue', value: open.filter((t) => isTaskOverdue(t.dueDate, t.status, today)).length, tone: 'danger' },
    { label: 'Without an owner', value: noOwner.length, tone: 'warn' },
  ];
  const taskLink = (t: Task) => (
    <li key={t.id}>
      <button type="button" onClick={() => navigate(`/task/${t.id}`)}>
        <span>{t.title}</span>
        <small className={isTaskOverdue(t.dueDate, t.status, today) ? 'late' : ''} title={dueDay(t) ? formatDay(t.dueDate) : undefined}>{dueDay(t) ? dayDistance(t.dueDate, today) : 'No date'}</small>
      </button>
    </li>
  );

  return (
    <ProjectPanel title="Who has how much" hint="Tasks in this project only. The busiest person comes first.">
      {loads.length === 0 && noOwner.length === 0 ? (
        <ProjectEmpty icon={<Users size={18} />} title="Nobody is on this project yet">Add people in the Members tab.</ProjectEmpty>
      ) : (
        <>
          <div className="pj-totals">
            {totals.map((t) => <div key={t.label} className={t.value ? t.tone : ''}><strong className="tabular-nums">{t.value}</strong><span>{t.label}</span></div>)}
          </div>
          {busy.length > 0 && (
            <p className="pj-legend"><span><i className="late" /> Overdue</span><span><i className="open" /> Open</span><span><i className="done" /> Done</span></p>
          )}
          <div className="pj-loads">
            {busy.map((w) => {
              const mine = sortTasks(w.tasks.filter((t) => t.status !== 'completed'));
              const parts = [
                { key: 'late', n: w.overdueTasks, word: 'overdue' },
                { key: 'open', n: w.openTasks - w.overdueTasks, word: 'open' },
                { key: 'done', n: w.completedTasks, word: 'done' },
              ].filter((p) => p.n > 0);
              const words = parts.map((p) => `${p.n} ${p.word}`).join(', ');
              return (
                <article key={w.memberId} className="pj-load">
                  <span className="project-person"><UserAvatar name={w.name} src={w.avatar} size={34} /><span><strong>{w.name}</strong><span className={`badge ${LEVEL[w.workloadLevel].badge}`}>{LEVEL[w.workloadLevel].label}</span></span></span>
                  <div className="pj-load-bar">
                    <div className="pj-bar" role="img" aria-label={`${w.name}: ${words}`} style={{ width: `${Math.max(6, (w.totalAssigned / most) * 100)}%` }}>
                      {parts.map((p) => <span key={p.key} className={p.key} style={{ flexGrow: p.n }} title={`${p.n} ${p.word}`} />)}
                    </div>
                    <span className="pj-load-words">{words}</span>
                  </div>
                  {mine.length === 0 ? <p className="project-note">Everything is done.</p> : (
                    <ul className="project-mini-list">
                      {mine.slice(0, 3).map(taskLink)}
                      {mine.length > 3 && <li className="project-note" style={{ margin: 0 }}>and {mine.length - 3} more</li>}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>
          {(noOwner.length > 0 || free.length > 0) && (
            <div className="pj-pair">
              {noOwner.length > 0 && (
                <section>
                  <h3 className="pj-label">These tasks need an owner</h3>
                  <ul className="project-mini-list">
                    {noOwner.slice(0, 5).map(taskLink)}
                    {noOwner.length > 5 && <li className="project-note" style={{ margin: 0 }}>and {noOwner.length - 5} more</li>}
                  </ul>
                </section>
              )}
              {free.length > 0 && (
                <section>
                  <h3 className="pj-label">No tasks here yet</h3>
                  <div className="pj-free">{free.map((w) => <span key={w.memberId} className="project-person"><UserAvatar name={w.name} src={w.avatar} size={24} /> {w.name}</span>)}</div>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </ProjectPanel>
  );
};
