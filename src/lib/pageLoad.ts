/**
 * Pages are downloaded the first time they are opened. That download fails when
 * Atlas cannot be reached, or when a new version replaced the files this tab knows about.
 * Neither is a crash: the page works again after a reload.
 */
const LOAD_ERROR =
  /dynamically imported module|importing a module script failed|unable to preload css|loading (css )?chunk|not a valid javascript mime type/i;

export function isPageLoadError(error: unknown): boolean {
  return LOAD_ERROR.test(error instanceof Error ? error.message : String(error ?? ''));
}

const LAST_RELOAD = 'atlas_page_reload_at';
const RELOAD_GAP_MS = 30_000;

/** False when we only just reloaded by ourselves, so a broken file can never cause an endless reload. */
export function mayReloadByItself(now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(LAST_RELOAD) || 0);
    if (now - last < RELOAD_GAP_MS) return false;
    sessionStorage.setItem(LAST_RELOAD, String(now));
    return true;
  } catch {
    return false;
  }
}

export async function atlasIsReachable(): Promise<boolean> {
  try {
    const res = await fetch('/', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    return res.ok;
  } catch {
    return false;
  }
}
