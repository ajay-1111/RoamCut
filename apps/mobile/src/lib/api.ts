// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { supabase } from './supabase';

const base = process.env.EXPO_PUBLIC_API_URL;
export const webUrl = process.env.EXPO_PUBLIC_WEB_URL ?? '';

export type Fact = { title: string; text: string; url: string };
export type Light = { temperature_c: number; cloud_percent: number; rain_percent: number; sunset: string };
export type Script = {
  facts: Fact[];
  light: Light | null;
  story: { lines: { say: string; sources: string[] }[]; framing: string; bpm: number; model: string } | null;
  requests_left: number;
  note: string | null;
};
export type Place = { source: string; source_id: string; name: string; latitude: number; longitude: number };
export type Offer = {
  id: string; kind: Tables<'b2b_campaigns'>['kind']; title: string; terms: string | null; price_minor: number | null;
  discount_pct: number | null; currency: string; left_today: number | null; business_name: string; spot_id: string;
  place: string; latitude: number; longitude: number;
};
export type MapClip = { id: string; spot_id: string; place: string; latitude: number; longitude: number; url: string; display_name: string | null; is_mine: boolean };
export type OutfitDay = { day: string; low_c: number; high_c: number; rain_percent: number; item_ids: string[]; missing: string[] };
export type ContractWarning = { quote: string; why: string; ask: string };

export type Result<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

/** Calls the Python backend as the signed-in person. Never throws, so screens can explain. */
export async function api<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: object): Promise<Result<T>> {
  if (!base) return { ok: false, status: 0, message: 'The app is missing its server address.' };
  const { data } = await supabase.auth.getSession();
  if (!data.session) return { ok: false, status: 401, message: 'Sign in again.' };
  try {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    if (response.status === 204) return { ok: true, data: undefined as T };
    const answer = await response.json();
    if (response.ok) return { ok: true, data: answer as T };
    const message = typeof answer.detail === 'string' ? answer.detail : 'That did not work. Check what you typed.';
    return { ok: false, status: response.status, message };
  } catch {
    return { ok: false, status: 0, message: 'We could not reach RoamCut. Check your connection.' };
  }
}
