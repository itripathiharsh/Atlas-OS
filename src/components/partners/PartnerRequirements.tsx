import React, { useState } from 'react';
import { AlertTriangle, CalendarDays, ClipboardList, Loader2, Pencil, Plus, Trash2, Wrench } from 'lucide-react';
import type { Partner, PartnerRequirement } from '../../data/atlasData';
import { formatDay } from '../../lib/dateUtils';
import { isOpenRequirement, isPast, openRequirements, REQUIREMENT_KIND, REQUIREMENT_STATUS } from '../../lib/partners';
import { partnershipsService } from '../../services/partnershipsService';
import { ProjectEmpty, ProjectError, ProjectPanel } from '../../screens/projects/ProjectPanel';

const BLANK = { id: undefined as string | undefined, kind: 'requirement' as PartnerRequirement['kind'], title: '', details: '', dueDate: '' };

/** What the partnership needs, and technical changes asked for later. */
export const PartnerRequirements: React.FC<{ partner: Partner; onChanged: () => Promise<void> }> = ({ partner, onChanged }) => {
  const [form, setForm] = useState<typeof BLANK | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [showOld, setShowOld] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const open = openRequirements(partner);
  const old = partner.requirements.filter((r) => !isOpenRequirement(r)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const run = async (work: Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try { await work; await onChanged(); return true; } catch (e) { setProblem((e as Error)?.message || 'That was not saved. Please try again.'); return false; } finally { setBusy(false); }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form?.title.trim() && await run(partnershipsService.saveRequirement(partner.id, form))) setForm(null);
  };

  const item = (r: PartnerRequirement) => {
    const late = isOpenRequirement(r) && isPast(r.dueDate);
    return (
      <li key={r.id} className={isOpenRequirement(r) ? '' : 'is-old'}>
        <span className={`tone-icon ${r.kind === 'change' ? 'indigo' : 'kesar'}`}>{r.kind === 'change' ? <Wrench size={15} /> : <ClipboardList size={15} />}</span>
        <div className="pt-req-main">
          <strong>{r.title}</strong>
          {r.details && <p>{r.details}</p>}
          <div className="pj-tags">
            <span className="pj-tag">{REQUIREMENT_KIND[r.kind]}</span>
            {r.dueDate && <span className={`pj-tag ${late ? 'late' : ''}`}>{late ? <AlertTriangle size={12} /> : <CalendarDays size={12} />} {late ? 'Was due ' : 'By '}{formatDay(r.dueDate)}</span>}
            <span className="project-when">{r.createdByName}, {formatDay(r.createdAt)}</span>
          </div>
        </div>
        <div className="pt-req-side">
          {asking === r.id ? (
            <><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAsking(null)}>Keep</button><button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => { void run(partnershipsService.removeRequirement(r.id)); setAsking(null); }}>Delete</button></>
          ) : (
            <>
              <select className={`pj-move is-${r.status}`} aria-label={`Status of ${r.title}`} value={r.status} disabled={busy} onChange={(e) => void run(partnershipsService.setRequirementStatus(r.id, e.target.value as PartnerRequirement['status']))}>
                {Object.entries(REQUIREMENT_STATUS).map(([k, name]) => <option key={k} value={k}>{name}</option>)}
              </select>
              <span className="project-tools">
                <button type="button" className="icon-btn" aria-label={`Edit ${r.title}`} onClick={() => setForm({ id: r.id, kind: r.kind, title: r.title, details: r.details, dueDate: r.dueDate || '' })}><Pencil size={13} /></button>
                <button type="button" className="icon-btn" aria-label={`Delete ${r.title}`} onClick={() => setAsking(r.id)}><Trash2 size={13} /></button>
              </span>
            </>
          )}
        </div>
      </li>
    );
  };

  const add = <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({ ...BLANK, kind: partner.stage === 'Active' ? 'change' : 'requirement' })}><Plus size={14} /> Add</button>;
  return (
    <ProjectPanel title="Requirements and technical changes" hint="What this partnership needs, and changes asked for along the way" action={!form && partner.requirements.length > 0 ? add : undefined}>
      <ProjectError message={problem} />
      {form && (
        <form className="project-form" onSubmit={save}>
          <div className="seg" role="group" aria-label="What is it" style={{ justifySelf: 'start' }}>
            {(['requirement', 'change'] as const).map((k) => <button key={k} type="button" aria-pressed={form.kind === k} onClick={() => setForm({ ...form, kind: k })}>{REQUIREMENT_KIND[k]}</button>)}
          </div>
          <label className="atlas-field"><span className="atlas-label">{form.kind === 'change' ? 'What should change?' : 'What is needed?'}</span>
            <input className="atlas-input" autoFocus required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={form.kind === 'change' ? 'Move backups to the Hyderabad region' : 'Data must stay in India'} /></label>
          <label className="atlas-field"><span className="atlas-label">Details, if any</span>
            <textarea className="atlas-input" rows={3} maxLength={2000} value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} placeholder="Who asked for it, why, and what it affects" /></label>
          <label className="atlas-field" style={{ maxWidth: 220 }}><span className="atlas-label">Needed by, if there is a date</span>
            <input className="atlas-input" type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></label>
          <div className="form-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm(null)} disabled={busy}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !form.title.trim()}>{busy && <Loader2 size={13} className="animate-spin" />}{form.id ? 'Save' : 'Add'}</button>
          </div>
        </form>
      )}
      {partner.requirements.length === 0 && !form && <ProjectEmpty icon={<Wrench size={16} />} title="Nothing asked for yet" action={add}>Write down what they need from you, what you need from them, or a technical change.</ProjectEmpty>}
      {partner.requirements.length > 0 && open.length === 0 && <p className="project-note">Nothing is open. All settled.</p>}
      <ul className="pt-reqs">{open.map(item)}{showOld && old.map(item)}</ul>
      {old.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowOld(!showOld)}>{showOld ? 'Hide finished ones' : `Show ${old.length} finished`}</button>}
    </ProjectPanel>
  );
};
