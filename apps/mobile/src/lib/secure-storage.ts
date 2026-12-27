// RoamCut. Author: Ajay Reddy Gopu
import * as SecureStore from 'expo-secure-store';

// SecureStore keeps the session in the iOS Keychain or Android Keystore, but large
// values are unreliable there, so the session is stored in chunks.
const CHUNK = 1800;
const countKey = (key: string) => `${key}.count`;
const partKey = (key: string, i: number) => `${key}.${i}`;

async function readCount(key: string) {
  return Number((await SecureStore.getItemAsync(countKey(key))) ?? 0);
}

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const count = await readCount(key);
    if (!count) return null;
    const parts = await Promise.all(
      Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(partKey(key, i))),
    );
    return parts.some((p) => p === null) ? null : decodeURIComponent(parts.join(''));
  },
  async setItem(key: string, value: string): Promise<void> {
    const previous = await readCount(key);
    // Encoding makes every character one byte, so chunk length equals chunk size.
    const encoded = encodeURIComponent(value);
    const count = Math.ceil(encoded.length / CHUNK);
    for (let i = 0; i < count; i++) {
      await SecureStore.setItemAsync(partKey(key, i), encoded.slice(i * CHUNK, (i + 1) * CHUNK));
    }
    await SecureStore.setItemAsync(countKey(key), String(count));
    for (let i = count; i < previous; i++) await SecureStore.deleteItemAsync(partKey(key, i));
  },
  async removeItem(key: string): Promise<void> {
    const count = await readCount(key);
    await SecureStore.deleteItemAsync(countKey(key));
    for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(partKey(key, i));
  },
};
