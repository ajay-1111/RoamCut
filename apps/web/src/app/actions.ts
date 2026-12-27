// RoamCut. Author: Ajay Reddy Gopu
'use server';

import { redirect } from 'next/navigation';
import { text, type Outcome } from '@/lib/outcome';
import { createClient } from '@/lib/supabase/server';

export type SignInState = { error: string | null; email: string };

/** Signs someone in, or returns a message for the form. */
export async function signIn(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  if (!email || !password) return { error: 'Enter your email and password.', email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const messages: Record<string, string> = {
      invalid_credentials: 'That email and password do not match.',
      email_not_confirmed: 'Confirm your email address first, then sign in.',
    };
    const fallback = 'Could not sign in. Please try again in a moment.';
    return { error: messages[error.code ?? ''] ?? fallback, email };
  }
  redirect('/');
}

/** Ends the session on this device. */
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

/** Checks the authenticator code, which raises the session to its second level. */
export async function verifyCode(_previous: Outcome | null, form: FormData): Promise<Outcome> {
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.listFactors();
  const factorId = data?.totp.find((f) => f.status === 'verified')?.id;
  if (!factorId) redirect('/');
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: text(form, 'code') });
  if (error) return { ok: false, message: 'That code is not right. Wait for the next one.' };
  redirect('/');
}
