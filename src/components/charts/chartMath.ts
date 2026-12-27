/** Numbers, colours and pivots shared by the charts. No React, so it is easy to test. */

export interface Series { key: string; name: string; color: string; values: number[] }
export interface Slice { key: string; name: string; value: number; color: string; note?: string }

/**
 * Seven colours that stay tellable apart for colour-blind readers, in this order (checked in light and dark).
 * Never add an eighth: the rest goes into "Other".
 */
export const CHART_COLORS = [1, 2, 3, 4, 5, 6, 7].map((n) => `var(--chart-${n})`);
export const OTHER_COLOR = 'var(--chart-other)';
export const OTHER = 'Other';

export const inr = (n: number) => `${n < 0 ? '−' : ''}₹${Math.abs(Math.round(n || 0)).toLocaleString('en-IN')}`;

/** ₹27.01 L, ₹1.2 Cr, ₹9,320 */
export const shortInr = (n: number) => {
  const v = Math.abs(n || 0);
  const sign = n < 0 ? '−' : '';
  const trim = (x: number, d: number) => String(Number(x.toFixed(d)));
  if (v >= 1e7) return `${sign}₹${trim(v / 1e7, 2)} Cr`;
  if (v >= 1e5) return `${sign}₹${trim(v / 1e5, 2)} L`;
  return `${sign}₹${Math.round(v).toLocaleString('en-IN')}`;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthShort = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym} ’${ym.slice(2, 4)}`;
export const monthLong = (ym: string) => `${FULL[Number(ym.slice(5, 7)) - 1] ?? ym} ${ym.slice(0, 4)}`;
export const addMonths = (ym: string, n: number) => {
  const t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

/** Round axis values that cover min to max. With fromZero the axis starts at nothing, as bars and filled areas must. */
export function niceTicks(min: number, max: number, fromZero = true, count = 4): number[] {
  let lo = fromZero ? Math.min(0, min) : min;
  let hi = fromZero ? Math.max(0, max) : max;
  if (hi === lo) { hi = hi === 0 ? 1 : hi + Math.abs(hi) * 0.1; if (!fromZero) lo -= Math.abs(lo) * 0.1; }
  const raw = (hi - lo) / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * pow >= raw * 0.999) ?? 10) * pow;
  const out: number[] = [];
  const first = Math.floor(lo / step + 1e-9);
  const last = Math.ceil(hi / step - 1e-9);
  for (let i = first; i <= last; i += 1) out.push(Number((i * step).toPrecision(12)));
  return out;
}

/** The last `count` months up to `end`, without the empty months before the first one that has data. */
export function monthsToShow(withData: string[], end: string, count: number): string[] {
  const all = Array.from({ length: count }, (_, i) => addMonths(end, i - count + 1));
  const first = all.findIndex((m) => withData.includes(m));
  return first < 0 ? all.slice(-1) : all.slice(first);
}

/** Gives every name its own colour, biggest first, once. Filtering later never changes a name's colour. */
export function colorsFor(totals: Array<{ name: string; value: number }>): Map<string, string> {
  const sum = new Map<string, number>();
  for (const t of totals) sum.set(t.name, (sum.get(t.name) ?? 0) + t.value);
  const names = [...sum].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n);
  const room = names.length > CHART_COLORS.length ? CHART_COLORS.length - 1 : CHART_COLORS.length;
  return new Map(names.map((n, i) => [n, i < room ? CHART_COLORS[i] : OTHER_COLOR]));
}

/** Adds rows up by name (small names share "Other") for each month. */
export function pivot<T extends { ym: string }>(rows: T[], months: string[], nameOf: (r: T) => string, valueOf: (r: T) => number, colors: Map<string, string>): Series[] {
  const out = new Map<string, Series>();
  for (const [name, color] of colors) {
    const key = color === OTHER_COLOR ? OTHER : name;
    if (!out.has(key)) out.set(key, { key, name: key, color, values: months.map(() => 0) });
  }
  for (const r of rows) {
    const i = months.indexOf(r.ym);
    if (i < 0) continue;
    const name = nameOf(r);
    const s = out.get((colors.get(name) ?? OTHER_COLOR) === OTHER_COLOR ? OTHER : name);
    if (s) s.values[i] += Number(valueOf(r) || 0);
  }
  return [...out.values()].filter((s) => s.values.some((v) => v !== 0));
}

/** One slice per series: one month, or every month added up. */
export const slicesOf = (series: Series[], monthIndex: number | null): Slice[] => series
  .map((s) => ({ key: s.key, name: s.name, color: s.color, value: monthIndex === null ? s.values.reduce((a, b) => a + b, 0) : s.values[monthIndex] ?? 0 }))
  .filter((s) => s.value > 0);

export const percent = (part: number, whole: number) => {
  if (!whole) return '0%';
  const p = (part / whole) * 100;
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
};
