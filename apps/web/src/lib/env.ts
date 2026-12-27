// RoamCut. Author: Ajay Reddy Gopu
/**
 * Reads the public Supabase settings, or explains what is missing. The names are written
 * out in full because Next.js only fills in NEXT_PUBLIC_ values it can see literally.
 */
export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error('Supabase is not configured. Copy apps/web/.env.example to .env.local.');
  }
  return { url, anonKey };
}
