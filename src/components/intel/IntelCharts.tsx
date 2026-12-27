import React from 'react';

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
