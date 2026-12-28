/** Colours for the 3D people. Kept apart from the scene so a page can name a colour without loading Three.js. */
export const PAWN = { yellow: '#F2B600', blue: '#2F7FBC', green: '#4F9F3C', pink: '#DB4F79', orange: '#EC7628', violet: '#7B61C6', ink: '#1B2D38' } as const;
export const PAWN_COLOURS: string[] = Object.values(PAWN);
