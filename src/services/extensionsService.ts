import { supabase } from '../lib/supabase';

/**
 * Premium add-ons: Leadwise (partnership CRM) and Recap (Google Meet recording & summaries).
 * All calls go through the "extensions" Edge Function, which keeps API keys server-side.
 */
export type ExtensionId = 'leadwise' | 'recap';

export interface ExtensionStatusRow {
  extension_id: ExtensionId;
  enabled: boolean;
  workspace_url: string | null;
  connected_at: string | null;
  last_sync_at: string | null;
  last_sync_count: number | null;
}

export interface LeadwiseFollowUp {
  id: string;
  name: string;
  status: string;
  priority: string;
  nextFollowupAt: string;
  overdue: boolean;
  owner: string | null;
  contact: string | null;
  url: string;
}

export interface LeadwisePipeline {
  total: number;
  byStatus: Record<string, number>;
  followUps: LeadwiseFollowUp[];
  workspaceUrl: string;
  syncedAt: string;
}

export interface ExtensionInfo {
  id: ExtensionId;
  name: string;
  tagline: string;
  defaultUrl: string;
  needsApiKey: boolean;
  /** What switching it on adds inside Atlas. */
  adds: string[];
  /** Where in Atlas it shows up. */
  surfaces: { label: string; path: string }[];
}

export const EXTENSIONS: ExtensionInfo[] = [
  {
    id: 'leadwise',
    name: 'Leadwise',
    tagline: 'Partnership & B2B outreach CRM',
    defaultUrl: 'https://leadwise-red.vercel.app',
    needsApiKey: true,
    adds: [
      'Live Leadwise pipeline on the Partnerships screen, by stage',
      'Today’s and overdue follow-ups, with the decision-maker and owner',
      'One click from any account into its Leadwise dossier',
    ],
    surfaces: [{ label: 'Partnerships', path: '/partnerships' }],
  },
  {
    id: 'recap',
    name: 'Recap',
    tagline: 'Google Meet recording, transcripts & summaries',
    defaultUrl: 'https://recap-meet.vercel.app',
    needsApiKey: false,
    adds: [
      'A Recap panel on every meeting that has a Google Meet link',
      'Open the recording, transcript and summary for past meetings in Recap',
      'Hinglish-aware transcripts, action items and open questions (in Recap)',
    ],
    surfaces: [{ label: 'Meetings', path: '/meetings' }],
  },
];

export const LEADWISE_STAGES: { key: string; label: string }[] = [
  { key: 'NEW', label: 'New' },
  { key: 'ASSIGNED', label: 'Assigned' },
  { key: 'CONTACTED', label: 'Contacted' },
  { key: 'RESPONDED', label: 'Responded' },
  { key: 'INTERESTED', label: 'Interested' },
  { key: 'MEETING', label: 'Meeting' },
  { key: 'PARTNERSHIP', label: 'Partnership' },
  { key: 'REJECTED', label: 'Rejected' },
];

export class ExtensionError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = 'ExtensionError';
  }
}

export async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let code = 'REQUEST_FAILED';
    let message = error.message;
    const ctx = (error as any)?.context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const payload = await ctx.json();
        if (payload?.code) code = payload.code;
        if (payload?.message) message = payload.message;
      } catch {
        /* keep defaults */
      }
    }
    throw new ExtensionError(code, message);
  }
  return data as T;
}

const invoke = <T,>(body: Record<string, unknown>) => invokeFunction<T>('extensions', body);

export const extensionsService = {
  async getStatus(): Promise<Record<ExtensionId, ExtensionStatusRow | undefined>> {
    const res = await invoke<{ extensions: ExtensionStatusRow[] }>({ action: 'status' });
    const out = {} as Record<ExtensionId, ExtensionStatusRow | undefined>;
    for (const row of res?.extensions ?? []) out[row.extension_id] = row;
    return out;
  },

  async connect(extensionId: ExtensionId, workspaceUrl: string, apiKey?: string): Promise<void> {
    await invoke({ action: 'connect', extensionId, workspaceUrl, apiKey });
  },

  async disconnect(extensionId: ExtensionId): Promise<void> {
    await invoke({ action: 'disconnect', extensionId });
  },

  async getLeadwisePipeline(): Promise<LeadwisePipeline> {
    const res = await invoke<{ pipeline: LeadwisePipeline }>({ action: 'leadwise_pipeline' });
    return res.pipeline;
  },
};
