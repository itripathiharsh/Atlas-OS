import React, { useState, useEffect } from 'react';
import {
  Target,
  Plus,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Trash2,
  Loader2,
  AlertCircle,
  AlertTriangle,
  Save,
  X,
  Check
} from 'lucide-react';
import { ProjectMilestone, Task } from '../../data/atlasData';
import { projectsService } from '../../services/projectsService';
import { getLocalDateString } from '../../lib/dateUtils';

export interface ProjectMilestonesTabProps {
  projectId: string;
  projectTasks: Task[];
  completedTasks: Task[];
  dynamicProgress: number;
  deadline: string;
  isLeadOrAdmin?: boolean;
}

export const ProjectMilestonesTab: React.FC<ProjectMilestonesTabProps> = ({
  projectId,
  deadline,
  isLeadOrAdmin = false
}) => {
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Creation form state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [status, setStatus] = useState<'upcoming' | 'active' | 'done'>('upcoming');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit form state
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editStatus, setEditStatus] = useState<'upcoming' | 'active' | 'done'>('upcoming');
  const [saving, setSaving] = useState(false);

  const todayStr = getLocalDateString();

  const loadMilestones = async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const list = await projectsService.getProjectMilestones(projectId);
      setMilestones(list || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load project milestones');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMilestones();
  }, [projectId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setCreateError('Milestone title is required');
      return;
    }
    if (!date) {
      setCreateError('Target date is required');
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      await projectsService.createMilestone(projectId, {
        title: title.trim(),
        description: description.trim(),
        date,
        status,
        completed: status === 'done'
      });
      setTitle('');
      setDescription('');
      setDate('');
      setStatus('upcoming');
      setShowCreateModal(false);
      await loadMilestones();
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (err: any) {
      setCreateError(err?.message || 'Failed to create milestone');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleComplete = async (m: ProjectMilestone) => {
    const nextCompleted = !m.completed;
    try {
      await projectsService.updateMilestone(m.id!, {
        completed: nextCompleted,
        status: nextCompleted ? 'done' : 'active'
      });
      await loadMilestones();
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (err: any) {
      setError(err?.message || 'Failed to update milestone status');
    }
  };

  const handleStartEdit = (m: ProjectMilestone) => {
    setEditingMilestoneId(m.id!);
    setEditTitle(m.title);
    setEditDesc(m.description || '');
    setEditDate(m.date);
    setEditStatus(m.status);
  };

  const handleSaveEdit = async () => {
    if (!editingMilestoneId) return;
    if (!editTitle.trim()) return;

    setSaving(true);
    try {
      await projectsService.updateMilestone(editingMilestoneId, {
        title: editTitle.trim(),
        description: editDesc.trim(),
        date: editDate,
        status: editStatus,
        completed: editStatus === 'done'
      });
      setEditingMilestoneId(null);
      await loadMilestones();
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (err: any) {
      setError(err?.message || 'Failed to edit milestone');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this strategic milestone?')) return;
    try {
      await projectsService.deleteMilestone(id);
      await loadMilestones();
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (err: any) {
      setError(err?.message || 'Failed to delete milestone');
    }
  };

  const completedCount = milestones.filter(m => m.completed || m.status === 'done').length;
  const totalCount = milestones.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Overview & Action Header */}
      <div className="atlas-card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Target size={18} color="var(--atlas-navy)" />
            <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', fontWeight: 700 }}>
              Strategic Milestones ({completedCount}/{totalCount} Completed · {progressPct}%)
            </h3>
          </div>
          {isLeadOrAdmin && (
            <button
              className="btn btn-primary btn-sm"
              onClick={() => setShowCreateModal(true)}
              style={{ gap: 6 }}
            >
              <Plus size={14} />
              <span>Add Milestone</span>
            </button>
          )}
        </div>

        {totalCount > 0 && (
          <div className="progress-bar-container" style={{ marginBottom: 14 }}>
            <div className="progress-fill" style={{ width: `${progressPct}%`, transition: 'width 0.3s ease' }} />
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--atlas-text-secondary)', padding: '10px 14px', background: 'var(--atlas-bg)', borderRadius: 8 }}>
          <Clock size={14} />
          <span>Target Initiative Deadline: <strong>{deadline}</strong></span>
        </div>
      </div>

      {error && (
        <div style={{ padding: '12px 16px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 8, color: 'var(--atlas-danger-strong)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Creation Modal / Form */}
      {showCreateModal && (
        <div className="atlas-card" style={{ padding: 20, border: '1px solid var(--atlas-yellow)', background: 'color-mix(in oklab, var(--accent-gold-bright) 4%, transparent)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <h4 style={{ fontSize: 15, fontWeight: 700, color: 'var(--atlas-navy)' }}>Create Project Milestone</h4>
            <button className="btn btn-ghost btn-sm" onClick={() => setShowCreateModal(false)}><X size={14} /></button>
          </div>
          {createError && <div style={{ color: 'var(--atlas-danger-strong)', fontSize: 12, marginBottom: 10 }}>{createError}</div>}
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input
              type="text"
              placeholder="Milestone Title (e.g. Alpha Release / Architecture Review)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13.5, fontWeight: 600 }}
              required
            />
            <textarea
              placeholder="Detailed description and deliverable scope…"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, resize: 'vertical' }}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--atlas-text-secondary)', display: 'block', marginBottom: 4 }}>TARGET DATE</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--atlas-text-secondary)', display: 'block', marginBottom: 4 }}>STATUS</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="active">Active / In Progress</option>
                  <option value="done">Completed</option>
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowCreateModal(false)}>Cancel</button>
              <button type="submit" disabled={creating} className="btn btn-primary btn-sm" style={{ gap: 6 }}>
                {creating ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                <span>Save Milestone</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Milestones Timeline */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
          <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading milestones…</p>
        </div>
      ) : milestones.length === 0 ? (
        <div className="atlas-card" style={{ padding: 40, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
          <Target size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
          <h4 style={{ fontSize: 15, fontWeight: 600, color: 'var(--atlas-navy)', marginBottom: 4 }}>No Milestones Defined</h4>
          <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)', marginBottom: 14 }}>
            Break down this strategic project into tangible deliverable milestones.
          </p>
          {isLeadOrAdmin && (
            <button className="btn btn-primary btn-sm" onClick={() => setShowCreateModal(true)} style={{ gap: 6, margin: '0 auto' }}>
              <Plus size={14} />
              <span>Create First Milestone</span>
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {milestones.map((m) => {
            const isDone = m.completed || m.status === 'done';
            const isOverdue = !!(m.date && m.date < todayStr && !isDone);
            const isEditing = editingMilestoneId === m.id;

            return (
              <div
                key={m.id}
                className="atlas-card"
                style={{
                  padding: 16,
                  border: isOverdue
                    ? '1px solid color-mix(in oklab, var(--status-danger) 40%, transparent)'
                    : isDone
                    ? '1px solid color-mix(in oklab, var(--status-active) 30%, transparent)'
                    : '1px solid var(--atlas-grey)',
                  background: isOverdue
                    ? 'color-mix(in oklab, var(--status-danger) 3%, transparent)'
                    : isDone
                    ? 'color-mix(in oklab, var(--status-active) 2%, transparent)'
                    : 'var(--atlas-white)'
                }}
              >
                {isEditing ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 14, fontWeight: 600 }}
                    />
                    <textarea
                      rows={2}
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <input
                        type="date"
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                      />
                      <select
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as any)}
                        style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                      >
                        <option value="upcoming">Upcoming</option>
                        <option value="active">Active</option>
                        <option value="done">Done</option>
                      </select>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      <button className="btn btn-outline btn-sm" onClick={() => setEditingMilestoneId(null)}>Cancel</button>
                      <button className="btn btn-primary btn-sm" onClick={handleSaveEdit} disabled={saving} style={{ gap: 4 }}>
                        {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                      <button
                        onClick={() => handleToggleComplete(m)}
                        style={{
                          background: isDone ? 'var(--status-active)' : 'transparent',
                          border: `2px solid ${isDone ? 'var(--status-active)' : 'var(--atlas-text-muted)'}`,
                          borderRadius: '50%',
                          width: 22,
                          height: 22,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          marginTop: 2
                        }}
                        title={isDone ? 'Mark as incomplete' : 'Mark as completed'}
                      >
                        {isDone && <Check size={13} color="#FFF" />}
                      </button>

                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                          <h4 style={{ fontSize: 15, fontWeight: 700, color: 'var(--atlas-navy)', textDecoration: isDone ? 'line-through' : 'none' }}>
                            {m.title}
                          </h4>
                          <span className={`badge ${isDone ? 'badge-green' : m.status === 'active' ? 'badge-navy' : 'badge-yellow'}`} style={{ fontSize: 10 }}>
                            {isDone ? 'Completed' : m.status}
                          </span>
                          {isOverdue && (
                            <span className="badge badge-danger" style={{ fontSize: 10, display: 'flex', alignItems: 'center', gap: 3 }}>
                              <AlertTriangle size={10} /> Overdue
                            </span>
                          )}
                        </div>
                        {m.description && (
                          <p style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)', marginBottom: 6, lineHeight: 1.45 }}>
                            {m.description}
                          </p>
                        )}
                        <div style={{ fontSize: 12, color: isOverdue ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-secondary)', fontWeight: isOverdue ? 700 : 400 }}>
                          Target: {m.date}
                        </div>
                      </div>
                    </div>

                    {isLeadOrAdmin && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          onClick={() => handleStartEdit(m)}
                          style={{ background: 'none', border: 'none', color: 'var(--atlas-text-secondary)', cursor: 'pointer', padding: 4 }}
                          title="Edit milestone"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          onClick={() => handleDelete(m.id!)}
                          style={{ background: 'none', border: 'none', color: 'var(--status-danger)', cursor: 'pointer', padding: 4 }}
                          title="Delete milestone"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
