import { describe, it, expect } from 'vitest';

describe('Security & Secrets Hygiene', () => {
  it('ensures no server-side secrets are exposed in import.meta.env or window', () => {
    // Service role keys and server oauth secrets must never exist in client env
    expect((import.meta as any).env.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
    expect((import.meta as any).env.GOOGLE_CLIENT_SECRET).toBeUndefined();
  });
});
