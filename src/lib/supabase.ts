import { createClient } from '@supabase/supabase-js';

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

export const isSupabaseConfigured =
  !placeholderUrls.includes(supabaseUrl) &&
  !placeholderKeys.includes(supabaseAnonKey) &&
  supabaseUrl.startsWith('https://') &&
  supabaseAnonKey.length > 20;

export const supabase = createClient(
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

// Log configuration status in development
if (import.meta.env.DEV) {
  console.log(
    `[Atlas] Supabase configured: ${isSupabaseConfigured} | URL: ${supabaseUrl ? supabaseUrl.substring(0, 40) + '...' : '(empty)'}`
  );
}
