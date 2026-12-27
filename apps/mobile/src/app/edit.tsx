// RoamCut. Author: Ajay Reddy Gopu
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Clip } from '@/components/clip';
import { TrimBar } from '@/components/trim-bar';
import { Body, Choices, Field, Notice, Pill, Rise, Screen, Switch, Title } from '@/components/ui';
import { api } from '@/lib/api';
import { shareClip, upload } from '@/lib/media';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

const MUSIC = [{ value: 'none', label: 'None' }, { value: 'calm', label: 'Calm' }, { value: 'bright', label: 'Bright' }, { value: 'punchy', label: 'Punchy' }] as const;
type Made = { key: string; url: string; seconds: number };

/** Trims a clip, adds a caption, then shares it, posts it or keeps it. */
export default function Edit() {
  const { uri = '', bpm = '', title = '' } = useLocalSearchParams<{ uri: string; bpm: string; title: string }>();
  const { profile, age } = useSession();
  const [length, setLength] = useState(0);
  const [cut, setCut] = useState({ start: 0, end: 0 });
  const [caption, setCaption] = useState('');
  const [sound, setSound] = useState(true);
  const [music, setMusic] = useState<(typeof MUSIC)[number]['value']>('none');
  const [onBeat, setOnBeat] = useState(false);
  const [source, setSource] = useState('');
  const [made, setMade] = useState<Made | null>(null);
  const [state, setState] = useState<{ busy?: string; text?: string; error?: boolean }>({});
  const [canSave, setCanSave] = useState(true);

  const tempo = Number(bpm);

  /** Learns the clip's length once it loads. A guardian may have switched saving off. */
  function loaded(seconds: number) {
    if (length || !seconds) return;
    setLength(seconds);
    setCut({ start: 0, end: Math.min(seconds, 60) });
    if (profile?.guardian_id) {
      void supabase.from('family_controls').select('save_clips').maybeSingle().then(({ data }) => setCanSave(!!data?.save_clips));
    }
  }

  /** Uploads the clip the first time, then has it edited. */
  async function make() {
    setState({ busy: source ? 'Editing…' : 'Uploading…' });
    let key = source;
    if (!key) {
      const sent = await upload(uri, 'clip');
      if (!sent.ok) return setState({ text: sent.message, error: true });
      key = sent.data;
      setSource(key);
      setState({ busy: 'Editing…' });
    }
    const answer = await api<Made>('POST', '/v1/clips/edit', { key, ...cut, caption: caption.trim() || null, muted: !sound, bpm: onBeat && bpm ? Number(bpm) : null, beat: music === 'none' ? null : music, beat_bpm: tempo >= 60 && tempo <= 180 ? tempo : null });
    if (!answer.ok) return setState({ text: answer.message, error: true });
    setMade(answer.data);
    setState({});
  }

  /** Keeps the finished clip in the studio. It stays private. */
  async function keep() {
    if (!made) return;
    const { error } = await supabase.from('content_items').insert({ title: caption.trim() || title || 'Untitled clip', video_key: made.key, video_metadata: { seconds: made.seconds } });
    setState(error ? { text: 'We could not save that. Try again.', error: true } : { text: 'Saved to your studio. Only you can see it.' });
  }

  /** Opens the share menu. */
  async function share() {
    if (!made) return;
    try { await shareClip(made.url); } catch { setState({ text: 'We could not open that clip. Try again.', error: true }); }
  }

  return (
    <Screen back title={made ? 'Your cut' : 'Edit clip'}>
      <Rise><Clip key={made?.url ?? uri} uri={made?.url ?? uri} from={made ? 0 : cut.start} to={made ? undefined : cut.end || undefined} muted={!sound} style={{ alignSelf: 'center', aspectRatio: 9 / 16, height: 400, maxWidth: '100%' }} onLength={loaded} /></Rise>
      {state.text && <Notice text={state.text} error={state.error} />}
      {made ? (
        <Rise order={1} style={{ gap: 12, marginTop: 'auto' }}>
          {canSave && <Pill kind="main" label="Share or save to this phone" onPress={() => void share()} />}
          {age >= 18 && <Pill kind="solid" label="Post to the live map" onPress={() => router.push({ pathname: '/post', params: made })} />}
          <Pill label="Keep in my studio" onPress={() => void keep()} />
          <Pill kind="outline" label="Change the edit" onPress={() => { setMade(null); setState({}); }} />
        </Rise>
      ) : (
        <>
          {length > 0 && <Rise order={1}><TrimBar length={length} start={cut.start} end={cut.end} onChange={(start, end) => setCut({ start, end: Math.min(end, start + 60) })} /></Rise>}
          <Rise order={2} style={{ gap: 6 }}>
            <Field label="Caption" placeholder="Best free view in London" maxLength={120} value={caption} onChangeText={setCaption} />
            <Title small>Music</Title>
            <Choices options={MUSIC} value={music} onChange={setMusic} />
            <Body>{music === 'none' ? 'Add one of our own beats.' : `Made by RoamCut, so you can post it anywhere.${sound ? ' It plays quietly under your voice.' : ''}`}</Body>
            <Switch name="Keep the sound" on={sound} onChange={setSound} />
            {!!bpm && <Switch name="End on the beat" about={`Cuts to whole bars at ${bpm} beats a minute`} on={onBeat} onChange={setOnBeat} />}
          </Rise>
          <View style={{ gap: 10, marginTop: 'auto' }}>
            <Body>Your clip uploads to your private space. Its hidden location is removed.</Body>
            <Pill kind="main" disabled={!!state.busy || !length} label={state.busy ?? 'Make my cut'} onPress={() => void make()} />
          </View>
        </>
      )}
    </Screen>
  );
}
