import React from 'react';
import { ScanSearch } from 'lucide-react';
import { addMonths, CHART_COLORS, inr, monthLong, monthShort, percent, shortInr, slicesOf, type Series, type Slice } from '../charts/chartMath';
import { Bars, ChartCard, DataTable, Donut, HeatMap, SeriesTable, SliceTable, StatTile, TimeChart } from '../charts/Charts';
import type { Intel } from '../../lib/intelSeries';
import type { PayrollExpenseIntelV2Dashboard, PayrollPeriodComparison } from '../../services/payrollIntelService';

export interface PanelProps {
  intel: Intel;
  dash: PayrollExpenseIntelV2Dashboard;
  /** Finance, HR and the company's leaders see pay. Managers see only claims. */
  full: boolean;
  /** The month someone clicked, or null for the whole period. */
  month: string | null;
  setMonth: (m: string | null) => void;
  /** Click a department to look at only that one. Empty when one is already picked. */
  onDepartment?: (name: string) => void;
  asTable: boolean;
}

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
const add = (a: number[], b: number[]) => a.map((v, i) => v + b[i]);
const one = (name: string, values: number[], color = CHART_COLORS[0]): Series => ({ key: name, name, color, values });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Everything a chart over months needs: labels, which month is picked, and what a click does. */
function timeline(months: string[], { month, setMonth }: Pick<PanelProps, 'month' | 'setMonth'>) {
  const at = month ? months.indexOf(month) : -1;
  return {
    ticks: months.map(monthShort),
    names: months.map(monthLong),
    selected: at >= 0 ? at : null,
    onSelect: (i: number) => setMonth(months[i] === month ? null : months[i]),
  };
}

const pickOf = (p: PanelProps) => {
  const pay = timeline(p.intel.payMonths, p);
  const exp = timeline(p.intel.expMonths, p);
  const span = (months: string[]) => (p.month ? monthLong(p.month) : months.length > 1 ? `${monthShort(months[0])} to ${monthShort(months[months.length - 1])}` : months[0] ? monthLong(months[0]) : '');
  // A picked month with no payroll shows nothing, not the whole period.
  const slices = (s: Series[], months: string[]) => (p.month && !months.includes(p.month) ? [] : slicesOf(s, p.month ? months.indexOf(p.month) : null));
  const value = (v: number[], months: string[]) => (p.month ? v[months.indexOf(p.month)] ?? 0 : sum(v));
  return { pay, exp, slices, value, paySpan: span(p.intel.payMonths), expSpan: span(p.intel.expMonths) };
};

/** Donut, bars and table of the same parts. */
export const ShareCard: React.FC<{ title: string; sub?: string; head: string; slices: Slice[]; center: string; empty: string; asTable: boolean; onPick?: (s: Slice) => void; pickHint?: string; barsFirst?: boolean }> = ({ title, sub, head, slices, center, empty, asTable, onPick, pickHint, barsFirst }) => {
  const donut = () => <Donut label={title} slices={slices} center={center} onPick={onPick} pickHint={pickHint} />;
  const bars = () => <Bars items={slices} onPick={onPick} pickHint={pickHint} />;
  const table = () => <SliceTable head={head} slices={slices} />;
  return <ChartCard title={title} sub={sub} asTable={asTable} empty={slices.length === 0 && empty} views={barsFirst ? { bars, donut, table } : { donut, bars, table }} />;
};

const pickable = (p: PanelProps) => (p.onDepartment
  ? { onPick: (s: Slice) => { if (s.name !== 'Other') p.onDepartment!(s.name); }, pickHint: 'Click to see only this department' } : {});

/* ---------- Overview ---------- */

export const PayOverTime: React.FC<PanelProps> = (p) => {
  const { intel } = p;
  const { pay } = pickOf(p);
  const [what, setWhat] = React.useState<'total' | 'department' | 'split'>('total');
  const series = what === 'department' ? intel.grossByDepartment : what === 'split' ? intel.grossParts : [one('Before deductions', intel.gross), one('Take-home', intel.net.map((v, i) => v - intel.reimbursed[i]), CHART_COLORS[1])];
  const noteFor = (i: number) => (intel.unpaidMonths.includes(intel.payMonths[i]) ? 'Not paid yet' : null);
  const chart = (kind: 'line' | 'area' | 'columns') => () => <TimeChart label="Payroll by month" series={series} kind={kind} {...pay} noteFor={noteFor} total="Total" stack={what !== 'total'} height={286} />;
  const table = () => <SeriesTable names={pay.names} series={series} total={what !== 'total'} />;
  return (
    <ChartCard
      title="Payroll over time"
      sub={intel.payMonths.length > 1 ? 'Click a month to see only that month below' : undefined}
      asTable={p.asTable}
      empty={intel.payMonths.length === 0 && 'No payroll has been run yet. It shows here after the first one.'}
      views={what === 'department' ? { columns: chart('columns'), area: chart('area'), line: chart('line'), heat: () => <HeatMap {...pay} series={series} />, table } : what === 'split' ? { columns: chart('columns'), area: chart('area'), table } : { line: chart('line'), area: chart('area'), table }}
      extra={intel.payMonths.length > 0 && (
        <div className="seg" role="group" aria-label="What to show" style={{ alignSelf: 'flex-start', flexWrap: 'wrap' }}>
          {([['total', 'Total'], ['department', 'By department'], ['split', 'Where it goes']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={what === k} onClick={() => setWhat(k)}>{l}</button>)}
        </div>
      )}
    />
  );
};

export const ExpensesOverTime: React.FC<PanelProps & { by?: 'stage' | 'category' }> = (p) => {
  const { exp } = pickOf(p);
  const series = p.by === 'category' ? p.intel.expensesByCategory : p.intel.expensesByStage;
  const chart = (kind: 'area' | 'columns') => () => <TimeChart label="Expense claims by month" series={series} kind={kind} {...exp} total="Total claimed" height={250} />;
  return (
    <ChartCard
      title={p.by === 'category' ? 'Claims by category, month by month' : 'Expense claims over time'}
      sub="By the month the money was spent"
      asTable={p.asTable}
      empty={series.length === 0 && 'No expense claims in this period.'}
      views={{ columns: chart('columns'), area: chart('area'), table: () => <SeriesTable names={exp.names} series={series} /> }}
    />
  );
};

const SEVERITY = [['critical', 'Critical', 'var(--status-danger)'], ['high', 'High', 'var(--chart-5)'], ['medium', 'Medium', 'var(--status-warning)'], ['low', 'Low', 'var(--chart-other)']] as const;

const AlertsCard: React.FC<{ dash: PayrollExpenseIntelV2Dashboard; counts: Record<string, number>; asTable: boolean; onOpen: () => void; onScan?: () => void; scanning: boolean }> = ({ dash, counts, asTable, onOpen, onScan, scanning }) => {
  const open = SEVERITY.reduce((s, [k]) => s + (counts[k] || 0), 0);
  const slices: Slice[] = SEVERITY.map(([key, name, color]) => ({ key, name, color, value: counts[key] || 0 })).filter((s) => s.value > 0);
  const whole = (n: number) => String(Math.round(n));
  if (!open) {
    return (
      <section className="atlas-card chart-card" aria-label="Alerts">
        <div className="chart-titles"><h2>Alerts</h2><p>Duplicate claims, sudden pay changes, missing bills</p></div>
        <div className="chart-empty" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <span>{dash.anomalies.length ? 'Nothing open right now. Every alert has been dealt with.' : 'No alerts so far.'}</span>
          {onScan && <button type="button" className="btn btn-outline btn-sm" disabled={scanning} onClick={onScan}><ScanSearch size={13} /> {scanning ? 'Checking…' : 'Check payroll and claims now'}</button>}
        </div>
      </section>
    );
  }
  return (
    <ChartCard
      title="Alerts" sub={`${plural(open, 'alert')} still open`} asTable={asTable}
      extra={<button type="button" className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} onClick={onOpen}>Review them</button>}
      views={{
        donut: () => <Donut label="Open alerts" slices={slices} center="open" format={whole} />,
        columns: () => <TimeChart label="Alerts found by month" kind="columns" format={whole} total="Alerts" height={210} ticks={dash.anomaly_trend.map((t) => monthShort(t.ym))} names={dash.anomaly_trend.map((t) => monthLong(t.ym))} series={SEVERITY.map(([key, name, color]) => ({ key, name, color, values: dash.anomaly_trend.map((t) => t[key]) })).filter((s) => s.values.some(Boolean))} />,
        table: () => <DataTable head={['Severity', 'Open']} rows={slices.map((s) => ({ key: s.key, color: s.color, cells: [s.name, s.value] }))} foot={['Total', open]} />,
      }}
    />
  );
};

export const OverviewPanel: React.FC<PanelProps & { counts: Record<string, number>; openAlerts: () => void; onScan?: () => void; scanning: boolean }> = (p) => {
  const { intel, dash, full, counts, asTable } = p;
  const { slices, value, paySpan, expSpan } = pickOf(p);
  const months = intel.payMonths;
  // The number tiles follow the picked month, or show the latest payroll.
  const at = p.month ? months.indexOf(p.month) : months.length - 1;
  const change = at > 0 && intel.gross[at - 1] ? ((intel.gross[at] - intel.gross[at - 1]) / intel.gross[at - 1]) * 100 : null;
  const perHead = intel.gross.map((g, i) => (intel.people[i] ? g / intel.people[i] : 0));
  const claims = value(intel.claims, intel.expMonths);
  const alerts = Object.values(counts).reduce((a, b) => a + b, 0);
  const waiting = intel.expensesByStage.find((s) => s.key === 'waiting');
  return (
    <div className="chart-stack">
      <div className="kpi-grid" style={{ marginBottom: 0 }}>
        {full && at >= 0 && months[at] && <StatTile label={`${monthLong(months[at])} payroll`} value={shortInr(intel.gross[at])} spark={intel.gross} at={at}
          note={change === null ? 'First payroll in this view' : `${change > 0 ? '▲' : change < 0 ? '▼' : ''} ${Math.abs(change).toFixed(1)}% from ${monthShort(months[at - 1])}${intel.unpaidMonths.includes(months[at]) ? ' · not paid yet' : ''}`} />}
        {full && at >= 0 && months[at] && <StatTile label="Average pay per person" value={shortInr(perHead[at])} spark={perHead} at={at} note={`${intel.people[at] === 1 ? '1 person' : `${intel.people[at]} people`} on payroll`} />}
        <StatTile label="Expense claims" value={shortInr(value(intel.claimed, intel.expMonths))} spark={intel.claimed} at={p.month ? intel.expMonths.indexOf(p.month) : undefined} color={CHART_COLORS[1]} note={`${plural(claims, 'claim')} · ${expSpan}`} />
        {!full && <StatTile label="Waiting for approval" value={shortInr(waiting ? value(waiting.values, intel.expMonths) : 0)} note={expSpan} />}
        <StatTile label="Still to pay back" value={shortInr(Number(dash.expenses.approved_unpaid_amount))} note={dash.expenses.overdue_reimbursements ? `${plural(dash.expenses.overdue_reimbursements, 'claim')} overdue` : 'Approved claims not paid yet'} />
        <StatTile label="Open alerts" value={String(alerts)} note={alerts ? `${counts.critical} critical, ${counts.high} high` : 'Nothing needs a look'} onClick={p.openAlerts} />
      </div>

      {full ? (
        <>
          <div className="chart-grid-main">
            <PayOverTime {...p} />
            <ShareCard title="Pay by department" sub={paySpan} head="Department" center="total pay" asTable={asTable} slices={slices(intel.grossByDepartment, months)} empty="No payroll in this period." {...pickable(p)} />
          </div>
          <div className="chart-grid-2">
            <ShareCard title="What salaries are made of" sub={value(intel.unpaidLeave, months) > 0 ? `${paySpan}, before ${shortInr(value(intel.unpaidLeave, months))} cut for unpaid leave` : paySpan} head="Part" center="in salaries" asTable={asTable} slices={slices(intel.payParts, months)} empty="No payroll in this period." />
            <ShareCard title="What people claim for" sub={expSpan} head="Category" center="claimed" asTable={asTable} slices={slices(intel.expensesByCategory, intel.expMonths)} empty="No expense claims in this period." />
          </div>
          <div className="chart-grid-main">
            <ExpensesOverTime {...p} />
            <AlertsCard dash={dash} counts={counts} asTable={asTable} onOpen={p.openAlerts} onScan={p.onScan} scanning={p.scanning} />
          </div>
        </>
      ) : (
        <>
          <div className="chart-grid-main">
            <ExpensesOverTime {...p} />
            <ShareCard title="What people claim for" sub={expSpan} head="Category" center="claimed" asTable={asTable} slices={slices(intel.expensesByCategory, intel.expMonths)} empty="No expense claims in this period." />
          </div>
          <AlertsCard dash={dash} counts={counts} asTable={asTable} onOpen={p.openAlerts} scanning={false} />
        </>
      )}
    </div>
  );
};

/* ---------- Payroll ---------- */

const signed = (n: number) => `${n > 0 ? '+' : ''}${inr(n)}`;

export const ComparisonCharts: React.FC<{ comparison: PayrollPeriodComparison; asTable: boolean }> = ({ comparison, asTable }) => {
  const a = comparison.period_a?.period ?? '';
  const b = comparison.period_b?.period ?? '';
  const bars = (list: Array<{ name: string; note?: string; diff: number }>): Slice[] => list.filter((d) => Math.round(d.diff) !== 0).sort((x, y) => y.diff - x.diff)
    .map((d) => ({ key: d.name + (d.note ?? ''), name: d.name, note: d.note, value: d.diff, color: d.diff > 0 ? CHART_COLORS[0] : CHART_COLORS[1] }));
  const depts = bars((comparison.department_deltas ?? []).map((d) => ({ name: d.department, diff: d.gross_diff })));
  const people = comparison.employee_deltas ?? [];
  const movers = bars(people.map((e) => ({ name: e.employee_name, note: e.movement === 'continuing' ? undefined : e.movement === 'joined' ? 'Joined' : 'Left', diff: e.gross_diff })));
  const top = [...movers].sort((x, y) => Math.abs(y.value) - Math.abs(x.value)).slice(0, 10).sort((x, y) => y.value - x.value);
  const same = <p className="chart-empty">Nothing changed between {a} and {b}.</p>;
  return (
    <div className="chart-grid-2">
      <ChartCard title="Change by department" sub={`${a} to ${b}`} asTable={asTable} views={{
        bars: () => (depts.length ? <Bars signed items={depts} /> : same),
        table: () => <DataTable head={['Department', a, b, 'Change']} rows={(comparison.department_deltas ?? []).map((d) => ({ key: d.department, cells: [d.department, inr(d.gross_a), inr(d.gross_b), signed(d.gross_diff)] }))} />,
      }} />
      <ChartCard title="Whose pay changed" sub={movers.length > top.length ? `The 10 biggest of ${movers.length} changes. The table has everyone.` : `${a} to ${b}`} asTable={asTable} views={{
        bars: () => (top.length ? <Bars signed items={top} /> : same),
        table: () => <DataTable head={['Person', 'Department', a, b, 'Change', 'Overtime change', 'Unpaid leave change']} rows={people.map((e, i) => ({ key: `${e.employee_name}-${i}`, cells: [<>{e.employee_name}{e.movement !== 'continuing' && <small> {e.movement === 'joined' ? 'Joined' : 'Left'}</small>}</>, e.department, inr(e.gross_a), inr(e.gross_b), signed(e.gross_diff), signed(e.ot_diff), signed(e.lop_diff)] }))} />,
      }} />
    </div>
  );
};

export const PayrollCharts: React.FC<PanelProps> = (p) => {
  const { intel, asTable } = p;
  const { slices, value, paySpan } = pickOf(p);
  const months = intel.payMonths;
  const deductions = slices(intel.grossParts, months).filter((s) => s.key !== 'Take-home');
  const reimbursed = value(intel.reimbursed, months);
  return (
    <>
      <PayOverTime {...p} />
      <div className="chart-grid-2">
        <ShareCard title="Where salaries go" sub={`${paySpan}${reimbursed ? `. Leaves out ${shortInr(reimbursed)} of claims paid with salary` : ''}`} head="Goes to" center="before deductions" asTable={asTable} slices={slices(intel.grossParts, months)} empty="No payroll in this period." />
        <ShareCard title="Deductions" sub={`${paySpan}. The company also pays ${shortInr(value(intel.employer, months))} on top for PF and ESI`} head="Deduction" center="taken off" asTable={asTable} slices={deductions} empty="Nothing was taken off in this period." barsFirst />
      </div>
    </>
  );
};

/* ---------- Expenses ---------- */

export const ExpenseCharts: React.FC<PanelProps & { ageing: Array<{ bucket: string; claims: number; amount: number }> }> = (p) => {
  const { intel, asTable, ageing } = p;
  const { slices, expSpan } = pickOf(p);
  const owed = ageing.some((b) => b.amount > 0);
  const ageName = (b: string) => b.replace('30+ days', 'Over 30 days');
  return (
    <>
      <div className="chart-grid-main">
        <ExpensesOverTime {...p} by="category" />
        <ShareCard title="Where claims stand" sub={expSpan} head="Status" center="claimed" asTable={asTable} slices={slices(intel.expensesByStage, intel.expMonths)} empty="No expense claims in this period." />
      </div>
      <div className="chart-grid-2">
        <ShareCard title="Claims by department" sub={expSpan} head="Department" center="claimed" asTable={asTable} slices={slices(intel.expensesByDepartment, intel.expMonths)} empty="No expense claims in this period." barsFirst {...pickable(p)} />
        <ChartCard title="How long people have waited to be paid back" sub="Approved claims not paid yet, by days since they were sent" asTable={asTable} empty={!owed && 'Nobody is waiting. Every approved claim has been paid.'} views={{
          columns: () => <TimeChart label="Unpaid claims by age" kind="columns" height={230} ticks={ageing.map((b) => ageName(b.bucket))} names={ageing.map((b) => `${ageName(b.bucket)} · ${plural(b.claims, 'claim')}`)} series={[one('To pay back', ageing.map((b) => Number(b.amount)))]} />,
          table: () => <DataTable head={['Waiting for', 'Claims', 'Amount']} rows={ageing.map((b) => ({ key: b.bucket, cells: [ageName(b.bucket), b.claims, inr(b.amount)] }))} foot={['Total', sum(ageing.map((b) => b.claims)), inr(sum(ageing.map((b) => Number(b.amount))))]} />,
        }} />
      </div>
    </>
  );
};

/* ---------- Cost ---------- */

export const CostCharts: React.FC<PanelProps> = (p) => {
  const { intel, full, asTable } = p;
  const { pay, slices, value, paySpan, expSpan } = pickOf(p);
  if (!full) {
    return <ShareCard title="Claims by category" sub={expSpan} head="Category" center="claimed" asTable={asTable} slices={slices(intel.expensesByCategory, intel.expMonths)} empty="No expense claims in this period." />;
  }
  const months = intel.payMonths;
  const cost = add(intel.gross, intel.employer);
  const perHead = intel.costByDepartment.map((s) => {
    const people = intel.peopleByDepartment.find((x) => x.key === s.key)?.values ?? [];
    const i = p.month ? months.indexOf(p.month) : -1;
    const [c, n] = p.month ? [s.values[i] ?? 0, people[i] ?? 0] : [sum(s.values), sum(people)];
    return { key: s.key, name: s.name, color: CHART_COLORS[0], value: n ? c / n : 0 };
  }).filter((s) => s.value > 0);
  const company = [one('Salaries', intel.gross), one('Company PF and ESI', intel.employer, CHART_COLORS[1])].filter((s) => s.values.some(Boolean));
  // Claims already paid with the salary are the same money, so they are counted once, as claims.
  const claims = value(intel.approved, intel.expMonths);
  const total = value(cost, months) + claims;
  const people = p.month ? value(intel.people, months) : Math.max(0, ...intel.people);
  return (
    <>
      <div className="kpi-grid" style={{ marginBottom: 0 }}>
        <StatTile label="Total people cost" value={shortInr(total)} note={p.month ? monthLong(p.month) : expSpan} />
        <StatTile label="Salaries" value={shortInr(value(intel.gross, months))} spark={intel.gross} at={p.month ? months.indexOf(p.month) : undefined} note={`${percent(value(intel.gross, months), total)} of the total`} />
        <StatTile label="Company PF and ESI" value={shortInr(value(intel.employer, months))} note="Paid on top of salaries" />
        <StatTile label="Approved expenses" value={shortInr(claims)} color={CHART_COLORS[1]} note={value(intel.reimbursed, months) > 0 ? `${shortInr(value(intel.reimbursed, months))} of it went out with salaries` : 'Counted once'} />
        <StatTile label="Most people on payroll" value={String(people)} note={paySpan} />
      </div>
      <div className="chart-grid-main">
        <ChartCard title="Salary cost over time" sub="Salaries plus what the company pays for PF and ESI" asTable={asTable} empty={months.length === 0 && 'No payroll has been run yet.'} views={{
          columns: () => <TimeChart label="Salary cost by month" kind="columns" series={company} {...pay} total="Total cost" />,
          line: () => <TimeChart label="Salary cost by month" kind="line" series={[one('Total cost', cost)]} {...pay} />,
          table: () => <SeriesTable names={pay.names} series={company} />,
        }} />
        <ShareCard title="Cost by department" sub={paySpan} head="Department" center="total cost" asTable={asTable} slices={slices(intel.costByDepartment, months)} empty="No payroll in this period." {...pickable(p)} />
      </div>
      <div className={intel.costByBranch.length > 1 ? 'chart-grid-2' : undefined}>
        <ChartCard title="Average monthly cost per person" sub={paySpan} asTable={asTable} empty={perHead.length === 0 && 'No payroll in this period.'} views={{
          bars: () => <Bars items={perHead} share={false} {...pickable(p)} />,
          table: () => <DataTable head={['Department', 'Per person, per month']} rows={perHead.map((s) => ({ key: s.key, cells: [s.name, inr(s.value)] }))} />,
        }} />
        {intel.costByBranch.length > 1 && <ShareCard title="Cost by branch" sub={paySpan} head="Branch" center="total cost" asTable={asTable} slices={slices(intel.costByBranch, months)} empty="No payroll in this period." barsFirst />}
      </div>
    </>
  );
};

export interface BudgetActual { id: string; period: string; department: string | null; branch: string | null; payroll_budget: number; expense_budget: number; payroll: number; expense: number }

export const BudgetCard: React.FC<{ rows: BudgetActual[]; full: boolean; asTable: boolean }> = ({ rows, full, asTable }) => {
  const where = (b: BudgetActual) => [b.department || 'Whole company', b.branch].filter(Boolean).join(', ');
  const line = (label: string, spent: number, budget: number) => {
    const over = spent > budget;
    const scale = Math.max(spent, budget, 1);
    return (
      <div className="budget-line">
        <span className="row"><span className="n">{label}</span><strong>{shortInr(spent)}</strong><em>of {shortInr(budget)}</em></span>
        <span className="track"><span className="fill" style={{ width: `${(spent / scale) * 100}%`, background: over ? 'var(--status-danger)' : CHART_COLORS[0] }} /><i style={{ left: `calc(${(budget / scale) * 100}% - 2px)` }} /></span>
        <small>{spent === 0 ? 'Nothing spent yet' : over ? `Over by ${shortInr(spent - budget)}` : `${shortInr(budget - spent)} left`}</small>
      </div>
    );
  };
  return (
    <ChartCard title="Budget against what was spent" sub="The dark mark is the budget" asTable={asTable} empty={rows.length === 0 && 'No budgets saved yet. Add one above.'} views={{
      bars: () => (
        <ul className="budget-list chart-bars">
          {rows.map((b) => <li key={b.id}><div><strong className="budget-name">{/^\d{4}-\d{2}$/.test(b.period) ? monthLong(b.period) : b.period} · {where(b)}</strong><div className="budget-pair">{full && line('Salaries', b.payroll, b.payroll_budget)}{line('Approved expenses', b.expense, b.expense_budget)}</div></div></li>)}
        </ul>
      ),
      table: () => <DataTable head={['Month', 'For', ...(full ? ['Salary budget', 'Salaries'] : []), 'Expense budget', 'Approved expenses']} rows={rows.map((b) => ({ key: b.id, cells: [b.period, where(b), ...(full ? [inr(b.payroll_budget), inr(b.payroll)] : []), inr(b.expense_budget), inr(b.expense)] }))} />,
    }} />
  );
};

/* ---------- Forecast ---------- */

export const ForecastCard: React.FC<{ intel: Intel; dash: PayrollExpenseIntelV2Dashboard; asTable: boolean }> = ({ intel, dash, asTable }) => {
  const past = intel.payMonths;
  if (!past.length) return null;
  const next = [1, 2, 3].map((i) => addMonths(past[past.length - 1], i));
  const months = [...past, ...next];
  const guess = Number(dash.forecast.next_month_payroll_est || 0);
  const series = [one('Payroll', [...intel.gross, ...next.map(() => guess)])];
  const chart = (kind: 'line' | 'columns') => () => <TimeChart label="Payroll with the estimate for the next three months" kind={kind} series={series} ticks={months.map(monthShort)} names={months.map(monthLong)} estimateFrom={past.length} height={280} />;
  return (
    <ChartCard title="Payroll and the next three months" sub="The dashed part is an estimate: the average of every payroll so far, for the whole company" asTable={asTable} views={{
      line: chart('line'),
      table: () => <DataTable head={['Month', 'Payroll', '']} rows={months.map((m, i) => ({ key: m, cells: [monthLong(m), inr(series[0].values[i]), i >= past.length ? 'Estimate' : 'Actual'] })).reverse()} />,
    }} />
  );
};
