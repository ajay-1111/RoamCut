// RoamCut. Author: Ajay Reddy Gopu
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Body, Field, Notice, Pill, Rise, tap, Title } from './ui';

/** Turns two-step sign-in on or off with an authenticator app. */
export function TwoStep() {
  const [factor, setFactor] = useState<string | null>(null);
  const [setup, setSetup] = useState<{ id: string; secret: string; uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  /** Finds out whether it is already on. */
  const load = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactor(data?.totp.find((f) => f.status === 'verified')?.id ?? null);
  }, []);
  useEffect(() => { void load(); }, [load]);

  /** Makes a new secret, clearing any earlier attempt that was never finished. */
  async function start() {
    const { mfa } = supabase.auth;
    const { data: old } = await mfa.listFactors();
    await Promise.all((old?.all ?? []).filter((f) => f.status === 'unverified').map((f) => mfa.unenroll({ factorId: f.id })));
    const { data, error } = await mfa.enroll({ factorType: 'totp', issuer: 'RoamCut' });
    if (error || data.type !== 'totp') return setNotice({ text: 'That could not be started. Try again.', error: true });
    setNotice(null);
    setSetup({ id: data.id, secret: data.totp.secret, uri: data.totp.uri });
  }

  /** Checks the first code, which switches it on. */
  async function finish() {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: setup!.id, code: code.trim() });
    if (error) return setNotice({ text: 'That code is not right. Wait for the next one.', error: true });
    tap('done');
    setSetup(null);
    setCode('');
    setNotice({ text: 'Two-step sign-in is on, here and on the web.' });
    await load();
  }

  /** Switches it off. This only works in a session that passed both steps. */
  async function stop() {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: factor! });
    setNotice(error ? { text: 'Sign out, sign in again with your code, then try once more.', error: true } : { text: 'Two-step sign-in is off.' });
    await load();
  }

  return (
    <Rise order={1} style={{ gap: 10 }}>
      <Title small>Two-step sign-in</Title>
      <Body>{factor ? 'On. You need a code from your authenticator app each time you sign in.' : 'Add a code from an authenticator app, so a stolen password is not enough.'}</Body>
      {notice && <Notice {...notice} />}
      {setup ? (
        <>
          <Pill kind="solid" label="Open my authenticator app" onPress={() => { Linking.openURL(setup.uri).catch(() => setNotice({ text: 'No authenticator app opened. Copy the key into it instead.', error: true })); }} />
          <Pill label="Copy the key instead" onPress={() => { void Clipboard.setStringAsync(setup.secret); setNotice({ text: 'Key copied. Paste it into your authenticator app.' }); }} />
          <Field label="Six-digit code from the app" keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} value={code} onChangeText={setCode} />
          <Pill kind="main" disabled={code.trim().length !== 6} label="Switch it on" onPress={() => void finish()} />
        </>
      ) : <Pill kind={factor ? 'outline' : 'solid'} label={factor ? 'Switch off two-step sign-in' : 'Set up two-step sign-in'} onPress={() => void (factor ? stop() : start())} />}
    </Rise>
  );
}
