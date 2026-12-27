// RoamCut. Author: Ajay Reddy Gopu
import type { Metadata } from 'next';
import { ActionForm } from '@/components/action-form';
import { Messages } from '@/components/messages';
import { Heading, Labelled, Tag } from '@/components/parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { requireProfile } from '@/lib/auth';
import { day, money } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { applyAsPartner, buyPlan, stopPlan } from './actions';
import { TwoStep } from './two-step';

export const metadata: Metadata = { title: 'Account' };
type Prices = { currency: string; pro_monthly_minor: number; trip_pass_minor: number; trip_pass_days: number };

export default async function AccountPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const [{ data: settings }, { data: business }, { data: factors }] = await Promise.all([
    supabase.from('system_configs').select('key, value').in('key', ['pricing.b2c', 'ai.free_tier_daily_requests', 'ai.paid_daily_requests']),
    supabase.from('b2b_partners').select('business_name, verification').eq('owner_id', profile.id).limit(1).maybeSingle(),
    supabase.auth.mfa.listFactors(),
  ]);
  const setting = (key: string) => settings?.find((s) => s.key === key)?.value;
  const prices = setting('pricing.b2c') as unknown as Prices | undefined;
  const live = profile.tier !== 'FREE' && (!profile.tier_expires_at || new Date(profile.tier_expires_at) > new Date());
  const plan = live ? { FREE: 'Free', PRO: 'Pro', TRIP_PASS: 'Trip Pass' }[profile.tier] : 'Free';
  const factor = factors?.totp.find((f) => f.status === 'verified');
  return (
    <>
      <Heading title="Account" art="shield" />
      <Messages />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <section className="soft-fill animate-rise rounded-lg p-6 sm:p-8">
          <h2 className="text-2xl">Your plan <Tag strong>{plan}</Tag></h2>
          <p className="mt-2 text-muted-foreground">{`${String(setting(live ? 'ai.paid_daily_requests' : 'ai.free_tier_daily_requests') ?? '')} AI requests a day${live && profile.tier_expires_at ? `, until ${day(profile.tier_expires_at)}` : ''}. Everything else in RoamCut is free.`}</p>
          {!live && prices && (
            <ActionForm action={buyPlan} className="mt-5 flex flex-wrap gap-2">
              <Button name="purpose" value="PRO">{`Pro, ${money(prices.pro_monthly_minor, prices.currency)} a month`}</Button>
              <Button variant="outline" name="purpose" value="TRIP_PASS">{`Trip Pass, ${money(prices.trip_pass_minor, prices.currency)} for ${prices.trip_pass_days} days`}</Button>
            </ActionForm>
          )}
          {live && profile.tier === 'PRO' && <ActionForm action={stopPlan} className="mt-5 grid gap-3"><Button variant="outline" className="justify-self-start">Stop renewing</Button></ActionForm>}
        </section>
        <section className="animate-rise rounded-lg border p-6 sm:p-8" style={{ animationDelay: '80ms' }}>
          <h2 className="text-2xl">Two-step sign-in</h2>
          <TwoStep factor={factor?.id ?? null} />
        </section>
        <section className="animate-rise rounded-lg border p-6 sm:p-8 xl:col-span-2" style={{ animationDelay: '160ms' }}>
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
