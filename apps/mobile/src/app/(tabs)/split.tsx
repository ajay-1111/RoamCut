// RoamCut. Author: Ajay Reddy Gopu
import { palette, SharedTools } from '@roamcut/shared';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { Body, Field, font, Notice, Panel, Pill, Rise, Screen, Title } from '@/components/ui';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

const CURRENCIES = ['GBP', 'EUR', 'USD'] as const;

/** Shares a bill, in any currency, and saves it. */
export default function Split() {
  const { profile } = useSession();
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<(typeof CURRENCIES)[number]>('GBP');
  const [rate, setRate] = useState('');
  const [friend, setFriend] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const home = profile?.home_currency ?? 'GBP';
  const abroad = currency !== home;
  const minor = SharedTools.parseMoney(amount);
  const usedRate = abroad ? rate.trim() : '1';
  const rateOk = /^\d{1,6}(\.\d{1,8})?$/.test(usedRate) && Number(usedRate) > 0;
  const people = ['You', ...names];
  const shares = useMemo(
    () => (minor && rateOk ? SharedTools.splitMinor(SharedTools.convertMinor(minor, usedRate), names.length + 1) : null),
    [minor, rateOk, usedRate, names.length],
  );

  /** Adds a name once, because two people called the same thing would be confusing. */
  function addFriend() {
    const name = friend.trim();
    if (!name) return;
    if (people.some((p) => p.toLowerCase() === name.toLowerCase())) {
      return setNotice({ text: `${name} is already on this bill.`, error: true });
    }
    setNames([...names, name]);
    setFriend('');
    setNotice(null);
  }

  /** Saves the bill and everyone's share. A half-saved bill is removed again. */
  async function save() {
    if (!minor || !shares) return;
    setBusy(true);
    const { data: bill, error } = await supabase.from('split_bills').insert({
      title: title.trim() || 'Shared bill', currency, total_minor: minor, settle_currency: home, fx_rate: Number(usedRate),
      fx_rate_at: abroad ? new Date().toISOString() : null,
    }).select('id').single();
    if (error) {
      setNotice({ text: 'We could not save this bill. Try again.', error: true });
    } else {
      const rows = people.map((name, i) => ({
        split_bill_id: bill.id, name, share_minor: shares[i] ?? 0, user_id: i === 0 ? profile?.id : null,
      }));
      const { error: failed } = await supabase.from('split_bill_participants').insert(rows);
      if (failed) {
        await supabase.from('split_bills').delete().eq('id', bill.id);
        setNotice({ text: 'We could not save this bill. Try again.', error: true });
      } else {
        setNotice({ text: 'Saved. Tell your friends what they owe.' });
      }
    }
    setBusy(false);
  }

  return (
    <Screen title="Split a bill">
      <Rise>
        <Panel>
          <Body>{title.trim() || 'Shared bill'}</Body>
          <Text style={styles.total}>{minor === null ? 'Add the amount' : SharedTools.formatMoney(minor, currency)}</Text>
          {abroad && shares && <Body>{`${SharedTools.formatMoney(shares.reduce((a, b) => a + b, 0), home)} at a rate of ${usedRate}`}</Body>}
        </Panel>
      </Rise>
      <Rise order={1} style={{ gap: 12 }}>
        <Field label="What was it for?" placeholder="Dinner in Lisbon" maxLength={120} value={title} onChangeText={setTitle} />
        <Field label="Total" placeholder="84.00" keyboardType="decimal-pad" value={amount} onChangeText={(t) => { setAmount(t); setNotice(null); }} />
        <View accessibilityRole="radiogroup" style={styles.row}>
          {CURRENCIES.map((c) => <Pill key={c} style={styles.fill} kind={c === currency ? 'chosen' : 'quiet'} label={c} onPress={() => setCurrency(c)} />)}
        </View>
        {abroad && <Field label={`How much ${home} is 1 ${currency}?`} placeholder="0.87" keyboardType="decimal-pad" value={rate} onChangeText={setRate} />}
      </Rise>
      <Rise order={2} style={{ gap: 10 }}>
        <Title small>Who was there?</Title>
        {people.map((name, i) => (
          <Animated.View key={name} entering={FadeIn} exiting={FadeOut} layout={LinearTransition.springify().damping(18)} style={styles.person}>
            <View style={styles.badge}><Text style={styles.initial}>{name[0]?.toUpperCase()}</Text></View>
            <Text numberOfLines={1} style={styles.name}>{name}</Text>
            <Text style={styles.owes}>{shares ? SharedTools.formatMoney(shares[i] ?? 0, home) : ''}</Text>
            {i > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${name}`} hitSlop={10} onPress={() => setNames(names.filter((n) => n !== name))}>
                <Text style={styles.remove}>Remove</Text>
              </Pressable>
            )}
          </Animated.View>
        ))}
        <Field label="Add a friend" placeholder="Their name" maxLength={80} value={friend} onChangeText={setFriend} onSubmitEditing={addFriend} submitBehavior="submit" />
        <Pill label="Add to the bill" disabled={!friend.trim()} onPress={addFriend} />
        <Body>Any odd pennies go on your share, so the total always adds up.</Body>
      </Rise>
      <Rise order={3} style={{ gap: 12, marginTop: 'auto' }}>
        {notice && <Notice {...notice} />}
        <Pill kind="main" disabled={busy || !shares || names.length === 0} label={busy ? 'Saving…' : 'Save this bill'} onPress={save} />
      </Rise>
    </Screen>
  );
}

const styles = StyleSheet.create({
  total: { color: palette.ink, fontFamily: font.medium, fontSize: 38, letterSpacing: -1 },
  row: { flexDirection: 'row', gap: 8 },
  fill: { flex: 1 },
  person: { alignItems: 'center', backgroundColor: palette.ink, borderRadius: 999, flexDirection: 'row', gap: 12, minHeight: 56, paddingLeft: 8, paddingRight: 18 },
  badge: { alignItems: 'center', backgroundColor: palette.vanilla, borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  initial: { color: palette.ink, fontFamily: font.semibold, fontSize: 17 },
  name: { color: palette.white, flex: 1, fontFamily: font.medium, fontSize: 17 },
  owes: { color: palette.white, fontFamily: font.medium, fontSize: 17, fontVariant: ['tabular-nums'] },
  remove: { color: palette.vanilla, fontFamily: font.medium, fontSize: 14 },
});
