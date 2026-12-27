import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, CircleSlash, FolderKanban, Plane, UserPlus, UserRound, type LucideIcon } from 'lucide-react';
import { Bars, ChartCard, DataTable, Donut, SeriesTable, SliceTable, TimeChart } from '../charts/Charts';
import { CHART_COLORS, percent, type Series, type Slice } from '../charts/chartMath';
import { UserAvatar } from '../UserAvatar';
import type { Project, Task } from '../../data/atlasData';
import type { ProjectHealthResult } from '../../lib/projectHealth';
import { daysUntil, formatDay } from '../../lib/dateUtils';
import { awaySpan, LATE, LATER, openByDue, openByStage, shiftDay, SOON, timeUsed, workload, type Attention, type AwayRequest, type Trends } from '../../lib/workInsights';

const whole = (n: number) => (Number.isInteger(n) ? String(n) : '');
const hours = (n: number) => `${Number(n.toFixed(1))}h`;
const weekNames = (weeks: string[]) => weeks.map((w) => `${formatDay(w)} to ${formatDay(shiftDay(w, 6))}`);
const s = (key: string, values: number[], color: string): Series => ({ key, name: key, color, values });

const Pick = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: ReadonlyArray<readonly [T, string]>; onChange: (v: T) => void }) => (
  <div className="seg ins-seg" role="group" aria-label={label}>
    {options.map(([k, name]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{name}</button>)}
  </div>
);

/* ---------- What needs attention ---------- */

const KIND: Record<Attention['kind'], LucideIcon> = { project: FolderKanban, person: UserRound, blocked: CircleSlash, leave: Plane, owner: UserPlus };
const TONE = { danger: 'danger', warn: 'kesar', info: 'indigo' } as const;

export const AttentionCard: React.FC<{ items: Attention[]; navigate: (path: string) => void }> = ({ items, navigate }) => (
  <section className="atlas-card chart-card" aria-label="Needs attention">
    <div className="chart-titles"><h2>Needs attention</h2><p>{items.length ? 'The most serious first' : 'Late work, risks, blocked tasks and leave show up here'}</p></div>
    {items.length === 0 ? (
      <div className="ins-calm"><span className="tone-icon teal"><CheckCircle2 size={18} /></span><strong>Nothing needs you right now</strong></div>
    ) : (
      <ul className="ins-attention">
        {items.map((a) => {
          const Icon = a.tone === 'danger' ? AlertTriangle : KIND[a.kind];
          return (
            <li key={a.key}>
              <button type="button" onClick={() => navigate(a.path)}>
                <span className={`tone-icon ${TONE[a.tone]}`}><Icon size={15} /></span>
                <span className="ins-text"><strong>{a.title}</strong>{a.detail && <small>{a.detail}</small>}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    )}
  </section>
);

/* ---------- Work over time ---------- */

export const WorkOverTime: React.FC<{ t: Trends; asTable: boolean }> = ({ t, asTable }) => {
  const [what, setWhat] = useState<'flow' | 'time'>('flow');
  const series = what === 'flow' ? [s('Added', t.added, CHART_COLORS[1]), s('Finished', t.finished, CHART_COLORS[2])]
    : [s('On time', t.onTime, CHART_COLORS[2]), s('Late', t.withDate.map((n, i) => n - t.onTime[i]), CHART_COLORS[0])];
  const names = weekNames(t.workWeeks);
  const chart = (kind: 'columns' | 'line') => () => <TimeChart label="Tasks by week" ticks={t.workWeeks.map((w) => formatDay(w))} names={names} series={series} kind={kind} format={whole} unit="week" stack={what === 'time'} total="Finished" height={264} />;
  return (
    <ChartCard
      title={what === 'flow' ? 'Tasks added and finished' : 'Finished on time or late'}
      sub="Each week, starting on Monday"
      asTable={asTable}
      empty={[...t.added, ...t.finished].every((n) => !n) && 'No tasks were added or finished in this period.'}
      views={{ columns: chart('columns'), line: chart('line'), table: () => <SeriesTable names={names} series={series} format={String} unit="Week" total={what === 'time'} /> }}
      extra={<Pick label="What to show" value={what} onChange={setWhat} options={[['flow', 'Added and finished'], ['time', 'On time or late']]} />}
    />
  );
};

/* ---------- Open work ---------- */

export const OpenWork: React.FC<{ open: Task[]; today: string; asTable: boolean }> = ({ open, today, asTable }) => {
  const [by, setBy] = useState<'due' | 'stage'>('due');
  const slices = (by === 'due' ? openByDue(open, today) : openByStage(open));
  const some = slices.filter((x) => x.value > 0);
  const bars = () => <Bars items={slices} format={String} inOrder />;
  const donut = () => <Donut label="Open tasks" slices={some} center="open tasks" format={String} />;
  const table = () => <SliceTable head={by === 'due' ? 'Due' : 'Stage'} slices={slices} format={String} unit="Tasks" />;
  return (
    <ChartCard
      title="Open tasks" sub={`${open.length} not finished yet`} asTable={asTable} empty={!open.length && 'Nothing is open. All caught up.'}
      views={by === 'due' ? { bars, donut, table } : { donut, bars, table }} key={by}
      extra={<Pick label="Sort open tasks by" value={by} onChange={setBy} options={[['due', 'When due'], ['stage', 'Stage']]} />}
    />
  );
};

export const WorkloadCard: React.FC<{ open: Task[]; today: string; asTable: boolean; navigate: (path: string) => void }> = ({ open, today, asTable, navigate }) => {
  const [all, setAll] = useState(false);
  const rows = workload(open, today);
  const shown = all ? rows : rows.slice(0, 7);
  const max = Math.max(1, ...rows.map((r) => r.open));
  const parts = [['late', 'Late', LATE], ['soon', 'Due in 7 days', SOON], ['later', 'Later or no date', LATER]] as const;
  const bars = () => (
    <>
      <ul className="ins-load">
        {shown.map((r) => {
          const inner = (
            <>
              {r.id ? <UserAvatar name={r.name} src={r.avatar} size={28} /> : <span className="ins-nobody"><UserPlus size={14} /></span>}
              <span className="ins-load-main">
                <span className="row"><span className="n">{r.name}</span>{r.late > 0 && <em>{r.late} late</em>}<strong>{r.open}</strong></span>
                <span className="ins-stack" style={{ width: `${(r.open / max) * 100}%` }}>{parts.map(([k, , color]) => r[k] > 0 && <i key={k} style={{ flex: r[k], background: color }} />)}</span>
              </span>
            </>
          );
          const says = `${r.name}: ${parts.filter(([k]) => r[k]).map(([k, name]) => `${r[k]} ${name.toLowerCase()}`).join(', ')}`;
          return <li key={r.id || 'none'} title={says}>{r.id ? <button type="button" onClick={() => navigate(`/person/${r.id}`)} aria-label={says}>{inner}</button> : <div>{inner}</div>}</li>;
        })}
      </ul>
      <div className="ins-foot">
        <span className="ins-legend">{parts.map(([k, name, color]) => <span key={k}><i style={{ background: color }} />{name}</span>)}</span>
        {rows.length > 7 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
      </div>
    </>
  );
  const table = () => <DataTable head={['Person', 'Late', 'Due in 7 days', 'Later', 'Open']} rows={rows.map((r) => ({ key: r.id || 'none', cells: [r.name, r.late, r.soon, r.later, <strong key="o">{r.open}</strong>] }))} />;
  return <ChartCard title="Who has how much" sub="Open tasks per person, most late first" asTable={asTable} empty={!rows.length && 'Nobody has open tasks.'} views={{ bars, table }} />;
};

/* ---------- Projects ---------- */

export const ProjectsCard: React.FC<{ projects: Array<{ project: Project; health: ProjectHealthResult; progress: number }>; today: string; asTable: boolean; navigate: (path: string) => void }> = ({ projects, today, asTable, navigate }) => {
  const [all, setAll] = useState(false);
  const order = { at_risk: 0, needs_attention: 1, healthy: 2 };
  const rows = [...projects].sort((a, b) => order[a.health.status] - order[b.health.status] || a.progress - b.progress);
  const shown = all ? rows : rows.slice(0, 5);
  const label = (h: ProjectHealthResult) => (h.status === 'healthy' ? 'On track' : h.status === 'at_risk' ? 'At risk' : 'Needs attention');
  const tone = (h: ProjectHealthResult) => (h.status === 'healthy' ? 'badge-success' : h.status === 'at_risk' ? 'badge-danger' : 'badge-yellow');
  const bar = (h: ProjectHealthResult) => (h.status === 'healthy' ? CHART_COLORS[2] : h.status === 'at_risk' ? LATE : CHART_COLORS[0]);
  const deadline = (p: Project) => {
    if (!/^\d{4}-/.test(p.deadline || '')) return 'No deadline';
    const left = daysUntil(p.deadline, today);
    return left < 0 ? `Was due ${formatDay(p.deadline)}` : left === 0 ? 'Due today' : `Due ${formatDay(p.deadline)}, ${left} day${left === 1 ? '' : 's'} left`;
  };
  const bars = () => (
    <>
      <ul className="ins-projects">
        {shown.map(({ project: p, health, progress }) => {
          const used = timeUsed(p, today);
          return (
            <li key={p.id}>
              <button type="button" onClick={() => navigate(`/project/${p.id}`)}>
                <span className="row"><strong>{p.name}</strong><span className={`badge ${tone(health)}`}>{label(health)}</span></span>
                <span className="ins-progress" role="img" aria-label={`${progress}% of tasks done${used === null ? '' : `, ${used}% of the time used`}`}>
                  <span style={{ width: `${progress}%`, background: bar(health) }} />
                  {used !== null && <i style={{ left: `${used}%` }} />}
                </span>
                <span className="row meta"><span>{progress}% done{used !== null && `, ${used}% of the time used`}</span><span>{deadline(p)}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="ins-foot">
        <span className="ins-legend"><span><i className="mark" />Where the time is today</span></span>
        {rows.length > 5 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
      </div>
    </>
  );
  const table = () => <DataTable head={['Project', 'Status', 'Done', 'Time used', 'Late', 'Due']} rows={rows.map(({ project: p, health, progress }) => ({ key: p.id, cells: [p.name, label(health), `${progress}%`, timeUsed(p, today) === null ? '–' : `${timeUsed(p, today)}%`, health.metrics.overdueTasksCount, formatDay(/^\d{4}-/.test(p.deadline || '') ? p.deadline : '', { year: undefined }) || '–'] }))} />;
  return <ChartCard title="Projects" sub="Work done against time used" asTable={asTable} empty={!rows.length && 'No projects yet.'} views={{ bars, table }} />;
};

/* ---------- People ---------- */

const AWAY_DAYS = 21;
export const AwayCard: React.FC<{ away: AwayRequest[]; today: string; asTable: boolean; navigate: (path: string) => void }> = ({ away, today, asTable, navigate }) => {
  const coming = away.map((a) => ({ a, span: awaySpan(a, today, AWAY_DAYS) })).filter((x) => x.span).sort((x, y) => x.a.start.localeCompare(y.a.start));
  const people = [...new Map(coming.map(({ a }) => [a.user_id, a.name])).entries()];
  const marks = Array.from({ length: AWAY_DAYS }, (_, i) => i).filter((i) => i % 7 === 0);
  const when = (a: AwayRequest) => (a.start === a.end ? formatDay(a.start) : `${formatDay(a.start)} to ${formatDay(a.end)}`);
  const bars = () => (
    <div className="ins-away">
      <div className="ins-away-row head"><span /><div className="ins-lane">{marks.map((i) => <small key={i} style={{ left: `${(i / AWAY_DAYS) * 100}%` }}>{i === 0 ? 'Today' : formatDay(shiftDay(today, i))}</small>)}</div></div>
      {people.map(([id, name]) => (
        <div key={id} className="ins-away-row">
          <button type="button" onClick={() => navigate(`/person/${id}`)}>{name}</button>
          <div className="ins-lane">
            {marks.map((i) => <i key={i} style={{ left: `${(i / AWAY_DAYS) * 100}%` }} />)}
            {coming.filter(({ a }) => a.user_id === id).map(({ a, span }) => <span key={a.id} className={a.status} style={{ left: `${span!.left}%`, width: `${span!.width}%` }} title={`${name}: ${when(a)}, ${a.status === 'pending' ? 'waiting for an answer' : 'approved'}`} />)}
          </div>
          <small className="ins-when">{coming.filter(({ a }) => a.user_id === id).map(({ a }) => when(a)).join(', ')}</small>
        </div>
      ))}
      <div className="ins-foot"><span className="ins-legend"><span><i style={{ background: CHART_COLORS[1] }} />Approved</span><span><i className="asked" />Waiting for an answer</span></span></div>
    </div>
  );
  const table = () => <DataTable head={['Person', 'From', 'To', 'Days', 'Status']} rows={coming.map(({ a }) => ({ key: a.id, cells: [a.name, formatDay(a.start), formatDay(a.end), a.days, a.status === 'pending' ? 'Waiting' : 'Approved'] }))} />;
  return <ChartCard title="Who is away" sub="The next three weeks" asTable={asTable} empty={!coming.length && 'Nobody has leave in the next three weeks.'} views={{ bars, table }} />;
};

export const AttendanceCard: React.FC<{ t: Trends; asTable: boolean }> = ({ t, asTable }) => {
  const [what, setWhat] = useState<'arrival' | 'place' | 'hours'>('arrival');
  const series = what === 'arrival' ? [s('On time', t.onTimeDays, CHART_COLORS[1]), s('Late', t.lateDays, CHART_COLORS[0])] : what === 'place' ? t.modes : [s('Average day', t.hours, CHART_COLORS[4])];
  const names = weekNames(t.dayWeeks);
  const format = what === 'hours' ? hours : whole;
  const chart = (kind: 'columns' | 'area' | 'line') => () => <TimeChart label={what === 'hours' ? 'Average hours by week' : 'Working days by week'} ticks={t.dayWeeks.map((w) => formatDay(w))} names={names} series={series} kind={kind} format={format} unit="week" total="Working days" height={250} />;
  const table = () => <SeriesTable names={names} series={series} format={what === 'hours' ? hours : String} unit="Week" total={what !== 'hours'} foot={what !== 'hours'} />;
  return (
    <ChartCard
      key={what} title="Attendance" asTable={asTable}
      sub={what === 'hours' ? 'Hours in an average working day' : 'Working days of everyone added up, each week'}
      empty={!t.onTimeDays.some(Boolean) && !t.lateDays.some(Boolean) && 'No attendance in this period.'}
      views={what === 'hours' ? { line: chart('line'), columns: chart('columns'), table } : { columns: chart('columns'), area: chart('area'), table }}
      extra={<Pick label="What to show" value={what} onChange={setWhat} options={[['arrival', 'Came on time'], ['place', 'Where from'], ['hours', 'Hours']]} />}
    />
  );
};

export const TeamCard: React.FC<{ departments: Slice[]; cities: Slice[]; total: number; asTable: boolean }> = ({ departments, cities, total, asTable }) => {
  const [by, setBy] = useState<'department' | 'city'>('department');
  const slices = by === 'department' ? departments : cities;
  const donut = () => <Donut label="People" slices={slices} center={total === 1 ? 'person' : 'people'} format={String} />;
  const bars = () => <Bars items={slices} format={String} />;
  const table = () => <SliceTable head={by === 'department' ? 'Department' : 'City'} slices={slices} format={String} unit="People" />;
  return (
    <ChartCard
      title="The team" sub={`${total} ${total === 1 ? 'person' : 'people'}, ${percent(slices[0]?.value ?? 0, total)} in ${slices[0]?.name ?? 'one place'}`} asTable={asTable} empty={!slices.length && 'No people yet.'} views={{ donut, bars, table }}
      extra={<Pick label="Group people by" value={by} onChange={setBy} options={[['department', 'Department'], ['city', 'City']]} />}
    />
  );
};
