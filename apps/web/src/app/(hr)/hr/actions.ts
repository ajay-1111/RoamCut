// RoamCut. Author: Ajay Reddy Gopu
'use server';

import type { Enums } from '@roamcut/database';
import { SharedTools } from '@roamcut/shared';
import { revalidatePath } from 'next/cache';
import { callApi } from '@/lib/api';
import { requirePortal } from '@/lib/auth';
import { maybe, outcome, pressed, text, UNCLEAR, type Outcome } from '@/lib/outcome';
import { createClient } from '@/lib/supabase/server';

/** Reads typed pounds as pence. Undefined means the box did not hold money. */
function pence(form: FormData, name: string): number | null | undefined {
  const typed = text(form, name);
  return typed ? (SharedTools.parseMoney(typed) ?? undefined) : null;
}

/** Adds or changes an employee. */
export async function saveEmployee(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/hr');
  const [salary, hourly] = [pence(form, 'annual_salary'), pence(form, 'hourly_rate')];
  if (salary === undefined || hourly === undefined) return { ok: false, message: 'Type pay as money, like 32000 or 18.75.' };
  const basis = text(form, 'pay_basis') as Enums<'pay_basis'>;
  if ((basis === 'SALARIED' ? salary : hourly) === null) return { ok: false, message: basis === 'SALARIED' ? 'Add the yearly salary.' : 'Add the hourly rate.' };
  const supabase = await createClient();
  let profile_id: string | null | undefined;
  const login = maybe(form, 'login');
  if (login) {
    const { data } = await supabase.rpc('find_people', { search: login });
    profile_id = data?.find((p) => p.email.toLowerCase() === login.toLowerCase())?.id;
    if (!profile_id) return { ok: false, message: 'No RoamCut account uses that login email.' };
  }
  const row = {
    full_name: text(form, 'full_name'), employee_number: text(form, 'employee_number'), work_email: text(form, 'work_email'), job_title: text(form, 'job_title'),
    pay_basis: basis, annual_salary_minor: salary, hourly_rate_minor: hourly, tax_code: maybe(form, 'tax_code')?.toUpperCase() ?? null,
    started_on: text(form, 'started_on'), ended_on: maybe(form, 'ended_on'), manager_id: maybe(form, 'manager_id'),
    status: (maybe(form, 'status') ?? 'ACTIVE') as Enums<'employment_status'>, ...(profile_id ? { profile_id } : {}),
  };
  const id = maybe(form, 'record');
  const { data, error } = id ? await supabase.from('employees').update(row).eq('id', id).select('id') : await supabase.from('employees').insert(row).select('id');
  revalidatePath('/hr');
  if (!error && !data?.length) return { ok: false, message: 'Another HR manager must change your own record.' };
  return outcome(error, 'Saved.');
}

/** Encrypts and stores bank and National Insurance details. They are never shown back in full. */
export async function saveBank(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/hr');
  const [ni, sort, account] = [text(form, 'national_id').replace(/\s/g, '').toUpperCase(), text(form, 'sort').replace(/\D/g, ''), text(form, 'account').replace(/\D/g, '')];
  if (!/^[A-Z]{2}\d{6}[A-D]$/.test(ni)) return { ok: false, message: 'A National Insurance number looks like QQ123456C.' };
  if (sort.length !== 6 || account.length !== 8) return { ok: false, message: 'A sort code has 6 digits and an account number has 8.' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('set_employee_pii', { employee: text(form, 'record'), national_id: ni, bank_sort_code: sort, bank_account: account });
  return outcome(error, 'Encrypted and saved.');
}

/** Approves or sends back one timesheet entry. */
export async function reviewHours(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/hr');
  const answer = pressed(form, 'answer', ['approve', 'reject']);
  if (!answer) return UNCLEAR;
  const status = answer === 'approve' ? 'APPROVED' : 'REJECTED';
  const supabase = await createClient();
  const { data, error } = await supabase.from('working_hours').update({ status }).eq('id', text(form, 'record')).eq('status', 'SUBMITTED').select('id');
  revalidatePath('/hr');
  if (!error && !data?.length) return { ok: false, message: 'You cannot approve your own hours.' };
  return outcome(error, status === 'APPROVED' ? 'Approved.' : 'Sent back.');
}

/** Drafts pay for a period. Nothing is issued. */
export async function draftRun(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/hr');
  const body = { period_start: text(form, 'period_start'), period_end: text(form, 'period_end'), pay_date: text(form, 'pay_date') };
  const result = await callApi<{ drafted: number; skipped: string[] }>('/v1/payroll/drafts', { method: 'POST', body: JSON.stringify(body) });
  revalidatePath('/hr');
  if (!result.ok) return result;
  const { drafted, skipped } = result.data;
  return { ok: true, message: `${drafted} ${drafted === 1 ? 'draft' : 'drafts'} ready to check.${skipped.length ? ` Another HR manager must draft: ${skipped.join(', ')}.` : ''}` };
}

const AMOUNTS = ['base_pay', 'overtime', 'bonus', 'income_tax', 'social_insurance', 'pension', 'student_loan', 'other_deductions'] as const;

/** Changes the amounts on a draft. */
export async function saveDraft(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/hr');
  const amounts: Partial<Record<`${(typeof AMOUNTS)[number]}_minor`, number>> = {};
  for (const name of AMOUNTS) {
    const value = pence(form, name);
    if (value === undefined) return { ok: false, message: 'Type every amount as money, like 120.50.' };
    amounts[`${name}_minor`] = value ?? 0;
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from('payslips').update(amounts).eq('id', text(form, 'record')).eq('status', 'DRAFT').select('id');
  revalidatePath('/hr');
  if (error?.code === '23514') return { ok: false, message: 'Deductions cannot be more than pay.' };
  if (!error && !data?.length) return { ok: false, message: 'This payslip can no longer be changed.' };
  return outcome(error, 'Saved.');
}

/** Issues a payslip, or removes or voids it. */
export async function finishSlip(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/hr');
  const id = text(form, 'record');
  const what = pressed(form, 'do', ['issue', 'void', 'delete']);
  if (!what) return UNCLEAR;
  if (what === 'issue') {
    const result = await callApi(`/v1/payslips/${id}/issue`, { method: 'POST' });
    revalidatePath('/hr');
    return result.ok ? { ok: true, message: 'Issued. The employee has been told.' } : result;
  }
  const supabase = await createClient();
  const { error } = what === 'void' ? await supabase.from('payslips').update({ status: 'VOID' }).eq('id', id) : await supabase.from('payslips').delete().eq('id', id);
  revalidatePath('/hr');
  return outcome(error, what === 'void' ? 'Voided. You can draft it again.' : 'Draft removed.');
}

/** Issues every draft in a period, stopping at the first problem. */
export async function issueAll(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  await requirePortal('/hr');
  const ids = form.getAll('slip').map(String);
  let done = 0;
  for (const id of ids) {
    const result = await callApi(`/v1/payslips/${id}/issue`, { method: 'POST' });
    if (!result.ok) { revalidatePath('/hr'); return { ok: false, message: `${done} issued, then it stopped: ${result.message}` }; }
    done += 1;
  }
  revalidatePath('/hr');
  return { ok: true, message: `${done} issued. Everyone has been told.` };
}
