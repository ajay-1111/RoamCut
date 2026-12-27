// RoamCut. Author: Ajay Reddy Gopu
import 'server-only';
import { createClient } from '@/lib/supabase/server';

export type Connection = {
  job: string;
  label: string;
  active: string;
  backup: string | null;
  enabled: boolean;
  auto_failover: boolean;
  options: { name: string; label: string; has_keys: boolean }[];
};
type Result<T> = { ok: true; data: T } | { ok: false; message: string };

/** Calls the Python backend as the signed-in person. Never throws, so pages can explain. */
export async function callApi<T>(path: string, init: RequestInit = {}): Promise<Result<T>> {
  const base = process.env.ROAMCUT_API_URL;
  if (!base) return { ok: false, message: 'The backend address is not set. Add ROAMCUT_API_URL.' };
  const supabase = await createClient();
  const { data } = await supabase.auth.getSession();
  if (!data.session) return { ok: false, message: 'Sign in again.' };
  try {
    const response = await fetch(`${base}${path}`, {
      ...init,
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
      headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
    });
    const body = await response.json();
    if (response.ok) return { ok: true, data: body as T };
    return { ok: false, message: typeof body.detail === 'string' ? body.detail : 'That did not work.' };
  } catch {
    return { ok: false, message: 'The backend could not be reached. Is it running?' };
  }
}
