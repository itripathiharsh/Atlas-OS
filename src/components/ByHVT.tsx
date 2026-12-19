import React from 'react';

/**
 * The maker's mark — Harsh Vardhan Tripathi's "by HVT" signature, as on harshdev.pages.dev.
 * Drawn as a CSS mask so the stroke takes the surrounding text colour in light and dark themes;
 * the full stop is the saffron dot from the original artwork.
 */
export const HVT_SITE = 'https://harshdev.pages.dev/';

interface ByHVTProps {
  /** Rendered height of the signature in px (width follows the artwork's 991:400 ratio). */
  height?: number;
  /** Wrap in a link to the maker's site. */
  link?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const ByHVT: React.FC<ByHVTProps> = ({ height = 22, link = true, className = '', style }) => {
  const mark = (
    <span className={`by-hvt ${className}`} style={{ height, width: (height * 991) / 400, ...style }} role="img" aria-label="by HVT">
      <span className="by-hvt-stroke" aria-hidden />
      <span className="by-hvt-dot" aria-hidden />
    </span>
  );
  if (!link) return mark;
  return (
    <a className="by-hvt-link" href={HVT_SITE} target="_blank" rel="noreferrer" title="Made by Harsh Vardhan Tripathi">
      {mark}
    </a>
  );
};
