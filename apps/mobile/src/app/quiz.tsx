// RoamCut. Author: Ajay Reddy Gopu
import type { Enums } from '@roamcut/database';
import { useState } from 'react';
import { router } from 'expo-router';
import { Art } from '@/components/art';
import { Body, Notice, Pill, Rise, Screen, Title } from '@/components/ui';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

type Persona = Enums<'vibe_persona'>;
const QUESTIONS: { ask: string; answers: { text: string; persona: Persona }[] }[] = [
  { ask: 'What brings you here?', answers: [{ text: 'Making better clips', persona: 'CREATOR' }, { text: 'Trips, near and far', persona: 'TRAVELLER' }, { text: 'Things to do tonight', persona: 'EXPLORER' }] },
  { ask: 'A free afternoon is for', answers: [{ text: 'Filming and editing', persona: 'CREATOR' }, { text: 'Seeing a new place', persona: 'TRAVELLER' }, { text: 'Finding a good cafe', persona: 'EXPLORER' }] },
  { ask: 'What would help most?', answers: [{ text: 'Scripts and brand deals', persona: 'CREATOR' }, { text: 'Bills and packing', persona: 'TRAVELLER' }, { text: 'A map of what is on', persona: 'EXPLORER' }] },
];

/** Three taps that decide which tools come first. */
export default function Quiz() {
  const { profile, reload } = useSession();
  const [picked, setPicked] = useState<Persona[]>([]);
  const [failed, setFailed] = useState(false);
  const question = QUESTIONS[picked.length];

  /** Moves on, and saves after the last question. A three-way tie goes to the first answer. */
  async function answer(persona: Persona) {
    const all = [...picked, persona];
    setPicked(all);
    if (all.length < QUESTIONS.length || !profile) return;
    const chosen = all.find((p) => all.filter((x) => x === p).length > 1) ?? all[0]!;
    const { error } = await supabase.from('profiles').update({ persona: chosen, onboarded_at: new Date().toISOString() }).eq('id', profile.id);
    if (error) { setFailed(true); setPicked([]); return; }
    await reload();
    router.dismissTo('/');
  }

  return (
    <Screen back title={question?.ask ?? 'One moment'}>
      <Rise><Art name="compass" height={190} /></Rise>
      <Body>{question ? `Question ${picked.length + 1} of ${QUESTIONS.length}. You can change this any time.` : 'Setting up your home screen.'}</Body>
      {failed && <Notice error text="We could not save that. Try again." />}
      {question?.answers.map((a, i) => (
        <Rise key={a.text} order={i}><Pill style={{ marginTop: 6 }} label={a.text} onPress={() => void answer(a.persona)} /></Rise>
      ))}
      {!!question && <Rise order={4} style={{ marginTop: 'auto' }}><Title small>No wrong answers</Title><Body>Every tool stays available. This only changes the order.</Body></Rise>}
    </Screen>
  );
}
