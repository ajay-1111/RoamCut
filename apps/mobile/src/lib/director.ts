// RoamCut. Author: Ajay Reddy Gopu
import type { FilmFormat, LookName, MoodName } from '@roamcut/shared';
import type { IconName } from '@/components/icon';
import { api, type Result } from './api';
import type { SavedDesign, Scene } from './films';
import { keep, lend } from './folder';
import { upload } from './media';
import type { Point } from './place';

/** A type of film that can be planned, as the server describes it. */
export type Kind = { id: string; name: string; about: string; ask: string };
/** A finished plan: everything needed to make the film and post it. */
export type Answer = {
  title: string; format: FilmFormat; hooks: string[]; covers: string[]; cover_scene: number; thumbnail_key: string;
  design: SavedDesign; post: string; tip: string; sources: { title: string; url: string }[]; credits: string[]; doubts?: string[]; reply?: string;
};
export type Brief = { kind: string; format: FilmFormat; seconds: number; places: string[]; notes: string; find_pictures: boolean; voices: string[]; look: LookName | null; mood: MoodName | null; find_studies: boolean; here: Point | null };

export const kindIcons: Record<string, IconName> = {
  history: 'clock', facts: 'star', story: 'people', promotion: 'store', guide: 'map', day: 'camera',
  food: 'food', review: 'pen', tips: 'help', legend: 'shield', compare: 'flip', event: 'pass',
};

/** Uploads any pictures, then asks for a film to be planned. Returns the plan's ID. */
export async function askDirector(brief: Brief, own: Scene[], onStep: (words: string) => void): Promise<Result<{ id: string }>> {
  const uploads: { key: string; kind: 'clip' | 'photo' }[] = [];
  for (const [i, file] of own.entries()) {
    onStep(`Uploading ${i + 1} of ${own.length}`);
    // Kept on the file, so trying again never sends it twice.
    if (!file.key) {
      const sent = await upload(file.uri, file.kind);
      if (!sent.ok) return sent;
      file.key = sent.data;
      await keep(sent.data, file.uri);
    }
    uploads.push({ key: file.key, kind: file.kind });
  }
  onStep('Sending');
  return api('POST', '/v1/directions', { ...brief, uploads });
}

/** Asks for a change in the maker's own words. Returns the new plan's ID. */
export async function changeFilm(id: string, wish: string, seconds: number, newPictures: boolean, uploads: string[]): Promise<Result<{ id: string }>> {
  const lent = await lend(uploads);
  return lent.ok ? api('POST', `/v1/directions/${id}/edits`, { wish, seconds, new_pictures: newPictures }) : lent;
}

/** The planned film with a different opening line. */
export function withHook(answer: Answer, hook: number): SavedDesign {
  const words = answer.hooks[hook];
  const [first, ...rest] = answer.design.scenes;
  const [opening, ...lines] = first?.lines ?? [];
  if (!words || !first || !opening) return answer.design;
  return { ...answer.design, scenes: [{ ...first, lines: [{ ...opening, text: words }, ...lines] }, ...rest] };
}
