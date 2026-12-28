// RoamCut. Author: Ajay Reddy Gopu
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { api } from '@/lib/api';
import { allowPhotos, photosExplained } from '@/lib/consent';
import { whereAmI, type Point } from '@/lib/place';
import { Body, Panel, Pill, Title } from './ui';

/** A button that adds photos. The first time, it says what happens to them and waits for a yes. */
export function AddPhotos({ label, kind, onPress }: { label: string; kind?: 'quiet' | 'solid'; onPress: () => void }) {
  const [known, setKnown] = useState(false);
  const [asking, setAsking] = useState(false);
  useEffect(() => { void photosExplained().then(setKnown); }, []);
  if (!asking) return <Pill kind={kind} label={label} onPress={() => (known ? onPress() : setAsking(true))} />;
  return (
    <Panel style={{ gap: 12 }}>
      <Title small>May we use the photos you choose?</Title>
      <Body>We see only the ones you pick, never the rest of your library. They are sent to our servers and our AI partners to make your film, then deleted.</Body>
      <Body>Choose only pictures that are yours to use, and ask people in them first, above all for children.</Body>
      <Pill kind="solid" label="Yes, choose photos" onPress={() => { setKnown(true); setAsking(false); void allowPhotos(); onPress(); }} />
      <Pill kind="outline" label="Not now" onPress={() => setAsking(false)} />
    </Panel>
  );
}

type State = 'asking' | 'looking' | 'found' | 'nothing' | 'refused' | 'skipped';

/** Offers to use the phone's location, and lists the places around it. Saying no changes nothing else. */
export function NearMe({ chosen, onPlace, onHere }: { chosen: string[]; onPlace: (name: string) => void; onHere: (here: Point | null) => void }) {
  const [state, setState] = useState<State>('asking');
  const [names, setNames] = useState<string[]>([]);

  /** Reads the location once, then asks what is around it. */
  const look = useCallback(async () => {
    setState('looking');
    const here = await whereAmI();
    if (!here) return setState('refused');
    onHere(here);
    const answer = await api<{ name: string }[]>('GET', `/v1/places?latitude=${here.latitude}&longitude=${here.longitude}`);
    const found = answer.ok ? [...new Set(answer.data.map((p) => p.name))].slice(0, 8) : [];
    setNames(found);
    setState(found.length ? 'found' : 'nothing');
  }, [onHere]);

  if (state === 'skipped') return null;
  return (
    <Panel style={{ gap: 12 }}>
      <Title small>{state === 'found' ? 'Around you now' : state === 'refused' ? 'Location is off' : 'Are you there now?'}</Title>
      <Body>{{
        asking: 'Turn on your location and we find the places around you, with photos taken right there. We look once, for this film only, and never follow you.',
        looking: 'Finding out where you are.',
        found: 'Tap the ones to include. We will also look for photos taken near you.',
        nothing: 'We will look for photos taken near you. Type the name of the place too.',
        refused: Platform.OS === 'web' ? 'You can allow it in your browser, or type a place instead.' : 'You can turn it on in Settings, or type a place instead.',
      }[state]}</Body>
      {state === 'found' && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{names.map((name) => <Pill key={name} small kind={chosen.includes(name) ? 'chosen' : 'quiet'} label={name} onPress={() => onPlace(name)} />)}</View>}
      {(state === 'asking' || state === 'looking') && <Pill kind="solid" disabled={state === 'looking'} label={state === 'looking' ? 'Looking…' : 'Turn on my location'} onPress={() => void look()} />}
      {state === 'refused' && Platform.OS !== 'web' && <Pill kind="solid" label="Open Settings" onPress={() => void Linking.openSettings()} />}
      {state === 'refused' && <Pill label="Try again" onPress={() => void look()} />}
      {state !== 'looking' && <Pill kind="outline" label={state === 'found' || state === 'nothing' ? 'Stop using my location' : 'No thanks, I will type a place'} onPress={() => { onHere(null); setState('skipped'); }} />}
    </Panel>
  );
}
