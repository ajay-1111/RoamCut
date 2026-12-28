// RoamCut. Author: Ajay Reddy Gopu
import { privacy } from '@roamcut/shared';
import type { Metadata } from 'next';
import { Legal } from '@/components/legal';
import { PublicPage } from '@/components/public-page';

export const metadata: Metadata = { title: 'Privacy notice' };

/** The privacy notice, open to everyone. */
export default function PrivacyPage() {
  return <PublicPage><Legal title="Privacy notice" sections={privacy} /></PublicPage>;
}
