import React from 'react';

interface AtlasLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  /** 'dark' = placed on a dark surface; 'light' = on a map colour, always ink; 'auto' follows the theme. */
  theme?: 'dark' | 'light' | 'auto';
  className?: string;
  onClick?: () => void;
}

const SIZES = {
  sm: { box: 26, fontSize: 19, gap: 9 },
  md: { box: 32, fontSize: 23, gap: 11 },
  lg: { box: 40, fontSize: 29, gap: 13 },
  xl: { box: 52, fontSize: 38, gap: 16 },
};

/** The Atlas mark: a flat ink "A" on a map-yellow tile. The favicon in index.html is the same drawing. */
export const AtlasMark: React.FC<{ size?: number }> = ({ size = 32 }) => (
  <svg className="atlas-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ flexShrink: 0, display: 'block' }}>
    <rect width="32" height="32" rx="4" fill="#FFD54A" />
    <path d="M12.9 5.5h6.2L27 26.5h-5.7l-1.4-4.1h-7.8l-1.4 4.1H5Zm.7 12.5h4.8L16 10.9Z" fill="#14222B" />
  </svg>
);

export const AtlasLogo: React.FC<AtlasLogoProps> = ({ size = 'md', showWordmark = true, theme = 'auto', className = '', onClick }) => {
  const config = SIZES[size];
  const content = (
    <>
      <AtlasMark size={config.box} />
      {showWordmark && (
        <span
          style={{
            fontSize: config.fontSize,
            fontWeight: 780,
            fontStretch: '116%',
            letterSpacing: '-0.02em',
            color: theme === 'dark' ? '#FFFFFF' : theme === 'light' ? 'var(--ink)' : 'var(--text-primary)',
            lineHeight: 1,
          }}
        >
          Atlas
        </span>
      )}
    </>
  );
  const style: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: config.gap, userSelect: 'none' };

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`atlas-brand-lockup ${className}`}
        style={{ ...style, background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }}
        aria-label="Atlas home"
      >
        {content}
      </button>
    );
  }
  return (
    <div className={`atlas-brand-lockup ${className}`} style={style}>
      {content}
    </div>
  );
};

export default AtlasLogo;
