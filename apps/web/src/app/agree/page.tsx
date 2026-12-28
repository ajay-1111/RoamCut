// RoamCut. Author: Ajay Reddy Gopu
import { mustAgree, privacy, terms } from '@roamcut/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { agreeToTerms, signOut } from '@/app/actions';
import { Legal } from '@/components/legal';
import { PublicPage } from '@/components/public-page';
import { Button } from '@/components/ui/button';
import { loadProfile } from '@/lib/auth';

export const metadata: Metadata = { title: 'Before you start' };

/** Holds people here until they agree. The button is at the end, after all the words. */
export default async function AgreePage() {
  const profile = await loadProfile();
  if (!profile) redirect('/login');
  if (!mustAgree(profile.terms_version)) redirect('/');
  return (
    <PublicPage>
      <Legal title="Terms and conditions" sections={terms} />
      <Legal title="Privacy notice" sections={privacy} />
      <form action={agreeToTerms}><Button className="w-full">I have read this and I agree</Button></form>
      <form action={signOut}><Button variant="outline" className="w-full">No thanks, sign me out</Button></form>
    </PublicPage>
  );
}
