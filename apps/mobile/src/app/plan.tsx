// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { palette, planNames, planPoints, SharedTools, type Tier } from '@roamcut/shared';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Art } from '@/components/art';
import { Icon } from '@/components/icon';
import { Body, card, Choices, font, Notice, Panel, Pill, Rise, Screen, Tag, Title } from '@/components/ui';
import { api } from '@/lib/api';
import type { Allowance } from '@/lib/films';
import { tierOf } from '@/lib/plan';
import { useSession } from '@/lib/session';
import { useSettings } from '@/lib/settings';
import { supabase } from '@/lib/supabase';

const RENEWING: Tier[] = ['STARTER', 'CREATOR', 'STUDIO'];
const date = (value: string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

/**
 * Shows what is left this month and what each plan includes. Apple and Google want
 * plans sold through their own stores, so buying here stays off until that is decided.
 */
export default function Plan() {
  const { profile, age, reload } = useSession();
  const { plans, aiPerDay } = useSettings();
  const [left, setLeft] = useState<Allowance | null>(null);
  const [renewal, setRenewal] = useState<Tables<'subscriptions'> | null>(null);
  const [every, setEvery] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY');
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const tier = tierOf(profile);
  const show = (minor: number) => SharedTools.formatMoney(minor, plans!.currency);

  /** Reads what is left and whether the plan renews. */
  const load = useCallback(async () => {
    const [{ data: now }, { data: sub }] = await Promise.all([supabase.rpc('film_allowance'), supabase.from('subscriptions').select('*').eq('active', true).maybeSingle()]);
    setLeft(now?.[0] ?? null);
    setRenewal(sub);
  }, []);
  useEffect(() => { void load(); }, [load]);

  /** Opens the payment page, then checks what changed. */
  async function buy(purpose: 'PLAN' | 'TRIP_PASS' | 'EXTRA', item?: string) {
    const answer = await api<{ url: string }>('POST', '/v1/payments', { purpose, item });
    if (!answer.ok) return setNotice({ text: `${answer.message}.`, error: true });
    await WebBrowser.openBrowserAsync(answer.data.url);
    await Promise.all([reload(), load()]);
  }

  /** Stops the next renewal. */
  async function cancel() {
    const answer = await api('POST', '/v1/subscription/cancel');
    setNotice(answer.ok ? { text: `${planNames[tier]} will not renew.${left?.ends_on ? ` You keep it until ${date(left.ends_on)}.` : ''}` } : { text: answer.message, error: true });
  }

  const selling = !!plans?.phone_checkout && age >= 16;
  return (
    <Screen back title="Your plan">
      {notice && <Notice {...notice} />}
      <Rise>
        <Panel style={{ gap: 10 }}>
          <Art name="deal" height={130} />
          <Title>{planNames[tier]}</Title>
          {left && (
            <View style={styles.counts}>
              {([['reels', left.reels_left + left.extra_reels], ['vlogs', left.vlogs_left + left.extra_vlogs], ['previews', left.previews_left]] as const).map(([name, n]) => (
                <View key={name} accessible style={styles.count}><Text style={styles.number}>{n}</Text><Text style={styles.name}>{`${name} left`}</Text></View>
              ))}
            </View>
          )}
          <Body>{`${left ? `More on ${date(left.refills_on)}. ` : ''}${tier === 'FREE' ? aiPerDay.free : aiPerDay.paid} AI requests a day.`}</Body>
        </Panel>
      </Rise>
      {plans && selling && <Choices options={[{ value: 'MONTHLY', label: 'Monthly' }, { value: 'YEARLY', label: 'Yearly, 2 months free' }]} value={every} onChange={setEvery} />}
      {plans && (['FREE', 'TRIP_PASS', ...RENEWING] as Tier[]).map((name, i) => {
        const plan = plans.plans[name];
        const renews = RENEWING.includes(name);
        const price = renews ? (every === 'YEARLY' ? plan.yearly_minor! : plan.monthly_minor!) : (plan.price_minor ?? 0);
        const bigger = renews && RENEWING.indexOf(name) > RENEWING.indexOf(tier);
        return (
          <Rise key={name} order={Math.min(i + 1, 5)}>
            <View style={[styles.plan, name === tier && styles.mine]}>
              <View style={styles.top}><Title small>{planNames[name]}</Title>{name === tier && <Tag text="Yours" />}</View>
              {selling && price > 0 && <Text style={styles.price}>{`${show(price)}${renews ? (every === 'YEARLY' ? ' a year' : ' a month') : ` for ${plan.days} days`}`}</Text>}
              {planPoints(plan).map((point) => <Body key={point}>{point}</Body>)}
              {selling && (bigger || (name === 'TRIP_PASS' && tier === 'FREE')) && <Pill style={{ marginTop: 6 }} kind={name === 'CREATOR' ? 'main' : 'solid'} label={`Get ${planNames[name]}`} onPress={() => void (renews ? buy('PLAN', `${name}:${every}`) : buy('TRIP_PASS'))} />}
            </View>
          </Rise>
        );
      })}
      {plans && selling && tier !== 'FREE' && (
        <Rise order={5} style={{ gap: 10 }}>
          <Title small>Need a few more?</Title>
          {Object.entries(plans.extras).map(([item, extra]) => <Pill key={item} label={`${extra.name}, ${show(extra.price_minor)}`} onPress={() => void buy('EXTRA', item)} />)}
        </Rise>
      )}
      <View style={styles.note}><Icon name="star" size={26} lively /><Body style={{ flex: 1 }}>{`Filming, the live map, bills, outfits and brand deals are free for everyone. You can change a finished film ${(plans?.retakes ?? 1) - 1} times for free.`}</Body></View>
      {renewal && <Pill kind="outline" label="Stop renewing" onPress={() => void cancel()} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  counts: { flexDirection: 'row', gap: 10 },
  count: { backgroundColor: palette.mist, borderRadius: 18, flex: 1, paddingHorizontal: 12, paddingVertical: 10 },
  number: { color: palette.ink, fontFamily: font.medium, fontSize: 28 },
  name: { color: palette.muted, fontFamily: font.regular, fontSize: 14 },
  plan: { ...card, gap: 3, padding: 18 },
  mine: { borderColor: palette.blue, borderWidth: 2 },
  top: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  price: { color: palette.ink, fontFamily: font.medium, fontSize: 24, letterSpacing: -0.5 },
  note: { alignItems: 'center', flexDirection: 'row', gap: 12 },
});
