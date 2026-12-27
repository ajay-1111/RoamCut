// RoamCut. Author: Ajay Reddy Gopu
import type { ReactNode } from 'react';
import { createClient } from '@/lib/supabase/server';

/** One titled list with an honest empty message. */
function List({ title, empty, rows, failed }: { title: string; empty: string; failed: boolean; rows: { id: string; name: string; note: ReactNode }[] }) {
  return (
    <section className="animate-rise" style={{ animationDelay: '420ms' }}>
      <h2 className="text-2xl">{title}</h2>
      <ul className="mt-3">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-4 border-b py-4">
            <span className="min-w-0 truncate font-medium">{row.name}</span>
            <span className="shrink-0 rounded-full bg-accent px-4 py-1.5 text-[15px] text-primary">{row.note}</span>
          </li>
        ))}
      </ul>
      {rows.length === 0 && <p className="mt-3 rounded-lg bg-accent p-5 text-muted-foreground">{failed ? 'This could not be loaded. Refresh to try again.' : empty}</p>}
    </section>
  );
}

const words = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');

/** What needs a decision: open incidents by urgency, and businesses waiting for approval. */
export async function Latest() {
  const supabase = await createClient();
  const [incidents, partners] = await Promise.all([
    supabase.from('incidents').select('id, title, severity, status').not('status', 'in', '(RESOLVED,CLOSED)').order('severity').order('created_at').limit(6),
    supabase.from('b2b_partners').select('id, business_name').eq('verification', 'PENDING').order('created_at').limit(6),
  ]);
  return (
    <div className="mt-10 grid gap-x-12 gap-y-10 xl:grid-cols-2">
      <List title="Open incidents" empty="Nothing is open. New reports appear here, most urgent first." failed={!!incidents.error}
        rows={(incidents.data ?? []).map((row) => ({ id: row.id, name: row.title, note: `${row.severity} ${words(row.status)}` }))} />
      <List title="Partners waiting for approval" empty="No business is waiting." failed={!!partners.error}
        rows={(partners.data ?? []).map((row) => ({ id: row.id, name: row.business_name, note: 'Pending' }))} />
    </div>
  );
}
