// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import { Latest } from '@/components/latest';
import { TableCounts } from '@/components/table-counts';
import { requirePortal } from '@/lib/auth';

export const metadata: Metadata = { title: 'Executive overview' };

export default async function AdminPage() {
  await requirePortal('/admin');
  return (
    <>
      <h1 className="mb-6 text-3xl sm:text-4xl">Executive overview</h1>
      <TableCounts
        items={[
          { table: 'profiles', label: 'Users' },
          { table: 'content_items', label: 'Content created' },
          { table: 'incidents', label: 'Incidents' },
          { table: 'b2b_partners', label: 'Partners' },
          { table: 'employees', label: 'Employees' },
          { table: 'audit_logs', label: 'Audit entries' },
        ]}
      />
      <Latest />
    </>
  );
}
