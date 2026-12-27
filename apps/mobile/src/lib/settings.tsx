// RoamCut. Author: Ajay Reddy Gopu
import type { FeatureFlags } from '@roamcut/database';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';

export type Settings = {
  flags: Partial<FeatureFlags>;
  prices: { currency: string; pro_monthly_minor: number; trip_pass_minor: number; trip_pass_days: number; phone_checkout?: boolean } | null;
  map: { tiles: string; glyphs: string; credit: string } | null;
  signIn: string[];
  aiPerDay: { free: number; paid: number };
};
const START: Settings = { flags: {}, prices: null, map: null, signIn: [], aiPerDay: { free: 0, paid: 0 } };
const SettingsContext = createContext(START);

/** Reads the public settings, so features and prices change without an app update. */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(START);
  useEffect(() => {
    void supabase.from('system_configs').select('key, value').then(({ data }) => {
      if (!data) return;
      const all = Object.fromEntries(data.map((row) => [row.key, row.value]));
      setSettings({
        flags: (all['features.flags'] ?? {}) as Settings['flags'],
        prices: (all['pricing.b2c'] ?? null) as Settings['prices'],
        map: (all['map.style'] ?? null) as Settings['map'],
        signIn: (all['auth.providers'] ?? []) as string[],
        aiPerDay: { free: Number(all['ai.free_tier_daily_requests'] ?? 0), paid: Number(all['ai.paid_daily_requests'] ?? 0) },
      });
    });
  }, []);
  return <SettingsContext.Provider value={settings}>{children}</SettingsContext.Provider>;
}

/** Reads the shared settings. */
export const useSettings = () => useContext(SettingsContext);
