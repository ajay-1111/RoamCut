// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { palette, planNames, sayLength, sceneLength, type FilmFormat, type LookName, type MoodName } from '@roamcut/shared';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { AiNotice } from '@/components/ai-notice';
import { Art } from '@/components/art';
import { AddPhotos, NearMe } from '@/components/consent';
import { Icon } from '@/components/icon';
import { LookPicker } from '@/components/looks';
import { MoodPicker } from '@/components/moods';
import { ThumbnailMaker } from '@/components/thumbnail';
import { Body, card, Choices, Field, font, Notice, Panel, Pill, Rise, Row, Screen, Switch, tap, Title } from '@/components/ui';
import { VoicePicker, type VoiceList } from '@/components/voices';
import { api } from '@/lib/api';
import { askDirector, changeFilm, kindIcons, withHook, type Answer, type Kind } from '@/lib/director';
import { find } from '@/lib/folder';
import { chooseScenes, longestFilm, type Allowance, type Scene } from '@/lib/films';
import { useSettings } from '@/lib/settings';
import type { Point } from '@/lib/place';
import { supabase } from '@/lib/supabase';

type Options = { ready: boolean; left: number; edits_left: number; kinds: Kind[] };
type Direction = Tables<'directions'>;
const FORMATS = [{ value: 'REEL', label: 'Reel, tall' }, { value: 'VLOG', label: 'Vlog, wide' }] as const;
const LENGTHS: Record<FilmFormat, number[]> = { REEL: [15, 30, 45, 60], VLOG: [60, 120, 180, 240, 420] };
const VOICES = [{ value: '0', label: 'None' }, { value: '1', label: 'One' }, { value: '2', label: 'Two' }, { value: '3', label: 'Three' }] as const;
const MOST_FILES = 20;
const CHECK_MS = 2500;

/** Plans a whole film: people choose a type and name a place or share pictures, and we do the rest. */
export default function Director() {
  const { id, film } = useLocalSearchParams<{ id?: string; film?: string }>();
  const { plans } = useSettings();
  const [options, setOptions] = useState<Options | null>(null);
  const [left, setLeft] = useState<Allowance | null>(null);
  const [voices, setVoices] = useState<VoiceList>({ languages: [], voices: [] });
  const [past, setPast] = useState<Direction[]>([]);
  const [direction, setDirection] = useState<Direction | null>(null);
  const [kind, setKind] = useState('');
  const [format, setFormat] = useState<FilmFormat>('REEL');
  const [length, setLength] = useState(30);
  const [places, setPlaces] = useState('');
  const [here, setHere] = useState<Point | null>(null);
  const [notes, setNotes] = useState('');
  const [own, setOwn] = useState<Scene[]>([]);
  const [find, setFind] = useState(true);
  const [look, setLook] = useState<LookName | null>(null);
  const [mood, setMood] = useState<MoodName | null>(null);
  const [studies, setStudies] = useState(true);
  const [cast, setCast] = useState<string[]>([]);
  const [picking, setPicking] = useState(0);
  const [step, setStep] = useState('');
  const [problem, setProblem] = useState('');

  useFocusEffect(useCallback(() => {
    void (async () => {
      const [choices, list, mine, made] = await Promise.all([
        api<Options>('GET', '/v1/directions'), api<VoiceList>('GET', '/v1/voices'), supabase.rpc('film_allowance'),
        // Pictures are kept for a few days only, so older plans can no longer be made.
        supabase.from('directions').select('*').gte('created_at', new Date(Date.now() - (plans?.keep_days ?? 7) * 86_400_000).toISOString()).order('created_at', { ascending: false }).limit(12),
      ]);
      if (choices.ok) setOptions(choices.data);
      else setProblem(choices.message);
      if (list.ok) {
        setVoices(list.data);
        setCast((now) => (now.length || !list.data.languages[0] ? now : [`auto:${list.data.languages[0].code}`]));
      }
      setLeft(mine.data?.[0] ?? null);
      setPast(made.data ?? []);
      const wanted = (made.data ?? []).find((d) => (id ? d.id === id : d.status === 'QUEUED' || d.status === 'WORKING'));
      if (wanted) setDirection((now) => now ?? wanted);
    })();
  }, [id, plans?.keep_days]));

  // Looks in on a plan while it is being written.
  const busy = direction?.status === 'QUEUED' || direction?.status === 'WORKING';
  const waiting = direction?.id;
  useEffect(() => {
    if (!busy || !waiting) return;
    const timer = setInterval(() => {
      void supabase.from('directions').select('*').eq('id', waiting).maybeSingle().then(({ data }) => {
        if (!data) return;
        setDirection(data);
        if (data.status !== 'READY') return;
        tap('done');
        void api<Options>('GET', '/v1/directions').then((answer) => { if (answer.ok) setOptions(answer.data); });
      });
    }, CHECK_MS);
    return () => clearInterval(timer);
  }, [busy, waiting]);

  const longest = longestFilm(left, format);
  // Someone with nothing left can still plan and preview, so the shortest is always offered.
  const lengths = LENGTHS[format].filter((n, i) => i === 0 || n <= longest);
  const seconds = lengths.includes(length) ? length : lengths.at(-1)!;
  const chosen = options?.kinds.find((k) => k.id === kind);
  const named = places.split(/[,\n]/).map((p) => p.trim()).filter((p) => p.length > 1).slice(0, 6);
  const missing = !kind ? 'Choose a type of film first.' : !named.length && !own.length ? 'Name a place, or add your own pictures.' : '';

  // Only the latest version of each film.
  const ready = past.filter((d) => d.status === 'READY' && !past.some((o) => o.edits_of === d.id && o.status === 'READY'));

  /** Sets how many voices there are. New ones are chosen to suit the mood. */
  function setCount(count: number) {
    const language = voices.voices.find((v) => v.id === cast[0])?.language ?? cast[0]?.split(':')[1] ?? voices.languages[0]?.code;
    setCast(Array.from({ length: count }, (_, i) => cast[i] ?? `auto:${language}`));
    setPicking(0);
  }

  /** Sends the brief, then waits for the plan. */
  async function plan() {
    setProblem('');
    const answer = await askDirector({ kind, format, seconds, places: named, notes: notes.trim(), find_pictures: find, voices: cast, look, mood, find_studies: studies, here }, own, setStep);
    setStep('');
    if (!answer.ok) return setProblem(answer.message);
    const { data } = await supabase.from('directions').select('*').eq('id', answer.data.id).maybeSingle();
    setDirection(data);
  }

  if (direction?.status === 'READY' && direction.answer) return <Plan key={direction.id} direction={direction} film={film ?? null} editsLeft={options?.edits_left ?? 0} lengths={lengths} onOpen={setDirection} onAgain={() => setDirection(null)} />;
  if (direction) {
    const failed = direction.status === 'FAILED';
    const change = !!direction.wish;
    const source = past.find((d) => d.id === direction.edits_of);
    return (
      <Screen back title={failed ? 'That did not work' : change ? 'Changing your film' : 'Writing your film'}>
        <Rise style={{ gap: 14 }}>
          <Art name={failed ? 'clapper' : 'compass'} height={220} />
          <Body>{failed ? `${direction.problem ?? ''} It did not use up your plan.` : change ? 'We are making your change and checking the facts again. This takes under a minute. You can leave and come back.' : 'We are looking at your pictures, checking the facts and writing your hook and script. This takes about a minute. You can leave and come back.'}</Body>
        </Rise>
        {failed && <Pill kind="main" label={source ? 'Back to my film' : 'Try again'} onPress={() => setDirection(source ?? null)} />}
      </Screen>
    );
  }

  return (
    <Screen back title="Make it for me">
      <Rise style={{ gap: 6 }}>
        <Body>Choose a type and name a place, or share your photos and clips. We find the facts, write the hook and script, choose the pictures and make the thumbnail.</Body>
        {options && <Text style={styles.left}>{`${left ? `${planNames[left.tier]}: ` : ''}${options.left} written for you left this month.`}</Text>}
        {options && !options.ready && <Notice error text="This is not switched on yet. You can still make a film yourself." />}
      </Rise>

      <Rise order={1} style={{ gap: 10 }}>
        <Title small>What kind of film?</Title>
        <View accessibilityRole="radiogroup" style={styles.grid}>
          {options?.kinds.map((k) => (
            <Pressable key={k.id} accessibilityRole="radio" accessibilityState={{ checked: k.id === kind }} aria-checked={k.id === kind} accessibilityLabel={`${k.name}, ${k.about}`} onPress={() => { tap(); setKind(k.id); }} style={[styles.kind, k.id === kind && styles.on]}>
              <Icon name={kindIcons[k.id] ?? 'film'} size={28} lively />
              <Text style={styles.name}>{k.name}</Text>
              <Text style={styles.about}>{k.about}</Text>
            </Pressable>
          ))}
        </View>
      </Rise>

      <Rise order={2} style={{ gap: 10 }}>
        <Title small>Style</Title>
        <LookPicker value={look} none={{ name: 'Choose for me', about: 'Whatever suits your subject' }} onChange={setLook} />
      </Rise>

      <Rise order={2} style={{ gap: 10 }}>
        <Title small>Mood</Title>
        <MoodPicker value={mood} none={{ name: 'Choose for me', about: 'We match the words, voice and music to your subject' }} onChange={setMood} />
      </Rise>

      <Rise order={2} style={{ gap: 12 }}>
        <Title small>Where or what?</Title>
        <NearMe chosen={named} onHere={setHere} onPlace={(name) => setPlaces(named.includes(name) ? named.filter((n) => n !== name).join(', ') : [...named, name].slice(0, 6).join(', '))} />
        <Field label="Places or things, with commas between them" placeholder="London Bridge, London Eye" maxLength={400} value={places} onChangeText={setPlaces} />
        <Field label={chosen?.ask ?? 'Anything we should mention?'} multiline placeholder="Leave this empty if you like" maxLength={1500} value={notes} onChangeText={setNotes} />
      </Rise>

      <Rise order={3} style={{ gap: 12 }}>
        <Title small>Pictures</Title>
        {own.length > 0 && (
          <View style={styles.files}>
            {own.map((file) => (
              <Pressable key={file.id} accessibilityRole="button" accessibilityLabel={`Remove this ${file.kind}`} onPress={() => setOwn((now) => now.filter((f) => f.id !== file.id))}>
                {file.kind === 'photo' ? <Image source={{ uri: file.uri }} style={styles.file} /> : <View style={[styles.file, styles.clip]}><Icon name="film" size={28} lively /></View>}
                <View style={styles.remove}><Icon name="close" size={14} /></View>
              </Pressable>
            ))}
          </View>
        )}
        {own.length < MOST_FILES && <AddPhotos label={own.length ? 'Add more' : 'Add my photos and clips'} onPress={() => void chooseScenes(MOST_FILES - own.length).then((more) => setOwn((now) => [...now, ...more]))} />}
        <Switch name="Find free pictures for me" about="Only ones you may use, even to earn money" on={find} onChange={setFind} />
        <Switch name="Use university research" about="Published studies, as well as encyclopedias" on={studies} onChange={setStudies} />
      </Rise>

      <Rise order={4} style={{ gap: 12 }}>
        <Title small>Shape and length</Title>
        <Choices options={FORMATS} value={format} onChange={setFormat} />
        <Choices options={lengths.map((n) => ({ value: String(n), label: n < 60 ? `${n}s` : `${n / 60} min` }))} value={String(seconds)} onChange={(n) => setLength(Number(n))} />
        {!longest && left && <Body>{`You have no ${format === 'REEL' ? 'reels' : 'vlogs'} left to make this month. We can still write one for you to preview.`}</Body>}
      </Rise>

      {voices.voices.length > 0 && (
        <Rise order={5} style={{ gap: 12 }}>
          <Title small>Voices</Title>
          <Choices options={VOICES} value={String(cast.length) as (typeof VOICES)[number]['value']} onChange={(n) => setCount(Number(n))} />
          {cast.length > 1 && <Choices options={cast.map((_, i) => ({ value: String(i), label: `Voice ${i + 1}` }))} value={String(picking)} onChange={(n) => setPicking(Number(n))} />}
          {cast.length > 0 && <VoicePicker auto key={picking} list={voices} value={cast[picking] ?? ''} onChange={(voice) => setCast((now) => now.map((v, i) => (i === picking ? voice : v)))} />}
        </Rise>
      )}

      <Rise order={6} style={{ gap: 12 }}>
        {problem ? <Notice error text={problem} /> : null}
        {missing ? <Body>{missing}</Body> : null}
        <Body>AI writes and makes this from what you ask for. It is not made or checked by a person.</Body>
        <Pill kind="main" disabled={!!step || !!missing || !options?.ready || !options.left} label={step || (options?.left === 0 ? 'None left this month' : 'Write my film')} onPress={() => void plan()} />
        {options?.left === 0 && <Pill kind="outline" label="See plans" onPress={() => router.push('/plan')} />}
      </Rise>

      {ready.length > 0 && (
        <Rise order={7} style={{ gap: 4 }}>
          <Title small>Written before</Title>
          {ready.slice(0, 4).map((d) => <Row key={d.id} icon="wand" name={(d.answer as unknown as Answer).title} about={sayLength(Math.round((d.answer as unknown as Answer).design.scenes.reduce((sum, s) => sum + sceneLength(s.seconds, s.lines), 0)))} onPress={() => setDirection(d)} />)}
        </Rise>
      )}
    </Screen>
  );
}

/** A finished plan: choose an opening line and thumbnail, then make the film with one tap. */
function Plan({ direction, film, editsLeft, lengths, onOpen, onAgain }: { direction: Direction; film: string | null; editsLeft: number; lengths: number[]; onOpen: (next: Direction) => void; onAgain: () => void }) {
  const { id } = direction;
  const answer = useMemo(() => direction.answer as unknown as Answer, [direction.answer]);
  const { plans } = useSettings();
  const [hook, setHook] = useState(0);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [step, setStep] = useState('');
  const [problem, setProblem] = useState('');
  const { scenes } = answer.design;
  const cover = scenes[answer.cover_scene] ?? scenes[0]!;

  // The pictures are private, so each needs its own link.
  useEffect(() => {
    for (const key of new Set([answer.thumbnail_key, ...answer.design.scenes.filter((s) => s.kind === 'photo').map((s) => s.key)])) {
      void find(key).then((link) => { if (link.ok) setLinks((now) => ({ ...now, [key]: link.data })); });
    }
  }, [answer]);

  /** Opens the version before this one. */
  async function undo() {
    const { data } = await supabase.from('directions').select('*').eq('id', direction.edits_of!).maybeSingle();
    if (data) onOpen(data);
    else setProblem('The version before this one has gone.');
  }

  /** Makes the film exactly as planned, or its free opening seconds. */
  async function make(what: 'preview' | 'film') {
    setProblem('');
    setStep('Sending');
    const sent = await api<{ id: string }>('POST', '/v1/films', { film_id: film, direction_id: id, title: answer.title, format: answer.format, design: withHook(answer, hook), make: what });
    setStep('');
    if (!sent.ok) return setProblem(`${sent.message.replace(/\.$/, '')}.`);
    router.replace(`/film?id=${sent.data.id}`);
  }

  return (
    <Screen back title={answer.title}>
      {answer.reply ? <Notice text={answer.reply} /> : null}
      {direction.edits_of && <Pill small label="Go back to the version before" onPress={() => void undo()} />}
      <Rise style={{ gap: 12 }}>
        <Title small>Thumbnail</Title>
        <ThumbnailMaker format={answer.format} words={answer.covers[0] ?? answer.title} ideas={answer.covers} from={{ key: cover.key, at: cover.start, focus: cover.focus ?? 0.5, look: answer.design.look ?? null, cut: cover.cut ?? false, extras: cover.extras ?? [] }} url={links[answer.thumbnail_key]} />
      </Rise>

      <Rise order={1} style={{ gap: 10 }}>
        <Title small>{answer.hooks.length > 1 ? 'Choose your opening line' : 'Opening line'}</Title>
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {answer.hooks.map((words, i) => (
            <Pressable key={words} accessibilityRole="radio" accessibilityState={{ checked: i === hook }} aria-checked={i === hook} onPress={() => { tap(); setHook(i); }} style={[styles.hook, i === hook && styles.on]}>
              <Text style={styles.name}>{words}</Text>
            </Pressable>
          ))}
        </View>
      </Rise>

      <Rise order={2} style={{ gap: 10 }}>
        <Title small>The film</Title>
        {scenes.map((scene, i) => {
          const lines = scene.lines.map((l) => l.text);
          if (i === 0 && lines.length) lines[0] = answer.hooks[hook] ?? lines[0]!;
          return (
            <View key={`${scene.key}-${i}`} style={styles.scene}>
              {links[scene.key] ? <Image source={{ uri: links[scene.key] }} style={styles.file} /> : <View style={[styles.file, styles.clip]}><Icon name="film" size={26} lively /></View>}
              <View style={{ flex: 1 }}>
                <Text style={styles.about}>{`Scene ${i + 1}`}</Text>
                <Text style={styles.line}>{lines.join(' ') || 'Music only'}</Text>
              </View>
            </View>
          );
        })}
      </Rise>

      <Rise order={3} style={{ gap: 12 }}>
        {(answer.doubts ?? []).length > 0 && <Panel><Text style={styles.name}>Please check these lines</Text>{answer.doubts!.map((d) => <Body key={d}>{d}</Body>)}</Panel>}
        {problem ? <Notice error text={problem} /> : null}
        <Pill kind="main" disabled={!!step} label={step || 'Make my film'} onPress={() => void make('film')} />
        <Pill disabled={!!step} label={`Preview the first ${plans?.preview_seconds ?? 10} seconds, free`} onPress={() => void make('preview')} />
        <Pill label="Change it by hand" onPress={() => router.push(`/film?plan=${id}&hook=${hook}`)} />
      </Rise>

      <Editor direction={direction} left={editsLeft} lengths={lengths} onOpen={onOpen} />

      <Rise order={4} style={{ gap: 12 }}>
        <Title small>Words for your post</Title>
        <Panel><Text selectable style={styles.line}>{answer.post}</Text></Panel>
        <Pill kind="outline" label="Copy or share these words" onPress={() => void Share.share({ message: answer.post }).catch(() => undefined)} />
        {answer.credits.length > 0 && <Body>Keep the photo credits in your post. Their licences ask for it.</Body>}
        {!!answer.tip && <Body>{`Filming tip: ${answer.tip}`}</Body>}
      </Rise>

      {answer.sources.length > 0 && (
        <Rise order={5} style={{ gap: 4 }}>
          <Title small>Where the facts come from</Title>
          {answer.sources.map((s) => <Row key={s.url} icon="shield" name={s.title} about={s.url.split('/')[2]} onPress={() => void WebBrowser.openBrowserAsync(s.url)} />)}
        </Rise>
      )}
      <AiNotice about={answer.title} />
      <Pill label="Start a different film" onPress={onAgain} />
    </Screen>
  );
}

const IDEAS = ['Make it funnier', 'Start with something more surprising', 'Use simpler words', 'Slow down and say less', 'Make the ending stronger', 'More dates and numbers'];

/** Where people say what to change, in their own words, as often as their plan allows. */
function Editor({ direction, left, lengths, onOpen }: { direction: Direction; left: number; lengths: number[]; onOpen: (next: Direction) => void }) {
  const brief = direction.brief as unknown as { seconds: number; uploads?: { key: string }[] };
  const [wish, setWish] = useState('');
  const [seconds, setSeconds] = useState(brief.seconds);
  const [fresh, setFresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const options = [...new Set([...lengths, brief.seconds])].sort((a, b) => a - b);

  /** Sends the change, then waits for the new version. */
  async function send() {
    setBusy(true);
    setProblem('');
    const answer = await changeFilm(direction.id, wish.trim(), seconds, fresh, (brief.uploads ?? []).map((u) => u.key));
    if (answer.ok) {
      const { data } = await supabase.from('directions').select('*').eq('id', answer.data.id).maybeSingle();
      if (data) return onOpen(data);
    }
    setBusy(false);
    setProblem(answer.ok ? 'We lost our connection. Try again.' : answer.message);
  }

  return (
    <Rise order={3} style={{ gap: 12 }}>
      <Title small>Change it in words</Title>
      <Body>{`Tell the AI editor what you want, and it changes only that. ${left < 0 ? 'Your plan has no monthly limit.' : `${left} change${left === 1 ? '' : 's'} left this month.`}`}</Body>
      <Field label="What should we change?" multiline maxLength={600} placeholder="Open with the sunset, and say that entry is free on Fridays" value={wish} onChangeText={setWish} />
      <View style={styles.files}>{IDEAS.map((idea) => <Pill key={idea} small label={idea} onPress={() => setWish((now) => (now.includes(idea) ? now : `${now ? `${now.replace(/\.?$/, '.')} ` : ''}${idea}`))} />)}</View>
      {options.length > 1 && <Choices options={options.map((n) => ({ value: String(n), label: n < 60 ? `${n}s` : `${n / 60} min` }))} value={String(seconds)} onChange={(n) => setSeconds(Number(n))} />}
      <Switch name="Look for new pictures too" about="Takes a little longer" on={fresh} onChange={setFresh} />
      {problem ? <Notice error text={problem} /> : null}
      <Pill kind="solid" disabled={busy || wish.trim().length < 2 || left === 0} label={busy ? 'Sending' : left === 0 ? 'No changes left this month' : 'Change my film'} onPress={() => void send()} />
      {left === 0 && <Pill kind="outline" label="See plans" onPress={() => router.push('/plan')} />}
    </Rise>
  );
}

const styles = StyleSheet.create({
  left: { color: palette.muted, fontFamily: font.medium, fontSize: 15 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kind: { ...card, flexBasis: '46%', flexGrow: 1, gap: 4, padding: 16 },
  on: { borderColor: palette.blue, borderWidth: 2 },
  name: { color: palette.ink, fontFamily: font.semibold, fontSize: 16 },
  about: { color: palette.muted, fontFamily: font.regular, fontSize: 14 },
  line: { color: palette.ink, fontFamily: font.regular, fontSize: 16, lineHeight: 23 },
  hook: { ...card, padding: 16 },
  scene: { ...card, alignItems: 'center', flexDirection: 'row', gap: 14, padding: 12 },
  files: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  file: { backgroundColor: palette.mist, borderRadius: 16, height: 76, width: 76 },
  clip: { alignItems: 'center', justifyContent: 'center' },
  remove: { ...card, borderRadius: 14, padding: 6, position: 'absolute', right: -4, top: -4 },
});
