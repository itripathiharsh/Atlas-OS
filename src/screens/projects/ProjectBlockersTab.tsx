import React, { useState, useEffect } from 'react';
import { ShieldAlert, CheckCircle, ExternalLink, Loader2, GitCommit, AlertCircle } from 'lucide-react';
import { Task, TaskDependency } from '../../data/atlasData';
import { tasksService } from '../../services/tasksService';

interface ProjectBlockersTabProps {
  projectTasks: Task[];
  navigate: (path: string) => void;
}

interface ProjectBlockerItem {
  dependencyId: string;
  blockedTaskId: string;
  blockedTaskTitle: string;
  blockedTaskStatus: Task['status'];
  blockedTaskAssignee?: string;
  prerequisiteTaskId: string;
  prerequisiteTaskTitle: string;
  prerequisiteTaskStatus: Task['status'];
  prerequisiteTaskAssignee?: string;
  isResolved: boolean;
}

export const ProjectBlockersTab: React.FC<ProjectBlockersTabProps> = ({
  projectTasks,
  navigate
}) => {
  const [blockers, setBlockers] = useState<ProjectBlockerItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchBlockers = async () => {
      setLoading(true);
      try {
        const results: ProjectBlockerItem[] = [];
        for (const t of projectTasks) {
          const deps = await tasksService.getTaskDependencies(t.id).catch(() => ({ blockers: [], blockedTasks: [] }));
          for (const b of deps.blockers) {
            results.push({
              dependencyId: b.id,
              blockedTaskId: t.id,
              blockedTaskTitle: t.title,
              blockedTaskStatus: t.status,
              blockedTaskAssignee: t.assigneeName,
              prerequisiteTaskId: b.dependsOnTaskId,
              prerequisiteTaskTitle: b.dependsOnTaskTitle,
              prerequisiteTaskStatus: b.dependsOnTaskStatus,
              prerequisiteTaskAssignee: b.dependsOnTaskAssigneeName,
              isResolved: b.isResolved
            });
          }
        }
        setBlockers(results);
      } catch (e) {
        console.warn('[ProjectBlockersTab] fetch warning:', e);
      } finally {
        setLoading(false);
      }
    };

    fetchBlockers();
  }, [projectTasks]);

  const unresolved = blockers.filter(b => !b.isResolved);
  const resolved = blockers.filter(b => b.isResolved);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="atlas-card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <ShieldAlert size={18} color="var(--atlas-navy)" />
          <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--atlas-navy)' }}>
            Project Dependency Blockers ({unresolved.length} Active)
          </h3>
        </div>
        <p style={{ fontSize: 13, color: 'var(--atlas-text-secondary)' }}>
          Realtime tracking of tasks blocked by incomplete prerequisite dependencies in this project.
        </p>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
          <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Analyzing task dependencies…</p>
        </div>
      ) : blockers.length === 0 ? (
        <div className="atlas-card" style={{ padding: 40, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
          <CheckCircle size={32} style={{ margin: '0 auto 12px', color: 'var(--status-active)' }} />
          <h4 style={{ fontSize: 15, fontWeight: 600, color: 'var(--atlas-navy)' }}>No Blockers Detected</h4>
          <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)' }}>All tasks in this initiative can proceed without cross-task dependency blockage.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Active Blockers */}
          {unresolved.length > 0 && (
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--atlas-danger-strong)', textTransform: 'uppercase', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                <AlertCircle size={14} /> Active Blockers Halting Work ({unresolved.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {unresolved.map((b) => (
                  <div
                    key={b.dependencyId}
                    className="atlas-card"
                    style={{
                      padding: 16,
                      border: '1px solid color-mix(in oklab, var(--status-danger) 40%, transparent)',
                      background: 'color-mix(in oklab, var(--status-danger) 4%, transparent)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 12
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <span className="badge badge-danger">BLOCKED</span>
                        <span
                          onClick={() => navigate(`/task/${b.blockedTaskId}`)}
                          style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', cursor: 'pointer', textDecoration: 'underline' }}
                        >
                          {b.blockedTaskTitle}
                        </span>
                        {b.blockedTaskAssignee && <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>({b.blockedTaskAssignee})</span>}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--atlas-text-body-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <GitCommit size={14} color="var(--status-danger)" />
                        <span>Blocked By: <strong>{b.prerequisiteTaskTitle}</strong> (Status: <span style={{ textTransform: 'capitalize' }}>{b.prerequisiteTaskStatus}</span>{b.prerequisiteTaskAssignee ? ` · Lead: ${b.prerequisiteTaskAssignee}` : ''})</span>
                      </div>
                    </div>
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => navigate(`/task/${b.prerequisiteTaskId}`)}
                      style={{ gap: 4, fontSize: 11.5 }}
                    >
                      <span>View Prerequisite</span>
                      <ExternalLink size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Resolved Blockers */}
          {resolved.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--atlas-success-strong)', textTransform: 'uppercase', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle size={14} /> Resolved Dependencies ({resolved.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {resolved.map((b) => (
                  <div
                    key={b.dependencyId}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 6,
                      background: 'var(--atlas-bg)',
                      border: '1px solid var(--atlas-grey)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: 13
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{b.blockedTaskTitle}</span>
                      <span style={{ color: 'var(--atlas-text-secondary)', fontSize: 12 }}> · prerequisite "{b.prerequisiteTaskTitle}" was completed.</span>
                    </div>
                    <span className="badge badge-green" style={{ fontSize: 10 }}>Resolved</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
