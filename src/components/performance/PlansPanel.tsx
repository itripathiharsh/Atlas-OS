import React, { useState } from 'react';
import { Lock, Plus } from 'lucide-react';
import { AtlasDialog } from '../AtlasDialog';
import { UserAvatar } from '../UserAvatar';
import { PerfOkrsDashboard, perfOkrsService } from '../../services/perfOkrsService';
import { formatDay, getLocalDateString } from '../../lib/dateUtils';
import { PersonOption, Problem, Run, Section } from './shared';

type Plan = PerfOkrsDashboard['pips'][number];
const isOpen = (p: Plan) => !['completed', 'closed'].includes(p.status);
export const openPlans = (plans: Plan[]) => plans.filter(isOpen).length;
const inDays = (n: number) => { const d = new Date(); return getLocalDateString(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };

interface Props {
  me: string;
  isHR: boolean;
  canStart: boolean;
  plans: Plan[];
  team: PersonOption[];
  nameOf: (id: string) => string;
  avatarOf: (id: string) => string | undefined;
  run: Run;
  busy: boolean;
  err: string | null;
}

export const PlansPanel: React.FC<Props> = ({ me, isHR, canStart, plans, team, nameOf, avatarOf, run, busy, err }) => {
  const [form, setForm] = useState<{ who: string; title: string; goals: string; outcome: string; review: string } | null>(null);
  // HR can start a plan for anyone, but it is the person's own manager who runs it.
  const lead = (form && isHR && team.find((p) => p.id === form.who)?.managerId) || me;
  return (
    <>
      <Section title="Improvement plans" note="For someone who needs help to get back on track. Only the person, the manager on the plan, HR and the CEO can see it."
        action={canStart && <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm({ who: '', title: '', goals: '', outcome: '', review: inDays(60) })}><Plus size={14} /> New plan</button>}>
        {plans.length === 0 ? <div className="empty-state"><Lock size={18} /> No improvement plans.</div> : plans.map((p) => (
          <article key={p.id} className="atlas-card request-card">
            <UserAvatar name={p.employee_name} src={avatarOf(p.employee_id)} size={38} />
            <div style={{ flex: '1 1 260px', minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{p.employee_id === me ? 'Your plan' : p.employee_name}: {p.title}</div>
              <div className="card-sub">With {p.manager_id === me ? 'you' : p.manager_name} · check-in on {formatDay(p.review_date)}</div>
              <p className="perf-plan-text"><span>What to work on:</span> {p.objectives}</p>
              <p className="perf-plan-text"><span>What good looks like:</span> {p.expected_outcomes}</p>
            </div>
            <div style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
              <span className={`badge ${isOpen(p) ? 'badge-yellow' : 'badge-success'}`}>{isOpen(p) ? 'In progress' : 'Finished'}</span>
              {isOpen(p) && p.employee_id !== me && (isHR || (canStart && p.manager_id === me)) && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => run(() => perfOkrsService.finishPlan(p.id), `${p.employee_name}’s plan is finished.`)}>Finish plan</button>}
            </div>
          </article>
        ))}
      </Section>

      <AtlasDialog isOpen={Boolean(form)} onClose={() => setForm(null)} title="New improvement plan" subtitle="Talk to them first. They can see it as soon as you save." titleId="pip-dlg" maxWidth={500}>
        {form && (
          <form className="stack" style={{ gap: 14 }} onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(() => perfOkrsService.createPip({ employeeId: form.who, managerId: lead, title: form.title.trim(), objectives: form.goals.trim(), expectedOutcomes: form.outcome.trim(), reviewDate: form.review }), 'Improvement plan started.');
            if (ok) setForm(null);
          }}>
            <Problem text={err} />
            <label className="atlas-field"><span className="atlas-label">Who</span><select className="atlas-select" required value={form.who} onChange={(e) => setForm({ ...form, who: e.target.value })}><option value="">Choose someone</option>{team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              {form.who && lead !== me && <span className="card-sub">{nameOf(lead)} will run this plan as their manager.</span>}</label>
            <label className="atlas-field"><span className="atlas-label">Name of the plan</span><input className="atlas-input" required maxLength={120} placeholder="Answering customers on time" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">What to work on</span><textarea className="atlas-textarea" required rows={2} value={form.goals} onChange={(e) => setForm({ ...form, goals: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">What good looks like</span><textarea className="atlas-textarea" required rows={2} placeholder="Nine out of ten replies within a day" value={form.outcome} onChange={(e) => setForm({ ...form, outcome: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">Check-in on</span><input className="atlas-input" type="date" required min={inDays(1)} value={form.review} onChange={(e) => setForm({ ...form, review: e.target.value })} /></label>
            <div className="form-actions"><button type="button" className="btn btn-outline btn-sm" onClick={() => setForm(null)}>Cancel</button><button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Start plan</button></div>
          </form>
        )}
      </AtlasDialog>
    </>
  );
};
