// RoamCut. Author: Ajay Reddy Gopu
import { palette, type FilmFormat, type LookName } from '@roamcut/shared';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import type { Draft } from '@/lib/films';
import { lend } from '@/lib/folder';
import { shareClip } from '@/lib/media';
import { Choices, Field, Notice, Pill } from './ui';

type Source = { key: string; at: number; focus: number; look: LookName | null; cut: boolean; extras: { key: string; cut: boolean; focus: number }[] };

/** Makes a thumbnail from one scene of a film, with a few large words on it. */
export function Thumbnail({ format, draft }: { format: FilmFormat; draft: Draft }) {
  const [open, setOpen] = useState(false);
  const [scene, setScene] = useState('0');
  const from = draft.scenes[Number(scene)];
  if (!open) return <Pill label="Make a thumbnail" onPress={() => setOpen(true)} />;
  return (
    <View style={{ gap: 12 }}>
      {draft.scenes.length > 1 && <Choices options={draft.scenes.slice(0, 12).map((_, i) => ({ value: String(i), label: `Scene ${i + 1}` }))} value={scene} onChange={setScene} />}
      {from?.key && <ThumbnailMaker format={format} words={draft.headline || draft.title} from={{ key: from.key, at: from.start, focus: from.focus ?? 0.5, look: draft.look, cut: from.cut ?? false, extras: from.extras ?? [] }} />}
    </View>
  );
}

/** The picture itself, ideas for its words, and sharing. */
export function ThumbnailMaker({ format, words: first, ideas = [], from, url: ready }: { format: FilmFormat; words: string; ideas?: string[]; from: Source; url?: string }) {
  const [words, setWords] = useState(first.slice(0, 60));
  const [made, setMade] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const url = made ?? ready;

  /** Asks the server for the thumbnail with these words. */
  async function make(next: string) {
    setWords(next);
    setBusy(true);
    setProblem('');
    const lent = await lend([from.key, ...from.extras.map((e) => e.key)]);
    const answer = lent.ok ? await api<{ url: string }>('POST', '/v1/thumbnails', { ...from, words: next, format }) : lent;
    setBusy(false);
    if (answer.ok) setMade(answer.data.url);
    else setProblem(answer.message);
  }

  /** Opens the phone's share menu. */
  async function share() {
    try { await shareClip(url!, true); } catch { setProblem('We could not open that picture. Try again.'); }
  }

  return (
    <View style={{ gap: 12 }}>
      {url && <Image accessibilityLabel={`Thumbnail that says ${words}`} source={{ uri: url }} style={[styles.picture, format === 'REEL' ? styles.tall : styles.wide, busy && { opacity: 0.4 }]} />}
      {ideas.map((idea) => <Pill key={idea} small disabled={busy} kind={idea === words ? 'chosen' : 'quiet'} label={idea} onPress={() => void make(idea)} />)}
      <Field label="Words on the thumbnail" maxLength={60} value={words} onChangeText={setWords} />
      {problem ? <Notice error text={problem} /> : null}
      <Pill kind={url ? 'quiet' : 'solid'} disabled={busy} label={busy ? 'Making it' : url ? 'Use my words' : 'Make the thumbnail'} onPress={() => void make(words)} />
      {url && <Pill kind="outline" label="Share or save the thumbnail" onPress={() => void share()} />}
    </View>
  );
}

const styles = StyleSheet.create({
  picture: { alignSelf: 'center', backgroundColor: palette.mist, borderRadius: 24 },
  tall: { aspectRatio: 9 / 16, height: 400 },
  wide: { aspectRatio: 16 / 9, width: '100%' },
});
