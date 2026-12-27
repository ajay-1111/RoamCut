// RoamCut. Author: Ajay Reddy Gopu
'use server';

import { SharedTools } from '@roamcut/shared';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { callApi } from '@/lib/api';
import { requirePortal } from '@/lib/auth';
import { maybe, outcome, pressed, text, UNCLEAR, type Outcome } from '@/lib/outcome';
import { createClient } from '@/lib/supabase/server';

/** Reads typed pounds as pence. Undefined means the box did not hold money. */
function pence(form: FormData, name: string): number | null | undefined {
  const typed = text(form, name);
  return typed ? (SharedTools.parseMoney(typed) ?? undefined) : null;
}

/** Reads a whole number, or null when the box is empty. */
function whole(form: FormData, name: string): number | null {
  const value = Number(text(form, name).replace(/[\s,]/g, ''));
  return Number.isInteger(value) && value > 0 ? value : null;
}

/** Adds an offer or a creator brief, or changes one. */
export async function saveOffer(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/partner');
  const kind = pressed(form, 'kind', ['SKIP_THE_LINE', 'DISCOUNT', 'CREATOR_SPONSORSHIP']);
  const go = pressed(form, 'do', ['live', 'draft']);
  if (!kind || !go) return UNCLEAR;
  const [price, budget] = [pence(form, 'price'), pence(form, 'budget')];
  if (price === undefined || budget === undefined) return { ok: false, message: 'Type money like 5 or 4.50.' };
  if (kind === 'DISCOUNT' && !whole(form, 'discount')) return { ok: false, message: 'Say how many percent off.' };
  if (kind === 'CREATOR_SPONSORSHIP' && !budget) return { ok: false, message: 'Say what the deal pays.' };
  if (kind !== 'CREATOR_SPONSORSHIP' && !maybe(form, 'venue_id')) return { ok: false, message: 'Choose an approved venue first.' };
  const audience: Record<string, [number | null, number | null]> = { any: [null, null], small: [null, 10_000], medium: [10_000, 100_000], big: [100_000, null] };
  const [min_followers, max_followers] = audience[text(form, 'audience')] ?? [null, null];
  const ends = maybe(form, 'ends_on');
  const row = {
    partner_id: text(form, 'partner_id'), kind, title: text(form, 'title'), venue_id: kind === 'CREATOR_SPONSORSHIP' ? null : maybe(form, 'venue_id'),
    brief: maybe(form, 'brief'), terms: maybe(form, 'terms'), price_minor: kind === 'SKIP_THE_LINE' ? price : null,
    discount_pct: kind === 'DISCOUNT' ? whole(form, 'discount') : null, budget_minor: kind === 'CREATOR_SPONSORSHIP' ? budget : null,
    capacity: whole(form, 'capacity'), ends_at: ends ? `${ends}T23:59:59Z` : null, status: go === 'live' ? 'LIVE' as const : 'DRAFT' as const,
    ...(kind === 'CREATOR_SPONSORSHIP' ? { min_followers, max_followers } : {}),
  };
  const supabase = await createClient();
  const { error } = await supabase.from('b2b_campaigns').insert(row);
  revalidatePath('/partner');
  return outcome(error, row.status === 'LIVE' ? 'Live now.' : 'Saved as a draft.');
}

/** Puts an offer live, pauses it, ends it, or deletes a draft. */
export async function moveOffer(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/partner');
  const id = text(form, 'record');
  const to = pressed(form, 'do', ['LIVE', 'PAUSED', 'ENDED', 'DELETE']);
  if (!to) return UNCLEAR;
  const supabase = await createClient();
  const { error } = to === 'DELETE' ? await supabase.from('b2b_campaigns').delete().eq('id', id)
    : await supabase.from('b2b_campaigns').update({ status: to }).eq('id', id);
  revalidatePath('/partner');
  return outcome(error, { LIVE: 'Live now.', PAUSED: 'Paused.', ENDED: 'Ended.', DELETE: 'Deleted.' }[to]);
}

export type Scan = (Outcome & { title?: string; holder?: string }) | null;
/** Checks a pass at the door and marks it as used. */
export async function scanPass(_previous: Scan, form: FormData): Promise<Scan> {
  await requirePortal('/partner');
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('redeem_pass', { pass_code: text(form, 'code') });
  if (error || !data[0]) return { ...outcome(error, ''), ok: false };
  const [pass] = data;
  return { ok: true, message: 'Let them in.', title: pass!.discount_pct ? `${pass!.title}, ${pass!.discount_pct}% off` : pass!.title, holder: pass!.holder };
}

/** Asks to manage a place found in the search. */
export async function claimVenue(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/partner');
  const result = await callApi('/v1/venues', { method: 'POST', body: JSON.stringify({ partner_id: text(form, 'partner_id'), place_id: text(form, 'place_id') }) });
  revalidatePath('/partner');
  return result.ok ? { ok: true, message: 'Sent. We will tell you when it is approved.' } : result;
}

/** Accepts or declines a creator. */
export async function answer(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/partner');
  const choice = pressed(form, 'answer', ['accept', 'decline']);
  if (!choice) return UNCLEAR;
  const accept = choice === 'accept';
  const supabase = await createClient();
  const { error } = await supabase.rpc('answer_application', { application: text(form, 'record'), accept });
  revalidatePath('/partner');
  return outcome(error, accept ? 'Accepted. They have been told.' : 'Declined.');
}

/** Opens the payment page for a finished deal. */
export async function payCreator(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/partner');
  const result = await callApi<{ url: string }>('/v1/payments', { method: 'POST', body: JSON.stringify({ purpose: 'DEAL', subject_id: text(form, 'record') }) });
  if (!result.ok) return result;
  redirect(result.data.url);
}

/** Opens the payment provider's own form for getting paid. */
export async function setUpPayouts(): Promise<Outcome> {
  await requirePortal('/partner');
  const result = await callApi<{ url: string }>('/v1/payouts', { method: 'POST' });
  if (!result.ok) return result;
  redirect(result.data.url);
}
