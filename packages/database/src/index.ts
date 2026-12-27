// RoamCut. Author: Ajay Reddy Gopu
import type { Database } from './types';

export type { Database, Json } from './types';

type PublicSchema = Database['public'];
export type Tables<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Row'];
export type Enums<T extends keyof PublicSchema['Enums']> = PublicSchema['Enums'][T];
export type UserRole = Enums<'user_role'>;

export type FeatureFlags = Record<
  'spot_camera' | 'vibe_map' | 'split_wallet' | 'wardrobe' | 'creator_deals',
  boolean
>;
