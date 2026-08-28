import React from 'react';
import { Users, AlertTriangle, Clock, CheckCircle, CheckSquare, ShieldCheck } from 'lucide-react';
import { Task } from '../../data/atlasData';
import { calculateTeamWorkload, TeamMemberWorkload } from '../../lib/projectHealth';
import { getLocalDateString } from '../../lib/dateUtils';

interface ProjectWorkloadTabProps {
  projectTasks: Task[];
  members: { id: string; name: string; avatar: string; role: string }[];
  navigate: (path: string) => void;
}

export const ProjectWorkloadTab: React.FC<ProjectWorkloadTabProps> = ({
  projectTasks,
  members,
  navigate
}) => {
  const todayStr = getLocalDateString();
  const workloads: TeamMemberWorkload[] = calculateTeamWorkload(projectTasks, members, todayStr);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="atlas-card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={18} color="var(--atlas-navy)" />
            <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--atlas-navy)' }}>
              Team Task Workload & Distribution
            </h3>
          </div>
          <span style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>
            {members.length} team members · {projectTasks.length} total tasks
          </span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--atlas-text-secondary)', lineHeight: 1.5 }}>
          Realtime distribution of open tasks, upcoming commitments, and overdue deliverables across project contributors.
        </p>
      </div>

      {workloads.length === 0 ? (
        <div className="atlas-card" style={{ padding: 40, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
          <Users size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
          <h4 style={{ fontSize: 15, fontWeight: 600, color: 'var(--atlas-navy)' }}>No Team Members Assigned</h4>
          <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)' }}>Assign project members in the Members tab to view workload distribution.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          {workloads.map((wl) => (
            <div
              key={wl.memberId}
              className="atlas-card"
              style={{
                padding: 18,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 14,
                border: wl.overdueTasks > 0 ? '1px solid rgba(239, 68, 68, 0.3)' : undefined
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img
                      src={wl.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'}
                      alt=""
                      style={{ width: 36, height: 36, borderRadius: '50%', border: '2px solid var(--atlas-grey)' }}
                    />
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)' }}>{wl.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', textTransform: 'capitalize' }}>{wl.role}</div>
                    </div>
                  </div>
                  <span
                    className={`badge ${
                      wl.workloadLevel === 'Heavy'
                        ? 'badge-danger'
                        : wl.workloadLevel === 'Moderate'
                        ? 'badge-yellow'
                        : 'badge-green'
                    }`}
                  >
                    {wl.workloadLevel} Load
                  </span>
                </div>

                {/* KPI Metrics */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, textAlign: 'center', marginBottom: 14 }}>
                  <div style={{ background: 'var(--atlas-bg)', padding: '8px 4px', borderRadius: 6 }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--atlas-navy)' }}>{wl.openTasks}</div>
                    <div style={{ fontSize: 10, color: 'var(--atlas-text-secondary)', fontWeight: 600 }}>Open</div>
                  </div>
                  <div style={{ background: 'rgba(252, 163, 17, 0.08)', padding: '8px 4px', borderRadius: 6 }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: '#D97706' }}>{wl.dueSoonTasks}</div>
                    <div style={{ fontSize: 10, color: '#D97706', fontWeight: 600 }}>Due Soon</div>
                  </div>
                  <div style={{ background: wl.overdueTasks > 0 ? 'rgba(239, 68, 68, 0.08)' : 'var(--atlas-bg)', padding: '8px 4px', borderRadius: 6 }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: wl.overdueTasks > 0 ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-secondary)' }}>{wl.overdueTasks}</div>
                    <div style={{ fontSize: 10, color: wl.overdueTasks > 0 ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-secondary)', fontWeight: 600 }}>Overdue</div>
                  </div>
                  <div style={{ background: 'rgba(16, 185, 129, 0.08)', padding: '8px 4px', borderRadius: 6 }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--atlas-success-strong)' }}>{wl.completedTasks}</div>
                    <div style={{ fontSize: 10, color: 'var(--atlas-success-strong)', fontWeight: 600 }}>Done</div>
                  </div>
                </div>

                {/* Assigned Tasks Summary List */}
                {wl.tasks.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {wl.tasks.slice(0, 3).map(t => (
                      <div
                        key={t.id}
                        onClick={() => navigate(`/task/${t.id}`)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 4,
                          background: 'var(--atlas-bg)',
                          fontSize: 12,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer'
                        }}
                      >
                        <span style={{ fontWeight: 600, color: 'var(--atlas-navy)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>
                          {t.title}
                        </span>
                        <span className={`badge ${t.priority === 'urgent' ? 'badge-danger' : 'badge-navy'}`} style={{ fontSize: 9 }}>
                          {t.priority}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
