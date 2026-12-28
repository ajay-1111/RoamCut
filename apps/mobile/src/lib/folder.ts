// RoamCut. Author: Ajay Reddy Gopu
/** The RoamCut folder on this phone. It holds finished films and nothing else. */
import type { FilmFormat } from '@roamcut/shared';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { api, type Result } from './api';

/** A finished film on this phone. Everything we know about it is in its file name. */
export type KeptFilm = { film: string; title: string; format: FilmFormat; uri: string };
type Finished = { id: string; film_key: string | null; title: string; format: FilmFormat };
/** Browsers have no folder of ours, so people there download their film. */
export const hasFolder = Platform.OS !== 'web';

const NAME = /^(.+) \((reel|vlog) ([0-9a-f]{8})-([0-9a-f]{8})\)\.mp4$/;
/** Where the phone puts copies of what people choose and what we shrink. Their own photos are elsewhere. */
const WORKING = ['ImagePicker', 'ImageManipulator'];

/** The start of an ID, without its folder or dashes. */
const short = (id: string) => id.split('/').at(-1)!.replaceAll('-', '').slice(0, 8);

/** The folder itself, made the first time. */
function folder(): Directory {
  const made = new Directory(Paths.document, 'RoamCut');
  if (!made.exists) made.create({ intermediates: true, idempotent: true });
  return made;
}

/** Writes a file name that people can read, such as "Taj Mahal (reel 1a2b3c4d-5e6f7a8b).mp4". */
function nameFor(film: Finished): string {
  const title = film.title.replace(/[^\p{L}\p{N}\p{M} ,'’-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'My film';
  return `${title} (${film.format.toLowerCase()} ${short(film.id)}-${short(film.film_key!)}).mp4`;
}

/** Lists the films on this phone, newest first. An empty file means a download that was cut off. */
export function keptFilms(): KeptFilm[] {
  if (!hasFolder) return [];
  const files = folder().list().filter((file): file is File => file instanceof File && !!file.size);
  return files.sort((a, b) => (b.modificationTime ?? 0) - (a.modificationTime ?? 0)).flatMap((file) => {
    const [, title, format, film] = NAME.exec(file.name) ?? [];
    return film ? [{ film, title: title!, format: format!.toUpperCase() as FilmFormat, uri: file.uri }] : [];
  });
}

/** Whether a film on this phone is the one with this ID. */
export const isSame = (kept: KeptFilm, id: string) => kept.film === short(id);

/** Where a finished film is on this phone, or null. */
export function onPhone(film: Finished): string | null {
  if (!hasFolder || !film.film_key) return null;
  const file = new File(folder(), nameFor(film));
  return file.exists && file.size ? file.uri : null;
}

/** A private link to something that is still on our servers. */
export async function find(key: string): Promise<Result<string>> {
  const link = await api<{ url: string }>('GET', `/v1/files?key=${encodeURIComponent(key)}`);
  return link.ok ? { ok: true, data: link.data.url } : link;
}

/**
 * Saves a finished film here, then deletes everything that went into it: our servers' copies,
 * the working copies on this phone, and any older version. Their photo library is never touched.
 */
export async function keepFilm(film: Finished): Promise<string | null> {
  if (!hasFolder || !film.film_key) return null;
  try {
    if (!onPhone(film)) {
      const link = await find(film.film_key);
      if (!link.ok) return null;
      const file = new File(folder(), nameFor(film));
      if (file.exists) file.delete();
      await File.downloadFileAsync(link.data, file);
    }
    const saved = onPhone(film);
    if (!saved) return null;
    if (!(await api('POST', `/v1/films/${film.id}/kept`)).ok) return null;
    for (const older of keptFilms()) if (isSame(older, film.id) && older.uri !== saved) forgetFilm(older);
    clearWorking();
    return saved;
  } catch {
    return null;
  }
}

/** Deletes the working copies that choosing and shrinking pictures left behind. */
function clearWorking(): void {
  for (const name of WORKING) {
    const left = new Directory(Paths.cache, name);
    if (left.exists) left.delete();
  }
}

/** Deletes a film from this phone. */
export function forgetFilm(film: KeptFilm): void {
  const file = new File(film.uri);
  if (file.exists) file.delete();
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
