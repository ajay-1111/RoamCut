// RoamCut. Author: Ajay Reddy Gopu
'use server';

import type { Enums } from '@roamcut/database';
import { revalidatePath } from 'next/cache';
import { isEmployee, requireProfile } from '@/lib/auth';
import { maybe, outcome, pressed, text, UNCLEAR, type Outcome } from '@/lib/outcome';
import { createClient } from '@/lib/supabase/server';

/** Finds the caller's own employee record. */
async function me() {
  const employee_id = await isEmployee((await requireProfile()).id);
  if (!employee_id) throw new Error('No employee record');
  return { employee_id, supabase: await createClient() };
}

/** Starts or stops the clock. */
export async function clock(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  const { employee_id, supabase } = await me();
  const open = maybe(form, 'open');
  const { error } = open
    ? await supabase.from('working_hours').update({ ended_at: new Date().toISOString(), break_minutes: Number(text(form, 'break')) || 0 }).eq('id', open)
    : await supabase.from('working_hours').insert({ employee_id });
  revalidatePath('/work');
  if (error?.code === '23514') return { ok: false, message: 'The break is longer than the shift.' };
  return outcome(error, open ? 'Clocked out. Send it for approval when you are ready.' : 'Clocked in.');
}

/** Turns a date and time in London into an exact moment, whatever the time of year. */
function london(date: string, time: string): Date {
  const guess = new Date(`${date}T${time}Z`);
  const shown = new Date(`${guess.toLocaleString('sv-SE', { timeZone: 'Europe/London' }).replace(' ', 'T')}Z`);
  return new Date(guess.getTime() - (shown.getTime() - guess.getTime()));
}

/** Adds hours that were not clocked, such as holiday. */
export async function addHours(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  const { employee_id, supabase } = await me();
  const [date, from, to] = [text(form, 'date'), text(form, 'from'), text(form, 'to')];
  const start = london(date, from);
  const end = london(date, to);
  // An end before the start means the shift ran past midnight.
  if (end <= start) end.setUTCDate(end.getUTCDate() + 1);
  const { error } = await supabase.from('working_hours').insert({
    employee_id, kind: text(form, 'kind') as Enums<'time_entry_kind'>, started_at: start.toISOString(), ended_at: end.toISOString(),
    break_minutes: Number(text(form, 'break')) || 0, note: maybe(form, 'note'), status: 'SUBMITTED',
  });
  revalidatePath('/work');
  return outcome(error, 'Sent for approval.');
}

/** Sends finished entries to a manager. */
export async function submitHours(): Promise<Outcome> {
  const { employee_id, supabase } = await me();
  const { error } = await supabase.from('working_hours').update({ status: 'SUBMITTED' }).eq('employee_id', employee_id).in('status', ['DRAFT', 'REJECTED']).not('ended_at', 'is', null);
  revalidatePath('/work');
  return outcome(error, 'Sent for approval.');
}

/** Answers a timesheet as someone's manager. */
export async function reviewTeam(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  const answer = pressed(form, 'answer', ['approve', 'reject']);
  if (!answer) return UNCLEAR;
  const { supabase } = await me();
  const { error } = await supabase.from('working_hours').update({ status: answer === 'approve' ? 'APPROVED' : 'REJECTED' }).eq('id', text(form, 'record')).eq('status', 'SUBMITTED');
  revalidatePath('/work');
  return outcome(error, answer === 'approve' ? 'Approved.' : 'Sent back.');
}

/** Confirms that a message was seen. The database sets the time. */
export async function confirmMessage(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requireProfile();
  const supabase = await createClient();
  const { error } = await supabase.rpc('acknowledge_notification', { notification_id: text(form, 'record') });
  revalidatePath('/', 'layout');
  return outcome(error, 'Confirmed.');
}
