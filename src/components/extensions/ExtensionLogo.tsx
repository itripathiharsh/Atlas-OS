import React from 'react';
import type { ExtensionId } from '../../services/extensionsService';

/** Products with their own logo: the external integrations plus the five HVT add-ons. */
export type BrandedAddonId = ExtensionId | 'duedate' | 'hirewise' | 'pulse' | 'deskly' | 'standup';

const LOGOS: Record<BrandedAddonId, { src: string; alt: string }> = {
  leadwise: { src: '/add-ons/leadwise-mark.png', alt: 'Leadwise' },
  recap: { src: '/add-ons/recap-mark.png', alt: 'Recap' },
  duedate: { src: '/add-ons/duedate-mark.png', alt: 'Duedate' },
  hirewise: { src: '/add-ons/hirewise-mark.png', alt: 'Hirewise' },
  pulse: { src: '/add-ons/pulse-mark.png', alt: 'Pulse' },
  deskly: { src: '/add-ons/deskly-mark.png', alt: 'Deskly' },
  standup: { src: '/add-ons/standup-mark.png', alt: 'Standup' },
};

export const hasBrandLogo = (id: string): id is BrandedAddonId => Object.prototype.hasOwnProperty.call(LOGOS, id);

/** The add-on's own brand mark on a white app-icon tile (reads the same in light and dark). */
export const ExtensionLogo: React.FC<{ id: BrandedAddonId; size?: 'sm' | 'md' }> = ({ id, size = 'md' }) => (
  <span className={`ext-mark${size === 'sm' ? ' sm' : ''}`}>
    <img src={LOGOS[id].src} alt={LOGOS[id].alt} width={size === 'sm' ? 26 : 36} height={size === 'sm' ? 26 : 36} decoding="async" />
  </span>
);

/** The bare mark at icon size, for navigation rows. */
export const BrandNavMark: React.FC<{ id: BrandedAddonId; size?: number }> = ({ id, size = 20 }) => (
  <img src={LOGOS[id].src} alt="" width={size} height={size} style={{ display: 'block', objectFit: 'contain', flexShrink: 0 }} decoding="async" />
);
