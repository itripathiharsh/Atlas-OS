import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, Flag, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { ProjectMilestone } from '../../data/atlasData';
import { projectsService } from '../../services/projectsService';
import { formatDay, getLocalDateString } from '../../lib/dateUtils';
import { dayDistance } from '../../lib/projectBoard';
import { ProjectEmpty, ProjectError, ProjectLoading, ProjectPanel } from './ProjectPanel';

type Status = 'upcoming' | 'active' | 'done';
const EMPTY = { title: '', description: '', date: '', status: 'upcoming' as Status };
const STATUS: Record<Status, { label: string; badge: string }> = {
  upcoming: { label: 'Coming up', badge: 'badge-outline' },
  active: { label: 'In progress', badge: 'badge-indigo' },
  done: { label: 'Done', badge: 'badge-success' },
};

export const ProjectMilestonesTab: React.FC<{ projectId: string; deadline?: string; isLeadOrAdmin: boolean }> = ({ projectId, deadline, isLeadOrAdmin }) => {
  const [items, setItems] = useState<ProjectMilestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // null: closed, 'new': adding, otherwise the milestone being changed.
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const today = getLocalDateString();

  const load = useCallback(async () => {
    try { setItems((await projectsService.getProjectMilestones(projectId)) || []); } catch (e: any) { setError(e?.message || 'Milestones could not be loaded.'); } finally { setLoading(false); }
  }, [projectId]);
  useEffect(() => { load(); }, [load]);

  const run = async (work: () => Promise<unknown>, failed: string) => {
    setSaving(true);
    setError(null);
    try {
      await work();
      setEditing(null);
      await load();
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (e: any) {
      setError(e?.message || failed);
    } finally {
      setSaving(false);
    }
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const body = { title: form.title.trim(), description: form.description.trim(), date: form.date, status: form.status, completed: form.status === 'done' };
    if (!body.title) return;
    run(() => (editing === 'new' ? projectsService.createMilestone(projectId, body) : projectsService.updateMilestone(editing!, body)), 'The milestone was not saved. Please try again.');
  };
  const isDone = (m: ProjectMilestone) => Boolean(m.completed) || m.status === 'done';
  const doneCount = items.filter(isDone).length;
  const next = items.find((m) => !isDone(m));
  const finish = deadline && /^\d{4}-\d{2}-\d{2}/.test(deadline) ? deadline.slice(0, 10) : '';
  const add = () => { setForm(EMPTY); setError(null); setEditing('new'); };
  const month = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

  const editor = (
    <form className="project-form" onSubmit={save}>
      <label className="atlas-field"><span className="atlas-label">Milestone</span><input className="atlas-input" autoFocus required maxLength={160} placeholder="First payroll run with a real customer" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
      <label className="atlas-field"><span className="atlas-label">Details (optional)</span><textarea className="atlas-textarea" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
      <div className="form-grid">
        <label className="atlas-field"><span className="atlas-label">Target date</span><input className="atlas-input" type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></label>
        <label className="atlas-field"><span className="atlas-label">Status</span><select className="atlas-select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Status })}>{(Object.keys(STATUS) as Status[]).map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}</select></label>
      </div>
      <div className="form-actions">
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(null)}>Cancel</button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>{saving ? 'Saving…' : 'Save milestone'}</button>
      </div>
    </form>
  );

  return (
    <ProjectPanel
      title="Milestones"
      hint={items.length ? `${doneCount} of ${items.length} reached` : 'The big steps on the way to the deadline.'}
      action={isLeadOrAdmin && editing !== 'new' && items.length > 0 ? <button type="button" className="btn btn-primary btn-sm" onClick={add}><Plus size={14} /> Add milestone</button> : undefined}
    >
      <ProjectError message={error} />
      {editing === 'new' && editor}
      {loading ? <ProjectLoading /> : items.length === 0 ? (
        editing !== 'new' && !error && <ProjectEmpty icon={<Target size={18} />} title="No milestones yet" action={isLeadOrAdmin ? <button type="button" className="btn btn-primary btn-sm" onClick={add}><Plus size={14} /> Add the first milestone</button> : undefined}>{isLeadOrAdmin ? 'Mark the big steps, like a first demo or go-live, with a date for each.' : 'They will show here once the project lead adds them.'}</ProjectEmpty>
      ) : (
        <div className="pj-split">
          <ol className="pj-line">
            {items.map((m) => {
              if (editing === m.id) return <li key={m.id} className="pj-line-edit">{editor}</li>;
              const done = isDone(m);
              const late = Boolean(m.date && m.date < today && !done);
              const status = done ? STATUS.done : STATUS[m.status as Status] || STATUS.upcoming;
              const tick = <span className={`project-tick ${done ? 'on' : ''}`}>{done && <Check size={13} strokeWidth={3} />}</span>;
              return (
                <li key={m.id} className={`${done ? 'is-done' : ''} ${late ? 'is-late' : ''} ${m === next ? 'is-next' : ''}`}>
                  <span className="pj-date">{m.date ? <><strong className="tabular-nums">{Number(m.date.slice(8, 10))}</strong>{month(m.date)}</> : 'No date'}</span>
                  {isLeadOrAdmin ? (
                    <button type="button" className="project-tick-btn" disabled={saving} aria-label={done ? `Mark ${m.title} as not reached` : `Mark ${m.title} as reached`} title={done ? 'Mark as not reached' : 'Mark as reached'} onClick={() => run(() => projectsService.updateMilestone(m.id!, { completed: !done, status: done ? 'active' : 'done' }), 'The milestone was not changed. Please try again.')}>{tick}</button>
                  ) : tick}
                  <div className="pj-line-card">
                    <div className="pj-line-main">
                      <span className="project-milestone-title">{m.title}</span>
                      {m.description && <p className="project-note">{m.description}</p>}
                      {!done && finish && m.date > finish && <p className="pj-tag late"><AlertTriangle size={12} /> This is after the project deadline</p>}
                    </div>
                    {!done && m.date && <span className={`project-task-due ${late ? 'late' : ''}`}>{dayDistance(m.date, today)}</span>}
                    <span className={`badge ${status.badge}`}>{status.label}</span>
                    {isLeadOrAdmin && (
                      <span className="project-tools">
                        <button type="button" className="icon-btn" aria-label={`Edit ${m.title}`} title="Edit" onClick={() => { setForm({ title: m.title, description: m.description || '', date: m.date || '', status: (done ? 'done' : m.status) as Status }); setError(null); setEditing(m.id!); }}><Pencil size={14} /></button>
                        <button type="button" className="icon-btn" aria-label={`Delete ${m.title}`} title="Delete" disabled={saving} onClick={() => { if (window.confirm(`Delete the milestone "${m.title}"?`)) run(() => projectsService.deleteMilestone(m.id!), 'The milestone was not deleted. Please try again.'); }}><Trash2 size={14} /></button>
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <aside className="pj-side">
            <div>
              <span className="pj-label">{next ? 'Next up' : 'All done'}</span>
              <strong className="pj-side-big">{next ? next.title : 'Every milestone is reached'}</strong>
              {next?.date && <span className={`pj-side-note ${next.date < today ? 'late' : ''}`}>{formatDay(next.date)}, {dayDistance(next.date, today)}</span>}
            </div>
            <div>
              <span className="project-card-row"><span className="pj-label">Reached</span><strong className="tabular-nums">{doneCount} of {items.length}</strong></span>
              <span className="meter ok" style={{ display: 'block', marginTop: 8 }}><span style={{ width: `${Math.round((doneCount / items.length) * 100)}%` }} /></span>
            </div>
            {finish && (
              <div>
                <span className="pj-label"><Flag size={12} /> Project deadline</span>
                <span className={`pj-side-note ${finish < today && next ? 'late' : ''}`}>{formatDay(finish)}, {finish < today && !next ? 'passed' : dayDistance(finish, today)}</span>
              </div>
            )}
          </aside>
        </div>
      )}
    </ProjectPanel>
  );
};
