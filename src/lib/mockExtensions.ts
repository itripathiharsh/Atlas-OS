/**
 * Local-dev stand-in for the "extensions" Edge Function, so the add-ons can be demoed
 * without a live Leadwise workspace. Mirrors the real function's actions and error codes.
 * Connection state persists in localStorage; the API key itself is never stored here.
 */
import type { ExtensionStatusRow, LeadwisePipeline } from '../services/extensionsService';

const STORE_KEY = 'atlas_mock_extensions';

function load(): Record<string, ExtensionStatusRow> {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* fall through to defaults */
  }
  return {
    leadwise: { extension_id: 'leadwise', enabled: false, workspace_url: null, connected_at: null, last_sync_at: null, last_sync_count: null },
    recap: { extension_id: 'recap', enabled: false, workspace_url: null, connected_at: null, last_sync_at: null, last_sync_count: null },
  };
}

function save(state: Record<string, ExtensionStatusRow>) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    /* ignore quota errors in dev */
  }
}

const daysFromNow = (d: number, hour = 11) => {
  const t = new Date();
  t.setDate(t.getDate() + d);
  t.setHours(hour, 0, 0, 0);
  return t.toISOString();
};

/** Demo pipeline: fictional Indian accounts in Leadwise's own stage model. */
function demoPipeline(origin: string): LeadwisePipeline {
  const rows = [
    { id: 'lw-apex', name: 'Apex Global Logistics', status: 'MEETING', priority: 'HIGH', d: 1, owner: 'Kavya Reddy', contact: 'Vikramaditya Sengupta · Chief Commercial Officer' },
    { id: 'lw-horizon', name: 'Horizon Infrastructure Network', status: 'INTERESTED', priority: 'HIGH', d: -1, owner: 'Rohan Desai', contact: 'Rahul Mehta · Managing Director' },
    { id: 'lw-cloudscale', name: 'CloudScale Enterprise Systems', status: 'RESPONDED', priority: 'MEDIUM', d: 3, owner: 'Kavya Reddy', contact: 'Priya Nair · VP Strategy & Operations' },
    { id: 'lw-sahyadri', name: 'Sahyadri Hospitals Group', status: 'CONTACTED', priority: 'MEDIUM', d: 2, owner: 'Ishaan Kapoor', contact: 'Dr. Meenal Joshi · Director, Operations' },
    { id: 'lw-kaveri', name: 'Kaveri AgroTech', status: 'ASSIGNED', priority: 'LOW', d: 5, owner: 'Rohan Desai', contact: 'Suresh Gowda · Founder' },
  ];
  const byStatus: Record<string, number> = { NEW: 6, ASSIGNED: 4, CONTACTED: 7, RESPONDED: 5, INTERESTED: 3, MEETING: 2, PARTNERSHIP: 4, REJECTED: 3 };
  const now = Date.now();
  return {
    total: Object.values(byStatus).reduce((a, b) => a + b, 0),
    byStatus,
    workspaceUrl: origin,
    syncedAt: new Date().toISOString(),
    followUps: rows
      .map((r) => {
        const at = daysFromNow(r.d, r.d < 0 ? 16 : 11);
        return {
          id: r.id,
          name: r.name,
          status: r.status,
          priority: r.priority,
          nextFollowupAt: at,
          overdue: new Date(at).getTime() < now,
          owner: r.owner,
          contact: r.contact,
          url: `${origin}/organisations/${r.id}`,
        };
      })
      .sort((a, b) => a.nextFollowupAt.localeCompare(b.nextFollowupAt)),
  };
}

const fail = (code: string, message: string) => ({ data: null, error: Object.assign(new Error(message), { context: { json: async () => ({ ok: false, code, message }) } }) });

export async function handleMockExtensions(body: any, role: string | undefined) {
  const state = load();
  const isAdmin = role === 'super_admin' || role === 'admin';
  switch (body?.action) {
    case 'status':
      return { data: { ok: true, extensions: Object.values(state) }, error: null };
    case 'connect': {
      if (!isAdmin) return fail('FORBIDDEN', 'Only admins can connect add-ons');
      const id = body.extensionId as 'leadwise' | 'recap';
      if (!state[id]) return fail('UNKNOWN_EXTENSION', 'Unknown add-on');
      let origin: string;
      try {
        const u = new URL(String(body.workspaceUrl || ''));
        if (u.protocol !== 'https:') return fail('INVALID_URL', 'Workspace URL must use https');
        origin = u.origin;
      } catch {
        return fail('INVALID_URL', 'Workspace URL is not a valid URL');
      }
      if (id === 'leadwise' && !String(body.apiKey || '').trim()) return fail('API_KEY_REQUIRED', 'A Leadwise API key is required');
      state[id] = { ...state[id], enabled: true, workspace_url: origin, connected_at: new Date().toISOString() };
      save(state);
      return { data: { ok: true }, error: null };
    }
    case 'disconnect': {
      if (!isAdmin) return fail('FORBIDDEN', 'Only admins can disconnect add-ons');
      const id = body.extensionId as 'leadwise' | 'recap';
      if (!state[id]) return fail('UNKNOWN_EXTENSION', 'Unknown add-on');
      state[id] = { ...state[id], enabled: false, connected_at: null, last_sync_at: null, last_sync_count: null };
      save(state);
      return { data: { ok: true }, error: null };
    }
    case 'leadwise_pipeline': {
      if (!['super_admin', 'ceo', 'admin', 'manager'].includes(role || '')) return fail('FORBIDDEN', 'Not allowed');
      const lw = state.leadwise;
      if (!lw.enabled || !lw.workspace_url) return fail('NOT_CONNECTED', 'Leadwise is not connected');
      const pipeline = demoPipeline(lw.workspace_url);
      state.leadwise = { ...lw, last_sync_at: pipeline.syncedAt, last_sync_count: pipeline.total };
      save(state);
      return { data: { ok: true, pipeline }, error: null };
    }
    default:
      return fail('UNKNOWN_ACTION', 'Unknown action');
  }
}
