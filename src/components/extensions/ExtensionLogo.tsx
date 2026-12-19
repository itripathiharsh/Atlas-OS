import React from 'react';
import type { ExtensionId } from '../../services/extensionsService';

const LOGOS: Record<ExtensionId, { src: string; alt: string }> = {
  leadwise: { src: '/add-ons/leadwise-mark.png', alt: 'Leadwise' },
  recap: { src: '/add-ons/recap-mark.png', alt: 'Recap' },
};

/** The add-on's own brand mark on a white app-icon tile (reads the same in light and dark). */
export const ExtensionLogo: React.FC<{ id: ExtensionId; size?: 'sm' | 'md' }> = ({ id, size = 'md' }) => (
  <span className={`ext-mark${size === 'sm' ? ' sm' : ''}`}>
    <img src={LOGOS[id].src} alt={LOGOS[id].alt} width={size === 'sm' ? 26 : 36} height={size === 'sm' ? 26 : 36} decoding="async" />
  </span>
);
