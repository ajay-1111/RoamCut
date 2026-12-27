// RoamCut. Author: Ajay Reddy Gopu
import { useState } from 'react';
import { Art } from '@/components/art';
import { Body, Field, Notice, Pill, Rise, Screen, tap } from '@/components/ui';
import { signOut } from '@/lib/push';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

/** The second step of signing in, for people who switched it on. */
export default function Code() {
  const { reload } = useSession();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  /** Checks the code. The database refuses everything until this has worked. */
  async function check() {
    setBusy(true);
    const { data } = await supabase.auth.mfa.listFactors();
    const factorId = data?.totp.find((f) => f.status === 'verified')?.id;
    const { error } = factorId ? await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() }) : { error: true };
    setBusy(false);
    if (error) return setProblem(factorId ? 'That code is not right. Wait for the next one.' : 'We could not check that. Try again.');
    tap('done');
    await reload();
  }

  return (
    <Screen title="Enter your code">
      <Rise><Art name="shield" height={190} /></Rise>
      {!!problem && <Notice error text={problem} />}
      <Rise order={1} style={{ gap: 14 }}>
        <Body>Open your authenticator app and type the six digits for RoamCut.</Body>
        <Field label="Six-digit code" keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} value={code} onChangeText={setCode} onSubmitEditing={() => void check()} />
      </Rise>
      <Rise order={2} style={{ gap: 12, marginTop: 'auto' }}>
        <Pill kind="main" disabled={busy || code.trim().length !== 6} label={busy ? 'Checking' : 'Continue'} onPress={() => void check()} />
        <Pill label="Use another account" onPress={() => void signOut()} />
      </Rise>
    </Screen>
  );
}
