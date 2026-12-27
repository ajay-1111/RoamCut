// RoamCut. Author: Ajay Reddy Gopu
'use client';

import type { Database } from '@roamcut/database';
import { createBrowserClient } from '@supabase/ssr';
import { supabaseEnv } from '@/lib/env';

/** A client for the few things that must happen in the browser, such as two-step sign-in. */
export function browserClient() {
  const { url, anonKey } = supabaseEnv();
  return createBrowserClient<Database>(url, anonKey);
}
