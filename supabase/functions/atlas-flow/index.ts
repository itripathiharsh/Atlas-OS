// ==============================================================================
// Edge Function: atlas-flow
// Server-side runtime & background processor for Atlas Flow add-on:
//   - Mandatory caller JWT verification (RLS-bound caller client, zero service_role)
//   - Mandatory server-side entitlement gate: is_addon_enabled('atlas_flow')
//   - Actions:
//       * "tick"    — process expired delay nodes & overdue approval escalations
//       * "trigger" — fire active workflows bound to a trigger_key
//       * "status"  — confirm server-side entitlement & active counts
// ==============================================================================
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function isPrivateHost(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    if (!['https:', 'http:'].includes(u.protocol)) return true;
    const h = u.hostname.toLowerCase();
    return (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '0.0.0.0' ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      h.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
    );
  } catch {
    return true;
  }
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const authHeader = req.headers.get('authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Unauthorized: missing bearer token.' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } }
  );

  const { data: { user }, error: userErr } = await supabase.auth.getUser();
  if (userErr || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized: invalid session.' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // Mandatory server-side add-on entitlement gate
  const { data: enabled } = await supabase.rpc('is_addon_enabled', { p_plugin_id: 'atlas_flow' });
  if (!enabled) {
    return new Response(
      JSON.stringify({ error: 'Atlas Flow add-on is not enabled for this organisation.' }),
      { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body?.action || 'status');

  try {
    if (action === 'status') {
      const { data: analytics } = await supabase.rpc('get_flow_analytics', { p_days: 30 }).catch(() => ({ data: null }));
      return new Response(JSON.stringify({ enabled: true, analytics }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'tick') {
      const { data, error } = await supabase.rpc('process_flow_background_jobs');
      if (error) throw error;
      return new Response(JSON.stringify({ ok: true, result: data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'trigger') {
      const triggerKey = String(body?.triggerKey || '');
      const contextData = (body?.contextData && typeof body.contextData === 'object') ? body.contextData : {};
      const entityType = body?.entityType ? String(body.entityType) : null;
      const entityId = body?.entityId ? String(body.entityId) : null;
      const baseKey = body?.idempotencyKey ? String(body.idempotencyKey) : `${triggerKey}:${Date.now()}`;

      if (!triggerKey) {
        return new Response(JSON.stringify({ error: 'triggerKey is required.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: workflows, error: wfErr } = await supabase
        .from('flow_workflows')
        .select('id, name')
        .eq('trigger_key', triggerKey)
        .eq('status', 'active');
      if (wfErr) throw wfErr;

      const started: Array<{ workflow_id: string; name: string; execution_id: string }> = [];
      for (const wf of workflows ?? []) {
        const { data: execId, error: exErr } = await supabase.rpc('start_flow_execution', {
          p_workflow_id: wf.id,
          p_context_data: contextData,
          p_entity_type: entityType,
          p_entity_id: entityId,
          p_idempotency_key: `${baseKey}:${wf.id}`,
        });
        if (!exErr && execId) {
          started.push({ workflow_id: wf.id, name: wf.name, execution_id: String(execId) });
        }
      }
      return new Response(JSON.stringify({ ok: true, triggered: started.length, executions: started }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'validate_webhook') {
      const url = String(body?.url || '');
      if (isPrivateHost(url)) {
        return new Response(JSON.stringify({ ok: false, error: 'Webhook URL rejected by SSRF guard (private or invalid host).' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true, url }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: `Unknown action: ${action}` }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
