// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';

/** The plan someone has now. One that has run out counts as Free. */
export function planOf(profile: Tables<'profiles'> | null): 'Free' | 'Pro' | 'Trip Pass' {
  if (!profile || (profile.tier_expires_at && new Date(profile.tier_expires_at) <= new Date())) return 'Free';
  return { FREE: 'Free', PRO: 'Pro', TRIP_PASS: 'Trip Pass' }[profile.tier] as 'Free' | 'Pro' | 'Trip Pass';
}
