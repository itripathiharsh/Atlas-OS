import React, { useId } from 'react';

interface AtlasLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  showBadge?: boolean;
  /** 'dark' = placed on a dark surface (white wordmark); 'light' = on light surface; 'auto' follows theme ink. */
  theme?: 'dark' | 'light' | 'auto';
  className?: string;
  onClick?: () => void;
}

const SIZES = {
  sm: { box: 30, icon: 17, radius: 9, fontSize: 17, gap: 9 },
  md: { box: 36, icon: 20, radius: 11, fontSize: 20, gap: 10 },
  lg: { box: 46, icon: 26, radius: 13, fontSize: 25, gap: 12 },
  xl: { box: 58, icon: 32, radius: 16, fontSize: 32, gap: 14 },
};

/** The Atlas mark: an "A" peak with a saffron→gulabi sunrise gradient on an ink tile. */
export const AtlasMark: React.FC<{ size?: number; radius?: number; iconSize?: number }> = ({ size = 36, radius = 11, iconSize = 20 }) => {
  const gid = useId().replace(/:/g, '');
  return (
    <span
      className="atlas-mark"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: 'linear-gradient(160deg, #26262C 0%, #121214 100%)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14), 0 1px 2px rgba(0,0,0,0.2), 0 6px 16px -6px rgba(242,107,29,0.55)',
      }}
    >
      <svg width={iconSize} height={iconSize} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={`a-${gid}`} x1="6" y1="6" x2="26" y2="27" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFB070" />
            <stop offset="0.5" stopColor="#F26B1D" />
            <stop offset="1" stopColor="#E5487A" />
          </linearGradient>
        </defs>
        <path d="M16 4.5 26.5 27h-5.1L16 14.6 10.6 27H5.5Z" fill={`url(#a-${gid})`} />
        <path d="M11.9 22.4h8.2" stroke="#121214" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </span>
  );
};

export const AtlasLogo: React.FC<AtlasLogoProps> = ({
  size = 'md',
  showWordmark = true,
  showBadge = false,
  theme = 'auto',
  className = '',
  onClick,
}) => {
  const config = SIZES[size];
  const textColor = theme === 'dark' ? '#FFFFFF' : 'var(--text-primary)';

  const content = (
    <>
      <AtlasMark size={config.box} radius={config.radius} iconSize={config.icon} />
      {showWordmark && (
        <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 7 }}>
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: config.fontSize,
              fontWeight: 650,
              letterSpacing: '-0.045em',
              color: textColor,
              lineHeight: 1,
            }}
          >
            atlas
          </span>
          {showBadge && (
            <span
              style={{
                fontFamily: 'var(--font-editorial)',
                fontStyle: 'italic',
                fontSize: Math.round(config.fontSize * 0.78),
                color: theme === 'dark' ? '#FFC9A6' : 'var(--accent-gold-bright)',
                lineHeight: 1,
              }}
            >
              people
            </span>
          )}
        </span>
      )}
    </>
  );

  const style: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: config.gap,
    userSelect: 'none',
  };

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
