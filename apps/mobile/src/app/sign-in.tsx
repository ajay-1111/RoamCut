// RoamCut. Author: Ajay Reddy Gopu
import { useState } from 'react';
import { Scene } from '@/components/scene';
import { Body, Field, Notice, Panel, Pill, Rise, Screen, Title } from '@/components/ui';
import { supabase } from '@/lib/supabase';

/** First screen: sign in or create an account. */
export default function SignIn() {
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  /** Signs in or creates an account. The session listener moves to the next screen. */
  async function submit() {
    if (!email.trim() || !password) return setNotice({ text: 'Enter your email and password.', error: true });
    setBusy(true);
    setNotice(null);
    const details = { email: email.trim(), password };
    const { data, error } = creating
      ? await supabase.auth.signUp(details)
      : await supabase.auth.signInWithPassword(details);
    if (error) setNotice({ text: error.message, error: true });
    else if (!data.session) setNotice({ text: 'Check your email to confirm your account, then sign in.' });
    setBusy(false);
  }

  return (
    <Screen>
      <Rise>
        <Panel style={{ gap: 16 }}>
          <Title small>RoamCut</Title>
          <Title>{'Roam somewhere.\nCut the film.'}</Title>
          <Scene height={170} />
        </Panel>
      </Rise>
      <Rise order={1} style={{ gap: 14 }}>
        <Field label="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <Field label="Password" secureTextEntry autoComplete={creating ? 'new-password' : 'current-password'} value={password} onChangeText={setPassword} onSubmitEditing={submit} />
        {notice && <Notice {...notice} />}
      </Rise>
      <Rise order={2} style={{ gap: 12, marginTop: 'auto' }}>
        <Pill kind="main" disabled={busy} label={busy ? 'Please wait…' : creating ? 'Create my account' : 'Sign in'} onPress={submit} />
        <Pill label={creating ? 'I already have an account' : 'Create an account'} onPress={() => { setCreating(!creating); setNotice(null); }} />
        {creating && <Body>Next we ask your age, so we can set up the right account.</Body>}
      </Rise>
    </Screen>
  );
}
