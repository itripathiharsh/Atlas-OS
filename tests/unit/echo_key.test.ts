import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleEchoKey, keyRefused, lockKey, pickKey, recordUse, unlockKey } from '../../supabase/functions/_shared/echoKey.mjs';

const ORG = 'org-1';
const KEY = 'gsk_test_only_0123456789_WXYZ';
const env = { sharedKey: 'owner-key', encryptionKey: Buffer.alloc(32, 7).toString('base64') };
const access = (over: Record<string, any> = {}) => ({
  org: ORG, admin: true, on: true, key: null,
  limits: { daily_tokens: 1000, monthly_chats: 100 }, maximum: { included: true, daily_tokens: 500, monthly_chats: 50 },
  used_own_key: { today_tokens: 0, month_chats: 0 }, used_owner_key: { today_tokens: 0, month_chats: 0 }, ...over,
});
const rpcOf = (me: any) => vi.fn(async (name: string, _args: any): Promise<any> => (name === 'echo_access' ? me : null));
const pick = (me: any, e = env) => pickKey({ userId: 'u', rpc: rpcOf(me), env: e });
const saved = async (over = {}) => ({ encrypted: await lockKey(KEY, ORG, env), last4: 'WXYZ', added_at: '2026-12-27T00:00:00Z', added_by: 'Asha', refused_at: null, ...over });
const groq = (status: number) => vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status })));
afterEach(() => vi.unstubAllGlobals());

describe('whose key Atlas Echo uses', () => {
  it('uses the key of the owner until the company adds its own', async () => {
    expect(await pick(access())).toMatchObject({ key: 'owner-key', own: false });
    expect(await pick(access({ key: await saved() }))).toMatchObject({ key: KEY, own: true });
    expect(await pick(access(), { ...env, sharedKey: '' })).toEqual({ needsKey: true });
    expect(await pick(access({ maximum: { included: false, daily_tokens: 500, monthly_chats: 50 } }))).toEqual({ needsKey: true });
  });

  it('never quietly moves a company with its own key onto the bill of the owner', async () => {
    const other = await lockKey(KEY, 'another-org', env);
    await expect(pick(access({ key: await saved({ encrypted: other }) }))).rejects.toMatchObject({ code: 'KEY_UNREADABLE' });
  });

  it('stops at the maximum of the owner, whatever limit the company set', async () => {
    const full = { used_owner_key: { today_tokens: 500, month_chats: 1 } };
    await expect(pick(access(full))).rejects.toMatchObject({ code: 'MAXIMUM', status: 429 });
    await expect(pick(access({ used_owner_key: { today_tokens: 0, month_chats: 50 } }))).rejects.toThrow(/this month/);
    // Its own key starts from zero, and only stops at the limit the company set for itself.
    expect(await pick(access({ ...full, key: await saved() }))).toMatchObject({ own: true });
    await expect(pick(access({ key: await saved(), used_own_key: { today_tokens: 1000, month_chats: 1 } }))).rejects.toMatchObject({ code: 'LIMIT' });
    await expect(pick(access({ limits: { daily_tokens: 100, monthly_chats: 9 }, used_owner_key: { today_tokens: 100, month_chats: 1 } }))).rejects.toMatchObject({ code: 'LIMIT' });
  });

  it('refuses when Echo is off or the account is not active', async () => {
    await expect(pick(access({ on: false }))).rejects.toMatchObject({ status: 403 });
    await expect(pick(null)).rejects.toMatchObject({ status: 403 });
  });
});

describe('adding a key', () => {
  const act = (me: any, body: any, e = env) => { const rpc = rpcOf(me); return { rpc, done: handleEchoKey({ userId: 'u', body, rpc, env: e }) }; };
  const calls = (rpc: any) => rpc.mock.calls.map((c: any) => c[0]);

  it('tests the key, locks it and never sends it back', async () => {
    groq(200);
    const { rpc, done } = act(access({ key: await saved() }), { action: 'key_save', apiKey: ` ${KEY} ` });
    const answer = JSON.stringify(await done);
    expect(answer).toContain('WXYZ');
    expect(answer).not.toContain(KEY);
    expect(answer).not.toContain('encrypted');
    expect(answer).not.toContain('owner-key');
    const args = rpc.mock.calls.find((c) => c[0] === 'echo_save_key')![1];
    expect(args).toMatchObject({ p_user: 'u', p_last4: 'WXYZ' });
    expect(args.p_key_encrypted).not.toContain(KEY);
    expect(await unlockKey(args.p_key_encrypted, ORG, env)).toBe(KEY);
  });

  it('saves nothing when Groq says no, is down, or the server cannot lock it', async () => {
    for (const [status, text] of [[401, /does not accept/], [403, /does not allow/], [500, /try again/]] as const) {
      groq(status);
      const { rpc, done } = act(access(), { action: 'key_save', apiKey: KEY });
      await expect(done).rejects.toThrow(text);
      expect(calls(rpc)).not.toContain('echo_save_key');
    }
    groq(200);
    const { done } = act(access(), { action: 'key_save', apiKey: KEY }, { ...env, encryptionKey: '' });
    await expect(done).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
    expect(fetch).not.toHaveBeenCalled();
    await expect(act(access(), { action: 'key_save', apiKey: 'too short' }).done).rejects.toMatchObject({ code: 'INVALID' });
  });

  it('is for admins only', async () => {
    for (const action of ['key_status', 'key_save', 'key_remove']) await expect(act(access({ admin: false }), { action, apiKey: KEY }).done).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('remembers when Groq refuses the own key of a company, not the shared one', async () => {
    const rpc = rpcOf(null);
    expect((await keyRefused({ key: 'x', own: false, org: ORG }, rpc)).message).toMatch(/owner of Atlas/);
    expect(rpc).not.toHaveBeenCalled();
    await keyRefused({ key: 'x', own: true, org: ORG, encrypted: 'v1.a.b' }, rpc);
    expect(rpc).toHaveBeenCalledWith('echo_key_refused', { p_org: ORG, p_key_encrypted: 'v1.a.b' });
  });

  it('a made-up conversation does not stop the counting', async () => {
    const rpc = rpcOf(null);
    await recordUse(rpc, 'u', { kind: 'chat', conversationId: 'nonsense', tokens: 9, own: false });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_conversation: null, p_tokens: 9 });
  });
});
