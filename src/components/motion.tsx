import React, { useEffect, useRef, useState } from 'react';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** A number that slides quickly to its new value when it changes, and is simply there the first time. */
export const CountUp: React.FC<{
  value: number;
  duration?: number;
  format?: (n: number) => string;
  decimals?: number;
}> = ({ value, duration = 280, format, decimals = 0 }) => {
  const numericValue = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [display, setDisplay] = useState(numericValue);
  const fromRef = useRef(numericValue);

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

/** Progress ring. In a page header it takes the header's ink; anywhere else, the accent. */
export const ProgressRing: React.FC<{
  value: number; // 0–100
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: React.ReactNode;
}> = ({ value, size = 64, stroke = 6, color = 'var(--ring-color, var(--kesar-500))', track = 'var(--ring-track, var(--surface-sunken))', children }) => {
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
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.4s cubic-bezier(0.22, 1, 0.36, 1)' }}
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
