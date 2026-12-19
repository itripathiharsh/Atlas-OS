import React, { useState, useEffect } from 'react';
import { History, Loader2, AlertCircle, Clock } from 'lucide-react';
import { projectsService } from '../../services/projectsService';

interface ProjectActivityTabProps {
  projectId: string;
}

export const ProjectActivityTab: React.FC<ProjectActivityTabProps> = ({ projectId }) => {
  const [activities, setActivities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadActivity = async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const list = await projectsService.getProjectActivity(projectId);
      setActivities(list || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load project activity logs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadActivity();
  }, [projectId]);

  return (
    <div className="atlas-card" style={{ padding: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 18 }}>
        <History size={18} color="var(--atlas-navy)" />
        <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--atlas-navy)' }}>
          Project Audit & Activity Log ({activities.length})
        </h3>
      </div>

      {error && (
        <div style={{ padding: '10px 14px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 16, display: 'flex', gap: 8 }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
          <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading activity logs…</p>
        </div>
      ) : activities.length === 0 ? (
        <div style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-muted)' }}>
          <History size={32} style={{ margin: '0 auto 10px', color: 'var(--atlas-text-muted)' }} />
          <h4 style={{ fontSize: 15, fontWeight: 600, color: 'var(--atlas-navy)' }}>No Activity Recorded</h4>
          <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)' }}>Audit actions across this project will appear here automatically.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {activities.map((act) => (
            <div
              key={act.id}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                padding: '12px 14px',
                borderRadius: 6,
                background: 'var(--atlas-bg)',
                border: '1px solid var(--atlas-grey)'
              }}
            >
              {act.actorAvatar ? (
                <img src={act.actorAvatar} alt="" style={{ width: 28, height: 28, borderRadius: '50%', marginTop: 2 }} />
              ) : (
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--atlas-navy)', color: 'var(--atlas-white)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>
                  {act.actorName.charAt(0)}
                </div>
              )}
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--atlas-navy)' }}>
                    {act.actorName} · <span style={{ fontWeight: 500, color: 'var(--atlas-text-secondary)' }}>{act.action.replace('PROJECT_', '').replace('TASK_', '').replace('_', ' ').toLowerCase()}</span>
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Clock size={11} /> {new Date(act.createdAt).toLocaleString()}
                  </span>
                </div>
                {act.details && (
                  <div style={{ fontSize: 12, color: 'var(--atlas-text-body-muted)', lineHeight: 1.4 }}>
                    {act.details.title && <div>Title: <strong>{act.details.title}</strong></div>}
                    {act.details.status && <div>Status: <span style={{ textTransform: 'capitalize' }}>{act.details.status}</span></div>}
                    {act.details.name && <div>Project Name: <strong>{act.details.name}</strong></div>}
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
