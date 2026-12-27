// RoamCut. Author: Ajay Reddy Gopu
'use server';

import { revalidatePath } from 'next/cache';
import { requirePortal } from '@/lib/auth';
import { callApi } from '@/lib/api';

export type Change = { active?: string; enabled?: boolean };
export type Outcome = { ok: boolean; message: string };

/** Switches a provider. The backend tests it first and changes nothing if that fails. */
export async function changeConnection(job: string, change: Change): Promise<Outcome> {
  await requirePortal('/connections');
  const result = await callApi(`/v1/connections/${encodeURIComponent(job)}`, {
    method: 'PUT',
    body: JSON.stringify(change),
  });
  revalidatePath('/connections');
  return result.ok ? { ok: true, message: 'Saved.' } : { ok: false, message: result.message };
}

/** Checks the provider that is in use now. */
export async function testConnection(job: string): Promise<Outcome> {
  await requirePortal('/connections');
  const result = await callApi<{ ok: boolean; detail: string }>(
    `/v1/connections/${encodeURIComponent(job)}/test`,
    { method: 'POST' },
  );
  return result.ok
    ? { ok: result.data.ok, message: result.data.detail }
    : { ok: false, message: result.message };
}
