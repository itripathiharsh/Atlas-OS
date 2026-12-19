import React, { useState } from 'react';
import { Plus, Loader2 } from 'lucide-react';
import { projectsService } from '../../services/projectsService';
import { UserAvatar } from '../../components/UserAvatar';

export interface ProjectMembersTabProps {
  projectId: string;
  members: { id: string; name: string; avatar: string; role: string }[];
  error: string | null;
  isLeadOrAdmin: boolean;
  onRefresh: () => void;
}

export const ProjectMembersTab: React.FC<ProjectMembersTabProps> = ({
  projectId,
  members,
  error,
  isLeadOrAdmin,
  onRefresh
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ id: string; name: string; avatar: string; email: string }[]>([]);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const handleSearch = (q: string) => {
    setQuery(q);
    if (q.length < 2) { setResults([]); return; }
    projectsService.searchEmployees(q).then(setResults).catch(() => setResults([]));
  };

  const handleAdd = async (userId: string) => {
    setAdding(true);
    setAddError(null);
    try {
      await projectsService.addProjectMember(projectId, userId, 'contributor');
      setQuery('');
      setResults([]);
      onRefresh();
    } catch (e: any) {
      setAddError(e?.message || 'Failed to add member');
    } finally {
      setAdding(false);
    }
  };

  const handleRemove = async (userId: string) => {
    if (!confirm('Remove this member from the project?')) return;
    try {
      await projectsService.removeProjectMember(projectId, userId);
      onRefresh();
    } catch (e: any) {
      setAddError(e?.message || 'Failed to remove member');
    }
  };

  return (
    <div className="atlas-card" style={{ padding: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <h3 style={{ fontSize: 15, color: 'var(--atlas-navy)' }}>Project Members — {members.length} {members.length === 1 ? 'member' : 'members'}</h3>
      </div>

      {error && (
        <div style={{ padding: '10px 12px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{error}</span>
          <button className="btn btn-outline btn-sm" onClick={onRefresh} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'color-mix(in oklab, var(--status-danger) 30%, transparent)' }}>Retry</button>
        </div>
      )}

      {isLeadOrAdmin && (
        <div style={{ marginBottom: 16, padding: 12, borderRadius: 8, border: '1px solid var(--atlas-grey)', background: 'var(--atlas-bg)' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--atlas-text-secondary)', marginBottom: 6, textTransform: 'uppercase' }}>Add member — search active employees</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input type="text" placeholder="Search by name…" value={query} onChange={(e) => handleSearch(e.target.value)} style={{ flex: 1, padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }} />
            {adding && <Loader2 size={16} className="animate-spin" style={{ alignSelf: 'center' }} />}
          </div>
          {addError && <div style={{ color: 'var(--atlas-danger-strong)', fontSize: 12, marginTop: 6 }}>{addError}</div>}
          {results.length > 0 && (
            <div style={{ marginTop: 8, border: '1px solid var(--atlas-grey)', borderRadius: 6, background: 'var(--atlas-white)', maxHeight: 180, overflowY: 'auto' }}>
              {results.map((r) => (
                <button type="button" key={r.id} onClick={() => handleAdd(r.id)} style={{ width: '100%', textAlign: 'left', background: 'transparent', border: 'none', borderBottom: '1px solid var(--border-subtle)', padding: '8px 10px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--atlas-navy)' }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{r.name} <span style={{ color: 'var(--atlas-text-muted)', fontWeight: 400 }}>{r.email}</span></span>
                  <Plus size={14} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {members.length === 0 ? (
        <div style={{ padding: 24, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>No members yet. {isLeadOrAdmin ? 'Add your first teammate above.' : 'Contact a lead to be added.'}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {members.map((m) => (
            <div key={m.id} style={{ padding: '10px 12px', borderRadius: 8, border: '1px solid var(--atlas-grey)', background: 'var(--atlas-white)', display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <UserAvatar name={m.name} src={m.avatar} size={32} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>{m.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>{m.role}</div>
                </div>
              </div>
              {isLeadOrAdmin && (
                <button className="btn btn-outline btn-sm" onClick={() => handleRemove(m.id)} style={{ color: 'var(--atlas-danger-strong)', fontSize: 11 }}>Remove</button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
