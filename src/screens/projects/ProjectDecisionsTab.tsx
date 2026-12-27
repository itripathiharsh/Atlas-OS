import React, { useState } from 'react';
import { Gavel, Plus } from 'lucide-react';
import { Decision } from '../../data/atlasData';
import { meetingsService } from '../../services/meetingsService';
import { UserAvatar } from '../../components/UserAvatar';
import { ProjectEmpty, ProjectError, ProjectPanel } from './ProjectPanel';

export interface ProjectDecisionsTabProps {
  projectId: string;
  projectDecisions: Decision[];
  canWrite: boolean;
  onRefresh: () => void;
}

const EMPTY = { title: '', context: '', impact: '' };

export const ProjectDecisionsTab: React.FC<ProjectDecisionsTabProps> = ({ projectId, projectDecisions, canWrite, onRefresh }) => {
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => { setShowForm(false); setForm(EMPTY); setError(null); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await meetingsService.formalizeDecision({ title: form.title.trim(), context: form.context.trim(), impact: form.impact.trim(), projectId });
      close();
      onRefresh();
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (err: any) {
      setError(err?.message || 'The decision was not saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ProjectPanel
      title="Decisions"
      hint="What was decided, why, and what it changes."
      action={canWrite && !showForm && projectDecisions.length > 0 ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowForm(true)}><Plus size={14} /> Add decision</button> : undefined}
    >
      {showForm && (
        <form className="project-form" onSubmit={save}>
          <ProjectError message={error} />
          <label className="atlas-field"><span className="atlas-label">What did you decide?</span><input className="atlas-input" autoFocus required maxLength={200} placeholder="Use HDFC for salary payouts" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <label className="atlas-field"><span className="atlas-label">Why? (optional)</span><textarea className="atlas-textarea" rows={2} value={form.context} onChange={(e) => setForm({ ...form, context: e.target.value })} /></label>
          <label className="atlas-field"><span className="atlas-label">What does it change? (optional)</span><textarea className="atlas-textarea" rows={2} value={form.impact} onChange={(e) => setForm({ ...form, impact: e.target.value })} /></label>
          <div className="form-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={close}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>{saving ? 'Saving…' : 'Save decision'}</button>
          </div>
        </form>
      )}
      {projectDecisions.length === 0 ? (
        !showForm && <ProjectEmpty icon={<Gavel size={18} />} title="No decisions yet" action={canWrite ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowForm(true)}><Plus size={14} /> Add the first decision</button> : undefined}>{canWrite ? 'Write down what was decided and why, so nobody has to ask again later.' : 'They will show here once the project lead adds them.'}</ProjectEmpty>
      ) : (
        <ol className="pj-log">
          {projectDecisions.map((d) => {
            const agreed = d.status === 'formalized';
            const [dayNo, month, year] = d.date.split(' ');
            return (
              <li key={d.id}>
                <span className="pj-date">{agreed && year ? <><strong className="tabular-nums">{dayNo}</strong>{month} {year}</> : 'Not agreed yet'}</span>
                <article>
                  <div className="project-card-row"><h3>{d.title}</h3><span className={`badge ${agreed ? 'badge-success' : 'badge-yellow'}`}>{agreed ? 'Decided' : 'Suggested'}</span></div>
                  {(d.context || d.impact) && (
                    <div className="pj-why">
                      {d.context && <div><span className="pj-label">Why</span><p>{d.context}</p></div>}
                      {d.impact && <div><span className="pj-label">What it changes</span><p>{d.impact}</p></div>}
                    </div>
                  )}
                  <footer><UserAvatar name={d.authorName} size={20} /> {d.authorName}<span className="project-when">{d.code}</span></footer>
                </article>
              </li>
            );
          })}
        </ol>
      )}
    </ProjectPanel>
  );
};
