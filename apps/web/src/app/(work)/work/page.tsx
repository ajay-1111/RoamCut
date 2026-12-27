// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { Messages } from '@/components/messages';
import { Empty, Heading, Labelled, Select, Table, Tag } from '@/components/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { isEmployee, requireProfile } from '@/lib/auth';
import { day, hours, moment, money, say } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { addHours, clock, reviewTeam, submitHours } from './actions';

export const metadata: Metadata = { title: 'My work' };

export default async function WorkPage() {
  const profile = await requireProfile();
  const id = await isEmployee(profile.id);
  if (!id) redirect('/');
  const supabase = await createClient();
  const [{ data: entries }, { data: slips }, { data: team }, { data: waiting }] = await Promise.all([
    supabase.from('working_hours').select('*').eq('employee_id', id).order('started_at', { ascending: false }).limit(40),
    supabase.from('payslips').select('*').eq('employee_id', id).eq('status', 'ISSUED').order('period_start', { ascending: false }),
    supabase.rpc('my_team'),
    supabase.from('working_hours').select('*').neq('employee_id', id).eq('status', 'SUBMITTED').order('started_at').limit(40),
  ]);
  const open = entries?.find((e) => !e.ended_at);
  const ready = (entries ?? []).filter((e) => e.ended_at && (e.status === 'DRAFT' || e.status === 'REJECTED'));
  return (
    <>
      <Heading title="My work" art="clapper" />
      <Messages />
      <div className="grid items-start gap-8 xl:grid-cols-2">
        <section className="soft-fill animate-rise rounded-lg p-6">
          <h2 className="text-2xl">{open ? 'You are clocked in' : 'Ready to start?'}</h2>
          <p className="mt-1 text-muted-foreground">{open ? `Since ${moment(open.started_at)}` : 'Your hours start when you press the button.'}</p>
          <ActionForm action={clock} className="mt-5 flex flex-wrap items-end gap-3">
            {open && <><input type="hidden" name="open" value={open.id} /><Labelled label="Break, minutes" className="w-40"><Input name="break" inputMode="numeric" defaultValue="0" /></Labelled></>}
            <Button>{open ? 'Clock out' : 'Clock in'}</Button>
          </ActionForm>
          {ready.length > 0 && <ActionForm action={submitHours} className="mt-4 grid gap-2"><Button variant="solid" className="justify-self-start">{`Send ${ready.length} for approval`}</Button></ActionForm>}
        </section>
        <section className="animate-rise" style={{ animationDelay: '80ms' }}>
          <h2 className="mb-3 text-2xl">Add hours</h2>
          <ActionForm action={addHours} clear className="grid gap-3 sm:grid-cols-2">
            <Labelled label="Kind"><Select name="kind"><option value="REGULAR">Normal hours</option><option value="OVERTIME">Overtime</option><option value="PTO">Holiday</option><option value="SICK">Sick</option></Select></Labelled>
            <Labelled label="Day"><Input name="date" type="date" required /></Labelled>
            <Labelled label="From"><Input name="from" type="time" defaultValue="09:00" required /></Labelled>
            <Labelled label="To"><Input name="to" type="time" defaultValue="17:00" required /></Labelled>
            <Labelled label="Break, minutes"><Input name="break" inputMode="numeric" defaultValue="0" /></Labelled>
            <Labelled label="Note"><Input name="note" maxLength={200} /></Labelled>
            <Button variant="solid" className="justify-self-start">Send for approval</Button>
          </ActionForm>
        </section>
      </div>
      {!!waiting?.length && profile.role !== 'HR_FINANCE_MANAGER' && (
        <section className="mt-10">
          <h2 className="mb-3 text-2xl">Your team is waiting</h2>
          <ul>{waiting.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-4">
              <div><p className="font-medium">{`${team?.find((t) => t.id === h.employee_id)?.full_name ?? 'Team member'}, ${hours(h.worked_minutes ?? 0)}`} <Tag>{say(h.kind).replace('Pto', 'Holiday')}</Tag></p><p className="text-muted-foreground">{`From ${moment(h.started_at)}${h.note ? `. ${h.note}` : ''}`}</p></div>
              <ActionForm action={reviewTeam} className="flex gap-2"><input type="hidden" name="record" value={h.id} /><Button size="sm" variant="solid" name="answer" value="approve">Approve</Button><Button size="sm" variant="outline" name="answer" value="reject">Send back</Button></ActionForm>
            </li>
          ))}</ul>
        </section>
      )}
      <div className="mt-10 grid items-start gap-x-10 gap-y-10 xl:grid-cols-2">
        <section><h2 className="mb-3 text-2xl">Payslips</h2>
          {!slips?.length && <Empty>Your payslips appear here once HR issues them.</Empty>}
          <ul>{slips?.map((s) => <li key={s.id} className="flex items-center justify-between gap-3 border-b py-4"><span><b className="block font-medium">{`${day(s.period_start)} to ${day(s.period_end)}`}</b><span className="text-muted-foreground">{`${money(s.net_minor, s.currency)} on ${day(s.pay_date)}`}</span></span><Button asChild size="sm" variant="outline"><a href={`/work/payslip/${s.id}`} target="_blank" rel="noreferrer">Open PDF</a></Button></li>)}</ul>
        </section>
        <section><h2 className="mb-3 text-2xl">Your hours</h2>
          {!entries?.length && <Empty>Clock in, or add hours above.</Empty>}
          {!!entries?.length && <Table head={['Started', 'Worked', 'Kind', 'Status']}>{entries.map((e) => <tr key={e.id}><td className="whitespace-nowrap">{moment(e.started_at)}</td><td>{e.ended_at ? hours(e.worked_minutes ?? 0) : 'Now'}</td><td>{say(e.kind).replace('Pto', 'Holiday')}</td><td><Tag>{e.status === 'REJECTED' ? 'Sent back' : say(e.status)}</Tag></td></tr>)}</Table>}
        </section>
      </div>
    </>
  );
}
