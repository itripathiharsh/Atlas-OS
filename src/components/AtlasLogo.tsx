import React from 'react';

interface AtlasLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  showBadge?: boolean;
  theme?: 'dark' | 'light';
  className?: string;
  onClick?: () => void;
}

export const AtlasLogo: React.FC<AtlasLogoProps> = ({
  size = 'md',
  showWordmark = true,
  showBadge = false,
  theme = 'dark',
  className = '',
  onClick
}) => {
  // Dimensions per size variant
  const config = {
    sm: { box: 28, icon: 16, radius: 8, fontSize: 18, gap: 8, badgeFont: 8 },
    md: { box: 36, icon: 20, radius: 10, fontSize: 22, gap: 10, badgeFont: 9 },
    lg: { box: 46, icon: 26, radius: 12, fontSize: 28, gap: 12, badgeFont: 10 },
    xl: { box: 56, icon: 32, radius: 14, fontSize: 34, gap: 14, badgeFont: 11 }
  }[size];

  const isDark = theme === 'dark';
  const textColor = isDark ? '#FFFFFF' : 'var(--atlas-navy)';
  const boxBg = isDark ? 'rgba(255, 255, 255, 0.07)' : 'var(--atlas-navy)';
  const boxBorder = isDark ? '1px solid rgba(255, 255, 255, 0.18)' : '1px solid rgba(20, 33, 61, 0.12)';
  const iconColor = '#FFFFFF';

  return (
    <div
      className={`atlas-brand-lockup ${className}`}
      onClick={onClick}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: config.gap,
        cursor: onClick ? 'pointer' : 'default',
        userSelect: 'none'
      }}
    >
      {/* Premium Squircle Icon Box */}
      <div
        style={{
          width: config.box,
          height: config.box,
          borderRadius: config.radius,
          background: boxBg,
          border: boxBorder,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          boxShadow: isDark
            ? '0 2px 8px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.1)'
            : '0 2px 8px rgba(20, 33, 61, 0.15)',
          transition: 'transform 0.2s ease, box-shadow 0.2s ease'
        }}
      >
        <svg
          width={config.icon}
          height={config.icon}
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Crisp Geometric 'A' Apex */}
          <path
            d="M16 5.5 L25.5 26.5 L20.8 26.5 L16 15.2 L11.2 26.5 L6.5 26.5 Z"
            fill={iconColor}
          />
          {/* Golden Yellow Accent Orb */}
          <circle cx="16" cy="19" r="2.7" fill="#FCA311" />
        </svg>
      </div>

      {/* Modern Lowercase Geometric Wordmark: 'atlas' */}
      {showWordmark && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              fontFamily: "'League Spartan', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
              fontSize: config.fontSize,
              fontWeight: 800,
              letterSpacing: '-0.03em',
              color: textColor,
              lineHeight: 1,
              textTransform: 'lowercase'
            }}
          >
            atlas
          </span>
          {showBadge && (
            <span
              style={{
                fontSize: config.badgeFont,
                fontWeight: 700,
                textTransform: 'uppercase',
                background: 'rgba(252, 163, 17, 0.2)',
                color: '#FCA311',
                padding: '2px 5px',
                borderRadius: 4,
                letterSpacing: '0.06em',
                lineHeight: 1
              }}
            >
              OS
            </span>
          )}
        </div>
      )}
    </div>
  );
};
export default AtlasLogo;
