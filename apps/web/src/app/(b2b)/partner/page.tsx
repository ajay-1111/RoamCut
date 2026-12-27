// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import { TableCounts } from '@/components/table-counts';
import { requirePortal } from '@/lib/auth';

export const metadata: Metadata = { title: 'Partner portal' };

export default async function PartnerPage() {
  await requirePortal('/partner');
  return (
    <>
      <h1 className="mb-6 text-3xl sm:text-4xl">Partner portal</h1>
      <TableCounts items={[{ table: 'b2b_partners', label: 'Businesses' }]} />
      <p className="mt-4 text-muted-foreground">
        Venue claims and campaigns come next.
      </p>
    </>
  );
}
