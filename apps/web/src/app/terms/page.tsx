// RoamCut. Author: Ajay Reddy Gopu
import { terms } from '@roamcut/shared';
import type { Metadata } from 'next';
import { Legal } from '@/components/legal';
import { PublicPage } from '@/components/public-page';

export const metadata: Metadata = { title: 'Terms and conditions' };

/** The terms and conditions, open to everyone. */
export default function TermsPage() {
  return <PublicPage><Legal title="Terms and conditions" sections={terms} /></PublicPage>;
}
