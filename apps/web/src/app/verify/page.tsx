// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { signOut } from '@/app/actions';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/server';
import { VerifyForm } from './verify-form';

export const metadata: Metadata = { title: 'Enter your code' };

/** The second step of signing in. */
export default async function VerifyPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (!data || data.nextLevel !== 'aal2' || data.currentLevel === 'aal2') redirect('/');
  return (
    <main className="mx-auto flex min-h-dvh max-w-md animate-rise flex-col justify-center gap-5 p-6">
      <h1 className="text-4xl">Enter your code</h1>
      <p className="text-muted-foreground">Open your authenticator app and type the six digits for RoamCut.</p>
      <VerifyForm />
      <form action={signOut}><Button variant="outline" className="w-full">Use another account</Button></form>
    </main>
  );
}
