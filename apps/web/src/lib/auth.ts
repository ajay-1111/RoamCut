// RoamCut. Author: Ajay Reddy Gopu
import 'server-only';
import type { Tables, UserRole } from '@roamcut/database';
import { mustAgree } from '@roamcut/shared';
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

/** Whether this person has an employee record, which opens My work whatever their role. */
export const isEmployee = cache(async (id: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from('employees').select('id').eq('profile_id', id).maybeSingle();
  return data?.id ?? null;
});

/** Every page this person can open, for the menu. */
export async function menuFor(profile: Tables<'profiles'>) {
  const portals = portalsFor(profile.role).map(({ href, label }) => ({ href, label }));
  if (await isEmployee(profile.id)) portals.push({ href: '/work', label: 'My work' });
  return [...portals, { href: '/account', label: 'Account' }];
}

/** Requires a signed-in person, whatever their role. */
export async function requireProfile() {
  const profile = await getProfile();
  if (!profile) redirect('/login');
  return profile;
}

/** The portals a role may open. */
export function portalsFor(role: UserRole) {
  return PORTALS.filter((p) => role === 'SUPER_ADMIN' || p.roles.includes(role));
}

/** The signed-in user's profile. getUser() checks the token with Supabase. */
export const loadProfile = cache(async (): Promise<Tables<'profiles'> | null> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  // Someone with two-step sign-in must finish it before seeing anything.
  if (auth.user.factors?.some((f) => f.status === 'verified')) {
    const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (level?.currentLevel !== 'aal2') redirect('/verify');
  }
  const { data, error } = await supabase
    .from('profiles').select('*').eq('id', auth.user.id).maybeSingle();
  if (error) throw new Error(`Could not load the profile: ${error.message}`);
  return data;
});

/** The same profile, once its owner has agreed to the terms. */
export const getProfile = cache(async () => {
  const profile = await loadProfile();
  if (profile && mustAgree(profile.terms_version)) redirect('/agree');
  return profile;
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
