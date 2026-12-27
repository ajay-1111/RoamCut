// RoamCut. Author: Ajay Reddy Gopu
'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import type { Connection } from '@/lib/api';
import { changeConnection, testConnection, type Outcome } from './actions';

/** One job: which provider does it, whether it is on, and a test button. */
export function ConnectionRow({ connection, order }: { connection: Connection; order: number }) {
  const { job, label: name, active, backup, enabled, options } = connection;
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, start] = useTransition();
  const run = (work: () => Promise<Outcome>) => start(async () => setOutcome(await work()));
  const backupLabel = options.find((option) => option.name === backup)?.label;

  return (
    <li className="grid animate-rise grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 border-b py-5 md:grid-cols-[1fr_1.4fr_auto_auto]" style={{ animationDelay: `${order * 60}ms` }}>
      <div className="max-md:col-span-2">
        <h2 className="text-lg">{name}</h2>
        <p className="text-[15px] text-muted-foreground">{backupLabel ? `Backup: ${backupLabel}` : 'No backup'}</p>
      </div>
      <select
        aria-label={`${name} provider`}
        value={active}
        disabled={busy}
        onChange={(event) => { const chosen = event.target.value; run(() => changeConnection(job, { active: chosen })); }}
        className="h-12 w-full rounded-full max-md:col-span-2 border border-input bg-card px-5 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
      >
        {options.map((option) => (
          <option key={option.name} value={option.name} disabled={!option.has_keys && option.name !== active}>
            {option.label}{option.has_keys ? '' : ' (add its keys first)'}
          </option>
        ))}
      </select>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => run(() => testConnection(job))}>
        {busy ? 'Checking…' : 'Test'}
      </Button>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={`${name} on`}
        disabled={busy}
        onClick={() => run(() => changeConnection(job, { enabled: !enabled }))}
        className={`flex h-11 w-[68px] items-center rounded-full p-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60 ${enabled ? 'bg-primary' : 'bg-input'}`}
      >
        <span className={`size-8 rounded-full bg-card transition-transform ${enabled ? 'translate-x-6' : ''}`} />
      </button>
      <p role="status" className={`col-span-full ${outcome ? '' : 'sr-only'} ${outcome?.ok === false ? 'rounded-3xl border-2 border-foreground bg-accent px-5 py-3 font-medium' : 'text-muted-foreground'}`}>
        {outcome?.message}
      </p>
    </li>
  );
}
