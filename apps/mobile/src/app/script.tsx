// RoamCut. Author: Ajay Reddy Gopu
import { useState } from 'react';
import { ScriptView } from '@/components/script-view';
import { Art } from '@/components/art';
import { Body, Field, Notice, Pill, Rise, Screen } from '@/components/ui';
import { api, type Script } from '@/lib/api';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

const IDEAS = ['The history of espresso', 'Why flamingos are pink', 'How the Tube got its map'];

/** A checked script on any topic, for creators who are not out filming. */
export default function WriteScript() {
  const { profile } = useSession();
  const [topic, setTopic] = useState('');
  const [script, setScript] = useState<Script | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  /** Finds facts, then writes only from them. */
  async function write(about: string) {
    setTopic(about);
    setBusy(true);
    setNotice(null);
    const answer = await api<Script>('POST', '/v1/scripts', { topic: about.trim() });
    setBusy(false);
    if (answer.ok) setScript(answer.data);
    else setNotice({ text: answer.message, error: true });
  }

  /** Keeps the script in the studio. */
  async function keep() {
    if (!script?.story || !profile) return;
    const { error } = await supabase.from('content_items').insert({
      title: topic.trim(), topic: topic.trim(), ai_script: { lines: script.story.lines, framing: script.story.framing, bpm: script.story.bpm },
      ai_model: script.story.model, grounding_sources: script.facts.map(({ title, url }) => ({ title, url })),
    });
    setNotice(error ? { text: 'We could not save that. Try again.', error: true } : { text: 'Saved to your studio.' });
  }

  return (
    <Screen back title="Write a script">
      <Rise><Art name="clapper" height={150} /></Rise>
      <Rise style={{ gap: 12 }}>
        <Field label="What is it about?" placeholder="The history of espresso" maxLength={120} value={topic} onChangeText={setTopic} onSubmitEditing={() => topic.trim().length > 2 && void write(topic)} />
        <Pill kind="main" disabled={busy || topic.trim().length < 3} label={busy ? 'Checking the facts…' : script ? 'Write another' : 'Write it'} onPress={() => void write(topic)} />
      </Rise>
      {notice && <Notice {...notice} />}
      {script ? (
        <>
          <ScriptView key={script.story?.lines[0]?.say ?? 'facts'} script={script} />
          {script.story && <Pill kind="solid" label="Save to my studio" onPress={() => void keep()} />}
          <Body>{`${script.requests_left} left today.`}</Body>
        </>
      ) : (
        <Rise order={1} style={{ gap: 10 }}>
          <Body>RoamCut looks the topic up first, writes only what the sources support, and links every claim. Or start with one of these.</Body>
          {IDEAS.map((idea) => <Pill key={idea} disabled={busy} label={idea} onPress={() => void write(idea)} />)}
        </Rise>
      )}
    </Screen>
  );
}
