// RoamCut. Author: Ajay Reddy Gopu
'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { callApi } from '@/lib/api';
import { requireProfile } from '@/lib/auth';
import { outcome, text, type Outcome } from '@/lib/outcome';
import { createClient } from '@/lib/supabase/server';

/** Opens the payment page for a plan or an extra. */
export async function buyPlan(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requireProfile();
  const result = await callApi<{ url: string }>('/v1/payments', { method: 'POST', body: JSON.stringify({ purpose: text(form, 'purpose'), item: text(form, 'item') || null }) });
  if (!result.ok) return result;
  redirect(result.data.url);
}

/** Stops a plan from renewing. */
export async function stopPlan(): Promise<Outcome> {
  await requireProfile();
  const result = await callApi('/v1/subscription/cancel', { method: 'POST' });
  return result.ok ? { ok: true, message: 'Your plan will not renew. You keep it until the time you paid for ends.' } : result;
}

/** Applies to join as a business. An administrator approves it. */
export async function applyAsPartner(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requireProfile();
  const supabase = await createClient();
  const { error } = await supabase.from('b2b_partners').insert({ business_name: text(form, 'business_name'), contact_email: text(form, 'contact_email') });
  revalidatePath('/account');
  if (error?.code === '42501') return { ok: false, message: 'Set your age in the phone app first. Businesses must be run by someone over 18.' };
  return outcome(error, 'Sent. We will email you once it is checked.');
}
