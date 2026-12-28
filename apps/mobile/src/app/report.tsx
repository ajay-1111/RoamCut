// RoamCut. Author: Ajay Reddy Gopu
import type { Enums, Tables } from '@roamcut/database';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Art } from '@/components/art';
import { Body, Choices, Field, Notice, Pill, Rise, Row, Screen, Title } from '@/components/ui';
import { supabase } from '@/lib/supabase';

type Category = Enums<'incident_category'>;
const ABOUT: { value: Category; label: string }[] = [
  { value: 'FILM', label: 'A film you made for me' }, { value: 'PAYMENT', label: 'A payment' }, { value: 'VENUE_DISPUTE', label: 'A place' },
  { value: 'ACCOUNT', label: 'My account' }, { value: 'BUG', label: 'The app' }, { value: 'OTHER', label: 'Something else' },
];

/** Starts a conversation with support, and lists earlier ones. */
export default function Report() {
  const { film } = useLocalSearchParams<{ film?: string }>();
  const [category, setCategory] = useState<Category>(film ? 'FILM' : 'PAYMENT');
  const [title, setTitle] = useState(film ? `My film “${film}”`.slice(0, 200) : '');
  const [description, setDescription] = useState('');
  const [mine, setMine] = useState<Pick<Tables<'incidents'>, 'id' | 'title' | 'status'>[]>([]);
  const [failed, setFailed] = useState(false);

  useFocusEffect(useCallback(() => {
    void supabase.from('incidents').select('id, title, status').order('created_at', { ascending: false }).limit(20).then(({ data }) => setMine(data ?? []));
  }, []));

  /** Sends the report and opens its conversation. */
  async function send() {
    const { data, error } = await supabase.from('incidents').insert({ category, title: title.trim(), description: description.trim() || null }).select('id').single();
    setFailed(!!error);
    if (data) router.replace(`/ticket/${data.id}`);
  }

  return (
    <Screen back title="Report a problem">
      <Rise><Art name="letter" height={150} /></Rise>
      {failed && <Notice error text="We could not send that. Try again." />}
      <Rise style={{ gap: 14 }}>
        <Title small>What is it about?</Title>
        <Choices options={ABOUT} value={category} onChange={setCategory} />
        <Field label="In a few words" placeholder="I was charged twice" maxLength={200} value={title} onChangeText={setTitle} />
        <Field label="Tell us more" placeholder={category === 'FILM' ? 'What is wrong, and where in the film? A wrong fact, a picture that should not be there, or something unfair to someone.' : 'When it happened and what you saw. Leave out card numbers and passwords.'} multiline maxLength={4000} value={description} onChangeText={setDescription} />
        <Pill kind="main" label="Send" disabled={!title.trim()} onPress={() => void send()} />
      </Rise>
      {mine.length > 0 && (
        <Rise order={1}>
          <Title small>Earlier reports</Title>
          {mine.map((t) => <Row key={t.id} icon="inbox" name={t.title} about={say(t.status)} onPress={() => router.push(`/ticket/${t.id}`)} />)}
        </Rise>
      )}
      {mine.length === 0 && <Body>We reply in your inbox.</Body>}
    </Screen>
  );
}

/** Turns FIX_DEPLOYED into "Fix deployed". */
export const say = (status: string) => status.charAt(0) + status.slice(1).toLowerCase().replaceAll('_', ' ');
