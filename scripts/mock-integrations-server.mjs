// ==============================================================================
// Atlas OS — Local MOCK Integrations Server (ZERO COST, NEVER LIVE)
// Provides clearly-labeled deterministic MOCK endpoints for:
//   - Google Calendar / Meet (/mock/google/*)
//   - Slack incoming webhook (/mock/slack/webhook)
//   - Microsoft Teams incoming webhook (/mock/teams/webhook)
//   - Tally XML import receiver (/mock/tally/import)
//   - Outbound HMAC-SHA256 webhook receiver (/mock/webhooks/receive)
// Every response explicitly returns `mock: true` and `providerMode: "MOCK"`.
// ==============================================================================
import http from 'node:http';
import crypto from 'node:crypto';
import { URL } from 'node:url';

const PORT = Number(process.env.MOCK_INTEGRATIONS_PORT || 54399);
const WEBHOOK_SECRET = process.env.MOCK_WEBHOOK_SECRET || '';
const MAX_EVENTS = 200;
const events = [];

function recordEvent(provider, path, summary, payload = null) {
  const evt = {
    id: `mock-evt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    mock: true,
    providerMode: 'MOCK',
    provider,
    path,
    summary,
    receivedAt: new Date().toISOString(),
    payload,
  };
  events.unshift(evt);
  if (events.length > MAX_EVENTS) events.length = MAX_EVENTS;
  return evt;
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Atlas-Provider-Mode': 'MOCK',
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Atlas-Signature',
  });
  res.end(JSON.stringify(data));
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 2 * 1024 * 1024) {
        reject(new Error('Payload too large (>2MB)'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function safeJsonParse(raw) {
  if (!raw || !raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function createMockIntegrationsServer({ webhookSecret = WEBHOOK_SECRET } = {}) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Atlas-Signature',
      });
      return res.end();
    }

    try {
      if (req.method === 'GET' && url.pathname === '/health') {
        return sendJson(res, 200, {
          status: 'ok',
          mock: true,
          providerMode: 'MOCK',
          providers: ['google', 'slack', 'teams', 'tally', 'webhooks'],
          recordedEvents: events.length,
        });
      }

      if (req.method === 'GET' && url.pathname === '/mock/events') {
        const provider = url.searchParams.get('provider');
        const list = provider ? events.filter((e) => e.provider === provider) : events;
        return sendJson(res, 200, { mock: true, providerMode: 'MOCK', count: list.length, events: list });
      }

      if (req.method === 'POST' && url.pathname === '/mock/reset') {
        events.length = 0;
        return sendJson(res, 200, { ok: true, mock: true, providerMode: 'MOCK', count: 0 });
      }

      // Google Calendar / Meet MOCK
      if (req.method === 'GET' && url.pathname === '/mock/google/status') {
        return sendJson(res, 200, {
          ok: true,
          mock: true,
          providerMode: 'MOCK',
          connected: false,
          message: '[MOCK] Google OAuth is simulated locally. No real Google Workspace account is connected.',
        });
      }

      if (req.method === 'POST' && url.pathname === '/mock/google/calendar/events') {
        const raw = await readRawBody(req);
        const body = safeJsonParse(raw);
        if (body === null) return sendJson(res, 400, { error: 'Invalid JSON', mock: true, providerMode: 'MOCK' });
        const summary = String(body.summary || body.title || 'Untitled Meeting').slice(0, 120);
        const id = `mock-gcal-${crypto.randomBytes(6).toString('hex')}`;
        const meetUrl = `https://meet.mock.invalid/${id}`;
        recordEvent('google', url.pathname, `[MOCK] Created calendar event: ${summary}`, { id, summary });
        return sendJson(res, 200, {
          ok: true,
          mock: true,
          providerMode: 'MOCK',
          eventId: id,
          summary: `[MOCK] ${summary}`,
          hangoutLink: meetUrl,
          htmlLink: `https://calendar.mock.invalid/event/${id}`,
          note: 'Simulated local response — NOT sent to Google Workspace.',
        });
      }

      // Slack Incoming Webhook MOCK
      if (req.method === 'POST' && url.pathname === '/mock/slack/webhook') {
        const raw = await readRawBody(req);
        const body = safeJsonParse(raw);
        if (body === null) return sendJson(res, 400, { error: 'Invalid JSON', mock: true, providerMode: 'MOCK' });
        const text = String(body.text || '').slice(0, 200);
        const evt = recordEvent('slack', url.pathname, `[MOCK] Slack message captured: ${text}`, {
          channel: body.channel || '#mock-channel',
          text,
        });
        return sendJson(res, 200, {
          ok: true,
          mock: true,
          providerMode: 'MOCK',
          ts: `${Math.floor(Date.now() / 1000)}.000001`,
          eventId: evt.id,
          note: 'Simulated local response — NOT sent to Slack.',
        });
      }

      // Microsoft Teams Incoming Webhook MOCK
      if (req.method === 'POST' && url.pathname === '/mock/teams/webhook') {
        const raw = await readRawBody(req);
        const body = safeJsonParse(raw);
        if (body === null) return sendJson(res, 400, { error: 'Invalid JSON', mock: true, providerMode: 'MOCK' });
        const title = String(body.title || body.summary || 'Teams Card').slice(0, 140);
        const evt = recordEvent('teams', url.pathname, `[MOCK] Teams card captured: ${title}`, {
          title,
          type: body.type || 'message',
        });
        return sendJson(res, 200, {
          ok: true,
          mock: true,
          providerMode: 'MOCK',
          id: evt.id,
          note: 'Simulated local response — NOT sent to Microsoft Teams.',
        });
      }

      // Tally XML Import MOCK
      if (req.method === 'POST' && url.pathname === '/mock/tally/import') {
        const raw = await readRawBody(req);
        if (!raw.includes('<ENVELOPE') || !raw.includes('</ENVELOPE>')) {
          recordEvent('tally', url.pathname, '[MOCK] Rejected malformed Tally XML (missing <ENVELOPE>)');
          res.writeHead(400, { 'Content-Type': 'application/xml; charset=utf-8', 'X-Atlas-Provider-Mode': 'MOCK' });
          return res.end('<RESPONSE><CREATED>0</CREATED><ERRORS>1</ERRORS><LINEERROR>Missing ENVELOPE tag</LINEERROR><MOCK>true</MOCK></RESPONSE>');
        }
        const voucherCount = (raw.match(/<VOUCHER\b/gi) || []).length || 1;
        recordEvent('tally', url.pathname, `[MOCK] Accepted Tally XML (${voucherCount} voucher(s))`, { bytes: raw.length, voucherCount });
        res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'X-Atlas-Provider-Mode': 'MOCK' });
        return res.end(`<RESPONSE><CREATED>${voucherCount}</CREATED><ALTERED>0</ALTERED><ERRORS>0</ERRORS><MOCK>true</MOCK><NOTE>${escapeXml('Simulated Tally receipt — NOT imported into live Tally Prime.')}</NOTE></RESPONSE>`);
      }

      // Outbound Atlas Webhook HMAC-SHA256 Receiver MOCK
      if (req.method === 'POST' && url.pathname === '/mock/webhooks/receive') {
        const raw = await readRawBody(req);
        const signature = String(req.headers['x-atlas-signature'] || '');
        let signatureValid = null;
        if (webhookSecret) {
          const expected = crypto.createHmac('sha256', webhookSecret).update(raw).digest('hex');
          const sigClean = signature.replace(/^sha256=/i, '');
          const a = Buffer.from(sigClean, 'utf8');
          const b = Buffer.from(expected, 'utf8');
          signatureValid = a.length === b.length && crypto.timingSafeEqual(a, b);
          if (!signatureValid) {
            recordEvent('webhooks', url.pathname, '[MOCK] Rejected webhook due to invalid HMAC signature');
            return sendJson(res, 401, { ok: false, mock: true, providerMode: 'MOCK', signatureValid: false, error: 'Invalid X-Atlas-Signature' });
          }
        }
        const parsed = safeJsonParse(raw);
        const evt = recordEvent('webhooks', url.pathname, `[MOCK] Webhook received (sigValid=${signatureValid})`, {
          signaturePresent: Boolean(signature),
          signatureValid,
          event: parsed?.event || parsed?.type || 'unknown',
        });
        return sendJson(res, 200, {
          ok: true,
          mock: true,
          providerMode: 'MOCK',
          eventId: evt.id,
          signatureValid,
        });
      }

      return sendJson(res, 404, { error: `Unknown mock route: ${url.pathname}`, mock: true, providerMode: 'MOCK' });
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || 'Mock server error', mock: true, providerMode: 'MOCK' });
    }
  });
}

// Only start HTTP listener when executed directly (allows importing in tests)
const isDirect = process.argv[1] && process.argv[1].endsWith('mock-integrations-server.mjs');
if (isDirect) {
  const server = createMockIntegrationsServer();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[Atlas MOCK Integrations] Listening on http://127.0.0.1:${PORT} (ALL providers are SIMULATED/MOCK)`);
  });
}
