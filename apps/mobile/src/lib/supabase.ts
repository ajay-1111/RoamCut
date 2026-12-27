// RoamCut. Author: Ajay Reddy Gopu
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@roamcut/database';
import { AppState } from 'react-native';
import { secureStorage } from './secure-storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !anonKey) {
  throw new Error('Supabase is not configured. Copy apps/mobile/.env.example to .env.');
}

export const supabase = createClient<Database>(url, anonKey, {
  auth: { storage: secureStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

// Refresh tokens only while the app is open.
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
