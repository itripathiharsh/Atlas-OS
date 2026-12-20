const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['https:', 'http:', 'blob:']);

/**
 * Validates that a URL uses an allowed protocol (https, http, or blob) before
 * opening it in a new tab with noopener/noreferrer to prevent javascript:/data:
 * XSS and reverse-tabnabbing.
 */
export function isSafeExternalUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://localhost';
    const parsed = new URL(rawUrl, base);
    return ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

export function openSafeExternalUrl(rawUrl: string | null | undefined): boolean {
  if (!isSafeExternalUrl(rawUrl)) {
    console.warn('[security] Blocked unsafe external URL:', rawUrl);
    return false;
  }
  window.open(rawUrl as string, '_blank', 'noopener,noreferrer');
  return true;
}
