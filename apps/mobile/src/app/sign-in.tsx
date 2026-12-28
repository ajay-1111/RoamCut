// RoamCut. Author: Ajay Reddy Gopu
import { termsVersion } from '@roamcut/shared';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Art } from '@/components/art';
import { ReadTerms } from '@/components/terms';
import { Body, Field, Notice, Panel, Pill, Rise, Screen, Switch, Title } from '@/components/ui';
import { rememberAgreement } from '@/lib/consent';
import { useSettings } from '@/lib/settings';
import { supabase } from '@/lib/supabase';

/** First screen: sign in or create an account. */
export default function SignIn() {
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [reading, setReading] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const { signIn } = useSettings();
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  /** Signs in or creates an account. The session listener moves to the next screen. */
  async function submit() {
    if (!email.trim() || !password) return setNotice({ text: 'Enter your email and password.', error: true });
    setBusy(true);
    setNotice(null);
    const details = { email: email.trim(), password };
    const { data, error } = creating
      ? await supabase.auth.signUp({ ...details, options: { data: { terms_version: termsVersion } } })
      : await supabase.auth.signInWithPassword(details);
    if (error) setNotice({ text: error.message, error: true });
    else if (!data.session) setNotice({ text: 'Check your email to confirm your account, then sign in.' });
    setBusy(false);
  }

  /** Emails a six-digit code, for people who forgot their password. */
  async function emailCode() {
    if (!email.trim()) return setNotice({ text: 'Enter your email first.', error: true });
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } });
    // The same words either way, so nobody can test which emails have accounts.
    setNotice(error && error.status === 429 ? { text: 'Wait a minute, then ask for another code.', error: true } : { text: 'If you have an account, a code is on its way.' });
    setCode('');
  }

  /** Signs in with the emailed code. */
  async function enterCode() {
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: (code ?? '').trim(), type: 'email' });
    if (error) setNotice({ text: 'That code is wrong or has expired.', error: true });
  }

  /** Signs in with Google or Apple, once they are switched on in Supabase. */
  async function signInWith(provider: 'google' | 'apple') {
    if (creating) rememberAgreement();
    const redirectTo = Linking.createURL('/');
    const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true } });
    if (error || !data.url) return setNotice({ text: 'That sign-in is not available right now.', error: true });
    const back = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (back.type !== 'success') return;
    const answer = new URLSearchParams((back.url.split('#')[1] ?? back.url.split('?')[1]) ?? '');
    const [access_token, refresh_token, given] = [answer.get('access_token'), answer.get('refresh_token'), answer.get('code')];
    if (given) await supabase.auth.exchangeCodeForSession(given);
    else if (access_token && refresh_token) await supabase.auth.setSession({ access_token, refresh_token });
  }

  if (reading) return <ReadTerms onAgree={() => { setAgreed(true); setReading(false); }} onClose={() => setReading(false)} />;
  const held = creating && !agreed;
  return (
    <Screen>
      <Rise>
        <Panel style={{ gap: 16 }}>
          <Title small>RoamCut</Title>
          <Title>{'Roam somewhere.\nCut the film.'}</Title>
          <Art name="river" height={170} />
        </Panel>
      </Rise>
      <Rise order={1} style={{ gap: 14 }}>
        <Field label="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} />
        {code === null
          ? <Field label="Password" secureTextEntry autoComplete={creating ? 'new-password' : 'current-password'} value={password} onChangeText={setPassword} onSubmitEditing={submit} />
          : <Field label="Code from the email" keyboardType="number-pad" autoComplete="one-time-code" maxLength={8} value={code} onChangeText={setCode} onSubmitEditing={() => void enterCode()} />}
        {notice && <Notice {...notice} />}
      </Rise>
      <Rise order={2} style={{ gap: 12, marginTop: 'auto' }}>
        {code !== null && <Pill kind="main" disabled={code.trim().length < 6} label="Sign in with this code" onPress={() => void enterCode()} />}
        {code !== null && <Pill label="Use my password instead" onPress={() => { setCode(null); setNotice(null); }} />}
        {creating && <Switch name="I have read and agree to the terms and the privacy notice" about={agreed ? undefined : 'Tap to read them. You need to agree before you can sign up.'} on={agreed} onChange={(on) => (on ? setReading(true) : setAgreed(false))} />}
        {code === null && <Pill kind="main" disabled={busy || held} label={busy ? 'Please wait…' : creating ? 'Create my account' : 'Sign in'} onPress={submit} />}
        <Pill label={creating ? 'I already have an account' : 'Create an account'} onPress={() => { setCreating(!creating); setNotice(null); }} />
        {!creating && code === null && <Pill kind="outline" label="Email me a code instead" onPress={() => void emailCode()} />}
        {code === null && (['google', 'apple'] as const).filter((p) => signIn.includes(p)).map((p) => <Pill key={p} kind="outline" disabled={held} label={`Continue with ${p === 'google' ? 'Google' : 'Apple'}`} onPress={() => void signInWith(p)} />)}
        {!creating && <Pill kind="outline" label="Terms and privacy" onPress={() => setReading(true)} />}
        {creating && <Body>Next we ask your age, so we can set up the right account.</Body>}
      </Rise>
    </Screen>
  );
}
