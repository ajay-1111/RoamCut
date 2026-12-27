// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/action-form';
import { PublicPage } from '@/components/public-page';
import { Button } from '@/components/ui/button';
import { money } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { payShare } from './actions';

export const metadata: Metadata = { title: 'Pay your share', referrer: 'no-referrer' };

/** What a friend owes. The link itself is the key, so nothing else is needed. */
export default async function PayPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(token)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.rpc('bill_share', { token });
  const share = data?.[0];
  if (!share) notFound();
  return (
    <PublicPage>
      <h1 className="text-3xl">{share.paid ? 'All paid, thank you' : `${share.name}, your share is`}</h1>
      {!share.paid && <p className="text-6xl font-medium tracking-tighter">{money(share.amount_minor, share.currency)}</p>}
      <p className="text-lg text-muted-foreground">{`For ${share.title}, with ${share.owner_name}.`}</p>
      {!share.paid && (
        <ActionForm action={payShare} className="grid gap-3">
          <input type="hidden" name="token" value={token} />
          <Button className="w-full">Pay by card</Button>
          <p className="text-muted-foreground">{`You pay on our payment provider's page, and the money goes to ${share.owner_name}. Only pay if you know them.`}</p>
        </ActionForm>
      )}
    </PublicPage>
  );
}
