// RoamCut. Author: Ajay Reddy Gopu
'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Result } from '@/components/action-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Outcome } from '@/lib/outcome';
import { browserClient } from '@/lib/supabase/client';

/** Turns two-step sign-in on or off with an authenticator app. */
export function TwoStep({ factor }: { factor: string | null }) {
  const router = useRouter();
  const [setup, setSetup] = useState<{ id: string; picture: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [result, setResult] = useState<Outcome | null>(null);

  /** Makes a new secret, clearing any earlier attempt that was never finished. */
  async function start() {
    const { mfa } = browserClient().auth;
    const { data: old } = await mfa.listFactors();
    await Promise.all((old?.all ?? []).filter((f) => f.status === 'unverified').map((f) => mfa.unenroll({ factorId: f.id })));
    const { data, error } = await mfa.enroll({ factorType: 'totp', issuer: 'RoamCut' });
    if (error || data.type !== 'totp') return setResult({ ok: false, message: 'That could not be started. Try again.' });
    setSetup({ id: data.id, picture: data.totp.qr_code, secret: data.totp.secret });
  }

  /** Checks the first code, which switches it on. */
  async function finish() {
    if (!setup) return;
    const { error } = await browserClient().auth.mfa.challengeAndVerify({ factorId: setup.id, code: code.trim() });
    if (error) return setResult({ ok: false, message: 'That code is not right. Wait for the next one.' });
    setSetup(null);
    setResult({ ok: true, message: 'Two-step sign-in is on.' });
    router.refresh();
  }

  /** Switches it off. Supabase only allows this in a session that passed both steps. */
  async function stop() {
    const { error } = await browserClient().auth.mfa.unenroll({ factorId: factor! });
    setResult(error ? { ok: false, message: 'Sign out, sign in again with your code, then try once more.' } : { ok: true, message: 'Two-step sign-in is off.' });
    router.refresh();
  }

  return (
    <div className="mt-2 flex flex-col gap-4">
      <p className="text-muted-foreground">{factor ? 'On. You need a code from your authenticator app each time you sign in.' : 'Add a code from an authenticator app, so a stolen password is not enough.'}</p>
      {setup && (
        <div className="flex flex-wrap items-center gap-5">
          {/* The picture is made by Supabase and holds only this person's new secret. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.picture} alt="QR code for your authenticator app" width={168} height={168} className="rounded-3xl border p-2" />
          <form className="flex min-w-56 flex-1 flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void finish(); }}>
            <p>Scan this in your authenticator app, or type <code className="break-all font-semibold">{setup.secret}</code></p>
            <Input aria-label="Six-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
            <Button variant="solid" disabled={code.trim().length !== 6}>Switch it on</Button>
          </form>
        </div>
      )}
      {!setup && <Button variant={factor ? 'outline' : 'solid'} className="self-start" onClick={() => void (factor ? stop() : start())}>{factor ? 'Switch it off' : 'Set it up'}</Button>}
      <Result result={result} />
    </div>
  );
}
