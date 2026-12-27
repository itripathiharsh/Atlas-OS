import React, { useEffect, useState } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import { workWeekService } from '../../services/workWeekService';
import { dayName, isDayOff, ORDINAL, type SomeWeeksOff, WEEK_DAYS, weeksText, workDaysText, workWeekOn, type WorkWeek } from '../../lib/workWeek';
import { formatDay, getLocalDateString } from '../../lib/dateUtils';

type Plan = { weekly_off_days: number[]; some_weeks_off: SomeWeeksOff };
const planOf = (w: WorkWeek): Plan => ({ weekly_off_days: w.weekly_off_days, some_weeks_off: w.some_weeks_off || {} });
/** The same plan always gives the same text, whatever order the days were pressed in. */
const keyOf = (p: Plan) => WEEK_DAYS.map((d) => (p.weekly_off_days.includes(d) ? 'off' : [...(p.some_weeks_off[d] || [])].sort().join(''))).join('|');

/** The next few dates of one weekday that are off, so HR can check the choice against a real calendar. */
function nextOff(day: number, plan: Plan, from: string): string[] {
  const start = new Date(`${from}T00:00:00`);
  const out: string[] = [];
  for (let i = 0; i < 120 && out.length < 4; i++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const key = getLocalDateString(date);
    if (date.getDay() === day && isDayOff(key, [{ effective_from: '1900-01-01', ...plan }])) out.push(formatDay(key));
  }
  return out;
}

/** HR only: which days of the week the company works, and in which weeks of the month. */
export const WorkDays: React.FC<{ week: WorkWeek[]; onSaved: () => Promise<void> }> = ({ week, onSaved }) => {
  const today = getLocalDateString();
  const latest = week[week.length - 1];
  const planned = latest.effective_from > today ? latest : null;
  const [plan, setPlan] = useState<Plan>(planOf(latest));
  const [day, setDay] = useState(6);
  const [from, setFrom] = useState(today);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => { setPlan(planOf(latest)); }, [latest]);

  const changed = keyOf(plan) !== keyOf(planOf(latest));
  const weeks = plan.some_weeks_off[day] || [];
  const kind = plan.weekly_off_days.includes(day) ? 'off' : day in plan.some_weeks_off ? 'some' : 'on';
  const noWeeks = WEEK_DAYS.some((d) => plan.some_weeks_off[d]?.length === 0);
  const allOff = plan.weekly_off_days.length === 7;

  const set = (next: 'on' | 'off' | 'some', pick: number[] = [2, 4]) => {
    setSaved(false);
    setErr(null);
    const { [day]: _old, ...others } = plan.some_weeks_off;
    const off = plan.weekly_off_days.filter((d) => d !== day);
    setPlan({ weekly_off_days: next === 'off' ? [...off, day] : off, some_weeks_off: next === 'some' ? { ...others, [day]: pick } : others });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      await workWeekService.save(plan, from);
      await onSaved();
      setSaved(true);
    } catch (ex: any) {
      setErr(ex?.message || 'The working days were not saved.');
    } finally {
      setBusy(false);
    }
  };

  const name = dayName(day, true);
  const dates = kind === 'some' ? nextOff(day, plan, from || today) : [];

  return (
    <form className="atlas-card" onSubmit={save}>
      <div className="card-header">
        <div>
          <h2>Working days</h2>
          <p className="card-sub">
            {planned
              ? `Now ${workDaysText(workWeekOn(today, week))}. From ${formatDay(planned.effective_from)}, ${workDaysText(planned)}.`
              : `Everyone works ${workDaysText(latest)}.`} Press a day to change it.
          </p>
        </div>
      </div>
      <div className="card-body stack" style={{ gap: 14 }}>
        <div className="work-days" role="radiogroup" aria-label="Day to change">
          {WEEK_DAYS.map((d) => {
            const off = plan.weekly_off_days.includes(d);
            const some = plan.some_weeks_off[d];
            const text = off ? 'Off' : some?.length ? `${[...some].sort().map((n) => ORDINAL[n]).join(', ')} off` : 'Working';
            return (
              <button key={d} type="button" role="radio" aria-checked={d === day} aria-label={`${dayName(d, true)}, ${text}`} className={`work-day${off ? '' : some ? ' is-some' : ' is-on'}`} onClick={() => setDay(d)}>
                <strong>{dayName(d)}</strong>
                <span>{text}</span>
              </button>
            );
          })}
        </div>

        <div className="work-day-edit">
          <div className="seg" role="radiogroup" aria-label={`${name} is`}>
            <button type="button" role="radio" aria-checked={kind === 'on'} aria-pressed={kind === 'on'} onClick={() => set('on')}>Working</button>
            <button type="button" role="radio" aria-checked={kind === 'off'} aria-pressed={kind === 'off'} onClick={() => set('off')}>Off</button>
            <button type="button" role="radio" aria-checked={kind === 'some'} aria-pressed={kind === 'some'} onClick={() => kind !== 'some' && set('some')}>Off in some weeks</button>
          </div>
          {kind === 'some' && (
            <>
              <div className="work-weeks" role="group" aria-label={`Which ${name}s are off`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" className="work-week" aria-pressed={weeks.includes(n)} onClick={() => set('some', weeks.includes(n) ? weeks.filter((x) => x !== n) : [...weeks, n])}>{ORDINAL[n]}</button>
                ))}
              </div>
              <p className="card-sub" style={{ margin: 0 }}>
                {weeks.length ? `The ${weeksText(weeks)} ${name} of every month ${weeks.length > 1 ? 'are' : 'is'} off. Next: ${dates.join(', ')}.` : `Choose which ${name}s are off.`}
              </p>
            </>
          )}
          {kind !== 'some' && <p className="card-sub" style={{ margin: 0 }}>{name} is {kind === 'on' ? 'a working day' : 'off'} every week.</p>}
        </div>

        {changed && (
          <>
            <p className="card-sub" style={{ margin: 0 }}>Leave, payroll and overtime will also count the new days from this date. Leave that is already approved stays as it is.</p>
            <div className="work-days-save">
              <label className="atlas-field"><span className="atlas-label">Starts from</span><input className="atlas-input" type="date" required min={`${today.slice(0, 7)}-01`} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setPlan(planOf(latest))}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy || allOff || noWeeks}>{busy ? 'Saving…' : 'Save working days'}</button>
            </div>
            {allOff && <span className="card-sub">Choose at least one working day.</span>}
          </>
        )}
        {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}
        {saved && !changed && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>Saved. Attendance, leave and payroll now use these days.</span></div>}
      </div>
    </form>
  );
};
