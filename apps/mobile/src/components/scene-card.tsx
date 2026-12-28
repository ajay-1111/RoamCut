// RoamCut. Author: Ajay Reddy Gopu
import { palette, sceneLength } from '@roamcut/shared';
import { useCallback } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Scene, Speaker } from '@/lib/films';
import { Clip } from './clip';
import { Icon } from './icon';
import { TrimBar } from './trim-bar';
import { Body, card, Choices, Field, font, Pill, Switch, tap } from './ui';

const PHOTO_TIMES = [2, 3, 4, 6, 8].map((n) => ({ value: String(n), label: `${n}s` }));

/** One clip or photo in a film. Only the open one plays, so long films stay smooth. */
export function SceneCard({ scene, number, last, open, cast, speaking, styled, onOpen, onChange, onMove, onRemove }: {
  scene: Scene; number: number; last: boolean; open: boolean; cast: Speaker[]; speaking: boolean; styled: boolean;
  onOpen: () => void; onChange: (change: Partial<Scene>) => void; onMove: (by: -1 | 1) => void; onRemove: () => void;
}) {
  const { id, length, start, seconds, lines } = scene;
  // A saved scene keeps its trim. A new one starts as the whole clip.
  const loaded = useCallback((whole: number) => {
    if (!length && Number.isFinite(whole) && whole > 0) onChange({ length: whole, seconds: scene.key ? Math.min(seconds, whole - start) : Math.min(whole, 420) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each clip
  }, [id, length]);
  const words = lines.map((l) => l.text).join(' ').trim();
  const shown = sceneLength(seconds, lines);
  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`Scene ${number}, ${scene.kind}, ${shown.toFixed(1)} seconds`} onPress={() => { tap(); onOpen(); }} style={styles.top}>
        {scene.kind === 'photo' ? <Image source={{ uri: scene.uri }} style={styles.thumb} /> : <View style={[styles.thumb, styles.film]}><Icon name="film" size={26} lively /></View>}
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{`Scene ${number}`}</Text>
          <Text numberOfLines={1} style={styles.about}>{words || (speaking ? 'No words yet' : scene.kind === 'photo' ? 'Photo' : 'Clip')}</Text>
        </View>
        <Text style={styles.name}>{`${shown.toFixed(1)}s`}</Text>
      </Pressable>
      {open && (
        <View style={{ gap: 12, padding: 14, paddingTop: 0 }}>
          {scene.kind === 'photo' ? (
            <>
              <Image source={{ uri: scene.uri }} resizeMode="contain" style={styles.photo} />
              {words ? <Body>This picture stays for as long as its words, so the voice never stops.</Body> : <Choices options={PHOTO_TIMES} value={String(seconds)} onChange={(v) => onChange({ seconds: Number(v) })} />}
            </>
          ) : (
            <>
              <Clip uri={scene.uri} from={start} to={length ? start + seconds : undefined} onLength={loaded} style={{ height: 260, width: '100%' }} />
              {length > 0 && <TrimBar length={length} start={start} end={Math.min(start + seconds, length)} onChange={(from, to) => onChange({ start: from, seconds: to - from })} />}
            </>
          )}
          {styled ? (
            <>
              <Field label="Heading" maxLength={40} value={scene.heading ?? ''} onChangeText={(heading) => onChange({ heading })} />
              <Field label="Stamp, such as a year" maxLength={14} value={scene.stamp ?? ''} onChangeText={(stamp) => onChange({ stamp })} />
              <Field label="Typed note" maxLength={80} value={scene.note ?? ''} onChangeText={(note) => onChange({ note })} />
              {scene.quote && <View style={{ gap: 8 }}><Body>{`Shows a paragraph from ${scene.quote.publisher}, with “${scene.quote.highlight}” highlighted.`}</Body><Pill small label="Take the paragraph out" onPress={() => onChange({ quote: null })} /></View>}
              {scene.kind === 'photo' && <Switch name="Show it as a paper cut-out" about="Off fills the screen with the real photo" on={!!scene.cut} onChange={(cut) => onChange({ cut })} />}
            </>
          ) : <Switch name="Fill the screen" about="Off shows the whole picture with a soft surround" on={!!scene.fill} onChange={(fill) => onChange({ fill })} />}
          {speaking && lines.map((line, i) => (
            <View key={i} style={{ gap: 8 }}>
              {cast.length > 1 && <Choices options={cast.map((c, n) => ({ value: String(n), label: c.name }))} value={String(line.who)} onChange={(v) => onChange({ lines: lines.map((l, n) => (n === i ? { ...l, who: Number(v) } : l)) })} />}
              <Field label={cast.length > 1 ? `${cast[line.who]?.name ?? 'Voice'} says` : 'Words over this scene'} multiline maxLength={1000} value={line.text} onChangeText={(text) => onChange({ lines: lines.map((l, n) => (n === i ? { ...l, text } : l)) })} />
            </View>
          ))}
          {speaking && lines.length < 8 && (cast.length > 1 || !lines.length) && <Pill small label={lines.length ? 'Add another line' : 'Add words'} onPress={() => onChange({ lines: [...lines, { who: lines.length ? (lines.at(-1)!.who + 1) % cast.length : 0, text: '' }] })} />}
          <View style={styles.tools}>
            <Pill small disabled={number === 1} label="Earlier" onPress={() => onMove(-1)} />
            <Pill small disabled={last} label="Later" onPress={() => onMove(1)} />
            <Pill small kind="outline" label="Remove" onPress={onRemove} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...card, overflow: 'hidden' },
  top: { alignItems: 'center', flexDirection: 'row', gap: 14, padding: 14 },
  thumb: { backgroundColor: palette.mist, borderRadius: 14, height: 52, width: 52 },
  film: { alignItems: 'center', justifyContent: 'center' },
  name: { color: palette.ink, fontFamily: font.semibold, fontSize: 16 },
  about: { color: palette.muted, fontFamily: font.regular, fontSize: 15 },
  photo: { backgroundColor: palette.mist, borderRadius: 20, height: 240, width: '100%' },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
