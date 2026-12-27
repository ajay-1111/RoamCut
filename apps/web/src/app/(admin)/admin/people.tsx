// RoamCut. Author: Ajay Reddy Gopu
import type { UserRole } from '@roamcut/database';
import { ActionForm } from '@/components/action-form';
import { Empty, Select, Table, Tag } from '@/components/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { moment } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { changeRole } from './actions';

const ROLES: { role: UserRole; label: string }[] = [
  { role: 'B2C_USER', label: 'App user' }, { role: 'B2B_PARTNER', label: 'Business partner' }, { role: 'SUPPORT_AGENT', label: 'Support agent' },
  { role: 'HR_FINANCE_MANAGER', label: 'HR and finance' }, { role: 'SUPER_ADMIN', label: 'Administrator' },
];
const PLAN = { FREE: 'Free', PRO: 'Pro', TRIP_PASS: 'Trip Pass' };

/** Finds a person and changes what they may do. */
export async function People({ find }: { find: string }) {
  const supabase = await createClient();
  const { data } = find.trim().length > 2 ? await supabase.rpc('find_people', { search: find }) : { data: null };
  return (
    <>
      <form className="mb-6 flex max-w-xl gap-2">
        <input type="hidden" name="view" value="people" />
        <Input name="find" type="search" aria-label="Email or name" placeholder="Email or name" defaultValue={find} minLength={3} required />
        <Button>Find</Button>
      </form>
      {!data && <Empty>Search for someone by at least three letters of their email or name.</Empty>}
      {data?.length === 0 && <Empty>Nobody matches that.</Empty>}
      <ul>
        {data?.map((person) => (
          <li key={person.id} className="grid animate-rise items-center gap-3 border-b py-5 lg:grid-cols-[1fr_auto]">
            <div className="min-w-0"><p className="truncate text-lg font-medium">{person.display_name ?? 'No name'}</p><p className="truncate text-muted-foreground">{person.email} <Tag>{PLAN[person.tier]}</Tag></p></div>
            <ActionForm action={changeRole} className="flex flex-wrap gap-2">
              <input type="hidden" name="record" value={person.id} />
              <Select name="role" aria-label={`Role for ${person.email}`} defaultValue={person.role} className="w-auto">{ROLES.map((r) => <option key={r.role} value={r.role}>{r.label}</option>)}</Select>
              <Button variant="solid">Change role</Button>
            </ActionForm>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Lists the names of the fields that changed, because values can be long or private. */
function changed(before: unknown, after: unknown): string {
  const [a, b] = [(before ?? {}) as Record<string, unknown>, (after ?? {}) as Record<string, unknown>];
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => k !== 'updated_at' && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  if ('role' in a && 'role' in b && a.role !== b.role) return `role: ${String(a.role)} to ${String(b.role)}`;
  return keys.slice(0, 5).join(', ') + (keys.length > 5 ? ` and ${keys.length - 5} more` : '');
}

/** The newest entries of the log that nobody can edit. */
export async function Audit() {
  const supabase = await createClient();
  const { data } = await supabase.from('audit_logs').select('*').order('id', { ascending: false }).limit(100);
  const ids = [...new Set((data ?? []).flatMap((r) => (r.actor_id ? [r.actor_id] : [])))];
  const { data: people } = ids.length ? await supabase.from('profiles').select('id, display_name').in('id', ids) : { data: [] };
  const name = Object.fromEntries((people ?? []).map((p) => [p.id, p.display_name ?? 'No name']));
  if (!data?.length) return <Empty>Nothing has been recorded yet.</Empty>;
  return (
    <>
      <p className="mb-5 max-w-prose text-muted-foreground">Changes to roles, pay, payments, partners and settings. Nobody can edit or delete these entries, including you.</p>
      <Table head={['When', 'Who', 'What', 'Where', 'Fields']}>
        {data.map((row) => (
          <tr key={row.id}><td className="whitespace-nowrap">{moment(row.occurred_at)}</td><td>{row.actor_id ? (name[row.actor_id] ?? 'Deleted account') : 'RoamCut server'}</td><td><Tag>{row.action.toLowerCase().replaceAll('_', ' ')}</Tag></td><td>{row.table_name.replaceAll('_', ' ')}</td><td className="text-muted-foreground">{changed(row.old_data, row.new_data)}</td></tr>
        ))}
      </Table>
    </>
  );
}
