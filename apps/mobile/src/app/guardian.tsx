// RoamCut. Author: Ajay Reddy Gopu
import { useState } from 'react';
import { Art } from '@/components/art';
import { Body, Field, Notice, Panel, Pill, Rise, Screen, Title } from '@/components/ui';
import { signOut } from '@/lib/push';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

const STEPS = ['Ask them to open RoamCut on their phone.', 'They open Family and press Add a child.', 'They read you the code. It lasts 15 minutes.'];

/** Holds under 16s here until an adult links them. */
export default function Guardian() {
  const { reload } = useSession();
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  /** Links this account to the adult who made the code. */
  async function join() {
    setBusy(true);
    const { error } = await supabase.rpc('join_family', { code });
    if (error) setProblem(error.message);
    else await reload();
    setBusy(false);
  }

  return (
    <Screen title="Ask a parent or guardian">
      <Rise><Art name="letter" height={150} /></Rise>
      <Rise><Body>You need an adult to set up your account. You will always be able to see what they have switched on.</Body></Rise>
      <Rise order={1}>
        <Panel style={{ gap: 14 }}>
          {STEPS.map((step, i) => <Body key={step}>{`${i + 1}. ${step}`}</Body>)}
        </Panel>
      </Rise>
      <Rise order={2} style={{ gap: 12 }}>
        <Title small>Enter their code</Title>
        <Field label="Family code" autoCapitalize="characters" autoCorrect={false} maxLength={10} value={code} onChangeText={setCode} onSubmitEditing={join} />
        {!!problem && <Notice error text={problem} />}
      </Rise>
      <Rise order={3} style={{ gap: 12, marginTop: 'auto' }}>
        <Pill kind="main" disabled={busy || code.trim().length !== 10} label={busy ? 'Checking…' : 'Link my account'} onPress={join} />
        <Pill label="Sign out" onPress={() => void signOut()} />
      </Rise>
    </Screen>
  );
}
