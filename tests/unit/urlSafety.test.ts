import { describe, expect, it, vi, afterEach } from 'vitest';
import { isSafeExternalUrl, openSafeExternalUrl } from '../../src/lib/urlSafety';

describe('urlSafety', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allows https, http, and blob URLs', () => {
    expect(isSafeExternalUrl('https://example.com/file.pdf')).toBe(true);
    expect(isSafeExternalUrl('http://127.0.0.1:54321/storage/v1/object/a.pdf')).toBe(true);
    expect(isSafeExternalUrl('blob:https://app.atlas.local/1234-5678')).toBe(true);
  });

  it('blocks javascript:, data:, vbscript:, file:, and empty values', () => {
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalUrl('JAVASCRIPT:void(0)')).toBe(false);
    expect(isSafeExternalUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeExternalUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeExternalUrl('')).toBe(false);
    expect(isSafeExternalUrl(null)).toBe(false);
    expect(isSafeExternalUrl(undefined)).toBe(false);
  });

  it('opens safe URLs with noopener,noreferrer and refuses unsafe ones', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(openSafeExternalUrl('https://example.com/doc.pdf')).toBe(true);
    expect(openSpy).toHaveBeenCalledWith('https://example.com/doc.pdf', '_blank', 'noopener,noreferrer');

    expect(openSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });
});
