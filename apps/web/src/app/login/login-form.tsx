// RoamCut. Author: Ajay Reddy Gopu
'use client';

import { useActionState } from 'react';
import { signIn, type SignInState } from '@/app/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const initial: SignInState = { error: null, email: '' };

/** The email and password form. */
export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-[15px] font-medium">
        Email
        <Input name="email" type="email" autoComplete="username" defaultValue={state.email} required />
      </label>
      <label className="flex flex-col gap-1.5 text-[15px] font-medium">
        Password
        <Input name="password" type="password" autoComplete="current-password" required />
      </label>
      {state.error && (
        <p role="alert" className="rounded-3xl border-2 border-foreground bg-accent px-4 py-3 font-semibold">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
