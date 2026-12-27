// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import { TableCounts } from '@/components/table-counts';
import { requirePortal } from '@/lib/auth';

export const metadata: Metadata = { title: 'Support desk' };

export default async function SupportPage() {
  await requirePortal('/support');
  return (
    <>
      <h1 className="mb-6 text-3xl sm:text-4xl">Support desk</h1>
      <TableCounts
        items={[
          { table: 'incidents', label: 'Incidents' },
          { table: 'incident_updates', label: 'Timeline updates' },
          { table: 'b2b_partners', label: 'Partners' },
        ]}
      />
    </>
  );
}
