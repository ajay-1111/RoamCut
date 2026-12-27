// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import { PublicPage } from '@/components/public-page';

export const metadata: Metadata = { title: 'Done' };

/** Where payment pages return to. It never claims a payment cleared, because only the provider knows. */
export default async function DonePage({ searchParams }: { searchParams: Promise<{ paid?: string }> }) {
  const { paid } = await searchParams;
  return (
    <PublicPage>
      <h1 className="text-3xl">{paid ? 'Thank you' : 'You can close this page'}</h1>
      <p className="text-lg text-muted-foreground">{paid ? 'We are confirming your payment. It usually takes a few seconds. You can go back to RoamCut now.' : 'Go back to RoamCut to carry on.'}</p>
    </PublicPage>
  );
}
