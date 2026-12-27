// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { palette, SharedTools, tones, type Tone } from '@roamcut/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { Art } from '@/components/art';
import { Body, Field, font, Notice, Panel, Pill, Rise, Row, Screen, Tag, tap, Title } from '@/components/ui';
import { api, webUrl } from '@/lib/api';
import { takePhoto } from '@/lib/media';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

const TONES: Tone[] = ['honey', 'coral', 'apricot', 'caramel'];
const COMMON = ['GBP', 'EUR', 'USD'];
type Bill = Tables<'split_bills'>;
type Person = Tables<'split_bill_participants'>;

/** Shares a bill, in any currency, and saves it. */
export default function Split() {
  const { profile } = useSession();
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(profile?.home_currency ?? 'GBP');
  const [rate, setRate] = useState('');
  const [friend, setFriend] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState('');
  const [bills, setBills] = useState<Bill[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [guests, setGuests] = useState<Person[]>([]);
  const [payouts, setPayouts] = useState<boolean | null>(null);

  const home = profile?.home_currency ?? 'GBP';
  const currencies = [...new Set([home, ...COMMON, currency])];

  /** Reads earlier bills and whether friends can pay by link yet. */
  const load = useCallback(async () => {
    const { data } = await supabase.from('split_bills').select('*').eq('owner_id', profile?.id ?? '').order('created_at', { ascending: false }).limit(20);
    setBills(data ?? []);
    const state = await api<{ ready: boolean }>('GET', '/v1/payouts');
    setPayouts(state.ok ? state.data.ready : null);
  }, [profile?.id]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  /** Reads who is on one bill. */
  const show = useCallback(async (id: string) => {
    setOpen(id);
    const { data } = await supabase.from('split_bill_participants').select('*').eq('split_bill_id', id);
    setGuests(data ?? []);
  }, []);

  // Fills in today's rate, which the person can still change.
  useEffect(() => {
    if (currency === home) return;
    let current = true;
    void api<{ rate: string }>('GET', `/v1/rate?base=${currency}&quote=${home}`).then((answer) => { if (current && answer.ok) setRate(answer.data.rate); });
    return () => { current = false; };
  }, [currency, home]);

  /** Reads the total from a photo of the receipt. */
  async function scan() {
    const photo = await takePhoto();
    if (!photo) return;
    setBusy('scan');
    const answer = await api<{ merchant: string; currency: string; total_minor: number }>('POST', '/v1/receipts', { image_jpeg_base64: photo.base64 });
    setBusy('');
    if (!answer.ok) return setNotice({ text: `${answer.message}. You can type the total instead.`, error: true });
    setTitle(answer.data.merchant);
    setAmount((answer.data.total_minor / 100).toFixed(2));
    setCurrency(answer.data.currency);
    setNotice({ text: 'Check the total against your receipt before you save.' });
  }

  /** Sends a friend their own link. */
  async function ask(person: Person, bill: Bill) {
    const message = `Your share of ${bill.title} is ${SharedTools.formatMoney(person.share_minor, bill.settle_currency)}: ${webUrl}/pay/${person.pay_token}`;
    if (Platform.OS === 'web') { await navigator.clipboard.writeText(message); setNotice({ text: 'Link copied.' }); } else await Share.share({ message });
  }

  /** Marks a share as paid in cash, or undoes it. The bill settles once everyone has paid. */
  async function paid(person: Person, bill: Bill, on: boolean) {
    const { error } = await supabase.from('split_bill_participants').update({ paid_at: on ? new Date().toISOString() : null }).eq('id', person.id);
    if (error) return setNotice({ text: 'We could not save that. Try again.', error: true });
    const owing = guests.some((p) => p.id !== person.id && !p.paid_at && p.user_id !== profile?.id) || !on;
    await supabase.from('split_bills').update({ status: owing ? 'OPEN' : 'SETTLED' }).eq('id', bill.id);
    await Promise.all([show(bill.id), load()]);
  }

  /** Opens the payment provider's own form. */
  async function setUp() {
    const answer = await api<{ url: string }>('POST', '/v1/payouts');
    if (!answer.ok) return setNotice({ text: answer.message, error: true });
    await WebBrowser.openBrowserAsync(answer.data.url);
    await load();
  }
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
    setBusy('save');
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
        tap('done');
        setNotice({ text: 'Saved. Send each friend their link below.' });
        setTitle(''); setAmount(''); setNames([]);
        await Promise.all([load(), show(bill.id)]);
      }
    }
    setBusy('');
  }

  return (
    <Screen title="Split a bill">
      {notice && <Notice {...notice} />}
      <Rise>
        <Panel>
          {!minor && <Art name="receipt" height={150} />}
          <Body>{title.trim() || 'Shared bill'}</Body>
          <Text style={styles.total}>{minor === null ? 'Add the amount' : SharedTools.formatMoney(minor, currency)}</Text>
          {abroad && shares && <Body>{`${SharedTools.formatMoney(shares.reduce((a, b) => a + b, 0), home)} at a rate of ${usedRate}`}</Body>}
        </Panel>
      </Rise>
      <Rise order={1} style={{ gap: 12 }}>
        <Pill disabled={!!busy} label={busy === 'scan' ? 'Reading the receipt…' : 'Scan a receipt'} onPress={() => void scan()} />
        <Field label="What was it for?" placeholder="Dinner in Lisbon" maxLength={120} value={title} onChangeText={setTitle} />
        <Field label="Total" placeholder="84.00" keyboardType="decimal-pad" value={amount} onChangeText={(t) => { setAmount(t); setNotice(null); }} />
        <View accessibilityRole="radiogroup" style={styles.row}>
          {currencies.map((c) => <Pill key={c} style={styles.fill} kind={c === currency ? 'chosen' : 'quiet'} label={c} onPress={() => setCurrency(c)} />)}
        </View>
        {abroad && <Field label={`How much ${home} is 1 ${currency}?`} placeholder="0.87" keyboardType="decimal-pad" value={rate} onChangeText={setRate} />}
      </Rise>
      <Rise order={2} style={{ gap: 10 }}>
        <Title small>Who was there?</Title>
        {people.map((name, i) => (
          <Animated.View key={name} entering={FadeIn} exiting={FadeOut} layout={LinearTransition.springify().damping(18)} style={styles.person}>
            <LinearGradient colors={tones[TONES[i % TONES.length]!].bold} style={styles.badge}><Text style={styles.initial}>{name[0]?.toUpperCase()}</Text></LinearGradient>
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
      <Pill kind="main" disabled={!!busy || !shares || names.length === 0} label={busy === 'save' ? 'Saving…' : 'Save this bill'} onPress={save} />
      {bills.length > 0 && (
        <Rise order={3} style={{ gap: 6 }}>
          <Title small>Your bills</Title>
          {payouts === false && <View style={styles.setup}><Body>Set up getting paid once, and friends can pay by card from your link. You must be 18 or over.</Body><Pill kind="solid" label="Set up getting paid" onPress={() => void setUp()} /></View>}
          {bills.map((bill) => (
            <View key={bill.id}>
              <Row icon="split" name={bill.title} about={SharedTools.formatMoney(bill.total_minor, bill.currency)} badge={bill.status === 'SETTLED' ? 'Settled' : 'Open'} onPress={() => (open === bill.id ? setOpen(null) : void show(bill.id))} />
              {open === bill.id && guests.filter((p) => p.user_id !== profile?.id).map((p) => (
                <View key={p.id} style={styles.owing}>
                  <Text style={styles.debtor}>{`${p.name}, ${SharedTools.formatMoney(p.share_minor, bill.settle_currency)}`}</Text>
                  {p.paid_at ? <Tag text="Paid" /> : <Pill kind="solid" label="Send link" onPress={() => void ask(p, bill)} />}
                  <Pill label={p.paid_at ? 'Undo' : 'Paid me'} onPress={() => void paid(p, bill, !p.paid_at)} />
                </View>
              ))}
            </View>
          ))}
        </Rise>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  total: { color: palette.ink, fontFamily: font.medium, fontSize: 38, letterSpacing: -1 },
  row: { flexDirection: 'row', gap: 8 },
  fill: { flex: 1 },
  person: { alignItems: 'center', backgroundColor: palette.cream, borderRadius: 999, flexDirection: 'row', gap: 12, minHeight: 56, paddingLeft: 8, paddingRight: 18 },
  badge: { alignItems: 'center', borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  initial: { color: palette.ink, fontFamily: font.semibold, fontSize: 17 },
  name: { color: palette.ink, flex: 1, fontFamily: font.medium, fontSize: 17 },
  owes: { color: palette.ink, fontFamily: font.medium, fontSize: 17, fontVariant: ['tabular-nums'] },
  setup: { backgroundColor: palette.cream, borderRadius: 24, gap: 10, padding: 18 },
  owing: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12, paddingLeft: 62 },
  debtor: { color: palette.ink, flexBasis: '100%', fontFamily: font.medium, fontSize: 16 },
  remove: { color: palette.clay, fontFamily: font.medium, fontSize: 14 },
});
