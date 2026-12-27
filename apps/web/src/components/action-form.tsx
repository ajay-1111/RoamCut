// RoamCut. Author: Ajay Reddy Gopu
'use client';

import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useRef, type ReactNode } from 'react';
import type { Outcome } from '@/lib/outcome';
import { cn } from '@/lib/utils';

/** A form that says what happened, and clears itself after a success if asked. */
export function ActionForm({ action, children, className, clear }: {
  action: (previous: Outcome | null, form: FormData) => Promise<Outcome>; children: ReactNode; className?: string; clear?: boolean;
}) {
  const [result, submit, pending] = useActionState(action, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (result?.ok && clear) form.current?.reset(); }, [result, clear]);
  return (
    <form ref={form} action={submit} className={className}>
      <fieldset disabled={pending} className="contents">{children}</fieldset>
      <Result result={result} />
    </form>
  );
}

/** The outcome, announced to screen readers. A problem gets a border and more weight. */
export function Result({ result }: { result: Outcome | null }) {
  return (
    <p role="status" className={cn('col-span-full', !result && 'sr-only', result && (result.ok ? 'text-muted-foreground' : 'rounded-3xl border-2 border-foreground bg-card px-5 py-3 font-medium'))}>
      {result?.message}
    </p>
  );
}

/** Refreshes the page's data while someone is looking at it. */
export function KeepFresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden && !document.activeElement?.matches('input, textarea, select')) router.refresh(); }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
