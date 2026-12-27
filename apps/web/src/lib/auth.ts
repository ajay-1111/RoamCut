// RoamCut. Author: Ajay Reddy Gopu
import 'server-only';
import type { Tables, UserRole } from '@roamcut/database';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';

export type Portal = { href: string; label: string; roles: UserRole[] };

/** SUPER_ADMIN may open every portal. */
export const PORTALS: Portal[] = [
  { href: '/admin', label: 'Executive', roles: ['SUPER_ADMIN'] },
  { href: '/support', label: 'Support', roles: ['SUPPORT_AGENT'] },
  { href: '/hr', label: 'HR and payroll', roles: ['HR_FINANCE_MANAGER'] },
  { href: '/partner', label: 'Partner', roles: ['B2B_PARTNER'] },
  { href: '/connections', label: 'Connections', roles: ['SUPER_ADMIN'] },
];

/** The portals a role may open. */
export function portalsFor(role: UserRole) {
  return PORTALS.filter((p) => role === 'SUPER_ADMIN' || p.roles.includes(role));
}

/** The signed-in user's profile. getUser() checks the token with Supabase. */
export const getProfile = cache(async (): Promise<Tables<'profiles'> | null> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data, error } = await supabase
    .from('profiles').select('*').eq('id', auth.user.id).maybeSingle();
  if (error) throw new Error(`Could not load the profile: ${error.message}`);
  return data;
});

/**
 * Call this in every portal page as well as its layout: layouts do not re-run on
 * client-side navigation. The database enforces the same rules regardless.
 */
export async function requirePortal(href: string) {
  const profile = await getProfile();
  if (!profile) redirect('/login');
  if (!portalsFor(profile.role).some((p) => p.href === href)) redirect('/');
  return profile;
}
