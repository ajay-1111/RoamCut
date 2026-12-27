// RoamCut. Author: Ajay Reddy Gopu
import type { Database } from '@roamcut/database';
import { Card, CardTitle } from '@/components/ui/card';
import { createClient } from '@/lib/supabase/server';

type Table = keyof Database['public']['Tables'];

/** Live row counts, as the signed-in user sees them through row-level security. */
export async function TableCounts({ items }: { items: { table: Table; label: string }[] }) {
  const supabase = await createClient();
  const counts = await Promise.all(
    items.map(async ({ table, label }) => {
      const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true });
      return { label, value: error ? null : (count ?? 0) };
    }),
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {counts.map(({ label, value }, i) => (
        <Card key={label} className="animate-rise" style={{ animationDelay: `${i * 70}ms` }}>
          <CardTitle>{label}</CardTitle>
          <p className="mt-2 text-4xl font-medium tracking-tight tabular-nums">
            {value === null ? <span className="text-base font-semibold">Could not load</span> : value}
          </p>
        </Card>
      ))}
    </div>
  );
}
