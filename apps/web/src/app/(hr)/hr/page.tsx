// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import { TableCounts } from '@/components/table-counts';
import { requirePortal } from '@/lib/auth';

export const metadata: Metadata = { title: 'HR and payroll' };

export default async function HrPage() {
  await requirePortal('/hr');
  return (
    <>
      <h1 className="mb-6 text-3xl sm:text-4xl">HR and payroll</h1>
      <TableCounts
        items={[
          { table: 'employees', label: 'Employees' },
          { table: 'working_hours', label: 'Time entries' },
          { table: 'payslips', label: 'Payslips' },
        ]}
      />
    </>
  );
}
