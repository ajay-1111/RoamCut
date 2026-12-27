// RoamCut. Author: Ajay Reddy Gopu
'use server';

import type { Json, UserRole } from '@roamcut/database';
import { revalidatePath } from 'next/cache';
import { requirePortal } from '@/lib/auth';
import { outcome, pressed, text, UNCLEAR, type Outcome } from '@/lib/outcome';
import { createClient } from '@/lib/supabase/server';

const ROLES: UserRole[] = ['B2C_USER', 'B2B_PARTNER', 'SUPPORT_AGENT', 'HR_FINANCE_MANAGER', 'SUPER_ADMIN'];

/** Approves or turns down a business or a venue claim. */
export async function decide(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/admin');
  const answer = pressed(form, 'answer', ['approve', 'reject']);
  const kind = pressed(form, 'kind', ['partner', 'venue']);
  if (!answer || !kind) return UNCLEAR;
  const supabase = await createClient();
  const verification = answer === 'approve' ? 'VERIFIED' : 'REJECTED';
  const table = kind === 'venue' ? 'b2b_venues' : 'b2b_partners';
  const { error } = await supabase.from(table).update({ verification }).eq('id', text(form, 'record'));
  revalidatePath('/admin');
  if (error?.code === '23505') return { ok: false, message: 'Another business already runs that venue.' };
  return outcome(error, verification === 'VERIFIED' ? 'Approved.' : 'Turned down.');
}

/** Changes what someone may do. The database records who changed it. */
export async function changeRole(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  const me = await requirePortal('/admin');
  const [id, role] = [text(form, 'record'), text(form, 'role') as UserRole];
  if (!ROLES.includes(role)) return { ok: false, message: 'Choose a role.' };
  if (id === me.id) return { ok: false, message: 'Ask another administrator to change your own role.' };
  const supabase = await createClient();
  const { data, error } = await supabase.from('profiles').update({ role }).eq('id', id).select('id');
  revalidatePath('/admin');
  return outcome(error, data?.length ? 'Role changed.' : 'Nothing changed.');
}

/** Saves one setting after checking its shape. The database keeps the old value in the audit log. */
export async function saveSetting(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/admin');
  const key = text(form, 'key');
  const supabase = await createClient();
  const { data: row } = await supabase.from('system_configs').select('value').eq('key', key).maybeSingle();
  if (!row) return { ok: false, message: 'That setting no longer exists.' };
  let value: Json;
  try {
    value = rebuild(row.value, form, row.value !== null && typeof row.value === 'object' && !Array.isArray(row.value) ? '' : 'value');
  } catch (problem) {
    return { ok: false, message: problem instanceof Error ? problem.message : 'Check the values.' };
  }
  const { error } = await supabase.from('system_configs').update({ value }).eq('key', key);
  revalidatePath('/', 'layout');
  return outcome(error, 'Saved. It applies at once.');
}

/** Fills the saved shape with what was typed, so a form can never add or remove a field. */
function rebuild(old: Json, form: FormData, path: string): Json {
  if (Array.isArray(old)) {
    if (!form.has(path)) return old;
    const parts = text(form, path).split(',').map((p) => p.trim()).filter(Boolean);
    return old.length && old.every((v) => typeof v === 'number') ? parts.map((p) => number(p)) : parts;
  }
  if (old !== null && typeof old === 'object') {
    return Object.fromEntries(Object.entries(old).map(([k, v]) => [k, rebuild(v ?? null, form, path ? `${path}.${k}` : k)]));
  }
  if (typeof old === 'boolean') return form.has(`${path}?`) ? form.get(path) === 'on' : old;
  if (!form.has(path)) return old;
  return typeof old === 'number' ? number(text(form, path)) : text(form, path);
}

/** Reads a number that is zero or more. */
function number(typed: string): number {
  const value = Number(typed);
  if (typed === '' || !Number.isFinite(value) || value < 0) throw new Error('Use numbers of zero or more.');
  return value;
}
