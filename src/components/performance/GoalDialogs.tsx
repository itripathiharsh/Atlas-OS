import React, { useState } from 'react';
import { AtlasDialog } from '../AtlasDialog';
import { KrMeasurementType, perfOkrsService } from '../../services/perfOkrsService';
import type { GoalLevel } from '../../services/hrms2026Service';
import { GOAL_LEVEL_LABEL, goalQuarters } from '../../lib/goals';
import type { OkrGoal } from './OkrGoalCard';
import { PersonOption, Problem, Run } from './shared';

const lines = (text: string) => text.split('\n').map((s) => s.trim()).filter(Boolean).map((label) => ({ label, done: false }));

interface GoalDialogProps { me: string; goal: OkrGoal | null; levels: GoalLevel[]; team: PersonOption[]; run: Run; busy: boolean; err: string | null; onClose: () => void }

/** New goal, or changing the words of one. Mounted only while open, so it always starts fresh. */
export const GoalDialog: React.FC<GoalDialogProps> = ({ me, goal, levels, team, run, busy, err, onClose }) => {
  const quarters = goalQuarters();
  const [title, setTitle] = useState(goal?.title || '');
  const [about, setAbout] = useState(goal?.description || '');
  const [cycle, setCycle] = useState(goal?.cycle || quarters[0]);
  const [whose, setWhose] = useState('me');
  const [steps, setSteps] = useState('');
  const shared = levels.filter((l) => l !== 'individual');
  const isShared = shared.some((l) => l === whose);
  const person = team.find((p) => p.id === whose);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(async () => {
      if (goal) return perfOkrsService.updateGoal(goal.id, { title: title.trim(), description: about.trim() || null, cycle });
      const ownerId = person?.id || me;
      const id = await perfOkrsService.createGoal({ ownerId, title: title.trim(), description: about.trim(), goalLevel: isShared ? (whose as GoalLevel) : 'individual', cycle });
      const list = lines(steps);
      if (list.length) await perfOkrsService.addKeyResult({ goalId: id, ownerId, title: 'Steps', measurementType: 'milestone', milestones: list });
    }, goal ? 'Goal changed.' : person ? `Goal added for ${person.name}.` : 'Goal added.');
    if (ok) onClose();
  };

  return (
    <AtlasDialog isOpen onClose={onClose} title={goal ? 'Edit goal' : 'New goal'} titleId="okr-goal-dlg" maxWidth={500}>
      <form onSubmit={save} className="stack" style={{ gap: 14 }}>
        <Problem text={err} />
        <label className="atlas-field"><span className="atlas-label">What do you want to get done?</span>
          <input className="atlas-input" required maxLength={200} placeholder="File the Q3 TDS return before the due date" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        {!goal && (shared.length > 0 || team.length > 0) && (
          <label className="atlas-field"><span className="atlas-label">Whose goal is it?</span>
            <select className="atlas-select" value={whose} onChange={(e) => setWhose(e.target.value)}>
              <option value="me">Mine</option>
              {team.length > 0 && <optgroup label="Someone in my team">{team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
              {shared.length > 0 && <optgroup label="Shared">{shared.map((l) => <option key={l} value={l}>{GOAL_LEVEL_LABEL[l]} goal</option>)}</optgroup>}
            </select>
            <span className="card-sub">{isShared ? 'Everyone in the company will see it.' : `Only ${person ? person.name : 'you'}, ${person ? 'their' : 'your'} managers and HR will see it.`}</span>
          </label>
        )}
        {!goal && (
          <label className="atlas-field"><span className="atlas-label">Steps to get there, one per line (optional)</span>
            <textarea className="atlas-textarea" rows={3} placeholder={'Collect the challans\nCheck the numbers with the CA\nFile it'} value={steps} onChange={(e) => setSteps(e.target.value)} />
            <span className="card-sub">Tick them off as you go and the progress counts itself.</span></label>
        )}
        <div className="form-grid">
          <label className="atlas-field"><span className="atlas-label">For which quarter?</span>
            <select className="atlas-select" value={cycle} onChange={(e) => setCycle(e.target.value)}>
              {[...new Set([...(goal ? [goal.cycle] : []), ...quarters])].map((q) => <option key={q}>{q}</option>)}
            </select></label>
        </div>
        <label className="atlas-field"><span className="atlas-label">Anything else to know (optional)</span>
          <textarea className="atlas-textarea" rows={2} value={about} onChange={(e) => setAbout(e.target.value)} /></label>
        <div className="form-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !title.trim()}>{goal ? 'Save' : 'Add goal'}</button>
        </div>
      </form>
    </AtlasDialog>
  );
};

const KINDS: Array<{ id: KrMeasurementType; label: string; hint: string }> = [
  { id: 'milestone', label: 'Steps to tick off', hint: 'Progress is how many steps are done.' },
  { id: 'numeric', label: 'A number to reach', hint: 'Progress is how far you are from the start to the target.' },
  { id: 'percentage', label: 'A percentage', hint: 'You type how far along it is.' },
  { id: 'binary', label: 'Done or not done', hint: 'It counts once it is done.' },
];

export const ResultDialog: React.FC<{ goal: OkrGoal; run: Run; busy: boolean; err: string | null; onClose: () => void }> = ({ goal, run, busy, err, onClose }) => {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<KrMeasurementType>('milestone');
  const [steps, setSteps] = useState('');
  const [num, setNum] = useState({ start: '0', target: '', unit: '' });
  const same = kind === 'numeric' && num.target !== '' && Number(num.start) === Number(num.target);
  const missing = !title.trim() || (kind === 'milestone' && !lines(steps).length) || (kind === 'numeric' && (num.start === '' || num.target === '' || same));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const start = kind === 'numeric' ? Number(num.start) : 0;
    const ok = await run(() => perfOkrsService.addKeyResult({
      goalId: goal.id, ownerId: goal.owner_id, title: title.trim(), measurementType: kind,
      startValue: start, currentValue: start, targetValue: kind === 'numeric' ? Number(num.target) : 100,
      unit: kind === 'numeric' ? num.unit.trim() : undefined,
      milestones: kind === 'milestone' ? lines(steps) : [],
    }), 'Result added.');
    if (ok) onClose();
  };

  return (
    <AtlasDialog isOpen onClose={onClose} title="Add a result" subtitle={goal.title} titleId="okr-kr-dlg" maxWidth={500}>
      <form onSubmit={save} className="stack" style={{ gap: 14 }}>
        <Problem text={err} />
        {goal.krs.length === 0 && goal.progress > 0 && <div className="list-row tone-warn" style={{ fontSize: '0.84rem' }}>This goal is at {goal.progress}% because it was moved by hand. Once it has a result, that is replaced by what the result adds up to, starting at 0%.</div>}
        <label className="atlas-field"><span className="atlas-label">What will show that it worked?</span>
          <input className="atlas-input" required maxLength={200} placeholder="40 returns filed" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="atlas-field"><span className="atlas-label">How do you count it?</span>
          <select className="atlas-select" value={kind} onChange={(e) => setKind(e.target.value as KrMeasurementType)}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
          <span className="card-sub">{KINDS.find((k) => k.id === kind)?.hint}</span></label>
        {kind === 'milestone' && (
          <label className="atlas-field"><span className="atlas-label">Steps, one per line</span>
            <textarea className="atlas-textarea" required rows={4} placeholder={'Design it\nBuild it\nShow it to the team'} value={steps} onChange={(e) => setSteps(e.target.value)} /></label>
        )}
        {kind === 'numeric' && (
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            <label className="atlas-field"><span className="atlas-label">Starts at</span><input className="atlas-input" type="number" step="any" required value={num.start} onChange={(e) => setNum({ ...num, start: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">Target</span><input className="atlas-input" type="number" step="any" required placeholder="40" value={num.target} onChange={(e) => setNum({ ...num, target: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">Of what</span><input className="atlas-input" maxLength={30} placeholder="returns" value={num.unit} onChange={(e) => setNum({ ...num, unit: e.target.value })} /></label>
          </div>
        )}
        {same && <span className="card-sub">The start and the target need to be different numbers.</span>}
        <div className="form-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || missing}>Add result</button>
        </div>
      </form>
    </AtlasDialog>
  );
};

export interface Ask { title: string; text: string; button: string; change: () => Promise<unknown>; done: string }

export const ConfirmDialog: React.FC<{ ask: Ask; run: Run; busy: boolean; err: string | null; onClose: () => void }> = ({ ask, run, busy, err, onClose }) => (
  <AtlasDialog isOpen onClose={onClose} title={ask.title} titleId="perf-confirm-dlg" maxWidth={420}>
    <div className="stack" style={{ gap: 14 }}>
      <Problem text={err} />
      <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.55 }}>{ask.text}</p>
      <div className="form-actions">
        <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={async () => { if (await run(ask.change, ask.done)) onClose(); }}>{ask.button}</button>
      </div>
    </div>
  </AtlasDialog>
);

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const RoundDialog: React.FC<{ quarter: { name: string; start: Date; end: Date }; run: (name: string, start: string, end: string, due: string) => Promise<boolean>; busy: boolean; err: string | null; onClose: () => void }> = ({ quarter, run, busy, err, onClose }) => {
  const now = new Date();
  const [form, setForm] = useState({ name: `${quarter.name} review`, start: iso(quarter.start), end: iso(quarter.end), due: iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14)) });
  return (
    <AtlasDialog isOpen onClose={onClose} title="Start reviews" subtitle="For everyone who has a manager" titleId="perf-round-dlg" maxWidth={500}>
      <form className="stack" style={{ gap: 14 }} onSubmit={async (e) => { e.preventDefault(); if (await run(form.name.trim(), form.start, form.end, form.due)) onClose(); }}>
        <Problem text={err} />
        <label className="atlas-field"><span className="atlas-label">Name</span><input className="atlas-input" required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <div className="form-grid">
          <label className="atlas-field"><span className="atlas-label">Work done from</span><input className="atlas-input" type="date" required value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></label>
          <label className="atlas-field"><span className="atlas-label">to</span><input className="atlas-input" type="date" required min={form.start} value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></label>
        </div>
        <label className="atlas-field"><span className="atlas-label">Written by</span><input className="atlas-input" type="date" required min={iso(now)} value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} /></label>
        <p className="card-sub" style={{ margin: 0 }}>Everyone gets a notification now. They write their part, then their manager writes theirs and gives a rating.</p>
        <div className="form-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !form.name.trim()}>Start reviews</button>
        </div>
      </form>
    </AtlasDialog>
  );
};
