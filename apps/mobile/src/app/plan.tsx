// RoamCut. Author: Ajay Reddy Gopu
import { SharedTools } from '@roamcut/shared';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Art } from '@/components/art';
import { Body, Notice, Panel, Pill, Rise, Screen, Title } from '@/components/ui';
import { api } from '@/lib/api';
import { planOf } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { useSettings } from '@/lib/settings';

/**
 * Shows the plan in use. Apple and Google want plans that unlock app features sold
 * through their own stores, so buying here stays off until that is decided.
 */
export default function Plan() {
  const { profile, age, reload } = useSession();
  const { prices, aiPerDay } = useSettings();
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const plan = planOf(profile);
  const until = profile?.tier_expires_at && plan !== 'Free' ? new Date(profile.tier_expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : '';

  /** Opens the payment page, then checks whether the plan changed. */
  async function buy(purpose: 'PRO' | 'TRIP_PASS') {
    const answer = await api<{ url: string }>('POST', '/v1/payments', { purpose });
    if (!answer.ok) return setNotice({ text: answer.message, error: true });
    await WebBrowser.openBrowserAsync(answer.data.url);
    await reload();
  }

  /** Stops the next renewal. */
  async function cancel() {
    const answer = await api('POST', '/v1/subscription/cancel');
    setNotice(answer.ok ? { text: `Pro will not renew. You keep it until ${until}.` } : { text: answer.message, error: true });
  }

  return (
    <Screen back title="Your plan">
      <Rise><Art name="deal" height={170} /></Rise>
      {notice && <Notice {...notice} />}
      <Rise><Panel><Title>{plan}</Title><Body>{`${plan === 'Free' ? aiPerDay.free : aiPerDay.paid} AI requests a day${until ? `, until ${until}` : ''}.`}</Body></Panel></Rise>
      <Rise order={1} style={{ gap: 4 }}>
        <Title small>Free for everyone</Title>
        <Body>Filming, the live map, bill splitting, outfits and brand deals. A plan raises your daily AI requests.</Body>
      </Rise>
      {plan === 'Free' && age >= 16 && prices?.phone_checkout && (
        <Rise order={2} style={{ gap: 12, marginTop: 'auto' }}>
          <Pill kind="main" label={`Pro, ${SharedTools.formatMoney(prices.pro_monthly_minor, prices.currency)} a month`} onPress={() => void buy('PRO')} />
          <Pill label={`Trip Pass, ${SharedTools.formatMoney(prices.trip_pass_minor, prices.currency)} for ${prices.trip_pass_days} days`} onPress={() => void buy('TRIP_PASS')} />
        </Rise>
      )}
      {plan === 'Pro' && <Pill style={{ marginTop: 'auto' }} label="Stop renewing" onPress={() => void cancel()} />}
    </Screen>
  );
}
