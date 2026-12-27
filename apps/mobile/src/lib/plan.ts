// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { planNames, type Tier } from '@roamcut/shared';

/** The plan someone has now. One that has run out counts as Free. */
export function tierOf(profile: Tables<'profiles'> | null): Tier {
  if (!profile || (profile.tier_expires_at && new Date(profile.tier_expires_at) <= new Date())) return 'FREE';
  return profile.tier;
}

/** That plan's name. */
export const planOf = (profile: Tables<'profiles'> | null) => planNames[tierOf(profile)];
