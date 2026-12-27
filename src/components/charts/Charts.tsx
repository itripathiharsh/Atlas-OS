import React, { useEffect, useId, useRef, useState } from 'react';
import { AreaChart, BarChart3, BarChartHorizontal, Grid3x3, PieChart, Table2, TrendingUp, type LucideIcon } from 'lucide-react';
import { inr, niceTicks, percent, shortInr, type Series, type Slice } from './chartMath';

type Format = (n: number) => string;

/* ---------- Card with a chart / table switch ---------- */

export type ViewKind = 'line' | 'area' | 'columns' | 'donut' | 'bars' | 'heat' | 'table';
const VIEW: Record<ViewKind, [LucideIcon, string]> = {
  line: [TrendingUp, 'Line'], area: [AreaChart, 'Area'], columns: [BarChart3, 'Columns'], donut: [PieChart, 'Donut'], bars: [BarChartHorizontal, 'Bars'], heat: [Grid3x3, 'Heat map'], table: [Table2, 'Table'],
};

export const ChartCard: React.FC<{
  title: string;
  sub?: React.ReactNode;
  /** The ways to look at the same numbers. The first one shows first. */
  views: Partial<Record<ViewKind, () => React.ReactNode>>;
  /** Start on the table, for people who picked "Tables" for the whole page. */
  asTable?: boolean;
  extra?: React.ReactNode;
  empty?: string | false;
  className?: string;
}> = ({ title, sub, views, asTable, extra, empty, className = '' }) => {
  const kinds = Object.keys(views) as ViewKind[];
  const [picked, setPicked] = useState<{ view: ViewKind; forTable?: boolean } | null>(null);
  // The page-wide switch wins over an older choice on this card.
  const view = picked && picked.forTable === asTable && kinds.includes(picked.view) ? picked.view : asTable && kinds.includes('table') ? 'table' : kinds[0];
  return (
    <section className={`atlas-card chart-card ${className}`} aria-label={title}>
      <header className="chart-head">
        <div className="chart-titles">
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {!empty && kinds.length > 1 && (
          <div className="seg chart-views" role="group" aria-label={`How to show ${title}`}>
            {kinds.map((k) => {
              const [Icon, label] = VIEW[k];
              return <button key={k} type="button" aria-pressed={view === k} aria-label={label} title={label} onClick={() => setPicked({ view: k, forTable: asTable })}><Icon size={14} /></button>;
            })}
          </div>
        )}
      </header>
      {extra}
      {empty ? <p className="chart-empty">{empty}</p> : <div className="chart-body" key={view}>{views[view]?.()}</div>}
    </section>
  );
};

/* ---------- Small shared pieces ---------- */

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setW(Math.floor(el.clientWidth));
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** A column shape with rounded top corners only (or rounded bottom ones when it points down). */
const column = (x: number, y: number, w: number, h: number, round: boolean) => {
  const r = round ? Math.min(4, w / 2, h) : 0;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};

/* ---------- Over time: lines, filled areas or columns ---------- */

export const TimeChart: React.FC<{
  label: string;
  /** One label per point for the axis, and a longer one for the tooltip. */
  ticks: string[];
  names: string[];
  series: Series[];
  kind: 'line' | 'area' | 'columns';
  format?: Format;
  height?: number;
  /** Which point is picked, and what to do when someone clicks one. */
  selected?: number | null;
  onSelect?: (index: number) => void;
  /** From this point on the line is a guess, so it is dashed. */
  estimateFrom?: number;
  /** Extra line in the tooltip, for example "Not paid yet". */
  noteFor?: (index: number) => string | null;
  total?: string;
  /** False when the series are not parts of one total, such as pay before and after deductions. */
  stack?: boolean;
  /** What one point stands for, for the tooltip and screen readers. */
  unit?: string;
}> = ({ label, ticks, names, series, kind, format = shortInr, height = 260, selected = null, onSelect, estimateFrom, noteFor, total, stack = true, unit = 'month' }) => {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const grad = useId().replace(/:/g, '');
  const shown = series.filter((s) => !hidden.has(s.key));
  const n = ticks.length;
  const stacked = stack && kind !== 'line' && shown.length > 1;

  const totals = ticks.map((_, i) => shown.reduce((a, s) => a + s.values[i], 0));
  const all = stacked ? totals : shown.flatMap((s) => s.values);
  // A line may start above zero so small changes show, but never so close that a 1% change looks like a jump.
  // Columns and filled areas always start at zero.
  const top = all.length ? Math.max(...all) : 0;
  const low = all.length ? Math.min(...all) : 0;
  const room = kind === 'line' ? Math.max(0, Math.abs(top) * 0.12 - (top - low)) : 0;
  const axis = niceTicks(low - room, top + (kind === 'line' ? (top - low + room) * 0.08 : 0), kind !== 'line');
  const lo = axis[0];
  const hi = axis[axis.length - 1];

  const padL = Math.max(...axis.map((t) => format(t).length)) * 6.4 + 12;
  const endLabels = kind === 'line' && shown.length <= 2;
  const padR = endLabels ? 14 : 10;
  const padT = 14;
  const padB = 28;
  const plotW = Math.max(10, width - padL - padR);
  const plotH = height - padT - padB;
  const slot = plotW / Math.max(1, n);
  const cx = (i: number) => padL + slot * i + slot / 2;
  const y = (v: number) => padT + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 58))));
  const active = hover ?? null;

  const at = (e: React.PointerEvent | React.MouseEvent) => {
    const r = (e.currentTarget as Element).getBoundingClientRect();
    return Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left - padL) / slot)));
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setHover((h) => Math.max(0, Math.min(n - 1, (h ?? (e.key === 'ArrowRight' ? -1 : n)) + (e.key === 'ArrowRight' ? 1 : -1))));
    } else if ((e.key === 'Enter' || e.key === ' ') && hover !== null && onSelect) { e.preventDefault(); onSelect(hover); } else if (e.key === 'Escape') setHover(null);
  };

  const layers = shown.map((s, k) => {
    // In a stack each part starts where the ones below it end.
    const from = ticks.map((_, i) => (stacked ? shown.slice(0, k).reduce((sum, x) => sum + x.values[i], 0) : Math.max(lo, 0)));
    return { s, from, to: stacked ? s.values.map((v, i) => from[i] + v) : s.values };
  });
  const line = (v: number[], a = 0, b = v.length) => v.slice(a, b).map((p, i) => `${i ? 'L' : 'M'}${cx(i + a)},${y(p)}`).join('');
  const cut = estimateFrom ?? n;
  // Columns that are not parts of one total stand side by side.
  const beside = !stacked && shown.length > 1;
  const barW = beside ? Math.min(18, (slot * 0.66) / shown.length) : Math.min(34, slot * 0.56);
  const colX = (i: number, k: number) => (beside ? cx(i) - (shown.length * (barW + 2) - 2) / 2 + k * (barW + 2) : cx(i) - barW / 2);
  const tipLeft = active === null ? 0 : Math.max(0, Math.min(width - 226, cx(active) + (cx(active) > width / 2 ? -slot / 2 - 230 : slot / 2 + 4)));

  return (
    <div>
      <div ref={box} className="chart-plot" style={{ height }}>
        {width > 0 && n > 0 && (
          <svg
            width={width} height={height} role="img" tabIndex={0} aria-label={`${label}. Use the arrow keys to read each ${unit}.`}
            style={{ cursor: onSelect ? 'pointer' : undefined }}
            onPointerMove={(e) => setHover(at(e))} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)} onKeyDown={onKey}
            onClick={onSelect ? (e) => onSelect(at(e)) : undefined}
          >
            <defs>
              {shown.map((s, i) => (
                <linearGradient key={s.key} id={`${grad}-${i}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={stacked ? 0.55 : 0.34} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={stacked ? 0.28 : 0.02} />
                </linearGradient>
              ))}
            </defs>
            {selected !== null && selected >= 0 && <rect x={cx(selected) - slot / 2 + 2} y={padT - 6} width={Math.max(0, slot - 4)} height={plotH + 6} rx={10} className="chart-picked" />}
            {active !== null && active !== selected && <rect x={cx(active) - slot / 2 + 2} y={padT - 6} width={Math.max(0, slot - 4)} height={plotH + 6} rx={10} className="chart-hover" />}
            {axis.map((t) => (
              <g key={t}>
                <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} className={t === 0 ? 'chart-base' : 'chart-grid'} />
                <text x={padL - 8} y={y(t) + 3.5} textAnchor="end" className="chart-tick">{format(t)}</text>
              </g>
            ))}
            {ticks.map((t, i) => ((i % every === 0 && n - 1 - i >= every * 0.75) || i === n - 1) && (
              <text key={t} x={cx(i)} y={height - 8} textAnchor="middle" className={`chart-tick ${i === selected || i === active ? 'on' : ''}`}>{t}</text>
            ))}

            {kind === 'columns' ? layers.map(({ s, from, to }, k) => (
              <g key={s.key}>
                {to.map((v, i) => {
                  const h = y(from[i]) - y(v);
                  if (h <= 0) return null;
                  const isTop = !stacked || !layers.slice(k + 1).some((l) => l.to[i] > l.from[i]);
                  const gap = stacked && k > 0 && h > 3 ? 2 : 0;
                  return <path key={ticks[i]} className="chart-col" style={{ animationDelay: `${i * 45}ms`, transformOrigin: `0 ${y(Math.max(lo, 0))}px` }} d={column(colX(i, k), y(v), barW, Math.max(1.5, h - gap), isTop)} fill={s.color} opacity={(selected !== null && selected >= 0 && i !== selected) ? 0.4 : 1} />;
                })}
              </g>
            )) : (
              <>
                {kind === 'area' && layers.map(({ s, from, to }, i) => n > 1 && (
                  <path key={s.key} className="chart-fade" d={`${line(to)}${from.map((_, k) => `L${cx(n - 1 - k)},${y(from[n - 1 - k])}`).join('')}Z`} fill={`url(#${grad}-${i})`} />
                ))}
                {layers.map(({ s, to }) => (
                  <g key={s.key} fill="none" stroke={s.color} strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round">
                    <path className="chart-line" pathLength={1} d={line(to, 0, cut)} />
                    {cut < n && <path className="chart-fade" d={line(to, Math.max(0, cut - 1))} strokeDasharray="6 5" />}
                  </g>
                ))}
                {layers.map(({ s, to }) => to.map((v, i) => (n <= 13 || i === active || i === selected) && (
                  <circle key={`${s.key}-${ticks[i]}`} className="chart-dot" cx={cx(i)} cy={y(v)} r={i === active || i === selected ? 5.5 : 4} fill={i >= cut ? 'var(--surface-card)' : s.color} stroke={i >= cut ? s.color : 'var(--surface-card)'} strokeWidth={2} />
                )))}
                {endLabels && layers.map(({ s, to }) => <text key={s.key} x={Math.min(cx(cut - 1), width - 34)} y={y(to[cut - 1]) - 12} textAnchor="middle" className="chart-value">{format(to[cut - 1])}</text>)}
              </>
            )}
          </svg>
        )}
        {active !== null && width > 0 && (
          <div className="chart-tip" role="status" style={{ left: tipLeft, top: 4 }}>
            <div className="chart-tip-title">{names[active]}{active >= cut ? ' · estimate' : ''}</div>
            {(stacked ? [...shown].reverse() : shown).filter((s) => s.values[active] !== 0 || shown.length === 1).map((s) => (
              <div key={s.key} className="chart-tip-row"><i style={{ background: s.color }} /><strong>{format === shortInr ? inr(s.values[active]) : format(s.values[active])}</strong><span>{s.name}</span></div>
            ))}
            {total && shown.length > 1 && stack && <div className="chart-tip-row total"><i /><strong>{format === shortInr ? inr(totals[active]) : format(totals[active])}</strong><span>{total}</span></div>}
            {shown.every((x) => x.values[active] === 0) && <div className="chart-tip-note">Nothing this {unit}</div>}
            {noteFor?.(active) && <div className="chart-tip-note">{noteFor(active)}</div>}
          </div>
        )}
      </div>
      {series.length > 1 && (
        <div className="chart-legend">
          {series.map((s) => (
            <button
              key={s.key} type="button" aria-pressed={!hidden.has(s.key)} title={hidden.has(s.key) ? `Show ${s.name}` : `Hide ${s.name}`}
              onClick={() => setHidden((h) => { const next = new Set(h); if (next.has(s.key)) next.delete(s.key); else if (shown.length > 1) next.add(s.key); return next; })}
            ><i style={{ background: s.color }} />{s.name}</button>
          ))}
        </div>
      )}
      {kind === 'line' && lo > 0 && <p className="chart-foot">The scale starts at {format(lo)}, so small changes are easier to see.</p>}
    </div>
  );
};

/* ---------- Parts of a whole ---------- */

export const Donut: React.FC<{ label: string; slices: Slice[]; center: string; format?: Format; onPick?: (s: Slice) => void; pickHint?: string }> = ({ label, slices, center, format = shortInr, onPick, pickHint }) => {
  const [on, setOn] = useState<string | null>(null);
  const total = slices.reduce((a, s) => a + s.value, 0);
  const arcs = slices.map((s, i) => {
    const from = slices.slice(0, i).reduce((a, x) => a + x.value, 0) / (total || 1);
    return { s, from, to: from + s.value / (total || 1) };
  });
  const now = slices.find((s) => s.key === on);
  const R = 82;
  const C = 2 * Math.PI * R;
  const gap = slices.length > 1 ? 3 : 0;
  return (
    <div className="donut">
      <div className="donut-ring">
        <svg viewBox="0 0 212 212" role="img" aria-label={`${label}: ${slices.map((s) => `${s.name} ${percent(s.value, total)}`).join(', ')}`}>
          <circle cx={106} cy={106} r={R} fill="none" stroke="var(--chart-track)" strokeWidth={24} />
          <g transform="rotate(-90 106 106)">
            {arcs.map(({ s, from, to }, i) => (
              <circle
                key={s.key} className="donut-arc" cx={106} cy={106} r={R} fill="none" stroke={s.color}
                strokeWidth={on === s.key ? 32 : 24} opacity={on && on !== s.key ? 0.35 : 1}
                strokeDasharray={`${Math.max(1.5, (to - from) * C - gap)} ${C}`} strokeDashoffset={-from * C - gap / 2}
                style={{ animationDelay: `${i * 70}ms`, cursor: onPick ? 'pointer' : undefined }}
                onPointerEnter={() => setOn(s.key)} onPointerLeave={() => setOn(null)} onClick={onPick ? () => onPick(s) : undefined}
              />
            ))}
          </g>
        </svg>
        <div className="donut-mid" aria-hidden="true">
          <strong>{format(now ? now.value : total)}</strong>
          <span>{now ? `${now.name} · ${percent(now.value, total)}` : center}</span>
        </div>
      </div>
      <ul className="donut-list">
        {slices.map((s) => {
          const inner = <><i style={{ background: s.color }} /><span className="n">{s.name}{s.note && <small>{s.note}</small>}</span><strong>{format(s.value)}</strong><em>{percent(s.value, total)}</em></>;
          const over = { onPointerEnter: () => setOn(s.key), onPointerLeave: () => setOn(null) };
          return <li key={s.key} className={on === s.key ? 'on' : ''}>{onPick
            ? <button type="button" title={pickHint} {...over} onFocus={() => setOn(s.key)} onBlur={() => setOn(null)} onClick={() => onPick(s)}>{inner}</button>
            : <div {...over}>{inner}</div>}</li>;
        })}
      </ul>
    </div>
  );
};

/** Ranked bars. With `signed`, bars grow left or right of the middle to show a fall or a rise. */
export const Bars: React.FC<{ items: Slice[]; format?: Format; signed?: boolean; share?: boolean; /** Keep the order given, for steps in time. */ inOrder?: boolean; onPick?: (s: Slice) => void; pickHint?: string }> = ({ items, format = shortInr, signed, share = true, inOrder, onPick, pickHint }) => {
  const max = Math.max(1e-9, ...items.map((s) => Math.abs(s.value)));
  const total = items.reduce((a, s) => a + s.value, 0);
  const list = signed || inOrder ? items : [...items].sort((a, b) => b.value - a.value);
  return (
    <ul className="chart-bars">
      {list.map((s, i) => {
        const w = (Math.abs(s.value) / max) * (signed ? 50 : 100);
        const inner = (
          <>
            <span className="row"><span className="n">{s.name}{s.note && <small>{s.note}</small>}</span><strong>{signed && s.value > 0 ? '+' : ''}{format(s.value)}</strong>{!signed && share && <em>{percent(s.value, total)}</em>}</span>
            <span className={`track ${signed ? 'signed' : ''}`}><span className={`fill ${s.value ? '' : 'none'}`} style={{ width: `${w}%`, marginLeft: signed ? `${s.value < 0 ? 50 - w : 50}%` : 0, background: s.color, animationDelay: `${i * 50}ms` }} /></span>
          </>
        );
        return <li key={s.key}>{onPick ? <button type="button" title={pickHint} onClick={() => onPick(s)}>{inner}</button> : <div>{inner}</div>}</li>;
      })}
    </ul>
  );
};

/* ---------- Heat map: darker means more ---------- */

export const HeatMap: React.FC<{ ticks: string[]; names: string[]; series: Series[]; format?: Format; selected?: number | null; onSelect?: (i: number) => void }> = ({ ticks, names, series, format = shortInr, selected = null, onSelect }) => {
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  return (
    <div className="heat-wrap" tabIndex={0} role="group" aria-label="Heat map">
      <table className="heat">
        <thead><tr><th />{ticks.map((t, i) => <th key={t} scope="col" className={i === selected ? 'on' : ''}>{onSelect ? <button type="button" onClick={() => onSelect(i)}>{t}</button> : t}</th>)}</tr></thead>
        <tbody>
          {series.map((s) => (
            <tr key={s.key}>
              <th scope="row">{s.name}</th>
              {s.values.map((v, i) => {
                const p = v / max;
                return <td key={ticks[i]} title={`${s.name}, ${names[i]}: ${format === shortInr ? inr(v) : format(v)}`} className={p > 0.72 ? 'deep' : ''} style={{ background: v ? `color-mix(in oklab, var(--heat-deep) ${Math.round(10 + p * 90)}%, var(--heat-light))` : 'var(--chart-track)' }}>{v ? format(v) : '–'}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="heat-scale"><span>Less</span><i /><span>More</span></div>
    </div>
  );
};

/* ---------- Tables ---------- */

export const DataTable: React.FC<{ head: string[]; rows: Array<{ key: string; color?: string; cells: React.ReactNode[] }>; foot?: React.ReactNode[] }> = ({ head, rows, foot }) => (
  <div className="chart-table-wrap" tabIndex={0} role="group" aria-label="Table">
    <table className="chart-table">
      <thead><tr>{head.map((h, i) => <th key={`${h}-${i}`} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}>{r.cells.map((c, i) => (i === 0 ? <th key={i} scope="row">{r.color && <i style={{ background: r.color }} />}{c}</th> : <td key={i}>{c}</td>))}</tr>)}</tbody>
      {foot && <tfoot><tr>{foot.map((c, i) => (i === 0 ? <th key={i} scope="row">{c}</th> : <td key={i}>{c}</td>))}</tr></tfoot>}
    </table>
  </div>
);

/** Months down the side, one column per series, and a total. */
export const SeriesTable: React.FC<{ names: string[]; series: Series[]; format?: Format; total?: boolean; unit?: string; foot?: boolean }> = ({ names, series, format = inr, total = true, unit = 'Month', foot = true }) => {
  const showTotal = total && series.length > 1;
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  return (
    <DataTable
      head={[unit, ...series.map((s) => s.name), ...(showTotal ? ['Total'] : [])]}
      rows={names.map((m, i) => ({ key: m, cells: [m, ...series.map((s) => format(s.values[i])), ...(showTotal ? [<strong key="t">{format(sum(series.map((s) => s.values[i])))}</strong>] : [])] })).reverse()}
      foot={!foot ? undefined : [`All ${unit.toLowerCase()}s`, ...series.map((s) => format(sum(s.values))), ...(showTotal ? [format(sum(series.map((s) => sum(s.values))))] : [])]}
    />
  );
};

export const SliceTable: React.FC<{ head: string; slices: Slice[]; format?: Format; unit?: string }> = ({ head, slices, format = inr, unit = 'Amount' }) => {
  const total = slices.reduce((a, s) => a + s.value, 0);
  return <DataTable head={[head, unit, 'Share']} rows={slices.map((s) => ({ key: s.key, color: s.color, cells: [<>{s.name}{s.note && <small> {s.note}</small>}</>, format(s.value), percent(s.value, total)] }))} foot={['Total', format(total), '100%']} />;
};

/* ---------- Number tile with a tiny line ---------- */

/** `at` is the point the tile is about; without it, the latest one. */
export const Sparkline: React.FC<{ values: number[]; color?: string; at?: number }> = ({ values, color = 'var(--chart-1)', at }) => {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  const pts = values.map((v, i) => [4 + (i / (values.length - 1)) * 72, 22 - ((v - lo) / span) * 17] as const);
  const dot = pts[at ?? pts.length - 1] ?? pts[pts.length - 1];
  return (
    <svg className="spark" viewBox="0 0 80 26" aria-hidden="true">
      <path d={pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')} fill="none" stroke="var(--text-muted)" strokeOpacity={0.6} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={dot[0]} cy={dot[1]} r={3.2} fill={color} />
    </svg>
  );
};

export const StatTile: React.FC<{ label: string; value: string; note?: React.ReactNode; spark?: number[]; at?: number; color?: string; onClick?: () => void }> = ({ label, value, note, spark, at, color, onClick }) => {
  const inner = <><span className="kpi-label">{label}</span><span className="stat-row"><span className="kpi-value">{value}</span>{spark && <Sparkline values={spark} color={color} at={at} />}</span>{note && <span className="kpi-meta">{note}</span>}</>;
  return onClick ? <button type="button" className="kpi-card stat-tile" onClick={onClick}>{inner}</button> : <div className="kpi-card stat-tile">{inner}</div>;
};
