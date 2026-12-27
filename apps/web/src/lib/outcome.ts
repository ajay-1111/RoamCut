// RoamCut. Author: Ajay Reddy Gopu
import type { PostgrestError } from '@supabase/supabase-js';

export type Outcome = { ok: boolean; message: string };

/** Turns a database reply into a sentence. Our own functions already write clear ones. */
export function outcome(error: PostgrestError | null, done: string): Outcome {
  if (!error) return { ok: true, message: done };
  if (['P0001', 'P0002', '22023'].includes(error.code)) return { ok: false, message: `${error.message}.` };
  if (error.code === '42501') return { ok: false, message: 'You are not allowed to do that.' };
  if (error.code === '23505') return { ok: false, message: 'That already exists.' };
  if (error.code === '23P01') return { ok: false, message: 'Those hours overlap an entry that is already there.' };
  if (error.code.startsWith('23') || error.code.startsWith('22')) return { ok: false, message: 'Something is missing or out of range. Check the form.' };
  return { ok: false, message: 'That could not be saved. Try again.' };
}

/** Reads one field as trimmed text. */
export const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

/** Reads one field as text, or null when it is empty. */
export const maybe = (form: FormData, name: string) => text(form, name) || null;

/**
 * Reads which button was pressed. Null when the page did not say, so an action can stop
 * instead of guessing. Never name a hidden field "id": it hides the form's own id from
 * React, and the pressed button is then lost.
 */
export function pressed<T extends string>(form: FormData, name: string, allowed: readonly T[]): T | null {
  const value = text(form, name);
  return allowed.find((option) => option === value) ?? null;
}

export const UNCLEAR: Outcome = { ok: false, message: 'Nothing was changed. Refresh the page and press the button again.' };
