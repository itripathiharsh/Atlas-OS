import React from 'react';

const fmtShort = (n: number) => {
  const v = Number(n || 0);
  if (Math.abs(v) >= 10000000) return `₹${(v / 10000000).toFixed(1)}Cr`;
  if (Math.abs(v) >= 100000) return `₹${(v / 100000).toFixed(1)}L`;
  if (Math.abs(v) >= 1000) return `₹${(v / 1000).toFixed(0)}k`;
  return `₹${v.toFixed(0)}`;
};

export const PayrollExpenseTrendChart: React.FC<{
  data: Array<{ period: string; payroll: number; expense: number }>;
  showPayroll?: boolean;
}> = ({ data, showPayroll = true }) => {
  if (!data.length) {
    return <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: '24px 0', textAlign: 'center' }}>No monthly payroll or expense records yet.</div>;
  }
  const w = 640;
  const h = 210;
  const padL = 54;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxVal = Math.max(1, ...data.flatMap((d) => (showPayroll ? [d.payroll, d.expense] : [d.expense])));
  const slotW = plotW / Math.max(1, data.length);
  const barW = Math.min(28, slotW * (showPayroll ? 0.3 : 0.45));

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', minWidth: 360, height: 'auto', display: 'block' }} role="img" aria-label="Monthly payroll and expense trend chart">
        {[0, 0.5, 1].map((t) => {
          const y = padT + plotH * (1 - t);
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="var(--border-subtle)" strokeDasharray={t === 0 ? undefined : '3 3'} />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="var(--text-muted)">
                {fmtShort(maxVal * t)}
              </text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const cx = padL + slotW * i + slotW / 2;
          const pH = (d.payroll / maxVal) * plotH;
          const eH = (d.expense / maxVal) * plotH;
          return (
            <g key={d.period}>
              {showPayroll && (
                <rect x={cx - barW - 2} y={padT + plotH - pH} width={barW} height={Math.max(2, pH)} rx={4} fill="var(--kesar-500)">
                  <title>{`${d.period} Payroll: ₹${Number(d.payroll).toLocaleString('en-IN')}`}</title>
                </rect>
              )}
              <rect
                x={showPayroll ? cx + 2 : cx - barW / 2}
                y={padT + plotH - eH}
                width={barW}
                height={Math.max(2, eH)}
                rx={4}
                fill="#2DD4BF"
              >
                <title>{`${d.period} Expense: ₹${Number(d.expense).toLocaleString('en-IN')}`}</title>
              </rect>
              <text x={cx} y={h - 10} textAnchor="middle" fontSize="10" fill="var(--text-muted)">
                {d.period}
              </text>
            </g>
          );
        })}
      </svg>
      <div style={{ display: 'flex', gap: 14, justifyContent: 'center', fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4 }}>
        {showPayroll && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 9, height: 9, borderRadius: 2, background: 'var(--kesar-500)' }} /> Payroll Gross
          </span>
        )}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 9, height: 9, borderRadius: 2, background: '#2DD4BF' }} /> Expense Claims
        </span>
      </div>
    </div>
  );
};

export const HorizontalBarChart: React.FC<{
  items: Array<{ label: string; value: number; meta?: string }>;
  color?: string;
  emptyText?: string;
}> = ({ items, color = 'var(--kesar-500)', emptyText = 'No records available.' }) => {
  if (!items.length) {
    return <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: '12px 0' }}>{emptyText}</div>;
  }
  const max = Math.max(1, ...items.map((it) => Number(it.value || 0)));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      {items.map((it) => {
        const pct = Math.max(2, Math.min(100, (Number(it.value || 0) / max) * 100));
        return (
          <div key={it.label} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', gap: 8 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {it.label}
                {it.meta ? <span style={{ color: 'var(--text-muted)', marginLeft: 5 }}>{it.meta}</span> : null}
              </span>
              <strong className="tabular-nums">₹{Number(it.value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</strong>
            </div>
            <div style={{ width: '100%', height: 7, borderRadius: 999, background: 'color-mix(in oklab, var(--text-primary) 8%, transparent)', overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', borderRadius: 999, background: color, transition: 'width 0.35s ease' }} />
            </div>
          </div>
        );
      })}
    </div>
  );
};

const COMP_COLORS = ['#FF8A3D', '#2DD4BF', '#60A5FA', '#FBBF24', '#A78BFA', '#F472B6'];

export const SalaryComponentStackedBar: React.FC<{
  items: Array<{ label: string; amount: number }>;
}> = ({ items }) => {
  const nonZero = items.filter((it) => Number(it.amount || 0) > 0);
  const total = nonZero.reduce((s, it) => s + Number(it.amount || 0), 0);
  if (total <= 0) {
    return <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: '12px 0' }}>No salary component records available.</div>;
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', width: '100%', height: 18, borderRadius: 8, overflow: 'hidden', background: 'var(--surface-sunken)' }} role="img" aria-label="Salary component distribution">
        {nonZero.map((it, idx) => (
          <div
            key={it.label}
            title={`${it.label}: ₹${Number(it.amount).toLocaleString('en-IN')} (${((it.amount / total) * 100).toFixed(1)}%)`}
            style={{ width: `${(it.amount / total) * 100}%`, background: COMP_COLORS[idx % COMP_COLORS.length] }}
          />
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 6 }}>
        {nonZero.map((it, idx) => (
          <div key={it.label} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.74rem' }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: COMP_COLORS[idx % COMP_COLORS.length], flexShrink: 0 }} />
            <span style={{ color: 'var(--text-secondary)' }}>{it.label}</span>
            <strong className="tabular-nums" style={{ marginLeft: 'auto' }}>{((it.amount / total) * 100).toFixed(0)}%</strong>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ReimbursementAgeingChart: React.FC<{
  buckets: Array<{ bucket: string; claims: number; amount: number }>;
}> = ({ buckets }) => {
  const colors = ['#2DD4BF', '#60A5FA', '#FBBF24', '#F87171'];
  const max = Math.max(1, ...buckets.map((b) => Number(b.amount || 0)));
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10 }}>
      {buckets.map((b, i) => {
        const pct = b.amount > 0 ? Math.max(8, (b.amount / max) * 100) : 0;
        return (
          <div key={b.bucket} className="atlas-card" style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{b.bucket}</div>
            <div className="tabular-nums" style={{ fontSize: '1rem', fontWeight: 700 }}>{fmtShort(b.amount)}</div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{b.claims} claim{b.claims === 1 ? '' : 's'}</div>
            <div style={{ height: 5, borderRadius: 999, background: 'color-mix(in oklab, var(--text-primary) 8%, transparent)', overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', background: colors[i % colors.length] }} />
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const AnomalySeverityBars: React.FC<{
  counts: { critical: number; high: number; medium: number; low: number };
}> = ({ counts }) => {
  const rows: Array<[string, number, string]> = [
    ['Critical', counts.critical, '#EF4444'],
    ['High', counts.high, '#F97316'],
    ['Medium', counts.medium, '#FBBF24'],
    ['Low', counts.low, '#60A5FA'],
  ];
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {rows.map(([label, count, color]) => (
        <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.78rem' }}>
          <span style={{ width: 56, color: 'var(--text-secondary)' }}>{label}</span>
          <div style={{ flex: 1, height: 8, borderRadius: 999, background: 'color-mix(in oklab, var(--text-primary) 8%, transparent)', overflow: 'hidden' }}>
            <div style={{ width: `${count > 0 ? Math.max(6, (count / max) * 100) : 0}%`, height: '100%', borderRadius: 999, background: color }} />
          </div>
          <strong className="tabular-nums" style={{ width: 24, textAlign: 'right' }}>{count}</strong>
        </div>
      ))}
    </div>
  );
};

export const AnomalyTrendChart: React.FC<{
  data: Array<{ ym: string; critical: number; high: number; medium: number; low: number }>;
}> = ({ data }) => {
  if (!data.length) {
    return <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: '12px 0' }}>No anomaly history recorded yet.</div>;
  }
  const max = Math.max(1, ...data.map((d) => d.critical + d.high + d.medium + d.low));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {data.map((d) => {
        const total = d.critical + d.high + d.medium + d.low;
        return (
          <div key={d.ym} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.76rem' }}>
            <span className="tabular-nums" style={{ width: 62, color: 'var(--text-muted)' }}>{d.ym}</span>
            <div style={{ flex: 1, height: 10, borderRadius: 999, background: 'color-mix(in oklab, var(--text-primary) 8%, transparent)', overflow: 'hidden', display: 'flex' }}>
              {d.critical > 0 && <div title={`Critical: ${d.critical}`} style={{ width: `${(d.critical / max) * 100}%`, background: '#EF4444' }} />}
              {d.high > 0 && <div title={`High: ${d.high}`} style={{ width: `${(d.high / max) * 100}%`, background: '#F97316' }} />}
              {d.medium > 0 && <div title={`Medium: ${d.medium}`} style={{ width: `${(d.medium / max) * 100}%`, background: '#FBBF24' }} />}
              {d.low > 0 && <div title={`Low: ${d.low}`} style={{ width: `${(d.low / max) * 100}%`, background: '#60A5FA' }} />}
            </div>
            <strong className="tabular-nums" style={{ width: 28, textAlign: 'right' }}>{total}</strong>
          </div>
        );
      })}
    </div>
  );
};
