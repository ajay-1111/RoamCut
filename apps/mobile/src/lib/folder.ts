// RoamCut. Author: Ajay Reddy Gopu
/** The RoamCut folder on this phone. Films and pictures live here, and our servers only borrow them. */
import type { Json } from '@roamcut/database';
import type { FilmFormat } from '@roamcut/shared';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { api, type Result } from './api';

type Shelf = 'Films' | 'Pictures' | 'Thumbnails';
/** A film that is on this phone, whether or not our servers still know about it. */
export type KeptFilm = { id: string; key: string; title: string; format: FilmFormat; seconds: number; design: Json; savedAt: string };
/** Browsers have no folder of ours, so everything there stays on the server for a few days. */
export const hasFolder = Platform.OS !== 'web';

const fileName = (key: string) => key.split('/').at(-1)!;
const shelfFor = (key: string): Shelf => (key.startsWith('film/') ? 'Films' : key.startsWith('thumbnail/') ? 'Thumbnails' : 'Pictures');

/** One file in the folder, making the folder the first time. */
function place(shelf: Shelf, name: string): File {
  const shelfFolder = new Directory(Paths.document, 'RoamCut', shelf);
  if (!shelfFolder.exists) shelfFolder.create({ intermediates: true, idempotent: true });
  return new File(shelfFolder, name);
}

/** Where a file is on this phone, or null. An empty file means a download that was cut off. */
export function onPhone(key: string): string | null {
  if (!hasFolder) return null;
  const file = place(shelfFor(key), fileName(key));
  return file.exists && file.size ? file.uri : null;
}

/** The phone's own copy if there is one, or else a private link. */
export async function find(key: string): Promise<Result<string>> {
  const here = onPhone(key);
  if (here) return { ok: true, data: here };
  const link = await api<{ url: string }>('GET', `/v1/files?key=${encodeURIComponent(key)}`);
  return link.ok ? { ok: true, data: link.data.url } : link;
}

/** Puts a copy in the folder, from a file on the phone or from a link. */
export async function keep(key: string, from?: string): Promise<boolean> {
  if (!hasFolder || onPhone(key)) return hasFolder;
  const file = place(shelfFor(key), fileName(key));
  try {
    if (file.exists) file.delete();
    if (from?.startsWith('file:')) await new File(from).copy(file);
    else {
      const link = from ? { ok: true as const, data: from } : await find(key);
      if (!link.ok) return false;
      await File.downloadFileAsync(link.data, file);
    }
    return !!onPhone(key);
  } catch {
    return false;
  }
}

/** Every clip and photo that a film uses. */
export function filmKeys(design: Json): string[] {
  const { scenes } = design as unknown as { scenes: { key: string; extras?: { key: string }[] }[] };
  return [...new Set(scenes.flatMap((s) => [s.key, ...(s.extras ?? []).map((e) => e.key)]))];
}

/** Saves a film and all its pictures here, then has our servers delete theirs. False leaves both as they were. */
export async function keepFilm(film: { id: string; film_key: string | null; title: string; format: FilmFormat; seconds: number | null; design: Json }): Promise<boolean> {
  if (!hasFolder || !film.film_key) return false;
  for (const key of [film.film_key, ...filmKeys(film.design)]) {
    if (!(await keep(key))) return false;
  }
  const note: KeptFilm = { id: film.id, key: film.film_key, title: film.title, format: film.format, seconds: Number(film.seconds ?? 0), design: film.design, savedAt: new Date().toISOString() };
  const about = place('Films', `${film.id}.json`);
  if (!about.exists) about.create();
  about.write(JSON.stringify(note));
  return (await api('POST', `/v1/films/${film.id}/kept`)).ok;
}

/** Lists the films on this phone, newest first. */
export function keptFilms(): KeptFilm[] {
  if (!hasFolder) return [];
  const folder = new Directory(Paths.document, 'RoamCut', 'Films');
  if (!folder.exists) return [];
  const found = folder.list().flatMap((file): KeptFilm[] => {
    if (!(file instanceof File) || !file.name.endsWith('.json')) return [];
    try { return [JSON.parse(file.textSync()) as KeptFilm]; } catch { return []; }
  });
  return found.filter((film) => onPhone(film.key)).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

/** Deletes a film from this phone. Its pictures stay, because other films may use them. */
export function forgetFilm(film: KeptFilm): void {
  for (const name of [fileName(film.key), `${film.id}.json`]) {
    const file = place('Films', name);
    if (file.exists) file.delete();
  }
}

/** Lends our servers the files they need to make something, for only as long as it takes. */
export async function lend(keys: string[]): Promise<Result<null>> {
  const wanted = keys.filter((key) => /^(clip|photo)\//.test(key));
  if (!wanted.length) return { ok: true, data: null };
  const missing = await api<{ key: string; url: string }[]>('POST', '/v1/files/back', { keys: wanted });
  if (!missing.ok) return missing;
  for (const { key, url } of missing.data) {
    const here = onPhone(key);
    if (!here) return { ok: false, status: 409, message: 'The pictures are on the phone that made this film. Open it there to change it.' };
    try {
      const sent = await fetch(url, { method: 'PUT', body: new File(here) as unknown as Blob, headers: { 'Content-Type': key.startsWith('clip/') ? 'video/mp4' : 'image/jpeg' } });
      if (!sent.ok) throw new Error(String(sent.status));
    } catch {
      return { ok: false, status: 0, message: 'The upload did not finish. Try again on a better connection.' };
    }
  }
  if (missing.data.length) await api('POST', '/v1/files/back', { keys: missing.data.map((m) => m.key), sent: true });
  return { ok: true, data: null };
}

/** Adds a film to the phone's photos, in a RoamCut album on Android. We ask only to add, never to look. */
export async function addToPhotos(uri: string): Promise<boolean> {
  const { Album, Asset, requestPermissionsAsync } = await import('expo-media-library');
  try {
    if (!(await requestPermissionsAsync(true)).granted) return false;
    if (Platform.OS === 'android') {
      const album = await Album.get('RoamCut').catch(() => null);
      await (album ? Asset.create(uri, album) : Album.create('RoamCut', [uri], false));
    } else await Asset.create(uri);
    return true;
  } catch {
    return false;
  }
}
