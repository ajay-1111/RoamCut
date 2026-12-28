// RoamCut. Author: Ajay Reddy Gopu
import { secureStorage } from './secure-storage';

const PHOTOS = 'roamcut.photos-explained';
let agreed = false;

/** Remembers an agreement made on the sign-up screen until the account exists. */
export function rememberAgreement(): void {
  agreed = true;
}

/** Whether the terms were agreed a moment ago. Answers yes only once. */
export function agreedJustNow(): boolean {
  const now = agreed;
  agreed = false;
  return now;
}

/** Whether we have already explained on this phone what happens to photos. */
export async function photosExplained(): Promise<boolean> {
  return (await secureStorage.getItem(PHOTOS)) === 'yes';
}

/** Remembers that someone was happy to add photos. */
export async function allowPhotos(): Promise<void> {
  await secureStorage.setItem(PHOTOS, 'yes');
}
