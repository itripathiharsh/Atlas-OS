import React from 'react';

interface UserAvatarProps {
  name?: string | null;
  src?: string | null;
  size?: number;
  status?: 'available' | 'focus' | 'meeting' | 'away' | 'leave' | 'offline' | string;
  showStatus?: boolean;
  className?: string;
}

/** Quiet tints of one strength, so a list of people stays calm. Initials are always ink on top. */
const AVATAR_COLOURS = ['#F6E3A8', '#CFDDEB', '#D3E2CC', '#EBD3D6', '#EFD9C6', '#DCD6E8', '#CDE1DE'];

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function getInitials(name?: string | null): string {
  const clean = (name || 'AT').trim();
  if (!clean) return 'AT';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const STATUS_COLORS: Record<string, string> = {
  available: 'var(--status-active)',
  focus: 'var(--accent-indigo)',
  meeting: 'var(--status-warning)',
  away: 'var(--status-warning)',
  leave: 'var(--status-danger)',
  offline: 'var(--text-muted)',
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  src,
  size = 36,
  status,
  showStatus = false,
  className = '',
}) => {
  const displayName = name || 'Teammate';
  const isExternalUnsplash = typeof src === 'string' && src.includes('images.unsplash.com');
  const safeSrc = src && !isExternalUnsplash ? src : null;
  const colour = AVATAR_COLOURS[hashName(displayName) % AVATAR_COLOURS.length];
  const initials = getInitials(displayName);
  const dotSize = Math.max(8, Math.round(size * 0.26));

  return (
    <span
      className={`atlas-avatar ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(11, Math.round(size * 0.36)),
        background: safeSrc ? 'transparent' : colour,
      }}
      aria-hidden="true"
    >
      {safeSrc ? (
        <img
          src={safeSrc}
          alt={displayName}
          width={size}
          height={size}
          style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }}
        />
      ) : (
        <span className="atlas-avatar-initials">{initials}</span>
      )}
      {showStatus && status && (
        <span
          className="atlas-avatar-status"
          style={{
            width: dotSize,
            height: dotSize,
            backgroundColor: STATUS_COLORS[status] || STATUS_COLORS.offline,
          }}
        />
      )}
    </span>
  );
};
