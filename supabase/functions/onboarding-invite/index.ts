// ==============================================================================
// Edge Function: onboarding-invite (Production parity with local server)
// Public token-gated Candidate Pre-Joining Portal endpoints:
//   GET  /onboarding-invite?token=...
//   POST /onboarding-invite/upload
//   GET  /onboarding-invite/proof/:proofId?token=...
//   POST /onboarding-invite/save
// Validates SHA-256 hashed invite token server-side; zero anon table access.
// ==============================================================================
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const ALLOWED_EXT: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function sha256Hex(raw: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw.trim()));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function maskVal(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  return s.length <= 4 ? 'X'.repeat(s.length) : 'X'.repeat(Math.max(4, s.length - 4)) + s.slice(-4);
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const url = new URL(req.url);
  const sub = url.pathname.replace(/^\/onboarding-invite/, '') || '/';
  const sb = createClient(SUPABASE_URL, SERVICE_KEY);

  async function resolve(token: string | null) {
    if (!token || token.trim().length < 16) return { error: 'Invalid invite link.', status: 400 };
    const hash = await sha256Hex(token);
    const { data: inv } = await sb.from('onboarding_candidate_invites')
      .select('*, org:organisations(name), dept:departments(name), br:branches(name)')
      .eq('token_hash', hash).maybeSingle();
    if (!inv) return { error: 'Invite link not found or revoked.', status: 404 };
    const { data: on } = await sb.rpc('is_addon_enabled', { p_plugin_id: 'employee_onboarding', p_org_id: inv.organisation_id });
    if (!on) return { error: 'Employee Onboarding is paused for this organisation.', status: 403 };
    if (inv.expires_at && new Date(inv.expires_at).getTime() < Date.now() && inv.status !== 'converted') {
      return { error: 'This pre-joining link has expired.', status: 410 };
    }
    return { inv };
  }

  if (req.method === 'GET' && sub === '/') {
    const r = await resolve(url.searchParams.get('token'));
    if (r.error) return json({ error: r.error }, r.status);
    const { data: proofs } = await sb.from('onboarding_candidate_proofs')
      .select('id, doc_type, title, file_name, mime_type, file_size_bytes, doc_number_masked, issuing_authority, issue_date, expiry_date, review_status, review_comment, uploaded_at')
      .eq('invite_id', r.inv.id).order('uploaded_at', { ascending: false });
    return json({ invite: { ...r.inv, token_hash: undefined, org_name: r.inv.org?.name, department_name: r.inv.dept?.name, branch_name: r.inv.br?.name }, proofs: proofs ?? [] });
  }

  if (req.method === 'POST' && sub === '/upload') {
    const body = await req.json();
    const r = await resolve(body.token);
    if (r.error) return json({ error: r.error }, r.status);
    if (r.inv.status === 'converted') return json({ error: 'Invite already converted.' }, 409);
    const mime = String(body.mime_type || '').toLowerCase();
    const ext = ALLOWED_EXT[mime];
    if (!ext) return json({ error: 'Allowed formats: PDF, JPG, PNG, WEBP.' }, 415);
    const b64 = String(body.data_base64 || '').replace(/^data:[^;]+;base64,/, '');
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    if (!bytes.length || bytes.length > 8 * 1024 * 1024) return json({ error: 'File must be <= 8 MB.' }, 413);
    const storagePath = `${r.inv.organisation_id}/candidates/${r.inv.id}/${crypto.randomUUID()}${ext}`;
    const { error: upErr } = await sb.storage.from('atlas-files').upload(storagePath, bytes, { contentType: mime });
    if (upErr) return json({ error: upErr.message }, 500);
    const { data: proof, error: insErr } = await sb.from('onboarding_candidate_proofs').insert({
      organisation_id: r.inv.organisation_id,
      invite_id: r.inv.id,
      doc_type: body.doc_type || 'custom',
      title: String(body.title || body.doc_type || 'Document').slice(0, 120),
      file_name: String(body.file_name || `proof${ext}`).slice(0, 120),
      mime_type: mime,
      file_size_bytes: bytes.length,
      storage_path: storagePath,
      doc_number_masked: body.doc_number ? maskVal(body.doc_number) : null,
      issuing_authority: body.issuing_authority || null,
      issue_date: body.issue_date || null,
      expiry_date: body.expiry_date || null,
    }).select('*').single();
    if (insErr) return json({ error: insErr.message }, 500);
    return json({ proof });
  }

  if (req.method === 'POST' && sub === '/save') {
    const body = await req.json();
    const r = await resolve(body.token);
    if (r.error) return json({ error: r.error }, r.status);
    if (r.inv.status === 'converted') return json({ error: 'Invite already converted.' }, 409);
    if (body.submit && !body.dpdp_consent) return json({ error: 'Privacy consent is required.' }, 400);
    const rawKyc = body.kyc_data || {};
    const safeKyc = {
      pan_masked: rawKyc.pan ? maskVal(rawKyc.pan) : (r.inv.kyc_data?.pan_masked || ''),
      aadhaar_masked: rawKyc.aadhaar ? maskVal(rawKyc.aadhaar) : (r.inv.kyc_data?.aadhaar_masked || ''),
      bank_name: String(rawKyc.bank_name || ''),
      account_holder: String(rawKyc.account_holder || ''),
      account_masked: rawKyc.account_number ? maskVal(rawKyc.account_number) : (r.inv.kyc_data?.account_masked || ''),
      ifsc: String(rawKyc.ifsc || '').toUpperCase().slice(0, 15),
    };
    const nextStatus = body.submit ? 'submitted' : 'draft';
    await sb.from('onboarding_candidate_invites').update({
      personal_data: body.personal_data || {},
      kyc_data: safeKyc,
      education_data: body.education_data || {},
      status: nextStatus,
      dpdp_consent_at: body.submit ? new Date().toISOString() : r.inv.dpdp_consent_at,
      submitted_at: body.submit ? new Date().toISOString() : r.inv.submitted_at,
      updated_at: new Date().toISOString(),
    }).eq('id', r.inv.id);
    return json({ ok: true, status: nextStatus });
  }

  return json({ error: 'Unknown route' }, 404);
});
