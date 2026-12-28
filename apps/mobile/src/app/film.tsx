// RoamCut. Author: Ajay Reddy Gopu
import type { Json, Tables } from '@roamcut/database';
import { palette, planNames, sayLength, shareScript, type FilmFormat } from '@roamcut/shared';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AiNotice } from '@/components/ai-notice';
import { Art } from '@/components/art';
import { Clip } from '@/components/clip';
import { AddPhotos } from '@/components/consent';
import { LookPicker } from '@/components/looks';
import { MoodPicker } from '@/components/moods';
import { SceneCard } from '@/components/scene-card';
import { Thumbnail } from '@/components/thumbnail';
import { Body, card, Choices, Field, font, Notice, Panel, Pill, Rise, Screen, Switch, tap, Title } from '@/components/ui';
import { VoicePicker, type VoiceList } from '@/components/voices';
import { api } from '@/lib/api';
import { chooseScenes, filmLength, longestFilm, openFilm, sendFilm, type Allowance, type Draft, type Scene } from '@/lib/films';
import { withHook, type Answer } from '@/lib/director';
import { addToPhotos, find, hasFolder, keepFilm, onPhone } from '@/lib/folder';
import { shareClip } from '@/lib/media';
import { useSession } from '@/lib/session';
import { useSettings } from '@/lib/settings';
import { supabase } from '@/lib/supabase';

const FORMATS = [{ value: 'REEL', label: 'Reel, tall' }, { value: 'VLOG', label: 'Vlog, wide' }] as const;
const VOICES = [{ value: 'none', label: 'No voice' }, { value: 'one', label: 'One voice' }, { value: 'story', label: 'Several' }] as const;
const MUSIC = [{ value: 'none', label: 'None' }, { value: 'calm', label: 'Calm' }, { value: 'bright', label: 'Bright' }, { value: 'punchy', label: 'Punchy' }, { value: 'pulse', label: 'Story' }, { value: 'epic', label: 'Epic' }, { value: 'news', label: 'News' }, { value: 'tender', label: 'Tender' }, { value: 'mystery', label: 'Mystery' }, { value: 'hope', label: 'Hopeful' }, { value: 'festive', label: 'Festive' }] as const;
const MOST_SCENES = 60;
const MOST_SPEAKERS = 4;
const CHECK_MS = 3000;
const EMPTY: Draft = { title: '', format: 'REEL', scenes: [], cast: [], music: 'none', captions: true, sound: true, headline: '', look: null, opening: 'slam', mood: null };
type Film = Tables<'films'>;
type Script = { id: string; title: string | null; ai_script: unknown };

/** Makes a reel or a vlog from clips and photos, with voices reading the maker's own words. */
export default function FilmMaker() {
  const { id, plan, hook } = useLocalSearchParams<{ id?: string; plan?: string; hook?: string }>();
  const { age } = useSession();
  const { plans } = useSettings();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [film, setFilm] = useState<Film | null>(null);
  const [link, setLink] = useState<{ key: string; url: string } | null>(null);
  const [left, setLeft] = useState<Allowance | null>(null);
  const [voices, setVoices] = useState<VoiceList>({ languages: [], voices: [] });
  const [scripts, setScripts] = useState<Script[]>([]);
  const [open, setOpen] = useState('');
  const [picking, setPicking] = useState(0);
  const [words, setWords] = useState('');
  const [step, setStep] = useState('');
  const [saved, setSaved] = useState<'saving' | 'yes' | 'no'>('saving');
  const [editing, setEditing] = useState(true);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  const change = useCallback((next: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => setDraft((d) => ({ ...d, ...(typeof next === 'function' ? next(d) : next) })), []);
  const changeScene = useCallback((scene: string, next: Partial<Scene>) => change((d) => ({ scenes: d.scenes.map((s) => (s.id === scene ? { ...s, ...next } : s)) })), [change]);

  /** Reads what this person can still make. */
  const readAllowance = useCallback(async () => {
    const { data } = await supabase.rpc('film_allowance');
    setLeft(data?.[0] ?? null);
  }, []);
  useFocusEffect(useCallback(() => { void readAllowance(); }, [readAllowance]));

  // Voices, saved scripts and, when one was opened, the film itself.
  useEffect(() => {
    void (async () => {
      const list = age >= 18 ? await api<VoiceList>('GET', '/v1/voices') : null;
      const found = list?.ok ? list.data : { languages: [], voices: [] };
      setVoices(found);
      void supabase.from('content_items').select('id, title, ai_script').not('ai_script', 'is', null).order('created_at', { ascending: false }).limit(20).then(({ data }) => setScripts((data ?? []).filter((s, i, all) => all.findIndex((o) => o.title === s.title) === i).slice(0, 3)));
      if (plan) {
        // A film we planned, opened to be changed.
        const { data } = await supabase.from('directions').select('answer').eq('id', plan).maybeSingle();
        const answer = data?.answer as Answer | null | undefined;
        if (!answer) return setNotice({ text: 'That plan has gone. Plans are kept for a month.', error: true });
        return setDraft(await openFilm({ title: answer.title, format: answer.format, design: withHook(answer, Number(hook ?? 0)) as unknown as Json }, found.voices));
      }
      if (!id) return;
      const { data } = await supabase.from('films').select('*').eq('id', id).maybeSingle();
      if (!data) return setNotice({ text: 'That film has gone from our servers. If you saved it, it is in your studio.', error: true });
      setFilm(data);
      setEditing(false);
      setDraft(await openFilm(data, found.voices));
    })();
  }, [id, plan, hook, age]);

  // Looks in on a film while it is being made.
  const busy = film?.status === 'QUEUED' || film?.status === 'WORKING';
  const filmId = film?.id;
  useEffect(() => {
    if (!busy || !filmId) return;
    const timer = setInterval(() => {
      void supabase.from('films').select('*').eq('id', filmId).maybeSingle().then(({ data }) => {
        if (!data) return;
        setFilm(data);
        if (data.status === 'READY') tap('done');
        if (data.status === 'READY' || data.status === 'FAILED') void readAllowance();
      });
    }, CHECK_MS);
    return () => clearInterval(timer);
  }, [busy, filmId, readAllowance]);

  // A finished film needs a private link before it can play.
  const key = film?.status === 'READY' ? (film.preview ? film.preview_key : film.film_key) : null;
  useEffect(() => {
    if (!key || !film) return;
    const here = film.preview ? null : onPhone(film);
    if (here) return setLink({ key, url: here });
    void find(key).then((answer) => {
      if (answer.ok) setLink({ key, url: answer.data });
      else setNotice({ text: answer.message, error: true });
    });
  }, [key, film]);

  // A finished film moves to this phone. Then everything that went into it is deleted.
  useEffect(() => {
    if (!hasFolder || !film || film.preview || !film.film_key || film.status !== 'READY') return;
    const mine = film.film_key;
    setSaved('saving');
    void keepFilm(film).then((here) => {
      setSaved(here ? 'yes' : 'no');
      if (here) setLink({ key: mine, url: here });
    });
  }, [film]);

  const { scenes, cast, format } = draft;
  const mode = cast.length === 0 ? 'none' : cast.length === 1 ? 'one' : 'story';
  const seconds = useMemo(() => filmLength(scenes), [scenes]);
  const reel = format === 'REEL';
  const spare = (reel ? left?.extra_reels : left?.extra_vlogs) ?? 0;
  const inPlan = (reel ? left?.reels_left : left?.vlogs_left) ?? 0;
  const longest = longestFilm(left, format);
  const retake = !!film && film.paid_seconds > 0 && film.format === format && seconds <= film.paid_seconds && film.retakes < (plans?.retakes ?? 0);
  const speaking = cast.length > 0;
  const missing = speaking && !scenes.some((s) => s.lines.some((l) => l.text.trim()));

  /** Picks voices to start with, so a new speaker never sounds like the last one. */
  function startCast(count: number) {
    const language = voices.voices.find((v) => v.id === cast[0]?.voice)?.language ?? voices.languages[0]?.code;
    const pool = voices.voices.filter((v) => v.language === language);
    const order = [0, 4, 1, 5, 2, 6, 3, 7];
    return Array.from({ length: count }, (_, i) => cast[i] ?? { name: count === 1 ? 'Narrator' : `Voice ${i + 1}`, voice: pool[order[i]!]?.id ?? '' });
  }

  /** Switches between no voice, one voice and a story with several. */
  function setMode(next: (typeof VOICES)[number]['value']) {
    const count = { none: 0, one: 1, story: Math.max(cast.length, 2) }[next];
    change((d) => ({ cast: startCast(count), scenes: count ? d.scenes.map((s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, who: Math.min(l.who, count - 1) })) })) : d.scenes }));
    setPicking(0);
  }

  /** Shares a script across the scenes. Names in it become speakers. */
  function spread(script: string) {
    const shared = shareScript(script, scenes.map((s) => s.seconds));
    const names = [...new Set(shared.flat().map((l) => l.who).filter(Boolean))].slice(0, MOST_SPEAKERS);
    const next = startCast(Math.max(names.length > 1 ? names.length : cast.length, 1));
    names.forEach((name, i) => { if (next[i]) next[i] = { ...next[i], name }; });
    change((d) => ({ cast: next, scenes: d.scenes.map((s, i) => ({ ...s, lines: (shared[i] ?? []).map((l) => ({ who: Math.max(names.indexOf(l.who), 0), text: l.text })) })) }));
    setWords('');
    setNotice({ text: 'Your script is on your scenes. Open one to change its words.' });
  }

  /** Adds clips and photos to the end. */
  async function add() {
    const more = await chooseScenes(MOST_SCENES - scenes.length);
    if (!more.length) return;
    change((d) => ({ scenes: [...d.scenes, ...more] }));
    setOpen(more[0]!.id);
    setNotice(null);
  }

  /** Moves a scene one place. */
  function move(at: number, by: -1 | 1) {
    change((d) => {
      const next = [...d.scenes];
      const [one] = next.splice(at, 1);
      next.splice(at + by, 0, one!);
      return { scenes: next };
    });
  }

  /** Uploads and queues the film, then shows its progress. */
  async function send(make: 'preview' | 'film') {
    setNotice(null);
    setOpen('');
    const answer = await sendFilm(draft, make, film?.id ?? null, film?.direction_id ?? plan ?? null, setStep, (scene, uploaded) => changeScene(scene, { key: uploaded }));
    setStep('');
    if (!answer.ok) return setNotice({ text: `${answer.message.replace(/\.$/, '')}.`, error: true });
    const { data } = await supabase.from('films').select('*').eq('id', answer.data.id).maybeSingle();
    setFilm(data);
    setEditing(false);
  }

  /** Opens the phone's share menu, which includes Instagram, YouTube and saving. */
  async function share() {
    try { await shareClip(link!.url); } catch { setNotice({ text: 'We could not open that film. Try again.', error: true }); }
  }

  /** Adds the film to the phone's photos, asking first. */
  async function toPhotos() {
    const added = await addToPhotos(link!.url);
    setNotice(added ? { text: 'It is in your photos.' } : { text: 'We could not add it. Allow RoamCut to add photos in Settings, or use Share.', error: true });
  }

  /** On the web nothing can be saved for people, so they say when we may delete our copy. */
  async function letGo() {
    const answer = await api('POST', `/v1/films/${film!.id}/kept`);
    if (!answer.ok) return setNotice({ text: answer.message, error: true });
    router.replace('/studio');
  }

  const kept = hasFolder
    ? { saving: 'Saving it to the RoamCut folder on this phone.', yes: 'Your film is in the RoamCut folder on this phone. Everything used to make it has been deleted.', no: `We could not save it to this phone, so we keep it for ${plans?.keep_days ?? 7} days.` }[saved]
    : `Kept here for ${plans?.keep_days ?? 7} days, so download it.`;
  const allowance = left && (
    <Text style={styles.left}>{`${planNames[left.tier]}: ${inPlan} ${reel ? 'reel' : 'vlog'}${inPlan === 1 ? '' : 's'} left${inPlan ? `, up to ${sayLength((reel ? left.reel_seconds : left.vlog_seconds))}` : ''}${spare ? `, plus ${spare} extra` : ''}.`}</Text>
  );

  if (film && !editing) {
    const ready = film.status === 'READY' && link?.key === key;
    return (
      <Screen back title={film.title}>
        {notice && <Notice {...notice} />}
        {busy || (film.status === 'READY' && !ready) ? (
          <Rise style={{ gap: 14 }}>
            <Art name="clapper" height={230} />
            <Title>{film.preview ? 'Making your preview' : 'Making your film'}</Title>
            <Body>{film.preview ? 'This takes a few seconds.' : 'Reels take a few minutes, and long vlogs up to half an hour. You can leave this screen and we will tell you when it is ready.'}</Body>
          </Rise>
        ) : film.status === 'FAILED' ? (
          <Rise style={{ gap: 14 }}><Art name="clapper" height={190} /><Title>That did not work</Title><Body>{`${film.problem ?? ''} It did not use up your plan.`}</Body></Rise>
        ) : (
          <Rise style={{ gap: 14 }}>
            <Clip uri={link!.url} muted={false} style={{ alignSelf: 'center', aspectRatio: film.format === 'REEL' ? 9 / 16 : 16 / 9, maxWidth: '100%', ...(film.format === 'REEL' ? { height: 460 } : { width: '100%' }) }} />
            <Body>{film.preview ? `The first ${plans?.preview_seconds ?? 10} seconds, in a smaller size.` : `${sayLength(Math.round(Number(film.seconds)))}. ${kept}${film.retakes < (plans?.retakes ?? 0) ? ` You can change it ${plans!.retakes - film.retakes} more time${plans!.retakes - film.retakes === 1 ? '' : 's'} for free.` : ''}`}</Body>
          </Rise>
        )}
        {!busy && (
          <Rise order={1} style={{ gap: 12, marginTop: 'auto' }}>
            {ready && film.preview && <Pill kind="main" disabled={!!step} label={step || 'Make the whole film'} onPress={() => void send('film')} />}
            {ready && !film.preview && <Pill kind="main" label={hasFolder ? 'Share it' : 'Download it'} onPress={() => void share()} />}
            {ready && !film.preview && hasFolder && <Pill label="Add it to my photos" onPress={() => void toPhotos()} />}
            {ready && film.direction_id && <Pill kind="solid" label="Change it in words" onPress={() => router.push(`/director?id=${film.direction_id}&film=${film.id}`)} />}
            {ready && !film.preview && draft.scenes[0] && <Thumbnail format={film.format} draft={draft} />}
            {ready && !film.preview && speaking && <Body>Say that it was made with AI where Instagram, YouTube or TikTok asks.</Body>}
            {ready && <AiNotice about={film.title} />}
            <Pill label="Change it by hand" onPress={() => { setEditing(true); setNotice(null); }} />
            {ready && !film.preview && !hasFolder && <Pill kind="outline" label="I have it, delete your copy" onPress={() => void letGo()} />}
            <Pill kind="outline" label="Back to my studio" onPress={() => router.replace('/studio')} />
          </Rise>
        )}
      </Screen>
    );
  }

  return (
    <Screen back title="Make a film">
      <Rise style={{ gap: 12 }}>
        <Choices options={FORMATS} value={format} onChange={(v: FilmFormat) => change({ format: v })} />
        {allowance}
        <Field label="Title" placeholder="A day in Brighton" maxLength={120} value={draft.title} onChangeText={(title) => change({ title })} />
        <Field label="Big words at the start, if you want them" placeholder="Still standing" maxLength={60} value={draft.headline} onChangeText={(headline) => change({ headline })} />
      </Rise>

      <Rise order={1} style={{ gap: 10 }}>
        <Title small>Style</Title>
        <LookPicker value={draft.look} none={{ name: 'Plain', about: 'Your pictures and nothing else' }} onChange={(look) => change({ look })} />
      </Rise>

      <Rise order={1} style={{ gap: 10 }}>
        <Title small>Scenes</Title>
        {scenes.length === 0 && <Panel style={{ alignItems: 'center' }}><Art name="clapper" height={150} /><Body style={{ textAlign: 'center' }}>Add clips and photos in the order you want them. Photos move gently, and sideways clips get a soft surround.</Body></Panel>}
        {scenes.map((scene, i) => (
          <SceneCard
            key={scene.id} scene={scene} number={i + 1} last={i === scenes.length - 1} open={open === scene.id} cast={cast} speaking={speaking} styled={!!draft.look}
            onOpen={() => setOpen(open === scene.id ? '' : scene.id)} onChange={(next) => changeScene(scene.id, next)} onMove={(by) => move(i, by)}
            onRemove={() => change((d) => ({ scenes: d.scenes.filter((s) => s.id !== scene.id) }))}
          />
        ))}
        {scenes.length < MOST_SCENES && <AddPhotos kind={scenes.length ? 'quiet' : 'solid'} label={scenes.length ? 'Add more' : 'Add clips and photos'} onPress={() => void add()} />}
      </Rise>

      {voices.voices.length > 0 && (
        <Rise order={2} style={{ gap: 12 }}>
          <Title small>Voices</Title>
          <Choices options={VOICES} value={mode} onChange={setMode} />
          {mode === 'story' && (
            <>
              <Body>Give each person a name and a voice. In your script, start a row with their name, such as “Maya: Look at that!”</Body>
              <Choices options={cast.map((c, i) => ({ value: String(i), label: c.name || `Voice ${i + 1}` }))} value={String(picking)} onChange={(v) => setPicking(Number(v))} />
              <Field label="Name" maxLength={20} value={cast[picking]?.name ?? ''} onChangeText={(name) => change((d) => ({ cast: d.cast.map((c, i) => (i === picking ? { ...c, name } : c)) }))} />
            </>
          )}
          {speaking && <VoicePicker key={picking} list={voices} value={cast[picking]?.voice ?? ''} onChange={(voice) => change((d) => ({ cast: d.cast.map((c, i) => (i === picking ? { ...c, voice } : c)) }))} />}
          {mode === 'story' && cast.length < MOST_SPEAKERS && <Pill small label="Add a voice" onPress={() => { change({ cast: startCast(cast.length + 1) }); setPicking(cast.length); }} />}
          {speaking && scenes.length > 0 && (
            <View style={{ gap: 10 }}>
              <Field label="Your script" multiline placeholder="Write or paste it here. We share it across your scenes." maxLength={8000} value={words} onChangeText={setWords} />
              <Pill kind="solid" disabled={!words.trim()} label="Put it on my scenes" onPress={() => spread(words)} />
              {scripts.map((s) => {
                const lines = (s.ai_script as { lines?: { say: string }[] } | null)?.lines ?? [];
                return lines.length > 0 && <Pill key={s.id} small label={`Use “${(s.title ?? 'Untitled').slice(0, 28)}”`} onPress={() => setWords(lines.map((l) => l.say).join('\n'))} />;
              })}
            </View>
          )}
        </Rise>
      )}

      {speaking && (
        <Rise order={2} style={{ gap: 10 }}>
          <Title small>How it is read</Title>
          <MoodPicker value={draft.mood} none={{ name: 'Natural', about: 'Everyday reading, with no special tone' }} onChange={(mood) => change({ mood })} />
        </Rise>
      )}

      <Rise order={3} style={{ gap: 6 }}>
        <Title small>Music</Title>
        <Choices options={MUSIC} value={draft.music} onChange={(music) => change({ music })} />
        <Switch name="Keep the sound of my clips" on={draft.sound} onChange={(sound) => change({ sound })} />
        {speaking && <Switch name="Show the words on screen" about="Works for languages written in Latin letters" on={draft.captions} onChange={(captions) => change({ captions })} />}
      </Rise>

      {scenes.length > 0 && (
        <Rise order={4} style={{ gap: 12, marginTop: 'auto' }}>
          <View accessible style={styles.length}>
            <Text style={styles.big}>{`${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`}</Text>
            <Body style={{ flex: 1 }}>{retake ? 'This change is free.' : longest === 0 ? `No ${reel ? 'reels' : 'vlogs'} left. A preview is still free.` : seconds > longest ? `Longer than the ${sayLength(longest)} you can make. Trim it or shorten the words.` : 'About how long it will be.'}</Body>
          </View>
          {notice && <Notice {...notice} />}
          {missing && <Body>Add your words first, or choose No voice.</Body>}
          <Pill kind="main" disabled={!!step || missing || (!retake && seconds > longest)} label={step || 'Make my film'} onPress={() => void send('film')} />
          <Pill disabled={!!step || missing || !left?.previews_left} label={left && !left.previews_left ? 'No previews left this month' : `Preview the first ${plans?.preview_seconds ?? 10} seconds, free`} onPress={() => void send('preview')} />
          {!retake && seconds > longest && <Pill kind="outline" label="See plans" onPress={() => router.push('/plan')} />}
        </Rise>
      )}
      {scenes.length === 0 && notice && <Notice {...notice} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  left: { color: palette.muted, fontFamily: font.medium, fontSize: 15 },
  length: { ...card, alignItems: 'center', flexDirection: 'row', gap: 16, padding: 18 },
  big: { color: palette.ink, fontFamily: font.medium, fontSize: 34, letterSpacing: -1 },
});
