// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/action-form';
import { Empty, Heading, Labelled, Select, Table, Tag, Views } from '@/components/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { requirePortal } from '@/lib/auth';
import { day, hours, moment, money, say } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { draftRun, finishSlip, issueAll, reviewHours, saveBank, saveDraft, saveEmployee } from './actions';

export const metadata: Metadata = { title: 'HR and payroll' };
const VIEWS = [{ view: 'pay', label: 'Pay run' }, { view: 'hours', label: 'Timesheets' }, { view: 'people', label: 'Employees' }, { view: 'add', label: 'Add someone' }];
const pounds = (minor: number | null) => (minor === null ? '' : (minor / 100).toFixed(2));

export default async function HrPage({ searchParams }: { searchParams: Promise<{ view?: string; id?: string }> }) {
  await requirePortal('/hr');
  const { view = 'pay', id } = await searchParams;
  const supabase = await createClient();
  const { data: staff } = await supabase.from('employees').select('*').order('full_name');
  return (
    <>
      <Heading title="HR and payroll" art="receipt" />
      <Views base="/hr" now={view} items={VIEWS} />
      {view === 'pay' && <PayRun staff={staff ?? []} open={id} />}
      {view === 'hours' && <Timesheets staff={staff ?? []} />}
      {view === 'people' && <Employees staff={staff ?? []} open={id} />}
      {view === 'add' && <EmployeeForm staff={staff ?? []} />}
    </>
  );
}

/** Last month's dates, which is what most pay runs cover. */
function lastMonth() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const date = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
  return { start: date(year, month - 2, 1), end: date(year, month - 1, 0), today };
}

/** Drafts to check, and payslips already issued. */
async function PayRun({ staff, open }: { staff: Tables<'employees'>[]; open?: string }) {
  const supabase = await createClient();
  const { data: slips } = await supabase.from('payslips').select('*').neq('status', 'VOID').order('period_start', { ascending: false }).limit(200);
  const drafts = (slips ?? []).filter((s) => s.status === 'DRAFT');
  const issued = (slips ?? []).filter((s) => s.status === 'ISSUED');
  const name = (slip: Tables<'payslips'>) => staff.find((e) => e.id === slip.employee_id)?.full_name ?? 'Employee';
  const dates = lastMonth();
  const chosen = drafts.find((s) => s.id === open);
  return (
    <>
      <ActionForm action={draftRun} className="mb-8 grid items-end gap-3 rounded-lg bg-accent p-5 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_auto]">
        <Labelled label="From"><Input type="date" name="period_start" defaultValue={dates.start} required /></Labelled>
        <Labelled label="To"><Input type="date" name="period_end" defaultValue={dates.end} required /></Labelled>
        <Labelled label="Pay day"><Input type="date" name="pay_date" defaultValue={dates.today} required /></Labelled>
        <Button>Draft this pay run</Button>
        <p className="col-span-full text-muted-foreground">Drafts use salaries and approved hours. Tax and National Insurance are UK estimates: check them in HMRC-recognised payroll software, which must also report each payment to HMRC.</p>
      </ActionForm>
      <h2 className="mb-3 text-2xl">To check</h2>
      {!drafts.length && <Empty art="receipt">No drafts. Choose the dates above to make them.</Empty>}
      {drafts.length > 0 && (
        <>
          <Table head={['Employee', 'Period', 'Pay', 'Deductions', 'Take home', '']}>
            {drafts.map((s) => (
              <tr key={s.id}><td className="font-medium">{name(s)}</td><td className="whitespace-nowrap">{`${day(s.period_start)} to ${day(s.period_end)}`}</td><td>{money(s.gross_minor, s.currency)}</td><td>{money(s.deductions_minor, s.currency)}</td><td className="font-medium">{money(s.net_minor, s.currency)}</td><td><Link href={`/hr?view=pay&id=${s.id}`} className="inline-flex h-11 items-center font-medium text-primary underline">Check</Link></td></tr>
            ))}
          </Table>
          {chosen && <DraftForm slip={chosen} name={name(chosen)} />}
          <ActionForm action={issueAll} className="mt-5 grid gap-3">
            {drafts.map((s) => <input key={s.id} type="hidden" name="slip" value={s.id} />)}
            <label className="flex items-center gap-3"><input type="checkbox" required className="size-6 accent-primary" />I have checked every draft. Issued payslips cannot be edited.</label>
            <Button variant="solid" className="justify-self-start">{`Issue all ${drafts.length}`}</Button>
          </ActionForm>
        </>
      )}
      <h2 className="mb-3 mt-10 text-2xl">Issued</h2>
      {!issued.length && <Empty art="letter">Issued payslips appear here.</Empty>}
      {issued.length > 0 && (
        <Table head={['Employee', 'Period', 'Take home', 'Paid', '']}>
          {issued.map((s) => (
            <tr key={s.id}><td className="font-medium">{name(s)}</td><td className="whitespace-nowrap">{`${day(s.period_start)} to ${day(s.period_end)}`}</td><td>{money(s.net_minor, s.currency)}</td><td>{day(s.pay_date)}</td>
              <td><div className="flex items-center gap-4"><a href={`/work/payslip/${s.id}`} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center font-medium text-primary underline">PDF</a><ActionForm action={finishSlip}><input type="hidden" name="record" value={s.id} /><button name="do" value="void" className="h-11 font-medium text-primary underline">Void</button></ActionForm></div></td></tr>
          ))}
        </Table>
      )}
    </>
  );
}

const PARTS = [['base_pay', 'Basic pay'], ['overtime', 'Overtime'], ['bonus', 'Bonus'], ['income_tax', 'Income tax'], ['social_insurance', 'National Insurance'], ['pension', 'Pension'], ['student_loan', 'Student loan'], ['other_deductions', 'Other deductions']] as const;

/** One draft, with every amount open to change. */
function DraftForm({ slip, name }: { slip: Tables<'payslips'>; name: string }) {
  const notes = ((slip.calculation as { notes?: string[] })?.notes ?? []);
  return (
    <section className="mt-5 animate-rise rounded-lg bg-accent p-5 sm:p-7">
      <h3 className="text-xl font-medium">{name}</h3>
      {notes.length > 0 && <ul className="mt-2 list-disc pl-5 text-muted-foreground">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      <ActionForm key={`${slip.id}${slip.updated_at}`} action={saveDraft} className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <input type="hidden" name="record" value={slip.id} />
        {PARTS.map(([key, label]) => <Labelled key={key} label={label}><Input name={key} inputMode="decimal" defaultValue={pounds(slip[`${key}_minor`])} /></Labelled>)}
        <Button variant="solid" className="justify-self-start">Save amounts</Button>
      </ActionForm>
      <ActionForm action={finishSlip} className="mt-4 flex flex-wrap gap-2"><input type="hidden" name="record" value={slip.id} /><Button name="do" value="issue">{`Issue ${money(slip.net_minor, slip.currency)}`}</Button><Button variant="outline" name="do" value="delete">Remove this draft</Button></ActionForm>
    </section>
  );
}

/** Hours waiting for approval, then recent ones. */
async function Timesheets({ staff }: { staff: Tables<'employees'>[] }) {
  const supabase = await createClient();
  const { data } = await supabase.from('working_hours').select('*').neq('status', 'DRAFT').order('started_at', { ascending: false }).limit(120);
  const name = (id: string) => staff.find((e) => e.id === id)?.full_name ?? 'Employee';
  const waiting = (data ?? []).filter((h) => h.status === 'SUBMITTED');
  return (
    <>
      <h2 className="mb-3 text-2xl">Waiting for you</h2>
      {!waiting.length && <Empty>Every timesheet has been answered.</Empty>}
      <ul>
        {waiting.map((h) => (
          <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-4">
            <div><p className="font-medium">{`${name(h.employee_id)}, ${hours(h.worked_minutes ?? 0)}`} <Tag>{say(h.kind).replace('Pto', 'Holiday')}</Tag></p><p className="text-muted-foreground">{`From ${moment(h.started_at)}${h.note ? `. ${h.note}` : ''}`}</p></div>
            <ActionForm action={reviewHours} className="flex flex-wrap gap-2"><input type="hidden" name="record" value={h.id} /><Button size="sm" variant="solid" name="answer" value="approve">Approve</Button><Button size="sm" variant="outline" name="answer" value="reject">Send back</Button></ActionForm>
          </li>
        ))}
      </ul>
      <h2 className="mb-3 mt-10 text-2xl">Recent</h2>
      <Table head={['Employee', 'Started', 'Worked', 'Kind', 'Status']}>
        {(data ?? []).filter((h) => h.status !== 'SUBMITTED').slice(0, 50).map((h) => <tr key={h.id}><td>{name(h.employee_id)}</td><td>{moment(h.started_at)}</td><td>{hours(h.worked_minutes ?? 0)}</td><td>{say(h.kind).replace('Pto', 'Holiday')}</td><td><Tag>{say(h.status)}</Tag></td></tr>)}
      </Table>
    </>
  );
}

/** The directory. One person opens at a time. */
function Employees({ staff, open }: { staff: Tables<'employees'>[]; open?: string }) {
  if (!staff.length) return <Empty>Nobody has been added yet.</Empty>;
  return (
    <ul>
      {staff.map((e) => (
        <li key={e.id} className="border-b py-4">
          <Link href={e.id === open ? '/hr?view=people' : `/hr?view=people&id=${e.id}`} aria-expanded={e.id === open} className="flex flex-wrap items-center justify-between gap-3">
            <span><span className="block text-lg font-medium">{e.full_name}</span><span className="text-muted-foreground">{`${e.job_title}, ${e.employee_number}`}</span></span>
            <span className="flex items-center gap-3"><span>{e.pay_basis === 'SALARIED' ? `${money(e.annual_salary_minor, e.currency)} a year` : `${money(e.hourly_rate_minor, e.currency)} an hour`}</span>{e.status !== 'ACTIVE' && <Tag>{say(e.status)}</Tag>}</span>
          </Link>
          {e.id === open && (
            <div className="mt-5 animate-rise">
              <EmployeeForm staff={staff} employee={e} />
              <ActionForm action={saveBank} clear className="mt-6 grid items-end gap-3 rounded-lg bg-accent p-5 sm:grid-cols-2 xl:grid-cols-4">
                <input type="hidden" name="record" value={e.id} />
                <p className="col-span-full"><b className="font-semibold">Bank and National Insurance.</b> Encrypted when saved, and every change is logged. Leave this alone to keep what is there.</p>
                <Labelled label="National Insurance number"><Input name="national_id" autoComplete="off" required /></Labelled>
                <Labelled label="Sort code"><Input name="sort" inputMode="numeric" autoComplete="off" required /></Labelled>
                <Labelled label="Account number"><Input name="account" inputMode="numeric" autoComplete="off" required /></Labelled>
                <Button variant="solid">Encrypt and save</Button>
              </ActionForm>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Adds someone, or changes their record. */
function EmployeeForm({ staff, employee: e }: { staff: Tables<'employees'>[]; employee?: Tables<'employees'> }) {
  return (
    <ActionForm action={saveEmployee} clear={!e} className="grid max-w-5xl gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {e && <input type="hidden" name="record" value={e.id} />}
      <Labelled label="Full name"><Input name="full_name" defaultValue={e?.full_name} required /></Labelled>
      <Labelled label="Employee number"><Input name="employee_number" defaultValue={e?.employee_number} required /></Labelled>
      <Labelled label="Job title"><Input name="job_title" defaultValue={e?.job_title} required /></Labelled>
      <Labelled label="Work email"><Input name="work_email" type="email" defaultValue={e?.work_email} required /></Labelled>
      <Labelled label="Manager"><Select name="manager_id" defaultValue={e?.manager_id ?? ''}><option value="">No one</option>{staff.filter((s) => s.id !== e?.id).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</Select></Labelled>
      <Labelled label="RoamCut login email" hint={e?.profile_id ? 'Linked. Type another email to change it.' : 'Lets them clock in and read payslips.'}><Input name="login" type="email" /></Labelled>
      <Labelled label="Paid by"><Select name="pay_basis" defaultValue={e?.pay_basis ?? 'SALARIED'}><option value="SALARIED">Yearly salary</option><option value="HOURLY">Hour</option></Select></Labelled>
      <Labelled label="Yearly salary, £"><Input name="annual_salary" inputMode="decimal" defaultValue={pounds(e?.annual_salary_minor ?? null)} /></Labelled>
      <Labelled label="Hourly rate, £"><Input name="hourly_rate" inputMode="decimal" defaultValue={pounds(e?.hourly_rate_minor ?? null)} /></Labelled>
      <Labelled label="Tax code"><Input name="tax_code" placeholder="1257L" defaultValue={e?.tax_code ?? ''} /></Labelled>
      <Labelled label="Started"><Input name="started_on" type="date" defaultValue={e?.started_on} required /></Labelled>
      <Labelled label="Left"><Input name="ended_on" type="date" defaultValue={e?.ended_on ?? ''} /></Labelled>
      {e && <Labelled label="Status"><Select name="status" defaultValue={e.status}><option value="ACTIVE">Active</option><option value="ON_LEAVE">On leave</option><option value="TERMINATED">Left</option></Select></Labelled>}
      <Button className="col-span-full justify-self-start">{e ? 'Save changes' : 'Add employee'}</Button>
    </ActionForm>
  );
}
