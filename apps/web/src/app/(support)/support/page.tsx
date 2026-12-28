// RoamCut. Author: Ajay Reddy Gopu
import type { Enums } from '@roamcut/database';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, KeepFresh } from '@/components/action-form';
import { Area, Empty, Heading, Labelled, Select, Tag, Views } from '@/components/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { requirePortal } from '@/lib/auth';
import { moment, say, timeLeft } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { cn } from '@/lib/utils';
import { addAffected, openIncident, postUpdate, removeClip, saveIncident } from './actions';

export const metadata: Metadata = { title: 'Support desk' };
const VIEWS = [{ view: 'open', label: 'Open' }, { view: 'mine', label: 'Mine' }, { view: 'late', label: 'Late' }, { view: 'payments', label: 'Payments' }, { view: 'venues', label: 'Venues' }, { view: 'done', label: 'Resolved' }, { view: 'new', label: 'New incident' }];
const SEVERITY = { P1: 'P1 critical', P2: 'P2 high', P3: 'P3 normal', P4: 'P4 low' };
const CATEGORIES: Enums<'incident_category'>[] = ['BUG', 'FILM', 'PAYMENT', 'VENUE_DISPUTE', 'ACCOUNT', 'SYSTEM_ALERT', 'OTHER'];
const STATUSES: Enums<'incident_status'>[] = ['INVESTIGATING', 'IDENTIFIED', 'FIX_DEPLOYED', 'RESOLVED', 'CLOSED'];
const DONE = '(RESOLVED,CLOSED)';

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ view?: string; id?: string }> }) {
  const me = await requirePortal('/support');
  const { view = 'open', id } = await searchParams;
  const supabase = await createClient();
  let query = supabase.from('incidents').select('*').order('severity').order('sla_due_at').limit(60);
  query = view === 'done' ? query.in('status', ['RESOLVED', 'CLOSED']) : query.not('status', 'in', DONE);
  if (view === 'mine') query = query.eq('assignee_id', me.id);
  if (view === 'late') query = query.lt('sla_due_at', new Date().toISOString());
  if (view === 'payments') query = query.eq('category', 'PAYMENT');
  if (view === 'venues') query = query.eq('category', 'VENUE_DISPUTE');
  const [{ data: queue, error }, { data: staff }] = await Promise.all([query, supabase.rpc('support_staff')]);
  const name = Object.fromEntries((staff ?? []).map((s) => [s.id, s.display_name]));
  return (
    <>
      <KeepFresh seconds={15} />
      <Heading title="Support desk" art="letter" />
      <Views base="/support" now={view} items={VIEWS} />
      {view === 'new' ? <NewIncident /> : (
        <div className="grid items-start gap-8 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className={cn(id && 'max-2xl:hidden')}>
            {!queue?.length && <Empty>{error ? 'The queue could not be loaded. Refresh to try again.' : view === 'done' ? 'Nothing has been resolved yet.' : 'Nothing here. New reports appear on their own.'}</Empty>}
            <ul>
              {queue?.map((row, i) => (
                <li key={row.id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                  <Link href={`/support?view=${view}&id=${row.id}`} aria-current={row.id === id ? 'true' : undefined} className={cn('-mx-3 flex flex-col gap-2 rounded-lg border-b px-3 py-4 transition hover:bg-accent', row.id === id && 'bg-accent')}>
                    <span className="flex justify-between gap-3"><span className="font-medium">{row.title}</span><span className="shrink-0 text-muted-foreground">{`#${row.reference}`}</span></span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[15px] text-muted-foreground">
                      <Tag strong={row.severity === 'P1'}>{SEVERITY[row.severity]}</Tag>{say(row.status)}
                      {row.sla_due_at && view !== 'done' && <b className="font-semibold text-foreground">{timeLeft(row.sla_due_at)}</b>}
                      <span>{row.assignee_id ? (name[row.assignee_id] ?? 'Assigned') : 'No owner'}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {id ? <Detail id={id} back={`/support?view=${view}`} staff={staff ?? []} /> : <div className="max-2xl:hidden"><Empty art="letter">Choose an incident to see its timeline and reply.</Empty></div>}
        </div>
      )}
    </>
  );
}

/** Everything about one incident. */
async function Detail({ id, back, staff }: { id: string; back: string; staff: { id: string; display_name: string }[] }) {
  const supabase = await createClient();
  const [{ data: ticket }, { data: updates }, { data: affected }] = await Promise.all([
    supabase.from('incidents').select('*').eq('id', id).maybeSingle(),
    supabase.from('incident_updates').select('*').eq('incident_id', id).order('created_at'),
    supabase.from('incident_affected_users').select('user_id').eq('incident_id', id),
  ]);
  if (!ticket) return <Empty>That incident could not be found.</Empty>;
  const people = [...new Set([ticket.reporter_id, ...(updates ?? []).map((u) => u.author_id)].filter((p): p is string => !!p))];
  const { data: names } = await supabase.from('profiles').select('id, display_name').in('id', people);
  const who = (person: string | null) => (person ? (names?.find((n) => n.id === person)?.display_name ?? 'Someone') : 'RoamCut server');
  const clip = /\[clip ([0-9a-f-]{36})\]/.exec(ticket.description ?? '')?.[1];
  return (
    <article key={id} className="animate-rise card rounded-lg p-5 sm:p-7">
      <Link href={back} className="mb-3 inline-flex h-11 items-center font-medium text-primary underline 2xl:hidden">Back to the queue</Link>
      <h2 className="text-2xl">{ticket.title}</h2>
      <p className="mt-1 text-muted-foreground">{`${say(ticket.status)}. Reported by ${who(ticket.reporter_id)} on ${moment(ticket.created_at)}. ${(affected?.length ?? 0) + (ticket.reporter_id ? 1 : 0)} ${affected?.length ? 'people' : 'person'} told about updates.`}</p>
      {ticket.description && <p className="mt-3 whitespace-pre-wrap">{ticket.description.replace(/\[clip [^\]]+\]/, '')}</p>}
      {clip && <ActionForm action={removeClip} className="mt-3 grid gap-2"><input type="hidden" name="clip" value={clip} /><Button variant="solid" size="sm" className="justify-self-start">Remove this clip from the map</Button></ActionForm>}

      <ol className="my-6 flex flex-col gap-3 border-l-2 border-glow pl-5">
        {(updates ?? []).map((u) => (
          <li key={u.id} className={cn('rounded-3xl bg-card p-4', u.is_internal && 'border border-dashed border-input bg-transparent')}>
            <p className="flex flex-wrap items-center gap-2 text-[15px] text-muted-foreground"><b className="font-semibold text-foreground">{who(u.author_id)}</b>{moment(u.created_at)}{u.new_status && <Tag>{say(u.new_status)}</Tag>}{u.is_internal && <Tag>Private note</Tag>}</p>
            <p className="mt-1 whitespace-pre-wrap">{u.body}</p>
          </li>
        ))}
        {!updates?.length && <li className="text-muted-foreground">No updates yet.</li>}
      </ol>

      <ActionForm action={postUpdate} clear className="grid gap-3">
        <input type="hidden" name="record" value={id} />
        <Labelled label="Reply or note"><Area name="body" required maxLength={5000} /></Labelled>
        <Labelled label="Move to"><Select name="new_status" defaultValue=""><option value="">{`Keep as ${say(ticket.status).toLowerCase()}`}</option>{STATUSES.map((s) => <option key={s} value={s}>{say(s)}</option>)}</Select></Labelled>
        <div className="flex flex-wrap gap-2"><Button name="as" value="update">Post update</Button><Button variant="outline" name="as" value="note">Save as private note</Button></div>
      </ActionForm>

      <ActionForm action={saveIncident} className="mt-7 grid gap-3 border-t pt-6 sm:grid-cols-2">
        <input type="hidden" name="record" value={id} />
        <Labelled label="Urgency"><Select key={ticket.severity} name="severity" defaultValue={ticket.severity}>{Object.entries(SEVERITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Labelled>
        <Labelled label="Owner"><Select key={ticket.assignee_id} name="assignee_id" defaultValue={ticket.assignee_id ?? ''}><option value="">No one</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.display_name}</option>)}</Select></Labelled>
        <Labelled label="Kind"><Select key={ticket.category} name="category" defaultValue={ticket.category}>{CATEGORIES.map((c) => <option key={c} value={c}>{say(c)}</option>)}</Select></Labelled>
        <Labelled label="Root cause" hint="The person who reported this can read it."><Input name="root_cause" defaultValue={ticket.root_cause ?? ''} /></Labelled>
        <Button variant="solid" className="justify-self-start">Save details</Button>
      </ActionForm>
      <ActionForm action={addAffected} clear className="mt-6 flex flex-wrap items-end gap-2 border-t pt-6">
        <input type="hidden" name="record" value={id} />
        <Labelled label="Tell someone else about this" className="min-w-52 flex-1"><Input name="email" type="email" placeholder="Their account email" required /></Labelled>
        <Button variant="outline">Add</Button>
      </ActionForm>
    </article>
  );
}

/** A form for problems the team spots first. */
function NewIncident() {
  return (
    <ActionForm action={openIncident} clear className="grid max-w-3xl animate-rise gap-4 sm:grid-cols-2">
      <Labelled label="What happened" className="col-span-full"><Input name="title" required maxLength={200} /></Labelled>
      <Labelled label="Details" className="col-span-full"><Area name="description" /></Labelled>
      <Labelled label="Kind"><Select name="category">{CATEGORIES.map((c) => <option key={c} value={c}>{say(c)}</option>)}</Select></Labelled>
      <Labelled label="Urgency"><Select name="severity" defaultValue="P3">{Object.entries(SEVERITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Labelled>
      <Button className="justify-self-start">Open incident</Button>
    </ActionForm>
  );
}
