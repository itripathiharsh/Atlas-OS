import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { createMockSupabaseClient } from './mockSupabase';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

const placeholderUrls = [
  'https://your-project.supabase.co',
  'https://placeholder-nexus.supabase.co',
  ''
];

const placeholderKeys = [
  'your-anon-key-here',
  'placeholder-anon-key',
  'placeholder-anon-key-nexus-prod',
  ''
];

const isLocalDevUrl =
  import.meta.env.DEV &&
  (supabaseUrl.startsWith('http://127.0.0.1:') || supabaseUrl.startsWith('http://localhost:'));

const hasRealSupabase =
  !placeholderUrls.includes(supabaseUrl) &&
  !placeholderKeys.includes(supabaseAnonKey) &&
  (supabaseUrl.startsWith('https://') || isLocalDevUrl) &&
  supabaseAnonKey.length > 20;

const useLocalMock = import.meta.env.DEV && !hasRealSupabase;

export const isSupabaseConfigured = hasRealSupabase || useLocalMock;
/** True when running against the in-memory dev backend (no Supabase credentials, dev build only). */
export const isLocalMock = useLocalMock;

export const supabase: SupabaseClient = useLocalMock
  ? (createMockSupabaseClient() as unknown as SupabaseClient)
  : createClient(
      supabaseUrl || 'https://placeholder.supabase.co',
      supabaseAnonKey || 'placeholder-key',
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      }
    );

if (import.meta.env.DEV) {
  console.log(
    `[Atlas] Supabase configured: ${isSupabaseConfigured} (mock=${useLocalMock}) | URL: ${supabaseUrl ? supabaseUrl.substring(0, 40) + '...' : '(local mock)'}`
  );
}
