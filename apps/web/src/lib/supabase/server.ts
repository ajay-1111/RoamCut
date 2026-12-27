// RoamCut. Author: Ajay Reddy Gopu
import 'server-only';
import { createServerClient } from '@supabase/ssr';
import type { Database } from '@roamcut/database';
import { cookies } from 'next/headers';
import { supabaseEnv } from '@/lib/env';

/** A client that acts as the signed-in user, so row-level security applies. */
export async function createClient() {
  const { url, anonKey } = supabaseEnv();
  const store = await cookies();
  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Server Components cannot set cookies; the middleware refreshes the session.
        }
      },
    },
  });
}
