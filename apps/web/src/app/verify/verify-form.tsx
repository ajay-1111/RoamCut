// RoamCut. Author: Ajay Reddy Gopu
'use client';

import { useActionState } from 'react';
import { verifyCode } from '@/app/actions';
import { Result } from '@/components/action-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/** Six digits and a button. */
export function VerifyForm() {
  const [result, action, pending] = useActionState(verifyCode, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <Input name="code" aria-label="Six-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus className="h-16 text-center text-2xl tracking-[0.4em]" />
      <Button disabled={pending}>{pending ? 'Checking…' : 'Continue'}</Button>
      <Result result={result} />
    </form>
  );
}
