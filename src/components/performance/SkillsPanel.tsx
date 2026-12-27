import React, { useEffect, useState } from 'react';
import { GraduationCap, Plus } from 'lucide-react';
import { AtlasDialog } from '../AtlasDialog';
import { UserAvatar } from '../UserAvatar';
import { PerfOkrsDashboard, perfOkrsService, SkillGap } from '../../services/perfOkrsService';
import { LmsCourse, lmsService } from '../../services/lmsService';
import { SKILL_LEVELS, skillLevel } from '../../lib/goals';
import { PersonOption, Problem, Run, Section } from './shared';

interface Props {
  me: string;
  isHR: boolean;
  /** Leads and HR can give someone a course from here. */
  canAssign: boolean;
  skills: PerfOkrsDashboard['competencies'];
  gaps: SkillGap[];
  /** Empty when the learning add-on is off. */
  courses: LmsCourse[];
  team: PersonOption[];
  avatarOf: (id: string) => string | undefined;
  navigate: (path: string) => void;
  run: Run;
  busy: boolean;
  err: string | null;
}

const Level: React.FC<{ now: number; needed: number }> = ({ now, needed }) => (
  <span className="perf-level" role="img" aria-label={`Level ${now}, needs ${needed}, out of 5`}>
    {SKILL_LEVELS.map((_, i) => <i key={i} className={i < now ? 'has' : i < needed ? 'needs' : ''} />)}
  </span>
);

export const SkillsPanel: React.FC<Props> = ({ me, isHR, canAssign, skills, gaps, courses, team, avatarOf, navigate, run, busy, err }) => {
  const [open, setOpen] = useState<'level' | 'skill' | null>(null);
  const [level, setLevel] = useState({ user: '', skill: '', level: '' });
  const [skill, setSkill] = useState({ name: '', expected: 3 });
  // Who already has a course, so nobody is offered the same one twice. Read again whenever the gaps are.
  const [holders, setHolders] = useState<Record<string, string>>({});
  const hasCourses = courses.length > 0;
  useEffect(() => {
    if (!canAssign || !hasCourses) return;
    let open = true;
    lmsService.getCourseHolders()
      .then((rows) => { if (open) setHolders(Object.fromEntries(rows.map((r) => [r.course_id + r.user_id, r.status]))); })
      .catch(() => {});
    return () => { open = false; };
  }, [canAssign, hasCourses, gaps]);
  const mine = gaps.filter((g) => g.user_id === me);
  const others = gaps.filter((g) => g.user_id !== me);
  const courseFor = (code: string) => courses.find((c) => c.status === 'published' && c.competency_code?.toLowerCase() === (code || '').toLowerCase());
  const words = (g: SkillGap) => `Now: ${skillLevel(g.current_level).toLowerCase()}. Needed: ${skillLevel(g.expected_level).toLowerCase()}.`;
  const chosen = skills.find((s) => s.id === level.skill);

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <Section title="Skills to work on" note="Your manager or HR notes where you are now. This is where you are not there yet.">
        {mine.length === 0 ? <div className="empty-state">Nothing here. No skill of yours is marked as below what is needed.</div> : mine.map((g) => {
          const course = courseFor(g.code);
          return (
            <div key={g.competency_id} className="list-row perf-gap">
              <span className="tone-icon indigo"><GraduationCap size={15} /></span>
              <div className="list-row-main">
                <div className="list-row-title">{g.competency_name}</div>
                <div className="card-sub">{words(g)}{course ? ` “${course.title}” helps with this.` : ''}</div>
              </div>
              <Level now={g.current_level} needed={g.expected_level} />
              {course && <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/lms')}>Open Learning</button>}
            </div>
          );
        })}
      </Section>

      {(team.length > 0 || others.length > 0) && (
        <Section title={isHR ? 'Skill gaps in the company' : 'Skill gaps in your team'} note="People whose level is below what is needed." action={skills.length > 0 && team.length > 0 && <button type="button" className="btn btn-outline btn-sm" onClick={() => { setLevel({ user: '', skill: '', level: '' }); setOpen('level'); }}><Plus size={14} /> Record a level</button>}>
          {others.length === 0 ? <div className="empty-state">No gaps recorded. Record someone’s level to see whether they need help with a skill.</div> : others.map((g) => {
            const course = courseFor(g.code);
            return (
              <div key={g.user_id + g.competency_id} className="list-row perf-gap">
                <UserAvatar name={g.employee_name} src={avatarOf(g.user_id)} size={34} />
                <div className="list-row-main">
                  <div className="list-row-title">{g.employee_name}: {g.competency_name}</div>
                  <div className="card-sub">{words(g)}</div>
                </div>
                <Level now={g.current_level} needed={g.expected_level} />
                {course && canAssign && (holders[course.id + g.user_id] ? <span className="badge badge-outline">{holders[course.id + g.user_id] === 'completed' ? 'Finished the course' : 'Has the course'}</span> : <button type="button" className="btn btn-outline btn-sm" disabled={busy} title={`Give ${g.employee_name} the course “${course.title}”`} onClick={() => run(() => lmsService.assignCourseForGap({ userId: g.user_id, courseId: course.id, reason: `It helps with ${g.competency_name.toLowerCase()}.` }), `${g.employee_name} now has the course “${course.title}”.`)}>Give them a course</button>)}
              </div>
            );
          })}
        </Section>
      )}

      <Section title="Skills this company looks for" note="And the level everyone is expected to reach." action={isHR && <button type="button" className="btn btn-outline btn-sm" onClick={() => { setSkill({ name: '', expected: 3 }); setOpen('skill'); }}><Plus size={14} /> Add a skill</button>}>
        {skills.length === 0 ? <div className="empty-state">{isHR ? 'Add the first skill, for example “Clear communication”.' : 'HR has not added any yet.'}</div> : (
          <div className="perf-skill-list">{skills.map((s) => <div key={s.id} className="atlas-card"><strong>{s.name}</strong><span className="card-sub">{skillLevel(s.expected_level)}</span><Level now={0} needed={s.expected_level} /></div>)}</div>
        )}
      </Section>

      <AtlasDialog isOpen={open === 'level'} onClose={() => setOpen(null)} title="Record a skill level" subtitle="They will see it on their own Skills tab" titleId="skill-level-dlg" maxWidth={460}>
        <form className="stack" style={{ gap: 14 }} onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => perfOkrsService.setSkillLevel(level.user, level.skill, Number(level.level)), `Saved for ${team.find((p) => p.id === level.user)?.name || 'them'}.`)) setOpen(null);
        }}>
          <Problem text={err} />
          <label className="atlas-field"><span className="atlas-label">Who</span><select className="atlas-select" required value={level.user} onChange={(e) => setLevel({ ...level, user: e.target.value })}><option value="">Choose someone</option>{team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="atlas-field"><span className="atlas-label">Skill</span><select className="atlas-select" required value={level.skill} onChange={(e) => setLevel({ ...level, skill: e.target.value })}><option value="">Choose a skill</option>{skills.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="atlas-field"><span className="atlas-label">Where are they now?</span><select className="atlas-select" required value={level.level} onChange={(e) => setLevel({ ...level, level: e.target.value })}><option value="">Choose a level</option>{SKILL_LEVELS.map((l, i) => <option key={l} value={i + 1}>{i + 1}. {l}</option>)}</select>
            {chosen && <span className="card-sub">Needed: {skillLevel(chosen.expected_level).toLowerCase()}. Below that, it shows up as a gap.</span>}</label>
          <div className="form-actions"><button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(null)}>Cancel</button><button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Save</button></div>
        </form>
      </AtlasDialog>

      <AtlasDialog isOpen={open === 'skill'} onClose={() => setOpen(null)} title="Add a skill" titleId="skill-new-dlg" maxWidth={460}>
        <form className="stack" style={{ gap: 14 }} onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => perfOkrsService.addSkill({ name: skill.name, expectedLevel: skill.expected }), 'Skill added.')) setOpen(null);
        }}>
          <Problem text={err} />
          <label className="atlas-field"><span className="atlas-label">Skill</span><input className="atlas-input" required maxLength={80} placeholder="Clear communication" value={skill.name} onChange={(e) => setSkill({ ...skill, name: e.target.value })} /></label>
          <label className="atlas-field"><span className="atlas-label">Level everyone should reach</span><select className="atlas-select" value={skill.expected} onChange={(e) => setSkill({ ...skill, expected: Number(e.target.value) })}>{SKILL_LEVELS.map((l, i) => <option key={l} value={i + 1}>{i + 1}. {l}</option>)}</select></label>
          <div className="form-actions"><button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(null)}>Cancel</button><button type="submit" className="btn btn-primary btn-sm" disabled={busy || !/[\p{L}\p{N}]/u.test(skill.name)}>Add skill</button></div>
        </form>
      </AtlasDialog>
    </div>
  );
};
