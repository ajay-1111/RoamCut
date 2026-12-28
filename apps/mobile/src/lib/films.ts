// RoamCut. Author: Ajay Reddy Gopu
import type { Database, Tables } from '@roamcut/database';
import { sceneLength, type FilmFormat, type LookName, type MoodName } from '@roamcut/shared';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { api, type Result } from './api';
import { find, keep, lend } from './folder';
import { toJpeg, upload } from './media';

export type Voice = { id: string; name: string; about: string; language: string };
/** Someone in the film, and the voice that plays them. */
export type Speaker = { name: string; voice: string };
/** `length` is the whole clip, or 0 until it has loaded. `key` is set once it is uploaded. */
export type Scene = { id: string; kind: 'clip' | 'photo'; uri: string; key?: string; length: number; start: number; seconds: number; lines: { who: number; text: string }[]; fill?: boolean; focus?: number } & Styling;
/** What styled films add to a scene. */
export type Styling = { cut?: boolean; heading?: string; stamp?: string; note?: string; circle?: [number, number] | null; extras?: { key: string; cut: boolean; focus: number }[]; quote?: Quote | null };
/** A paragraph copied from a source. It can be taken out, but never rewritten. */
export type Quote = { text: string; highlight: string; publisher: string; title: string; before: string; after: string };
export type Opening = 'slam' | 'flash' | 'drop';
export type Music = 'none' | 'calm' | 'bright' | 'punchy' | 'pulse' | 'epic' | 'news' | 'tender' | 'mystery' | 'hope' | 'festive';
export type Draft = { title: string; format: FilmFormat; scenes: Scene[]; cast: Speaker[]; music: Music; captions: boolean; sound: boolean; headline: string; look: LookName | null; opening: Opening; mood: MoodName | null };
export type Allowance = Database['public']['Functions']['film_allowance']['Returns'][number];

const PHOTO_SECONDS = 4;
const LONGEST_SCENE = 420;
let made = 0;
/** A name for a scene while it is on the screen. */
const newId = () => `scene-${Date.now()}-${(made += 1)}`;

/** Lets someone choose clips and photos together, in the order they tap them. */
export async function chooseScenes(room: number): Promise<Scene[]> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, orderedSelection: true, selectionLimit: room,
    videoExportPreset: ImagePicker.VideoExportPreset.H264_1920x1080,
  });
  if (picked.canceled) return [];
  return Promise.all(picked.assets.slice(0, room).map(async (asset): Promise<Scene> => {
    if (asset.type !== 'video') return { id: newId(), kind: 'photo', uri: (await toJpeg(asset.uri, 2160)).uri, length: 0, start: 0, seconds: PHOTO_SECONDS, lines: [] };
    // Browsers give seconds, phones give milliseconds, and some clips say nothing.
    const length = (asset.duration ?? 0) / (Platform.OS === 'web' ? 1 : 1000);
    const known = Number.isFinite(length) ? length : 0;
    return { id: newId(), kind: 'clip', uri: asset.uri, length: known, start: 0, seconds: Math.min(known || 5, LONGEST_SCENE), lines: [] };
  }));
}

/** How long the film will be, close enough to compare with a plan. */
export const filmLength = (scenes: Scene[]) => scenes.reduce((sum, s) => sum + sceneLength(s.seconds, s.lines), 0);

/** Uploads what is new, then asks for the preview or the film. Returns the film's ID. */
export async function sendFilm(draft: Draft, make: 'preview' | 'film', filmId: string | null, planId: string | null, onStep: (words: string) => void, onKey: (scene: string, key: string) => void): Promise<Result<{ id: string; seconds: number }>> {
  const keys = new Map(draft.scenes.map((s) => [s.id, s.key]));
  const waiting = draft.scenes.filter((s) => !s.key);
  for (const [i, scene] of waiting.entries()) {
    onStep(`Uploading ${i + 1} of ${waiting.length}`);
    const sent = await upload(scene.uri, scene.kind);
    if (!sent.ok) return sent;
    keys.set(scene.id, sent.data);
    await keep(sent.data, scene.uri);
    onKey(scene.id, sent.data);
  }
  onStep('Sending');
  const lent = await lend(draft.scenes.flatMap((s) => [keys.get(s.id)!, ...(s.extras ?? []).map((e) => e.key)]));
  if (!lent.ok) return lent;
  return api('POST', '/v1/films', {
    film_id: filmId, direction_id: planId, title: draft.title.trim() || 'My film', format: draft.format, make,
    design: {
      music: draft.music === 'none' ? null : draft.music, captions: draft.captions, keep_sound: draft.sound, headline: draft.headline.trim(), look: draft.look, opening: draft.opening, mood: draft.mood,
      scenes: draft.scenes.map((s) => ({
        key: keys.get(s.id), kind: s.kind, start: s.kind === 'clip' ? round(s.start) : 0, seconds: round(s.seconds), fill: s.fill ?? false, focus: s.focus ?? 0.5, ...styling(s),
        lines: s.lines.filter((l) => l.text.trim()).map((l) => ({ voice: draft.cast[l.who]?.voice ?? '', text: l.text.trim() })),
      })),
    },
  });
}
/** Copies a scene's styling, so that changing one thing never loses the rest. */
const styling = ({ cut = false, heading = '', stamp = '', note = '', circle = null, extras = [], quote = null }: Styling): Required<Styling> => ({ cut, heading, stamp, note, circle, extras, quote });
const round = (n: number) => Math.round(n * 1000) / 1000;

export type SavedDesign = { look?: LookName | null; opening?: Opening; mood?: MoodName | null; headline?: string; length?: number | null; music: Exclude<Music, 'none'> | null; captions: boolean; keep_sound: boolean; scenes: ({ key: string; kind: 'clip' | 'photo'; start: number; seconds: number; fill?: boolean; focus?: number; lines: { voice: string; text: string }[] } & Styling)[] };
/** Turns a saved film back into something that can be edited. */
export async function openFilm(film: Pick<Tables<'films'>, 'title' | 'format' | 'design'>, voices: Voice[]): Promise<Draft> {
  const saved = film.design as unknown as SavedDesign;
  const cast: Speaker[] = [];
  const who = (voice: string) => {
    const at = cast.findIndex((s) => s.voice === voice);
    return at >= 0 ? at : cast.push({ name: voices.find((v) => v.id === voice)?.name ?? 'Voice', voice }) - 1;
  };
  const links = await Promise.all(saved.scenes.map((s) => find(s.key)));
  return {
    title: film.title, format: film.format, music: saved.music ?? 'none', captions: saved.captions, sound: saved.keep_sound, headline: saved.headline ?? '', look: saved.look ?? null, opening: saved.opening ?? 'slam', mood: saved.mood ?? null,
    scenes: saved.scenes.map((s, i) => {
      const link = links[i]!;
      return { id: newId(), kind: s.kind, key: s.key, uri: link.ok ? link.data : '', length: 0, start: s.start, seconds: s.seconds, fill: s.fill, focus: s.focus, ...styling(s), lines: s.lines.map((l) => ({ who: who(l.voice), text: l.text })) };
    }),
    cast,
  };
}

/** The longest film of one shape that this person can make now, counting extras. */
export function longestFilm(left: Allowance | null, format: FilmFormat): number {
  if (!left) return 0;
  const reel = format === 'REEL';
  const planned = (reel ? left.reels_left : left.vlogs_left) ? (reel ? left.reel_seconds : left.vlog_seconds) : 0;
  return Math.max(planned, (reel ? left.extra_reels : left.extra_vlogs) ? (reel ? 60 : 420) : 0);
}
