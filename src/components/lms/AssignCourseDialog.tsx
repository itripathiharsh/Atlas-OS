import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Loader2, Search } from 'lucide-react';
import { AtlasDialog } from '../AtlasDialog';
import { UserAvatar } from '../UserAvatar';
import { CoursePerson, lmsService } from '../../services/lmsService';
import { assignedMessage, courseState, matchesPerson } from '../../lib/courseAssign';
import { getLocalDateString } from '../../lib/dateUtils';

interface Props {
  course: { id: string; title: string };
  /** HR, admins and the CEO can give a course to anyone on staff. Others only to the people who report to them. */
  everyone: boolean;
  onClose: () => void;
  onAssigned: (message: string) => void;
}

/** Give one course to one or more people, with a date, or take it back. */
export const AssignCourseDialog: React.FC<Props> = ({ course, everyone, onClose, onAssigned }) => {
  const [people, setPeople] = useState<CoursePerson[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const today = getLocalDateString();

  const load = useCallback(async () => {
    try { setPeople(await lmsService.getPeopleForCourse(course.id)); }
    catch (e: any) { setPeople([]); setProblem(e?.message || 'The list of people did not load. Close this and try again.'); }
  }, [course.id]);
  useEffect(() => { void load(); }, [load]);

  const departments = useMemo(() => [...new Set((people || []).map((p) => p.department).filter(Boolean) as string[])].sort(), [people]);
  const shown = (people || []).filter((p) => matchesPerson(p, search, department));
  const open = shown.filter((p) => p.status !== 'completed');
  const allChosen = open.length > 0 && open.every((p) => chosen.has(p.id));
  const toggle = (ids: string[], on: boolean) => setChosen((prev) => {
    const next = new Set(prev);
    ids.forEach((x) => (on ? next.add(x) : next.delete(x)));
    return next;
  });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      onAssigned(assignedMessage(await lmsService.assignCourse(course.id, [...chosen], due || null)));
    } catch (err: any) {
      setProblem(err?.message || 'The course was not assigned. Please try again.');
      setBusy(false);
    }
  };

  const takeBack = async (p: CoursePerson) => {
    setBusy(true);
    setProblem(null);
    try {
      await lmsService.unassignCourse(course.id, p.id);
      toggle([p.id], false);
      await load();
    } catch (err: any) {
      setProblem(err?.message || 'That was not saved. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AtlasDialog isOpen onClose={onClose} title={`Assign “${course.title}”`} subtitle={everyone ? 'Anyone on staff' : 'People who report to you'} titleId="assign-course-dlg" maxWidth={560}>
      <form className="assign-course" onSubmit={save}>
        {problem && <div role="alert" className="list-row tone-danger"><span className="list-row-main">{problem}</span></div>}
        {!people ? <div className="card-sub"><Loader2 size={14} className="animate-spin" /> Loading people…</div>
          : people.length === 0 ? (!problem && <div className="empty-state">Nobody reports to you yet. HR sets who reports to whom in People.</div>) : (
            <>
              {people.length > 6 && (
                <div className="assign-course-filter">
                  <label className="assign-course-search"><Search size={14} /><input className="atlas-input" type="search" aria-label="Find a person" placeholder="Find a person" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
                  {departments.length > 1 && (
                    <select className="atlas-select" aria-label="Department" value={department} onChange={(e) => setDepartment(e.target.value)}>
                      <option value="">All departments</option>
                      {departments.map((d) => <option key={d}>{d}</option>)}
                    </select>
                  )}
                </div>
              )}
              {open.length > 1 && (
                <label className="assign-course-all"><input type="checkbox" checked={allChosen} onChange={() => toggle(open.map((p) => p.id), !allChosen)} /> Select all {open.length}</label>
              )}
              <ul className="assign-course-list">
                {shown.length === 0 && <li className="empty-state">Nobody matches.</li>}
                {shown.map((p) => {
                  const state = courseState(p, today);
                  const finished = p.status === 'completed';
                  return (
                    <li key={p.id} className={chosen.has(p.id) ? 'is-chosen' : undefined}>
                      <label>
                        <input type="checkbox" checked={chosen.has(p.id)} disabled={finished} onChange={(e) => toggle([p.id], e.target.checked)} />
                        <UserAvatar name={p.name} src={p.avatar} size={32} />
                        <span><strong>{p.name}</strong><small>{[p.title, everyone && p.department].filter(Boolean).join(' · ')}</small></span>
                      </label>
                      {state && <span className={`badge ${state.tone}`}>{finished && <CheckCircle2 size={11} />} {state.text}</span>}
                      {p.required && !finished && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} aria-label={`Take the course back from ${p.name}`} onClick={() => void takeBack(p)}>Take back</button>}
                    </li>
                  );
                })}
              </ul>
              <div className="assign-course-foot">
                <label className="atlas-field"><span className="atlas-label">Finish by (optional)</span><input className="atlas-input" type="date" min={today} value={due} onChange={(e) => setDue(e.target.value)} /></label>
                <button type="submit" className="btn btn-primary" disabled={busy || chosen.size === 0}>
                  {busy ? 'Saving…' : chosen.size === 0 ? 'Choose people' : `Assign to ${chosen.size} ${chosen.size === 1 ? 'person' : 'people'}`}
                </button>
              </div>
            </>
          )}
      </form>
    </AtlasDialog>
  );
};
