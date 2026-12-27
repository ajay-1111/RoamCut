// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import { ActionForm } from '@/components/action-form';
import { Messages } from '@/components/messages';
import { Heading, Labelled } from '@/components/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { applyAsPartner } from './actions';
import { Plans } from './plans';
import { TwoStep } from './two-step';

export const metadata: Metadata = { title: 'Account' };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ pay?: string }> }) {
  const profile = await requireProfile();
  const supabase = await createClient();
  const [{ data: business }, { data: factors }] = await Promise.all([
    supabase.from('b2b_partners').select('business_name, verification').eq('owner_id', profile.id).limit(1).maybeSingle(),
    supabase.auth.mfa.listFactors(),
  ]);
  const factor = factors?.totp.find((f) => f.status === 'verified');
  return (
    <>
      <Heading title="Account" art="shield" />
      <Messages />
      <Plans profile={profile} yearly={(await searchParams).pay === 'yearly'} />
      <div className="mt-10 grid items-start gap-5">
        <section className="animate-rise rounded-lg border p-6 sm:p-8" style={{ animationDelay: '80ms' }}>
          <h2 className="text-2xl">Two-step sign-in</h2>
          <TwoStep factor={factor?.id ?? null} />
        </section>
        <section className="animate-rise rounded-lg border p-6 sm:p-8" style={{ animationDelay: '160ms' }}>
          <h2 className="text-2xl">Bring your business to RoamCut</h2>
          {business ? <p className="mt-2 text-muted-foreground">{business.verification === 'VERIFIED' ? `${business.business_name} is approved. Open Partner in the menu.` : business.verification === 'PENDING' ? `${business.business_name} is being checked. We will email you.` : `${business.business_name} was not approved. Report a problem in the app and we will explain.`}</p> : (
            <>
              <p className="mt-2 max-w-prose text-muted-foreground">Put passes and discounts on the live map, and work with creators of every size.</p>
              <ActionForm action={applyAsPartner} className="mt-5 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <Labelled label="Business name"><Input name="business_name" required maxLength={160} /></Labelled>
                <Labelled label="Contact email"><Input name="contact_email" type="email" required /></Labelled>
                <Button variant="solid">Apply</Button>
              </ActionForm>
            </>
          )}
        </section>
      </div>
    </>
  );
}
