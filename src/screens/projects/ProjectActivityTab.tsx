import React, { useCallback, useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { projectsService } from '../../services/projectsService';
import { UserAvatar } from '../../components/UserAvatar';
import { changeText } from '../../lib/taskLabels';
import { ProjectEmpty, ProjectError, ProjectLoading, ProjectPanel } from './ProjectPanel';

type Change = Awaited<ReturnType<typeof projectsService.getProjectActivity>>[number];

export const ProjectActivityTab: React.FC<{ projectId: string }> = ({ projectId }) => {
  const [items, setItems] = useState<Change[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try { setItems((await projectsService.getProjectActivity(projectId)) || []); } catch (e: any) { setError(e?.message || 'Activity could not be loaded.'); } finally { setLoading(false); }
  }, [projectId]);
  useEffect(() => { load(); }, [load]);

  // One heading for each day, so a long history is easy to scan.
  const days: { label: string; changes: Change[] }[] = [];
  for (const a of items) {
    const label = new Date(a.createdAt).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
    if (days[days.length - 1]?.label === label) days[days.length - 1].changes.push(a);
    else days.push({ label, changes: [a] });
  }

  return (
    <ProjectPanel title="Activity" hint="Changes to tasks, milestones and members, newest first.">
      <ProjectError message={error} onRetry={load} />
      {loading ? <ProjectLoading /> : items.length === 0 ? (
        !error && <ProjectEmpty icon={<History size={18} />} title="No activity yet">New changes to tasks, milestones and members will show here.</ProjectEmpty>
      ) : (
        <div className="pj-days">
          {days.map((d) => (
            <section key={d.label}>
              <h3 className="pj-label">{d.label}</h3>
              <ul>
                {d.changes.map((a) => (
                  <li key={a.id}>
                    <UserAvatar name={a.actorName} src={a.actorAvatar} size={26} />
                    <span className="project-change"><strong>{a.actorName}</strong> {changeText(a)}</span>
                    <span className="project-when">{new Date(a.createdAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </ProjectPanel>
  );
};
