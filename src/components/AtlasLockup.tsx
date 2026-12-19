import React, { useId } from 'react';
import { ByHVT } from './ByHVT';

/**
 * Atlas brand lockup: the "A" peak | atlas wordmark, signed "by HVT" underneath —
 * the product leads, the maker's mark sits under it like an artist's signature.
 */
export const AtlasLockup: React.FC<{ height?: number; className?: string }> = ({ height = 64, className = '' }) => {
  const gid = useId().replace(/:/g, '');
  return (
    <span className={`atlas-lockup ${className}`} style={{ ['--lk' as string]: `${height}px` } as React.CSSProperties}>
      <svg className="atlas-lockup-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={`lk-${gid}`} x1="6" y1="6" x2="26" y2="27" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFB070" />
            <stop offset="0.5" stopColor="#F26B1D" />
            <stop offset="1" stopColor="#E5487A" />
          </linearGradient>
        </defs>
        <path d="M16 4.5 26.5 27h-5.1L16 14.6 10.6 27H5.5Z" fill={`url(#lk-${gid})`} />
        <path d="M11.9 22.4h8.2" stroke="#0B0A0D" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <span className="atlas-lockup-rule" aria-hidden="true" />
      <span className="atlas-lockup-word">
        <span className="atlas-lockup-name">atlas</span>
        <span className="atlas-lockup-sign">
          <ByHVT height={Math.round(height * 0.5)} />
        </span>
      </span>
    </span>
  );
};
