// RoamCut. Author: Ajay Reddy Gopu
import { redirect } from 'next/navigation';
import { menuFor, requireProfile } from '@/lib/auth';

/** Sends each person to the first page they can open. */
export default async function Home() {
  const [first] = await menuFor(await requireProfile());
  redirect(first!.href);
}
