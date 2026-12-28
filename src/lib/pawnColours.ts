/**
 * Colours for the 3D people. Almost everyone is porcelain; yellow is for the ones the page is asking about.
 * Kept apart from the scene so a page can name a colour without loading Three.js.
 */
export const PAWN = { porcelain: '#EFEEEB', yellow: '#FFC20A', graphite: '#3A3E47', stone: '#B9BDC4' } as const;
export const PAWN_COLOURS: string[] = Object.values(PAWN);
