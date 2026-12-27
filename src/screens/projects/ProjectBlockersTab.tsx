import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Hand, Lock, ShieldAlert, UserRound } from 'lucide-react';
import { Task, TaskDependency } from '../../data/atlasData';
import { TASK_ELSEWHERE, tasksService } from '../../services/tasksService';
import { UserAvatar } from '../../components/UserAvatar';
import { formatDay, getLocalDateString, isTaskOverdue } from '../../lib/dateUtils';
import { dueDay } from '../../lib/projectBoard';
import { isTaskBlocked, taskStatus } from '../../lib/taskLabels';
import { ProjectEmpty, ProjectError, ProjectLoading, ProjectPanel } from './ProjectPanel';

interface ProjectBlockersTabProps {
  projectTasks: Task[];
  waiting: ReadonlySet<string>;
  navigate: (path: string) => void;
}

export const ProjectBlockersTab: React.FC<ProjectBlockersTabProps> = ({ projectTasks, waiting, navigate }) => {
  const [links, setLinks] = useState<Record<string, TaskDependency[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const today = getLocalDateString();
  const blocked = projectTasks.filter((t) => isTaskBlocked(t, waiting));
  const ids = blocked.map((t) => t.id).join(',');

  useEffect(() => {
    let live = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const list = ids ? ids.split(',') : [];
        const found = await Promise.all(list.map(async (id) => [id, (await tasksService.getTaskDependencies(id)).blockers] as const));
        if (live) setLinks(Object.fromEntries(found));
      } catch (e: any) {
        if (live) setError(e?.message || 'Blocked tasks could not be loaded.');
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, [ids, attempt]);

  const due = (t?: Task) => {
    if (!t || !dueDay(t)) return null;
    const late = isTaskOverdue(t.dueDate, t.status, today);
    return <span className={`pj-tag ${late ? 'late' : ''}`}>{late && <AlertTriangle size={12} />}{late ? 'Was due' : 'Due'} {formatDay(t.dueDate)}</span>;
  };

  const nobody = <span className="pj-nobody is-big"><UserRound size={15} /></span>;

  return (
    <ProjectPanel title="Blocked tasks" hint={blocked.length ? 'Finish the first task, and the second one can move.' : 'Work that cannot move until something else is finished.'}>
      <ProjectError message={error} onRetry={() => setAttempt((n) => n + 1)} />
      {loading ? <ProjectLoading /> : blocked.length === 0 ? (
        <ProjectEmpty tone="teal" icon={<CheckCircle2 size={18} />} title="Nothing is blocked">Every open task can go ahead. When a task has to wait for another one, both will show here.</ProjectEmpty>
      ) : !error && (
        <div className="pj-flows">
          {blocked.map((t) => {
            const waitsFor = (links[t.id] || []).filter((b) => !b.isResolved);
            return (
              <article key={t.id} className="pj-flow">
                <div className="pj-flow-side">
                  <span className="pj-label">{waitsFor.length ? 'Finish this first' : 'Why it is stuck'}</span>
                  {waitsFor.length === 0 ? (
                    <div className="pj-flow-card is-quiet">
                      <span className="tone-icon"><Hand size={15} /></span>
                      <div><strong>Someone marked it as blocked</strong><p className="project-note">Open the task to see the reason or to change it.</p></div>
                    </div>
                  ) : waitsFor.map((b) => b.dependsOnTaskTitle === TASK_ELSEWHERE ? (
                    <div key={b.id} className="pj-flow-card is-quiet">
                      <span className="tone-icon"><Lock size={15} /></span>
                      <div><strong>A task in another project</strong><p className="project-note">You are not on that project, so its name is hidden from you.</p></div>
                    </div>
                  ) : (
                    <button key={b.id} type="button" className="pj-flow-card" onClick={() => navigate(`/task/${b.dependsOnTaskId}`)}>
                      {b.dependsOnTaskAssigneeName ? <UserAvatar name={b.dependsOnTaskAssigneeName} size={34} /> : nobody}
                      <div>
                        <strong>{b.dependsOnTaskTitle}</strong>
                        <p className="project-note">{b.dependsOnTaskAssigneeName || 'No owner yet'}</p>
                        <span className="pj-tags"><span className={`badge ${taskStatus(b.dependsOnTaskStatus || 'todo').badge}`}>{taskStatus(b.dependsOnTaskStatus || 'todo').label}</span>{due(projectTasks.find((x) => x.id === b.dependsOnTaskId))}</span>
                      </div>
                    </button>
                  ))}
                </div>
                <span className="pj-flow-arrow" aria-hidden="true"><ArrowRight size={16} /></span>
                <div className="pj-flow-side">
                  <span className="pj-label">Then this can move</span>
                  <button type="button" className="pj-flow-card is-stuck" onClick={() => navigate(`/task/${t.id}`)}>
                    {t.assigneeId ? <UserAvatar name={t.assigneeName} src={t.assigneeAvatar} size={34} /> : nobody}
                    <div>
                      <strong>{t.title}</strong>
                      <p className="project-note">{t.assigneeId ? t.assigneeName : 'No owner yet'}</p>
                      <span className="pj-tags"><span className="badge badge-danger"><ShieldAlert size={11} /> Blocked</span>{due(t)}</span>
                    </div>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </ProjectPanel>
  );
};
