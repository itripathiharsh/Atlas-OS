import React from 'react';

interface UserAvatarProps {
  name?: string | null;
  src?: string | null;
  size?: number;
  status?: 'available' | 'focus' | 'meeting' | 'away' | 'leave' | 'offline' | string;
  showStatus?: boolean;
  className?: string;
}

const AVATAR_PALETTES = [
  ['#F26B1D', '#E5487A'], // kesar → gulabi
  ['#0E8C83', '#2CC4B8'], // peacock
  ['#4C4CE0', '#8A8AFF'], // neel
  ['#B4470C', '#E9A100'], // haldi
  ['#9D2B5B', '#E5487A'], // rani
  ['#1F6F4A', '#3DD598'], // mehendi
  ['#26262C', '#6B6B76'], // ink
];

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
  const [from, to] = AVATAR_PALETTES[hashName(displayName) % AVATAR_PALETTES.length];
  const initials = getInitials(displayName);
  const dotSize = Math.max(8, Math.round(size * 0.26));

  return (
    <span
      className={`atlas-avatar ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(11, Math.round(size * 0.36)),
        background: safeSrc ? 'transparent' : `linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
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
