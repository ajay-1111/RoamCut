// RoamCut. Author: Ajay Reddy Gopu
import { SharedTools } from '@roamcut/shared';
import { useState } from 'react';
import { Art } from '@/components/art';
import { Body, Field, Notice, Panel, Pill, Rise, Screen, Title } from '@/components/ui';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

const RULES = [
  ['Under 16', 'A parent or guardian links your account and chooses what is on.'],
  ['16 or 17', 'Your own account, with a private profile and no live map posts.'],
  ['18 or over', 'Everything, including live map posts and brand deals.'],
] as const;

/** Asks for a birth date, which decides the kind of account. */
export default function Age() {
  const { reload } = useSession();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  /** Saves the birth date. It can only be set once, so it is checked here first. */
  async function save() {
    const born = SharedTools.parseBirthDate(text);
    if (!born) return setProblem('Enter your date of birth as day, month and year, like 24/06/2004.');
    setBusy(true);
    const { error } = await supabase.rpc('set_birth_date', { born });
    if (error) setProblem(error.message);
    else await reload();
    setBusy(false);
  }

  return (
    <Screen title="When were you born?">
      <Rise><Art name="compass" height={150} /></Rise>
      <Rise><Body>You can only set this once, so check it before you continue. Nobody else sees it.</Body></Rise>
      <Rise order={1} style={{ gap: 12 }}>
        <Field label="Date of birth" placeholder="DD/MM/YYYY" keyboardType="numbers-and-punctuation" value={text} onChangeText={setText} onSubmitEditing={save} />
        {!!problem && <Notice error text={problem} />}
      </Rise>
      {RULES.map(([who, what], i) => (
        <Rise key={who} order={i + 2}><Panel><Title small>{who}</Title><Body>{what}</Body></Panel></Rise>
      ))}
      <Rise order={5} style={{ marginTop: 'auto' }}>
        <Pill kind="main" disabled={busy} label={busy ? 'Saving…' : 'Continue'} onPress={save} />
      </Rise>
    </Screen>
  );
}
