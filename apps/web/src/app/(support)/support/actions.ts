// RoamCut. Author: Ajay Reddy Gopu
'use server';

import type { Enums } from '@roamcut/database';
import { revalidatePath } from 'next/cache';
import { requirePortal } from '@/lib/auth';
import { maybe, outcome, pressed, text, UNCLEAR, type Outcome } from '@/lib/outcome';
import { createClient } from '@/lib/supabase/server';

/** Adds to a timeline. A status change is always public; a private note never is. */
export async function postUpdate(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/support');
  const as = pressed(form, 'as', ['note', 'update']);
  if (!as) return UNCLEAR;
  const internal = as === 'note';
  const status = maybe(form, 'new_status') as Enums<'incident_status'> | null;
  const supabase = await createClient();
  const { error } = await supabase.from('incident_updates').insert({
    incident_id: text(form, 'record'), body: text(form, 'body'), is_internal: internal, new_status: internal ? null : status,
  });
  revalidatePath('/support');
  return outcome(error, internal ? 'Note saved. Customers cannot see it.' : 'Sent to everyone affected.');
}

/** Saves who owns an incident, how urgent it is and what caused it. */
export async function saveIncident(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/support');
  const supabase = await createClient();
  const { error } = await supabase.from('incidents').update({
    severity: text(form, 'severity') as Enums<'incident_severity'>, category: text(form, 'category') as Enums<'incident_category'>,
    assignee_id: maybe(form, 'assignee_id'), root_cause: maybe(form, 'root_cause'),
  }).eq('id', text(form, 'record'));
  revalidatePath('/support');
  return outcome(error, 'Saved.');
}

/** Opens an incident for something the team noticed. */
export async function openIncident(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  const me = await requirePortal('/support');
  const supabase = await createClient();
  const { data, error } = await supabase.from('incidents')
    .insert({ category: text(form, 'category') as Enums<'incident_category'>, title: text(form, 'title'), description: maybe(form, 'description'), reporter_id: me.id })
    .select('id').single();
  if (data) await supabase.from('incidents').update({ severity: text(form, 'severity') as Enums<'incident_severity'> }).eq('id', data.id);
  revalidatePath('/support');
  return outcome(error, 'Opened.');
}

/** Adds someone who should hear about an incident. */
export async function addAffected(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/support');
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('find_people', { search: text(form, 'email') });
  const person = data?.find((p) => p.email.toLowerCase() === text(form, 'email').toLowerCase());
  if (error || !person) return { ok: false, message: 'No account uses that exact email.' };
  const { error: failed } = await supabase.from('incident_affected_users').insert({ incident_id: text(form, 'record'), user_id: person.id });
  revalidatePath('/support');
  return outcome(failed, 'Added. They will get the next update.');
}

/** Takes a reported clip off the live map at once. */
export async function removeClip(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/support');
  const supabase = await createClient();
  const { error, count } = await supabase.from('vibe_checkins').delete({ count: 'exact' }).eq('id', text(form, 'clip'));
  return outcome(error, count === 0 ? 'That clip has already gone.' : 'Removed from the map.');
}
