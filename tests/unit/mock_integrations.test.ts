import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import type { Server } from 'node:http';
// @ts-expect-error ESM script module without .d.ts
import { createMockIntegrationsServer } from '../../scripts/mock-integrations-server.mjs';

describe('mock-integrations-server (clearly-labeled MOCK endpoints)', () => {
  const secret = 'local-test-webhook-secret';
  let server: Server;
  let baseUrl = '';

  beforeAll(async () => {
    server = createMockIntegrationsServer({ webhookSecret: secret });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Expected TCP port');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('reports health with explicit MOCK mode', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-atlas-provider-mode')).toBe('MOCK');
    const json = await res.json();
    expect(json.mock).toBe(true);
    expect(json.providerMode).toBe('MOCK');
  });

  it('mocks Google Calendar/Meet, Slack, and Teams with mock=true', async () => {
    const g = await fetch(`${baseUrl}/mock/google/calendar/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary: 'Sprint Sync' }),
    });
    expect(g.status).toBe(200);
    const gj = await g.json();
    expect(gj.mock).toBe(true);
    expect(gj.summary).toContain('[MOCK]');

    const s = await fetch(`${baseUrl}/mock/slack/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello team' }),
    });
    expect((await s.json()).mock).toBe(true);

    const t = await fetch(`${baseUrl}/mock/teams/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Approval needed' }),
    });
    expect((await t.json()).mock).toBe(true);
  });

  it('validates Tally XML structure and tags receipt as MOCK', async () => {
    const bad = await fetch(`${baseUrl}/mock/tally/import`, { method: 'POST', body: 'not xml' });
    expect(bad.status).toBe(400);
    expect(await bad.text()).toContain('<MOCK>true</MOCK>');

    const good = await fetch(`${baseUrl}/mock/tally/import`, {
      method: 'POST',
      body: '<ENVELOPE><BODY><VOUCHER/><VOUCHER/></BODY></ENVELOPE>',
    });
    expect(good.status).toBe(200);
    const xml = await good.text();
    expect(xml).toContain('<CREATED>2</CREATED>');
    expect(xml).toContain('<MOCK>true</MOCK>');
  });

  it('verifies HMAC-SHA256 webhook signatures strictly', async () => {
    const payload = JSON.stringify({ event: 'leave.approved', id: 'lv-1' });
    const bad = await fetch(`${baseUrl}/mock/webhooks/receive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Atlas-Signature': 'sha256=deadbeef' },
      body: payload,
    });
    expect(bad.status).toBe(401);

    const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    const good = await fetch(`${baseUrl}/mock/webhooks/receive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Atlas-Signature': `sha256=${sig}` },
      body: payload,
    });
    expect(good.status).toBe(200);
    const gj = await good.json();
    expect(gj.mock).toBe(true);
    expect(gj.signatureValid).toBe(true);
  });
});
