// RoamCut. Author: Ajay Reddy Gopu
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { api, type Result } from './api';

export type Photo = { uri: string; base64: string };

/** Shrinks a photo and turns it into a JPEG, because phones often save other formats. */
export async function toJpeg(uri: string, width = 1280): Promise<Photo> {
  const image = await ImageManipulator.manipulate(uri).resize({ width }).renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  return { uri: saved.uri, base64: (saved.base64 ?? '').replace(/^data:[^,]+,/, '') };
}

/** Lets someone choose photos. */
export async function choosePhotos(limit: number): Promise<Photo[]> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: limit > 1, selectionLimit: limit });
  return picked.canceled ? [] : Promise.all(picked.assets.slice(0, limit).map((asset) => toJpeg(asset.uri)));
}

/** Takes one photo, or opens the library where there is no camera. */
export async function takePhoto(): Promise<Photo | null> {
  if (Platform.OS === 'web') return (await choosePhotos(1))[0] ?? null;
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted) return null;
  const taken = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] });
  return taken.canceled || !taken.assets[0] ? null : toJpeg(taken.assets[0].uri);
}

/** Lets someone choose a clip they already have. */
export async function chooseClip(): Promise<string | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], videoMaxDuration: 120 });
  return picked.canceled ? null : (picked.assets[0]?.uri ?? null);
}

/** Sends one file straight to private storage and returns its key. */
export async function upload(uri: string, kind: 'clip' | 'photo' | 'wardrobe'): Promise<Result<string>> {
  const place = await api<{ key: string; url: string }>('POST', '/v1/uploads', { kind });
  if (!place.ok) return place;
  try {
    const body = Platform.OS === 'web' ? await (await fetch(uri)).blob() : (new File(uri) as unknown as Blob);
    const sent = await fetch(place.data.url, { method: 'PUT', body, headers: { 'Content-Type': kind === 'clip' ? 'video/mp4' : 'image/jpeg' } });
    if (!sent.ok) throw new Error(String(sent.status));
    return { ok: true, data: place.data.key };
  } catch {
    return { ok: false, status: 0, message: 'The upload did not finish. Try again on a better connection.' };
  }
}

/** Opens the phone's share menu, which includes saving to photos. */
export async function shareClip(url: string, picture = false): Promise<void> {
  if (Platform.OS === 'web') { window.open(url, '_blank', 'noopener'); return; }
  const file = url.startsWith('file:') ? new File(url) : await File.downloadFileAsync(url, new File(Paths.cache, `roamcut-${Date.now()}.${picture ? 'jpg' : 'mp4'}`));
  await Sharing.shareAsync(file.uri, picture ? { mimeType: 'image/jpeg', UTI: 'public.jpeg' } : { mimeType: 'video/mp4', UTI: 'public.mpeg-4' });
}
