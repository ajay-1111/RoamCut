// RoamCut. Author: Ajay Reddy Gopu
'use server';

import { redirect } from 'next/navigation';
import { callPublicApi } from '@/lib/api';
import { text, type Outcome } from '@/lib/outcome';

/** Opens the payment page for one share of a bill. */
export async function payShare(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  const result = await callPublicApi<{ url: string }>(`/v1/pay/${encodeURIComponent(text(form, 'token'))}`, { method: 'POST' });
  if (!result.ok) return result;
  redirect(result.data.url);
}
