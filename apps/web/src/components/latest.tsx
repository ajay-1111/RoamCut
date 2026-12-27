// RoamCut. Author: Ajay Reddy Gopu
import Link from 'next/link';
import type { ReactNode } from 'react';
import { decide } from '@/app/(admin)/admin/actions';
import { ActionForm } from '@/components/action-form';
import { Empty, Tag } from '@/components/parts';
import { Button } from '@/components/ui/button';
import { say, timeLeft } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';

/** One titled list with an honest empty message. */
function List({ title, empty, failed, children }: { title: string; empty: string; failed: boolean; children: ReactNode[] }) {
  return (
    <section className="animate-rise" style={{ animationDelay: '420ms' }}>
      <h2 className="mb-3 text-2xl">{title}</h2>
      {children.length ? <ul>{children}</ul> : <Empty>{failed ? 'This could not be loaded. Refresh to try again.' : empty}</Empty>}
    </section>
  );
}

/** Approve and turn down buttons for one request. */
function Decide({ kind, id }: { kind: 'partner' | 'venue'; id: string }) {
  return (
    <ActionForm action={decide} className="flex flex-wrap gap-2">
      <input type="hidden" name="kind" value={kind} /><input type="hidden" name="record" value={id} />
      <Button size="sm" variant="solid" name="answer" value="approve">Approve</Button>
      <Button size="sm" variant="outline" name="answer" value="reject">Turn down</Button>
    </ActionForm>
  );
}

/** What needs a decision: urgent incidents, new businesses and venue claims. */
export async function Latest() {
  const supabase = await createClient();
  const [incidents, partners, venues] = await Promise.all([
    supabase.from('incidents').select('id, title, severity, status, sla_due_at').not('status', 'in', '(RESOLVED,CLOSED)').order('severity').order('created_at').limit(6),
    supabase.from('b2b_partners').select('id, business_name, contact_email').eq('verification', 'PENDING').order('created_at').limit(20),
    supabase.from('b2b_venues').select('id, partner_id, spot_id').eq('verification', 'PENDING').order('created_at').limit(20),
  ]);
  const [spots, owners] = await Promise.all([
    supabase.from('spots').select('id, label').in('id', (venues.data ?? []).map((v) => v.spot_id)),
    supabase.from('b2b_partners').select('id, business_name').in('id', (venues.data ?? []).map((v) => v.partner_id)),
  ]);
  const waiting = [
    ...(partners.data ?? []).map((p) => ({ id: p.id, kind: 'partner' as const, name: p.business_name, note: `New business, ${p.contact_email}` })),
    ...(venues.data ?? []).map((v) => ({ id: v.id, kind: 'venue' as const, name: spots.data?.find((s) => s.id === v.spot_id)?.label ?? 'A venue', note: `Claimed by ${owners.data?.find((o) => o.id === v.partner_id)?.business_name ?? 'a business'}` })),
  ];
  return (
    <div className="mt-10 grid gap-x-12 gap-y-10 xl:grid-cols-2">
      <List title="Open incidents" empty="Nothing is open. New reports appear here, most urgent first." failed={!!incidents.error}>
        {(incidents.data ?? []).map((row) => (
          <li key={row.id}><Link href={`/support?id=${row.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-4 hover:text-primary">
            <span className="min-w-0 font-medium">{row.title}</span>
            <span className="flex items-center gap-2"><Tag strong={row.severity === 'P1'}>{`${row.severity} ${say(row.status)}`}</Tag>{row.sla_due_at && <span className="text-[15px] text-muted-foreground">{timeLeft(row.sla_due_at)}</span>}</span>
          </Link></li>
        ))}
      </List>
      <List title="Waiting for approval" empty="No business or venue is waiting." failed={!!partners.error || !!venues.error}>
        {waiting.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-4">
            <span className="min-w-0"><span className="block font-medium">{row.name}</span><span className="text-muted-foreground">{row.note}</span></span>
            <Decide kind={row.kind} id={row.id} />
          </li>
        ))}
      </List>
    </div>
  );
}
