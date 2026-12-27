// RoamCut. Author: Ajay Reddy Gopu
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Art } from '@/components/art';
import { Clip } from '@/components/clip';
import { Body, Choices, Field, Notice, Pill, Rise, Row, Screen, Switch, Title } from '@/components/ui';
import { api, type Place } from '@/lib/api';
import { whereAmI } from '@/lib/place';

const WHEN = [{ value: 'later', label: 'After I leave' }, { value: 'now', label: 'Right now' }] as const;

/** Puts a clip on the live map for 12 hours. */
export default function Post() {
  const { key, url } = useLocalSearchParams<{ key: string; url: string }>();
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [chosen, setChosen] = useState<Place | null>(null);
  const [words, setWords] = useState('');
  const [when, setWhen] = useState<'later' | 'now'>('later');
  const [named, setNamed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState(false);

  /** Lists places nearby, or places that match a name. */
  async function look(query: string) {
    const answer = await api<Place[]>('GET', `/v1/places?${query}`);
    setPlaces(answer.ok ? answer.data : []);
    setProblem(answer.ok ? '' : answer.message);
  }
  useEffect(() => {
    void whereAmI().then((here) => (here ? look(`latitude=${here.latitude}&longitude=${here.longitude}`) : setPlaces([])));
  }, []);

  /** Sends the clip. The server cuts it to five seconds. */
  async function post() {
    if (!chosen) return;
    setBusy(true);
    const answer = await api('POST', '/v1/checkins', { place_id: chosen.source_id, key, share_now: when === 'now', show_name: named });
    setBusy(false);
    if (answer.ok) setDone(true);
    else setProblem(answer.message);
  }

  if (done) {
    return (
      <Screen title="You are on the map">
        <Art name="pin" height={170} />
        <Rise><Clip uri={url} style={{ height: 360, width: '100%' }} /></Rise>
        <Body>{when === 'now' ? 'People can see it now. It vanishes after 12 hours.' : 'It appears in 30 minutes and vanishes after 12 hours.'}</Body>
        <Pill kind="main" label="Open the map" onPress={() => router.replace('/map')} />
      </Screen>
    );
  }
  return (
    <Screen back title="Post to the map">
      {problem ? <Notice error text={problem} /> : null}
      <Rise style={{ gap: 4 }}>
        <Title small>{chosen ? 'Where it goes' : 'Where are you?'}</Title>
        {chosen
          ? <Row icon="map" name={chosen.name} badge="Change" onPress={() => setChosen(null)} />
          : (
            <>
              {places === null && <Body>Finding places near you…</Body>}
              {places?.map((p) => <Row key={p.source_id} icon="map" name={p.name} onPress={() => setChosen(p)} />)}
              <Field label="Or find it by name" placeholder="Tate Modern, London" value={words} onChangeText={setWords} onSubmitEditing={() => void look(`words=${encodeURIComponent(words)}`)} />
              <Pill style={{ marginTop: 10 }} label="Search" disabled={words.trim().length < 2} onPress={() => void look(`words=${encodeURIComponent(words)}`)} />
            </>
          )}
      </Rise>
      <Rise order={1} style={{ gap: 10 }}>
        <Title small>When should people see it?</Title>
        <Choices options={WHEN} value={when} onChange={setWhen} />
        <Body>{when === 'later' ? 'It appears 30 minutes from now, so nobody can tell you are there.' : 'Anyone looking at the map can tell someone is here.'}</Body>
        <Switch name="Show my name" about="Off means the clip is anonymous" on={named} onChange={setNamed} />
      </Rise>
      <View style={{ gap: 10, marginTop: 'auto' }}>
        <Body>The map shows the first five seconds.</Body>
        <Pill kind="main" disabled={busy || !chosen} label={busy ? 'Posting…' : 'Post clip'} onPress={() => void post()} />
      </View>
    </Screen>
  );
}
