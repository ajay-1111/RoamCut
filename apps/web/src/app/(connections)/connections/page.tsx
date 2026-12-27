// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import { callApi, type Connection } from '@/lib/api';
import { Heading } from '@/components/parts';
import { requirePortal } from '@/lib/auth';
import { ConnectionRow } from './connection-row';

export const metadata: Metadata = { title: 'Connections' };

export default async function ConnectionsPage() {
  await requirePortal('/connections');
  const result = await callApi<Connection[]>('/v1/connections');
  return (
    <>
      <Heading title="Connections" art="camera" />
      <p className=" max-w-prose text-lg text-muted-foreground">
        Choose which provider does each job. We test a provider before switching, and nothing
        changes if the test fails. Keys stay on the server and are never shown here.
      </p>
      {result.ok ? (
        <ul className="mt-4">
          {result.data.map((connection, i) => (
            <ConnectionRow key={connection.job} connection={connection} order={i} />
          ))}
        </ul>
      ) : (
        <p role="alert" className="mt-6 rounded-3xl border-2 border-foreground bg-accent px-5 py-4 font-medium">
          {result.message}
        </p>
      )}
    </>
  );
}
