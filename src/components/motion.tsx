import React, { useEffect, useRef, useState } from 'react';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Animates a number from its previous value to `value` with an ease-out curve. */
export const CountUp: React.FC<{
  value: number;
  duration?: number;
  format?: (n: number) => string;
  decimals?: number;
}> = ({ value, duration = 900, format, decimals = 0 }) => {
  const numericValue = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [display, setDisplay] = useState(prefersReducedMotion() ? numericValue : 0);
  const fromRef = useRef(0);

  useEffect(() => {
    if (prefersReducedMotion()) {
      fromRef.current = numericValue;
      setDisplay(numericValue);
      return;
    }
    const from = fromRef.current;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      setDisplay(from + (numericValue - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = numericValue;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [numericValue, duration]);

  const safeDisplay = Number.isFinite(display) ? display : numericValue;
  const rounded = Number(safeDisplay.toFixed(decimals));
  return <>{format ? format(rounded) : rounded.toLocaleString('en-IN', { maximumFractionDigits: decimals })}</>;
};

/** SVG progress ring with an animated sweep. */
export const ProgressRing: React.FC<{
  value: number; // 0–100
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: React.ReactNode;
}> = ({ value, size = 64, stroke = 6, color = 'url(#atlas-ring-grad)', track = 'var(--surface-sunken)', children }) => {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const [offset, setOffset] = useState(c);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOffset(c - (Math.max(0, Math.min(100, value)) / 100) * c));
    return () => cancelAnimationFrame(id);
  }, [value, c]);
  return (
    <span style={{ position: 'relative', width: size, height: size, display: 'inline-grid', placeItems: 'center', flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)', position: 'absolute', inset: 0 }} aria-hidden="true">
        <defs>
          <linearGradient id="atlas-ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FF8A3D" />
            <stop offset="100%" stopColor="#E5487A" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 1.1s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <span style={{ position: 'relative', textAlign: 'center', lineHeight: 1.1 }}>{children}</span>
    </span>
  );
};

/** Live ticking clock in IST. */
export function useISTClock(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function formatISTTime(d: Date, withSeconds = false) {
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(d);
}

/**
 * Installs a single delegated pointer listener that feeds --mx/--my to any
 * `.kpi-card` / `.spotlight` under the cursor (drives the CSS spotlight glow).
 */
export function installSpotlight() {
  if (typeof window === 'undefined' || prefersReducedMotion()) return;
  window.addEventListener(
    'pointermove',
    (e) => {
      const el = (e.target as HTMLElement | null)?.closest?.('.kpi-card, .spotlight') as HTMLElement | null;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      el.style.setProperty('--my', `${e.clientY - rect.top}px`);
    },
    { passive: true }
  );
}
