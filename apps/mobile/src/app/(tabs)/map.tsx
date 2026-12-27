// RoamCut. Author: Ajay Reddy Gopu
import { palette, SharedTools } from '@roamcut/shared';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Clip } from '@/components/clip';
import { LiveMap } from '@/components/map';
import { card, Body, font, Notice, Pill, Row, Tag, Title } from '@/components/ui';
import { api, type MapClip, type Offer, type Place } from '@/lib/api';
import { whereAmI, type Point } from '@/lib/place';
import { useSession } from '@/lib/session';
import { useSettings } from '@/lib/settings';
import { supabase } from '@/lib/supabase';

const LONDON = { latitude: 51.5072, longitude: -0.1220 };
type Filter = 'all' | 'clips' | 'passes';
const FILTERS: { value: Filter; label: string }[] = [{ value: 'all', label: 'All' }, { value: 'clips', label: 'Clips' }, { value: 'passes', label: 'Passes' }];

/** Clips that vanish and passes that skip the queue, around a point. */
export default function MapScreen() {
  const { map } = useSettings();
  const { age } = useSession();
  const [center, setCenter] = useState<Point>(LONDON);
  // Where the map looks. Moving it to a pin does not load anything again.
  const [focus, setFocus] = useState<Point>(LONDON);
  const [data, setData] = useState<{ offers: Offer[]; clips: MapClip[] } | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [spot, setSpot] = useState<string | null>(null);
  const [words, setWords] = useState('');
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  /** Loads what is around a point. */
  const load = useCallback(async (point: Point) => {
    const answer = await api<{ offers: Offer[]; clips: MapClip[] }>('GET', `/v1/map?latitude=${point.latitude}&longitude=${point.longitude}`);
    if (answer.ok) setData(answer.data);
    else setNotice({ text: answer.message, error: true });
  }, []);
  useEffect(() => { setFocus(center); void load(center); }, [center, load]);

  /** Moves the map to the person, only when they ask. */
  async function nearMe() {
    const here = await whereAmI();
    if (here) { setCenter(here); setNotice(null); } else setNotice({ text: 'Location is off. Search for a place instead.' });
  }

  /** Moves the map to a place by name. */
  async function search() {
    const answer = await api<Place[]>('GET', `/v1/places?words=${encodeURIComponent(words)}`);
    const found = answer.ok ? answer.data[0] : undefined;
    if (found) { setCenter({ latitude: found.latitude, longitude: found.longitude }); setNotice(null); setSpot(null); } else setNotice({ text: answer.ok ? 'We could not find that place.' : answer.message, error: true });
  }

  const offers = useMemo(() => (filter === 'clips' ? [] : (data?.offers ?? [])), [data, filter]);
  const clips = useMemo(() => (filter === 'passes' ? [] : (data?.clips ?? [])), [data, filter]);
  const pins = useMemo(() => {
    const all = new Map<string, { id: string; name: string; latitude: number; longitude: number; strong: boolean }>();
    for (const c of clips) all.set(c.spot_id, { id: c.spot_id, name: c.place, latitude: c.latitude, longitude: c.longitude, strong: false });
    for (const o of offers) all.set(o.spot_id, { id: o.spot_id, name: o.business_name, latitude: o.latitude, longitude: o.longitude, strong: true });
    return [...all.values()];
  }, [clips, offers]);

  /** Opens a place and counts the offers there as opened. */
  const pick = useCallback((id: string) => {
    setSpot(id);
    setNotice(null);
    const pin = [...(data?.offers ?? []), ...(data?.clips ?? [])].find((x) => x.spot_id === id);
    if (pin) setFocus({ latitude: pin.latitude, longitude: pin.longitude });
    const seen = (data?.offers ?? []).filter((o) => o.spot_id === id).map((o) => o.id);
    if (seen.length) void supabase.rpc('record_offer_views', { campaigns: seen, were_opened: true }).then();
  }, [data]);

  /** Takes a free pass, or opens the payment page for a paid one. */
  async function take(offer: Offer) {
    setBusy(true);
    if (offer.kind === 'SKIP_THE_LINE' && offer.price_minor) {
      const answer = await api<{ url: string }>('POST', '/v1/payments', { purpose: 'FAST_PASS', subject_id: offer.id });
      if (answer.ok) { await WebBrowser.openBrowserAsync(answer.data.url); router.push('/passes'); } else setNotice({ text: answer.message, error: true });
    } else {
      const { error } = await supabase.rpc('claim_pass', { campaign: offer.id });
      // Someone who already has today's pass wants to see it, not an error.
      if (error && !error.message.startsWith('You already have')) setNotice({ text: `${error.message}.`, error: true }); else router.push('/passes');
    }
    setBusy(false);
  }

  /** Reports a clip, and hides its author if asked. */
  async function report(clip: MapClip, block: boolean) {
    const { error } = await supabase.rpc('report_checkin', { checkin: clip.id, reason: 'Reported from the map', block_author: block });
    setNotice(error ? { text: `${error.message}.`, error: true } : { text: block ? 'You will not see clips from this person again.' : 'Thanks. Our team will check it.' });
    await load(center);
  }

  const here = pins.find((p) => p.id === spot);
  return (
    <View style={styles.frame}>
      {map && <LiveMap style={map} center={focus} pins={pins} onPick={pick} />}
      <SafeAreaView edges={['top']} pointerEvents="box-none" style={styles.top}>
        <TextInput accessibilityLabel="Search this map" placeholder="Search for a place" placeholderTextColor={palette.muted} returnKeyType="search" value={words} onChangeText={setWords} onSubmitEditing={() => void search()} style={styles.search} />
        <View style={styles.filters}>
          {FILTERS.map((f) => <Pill key={f.value} small style={styles.filter} kind={f.value === filter ? 'chosen' : 'outline'} label={f.label} onPress={() => { setFilter(f.value); setSpot(null); }} />)}
          <Pill small style={styles.filter} kind="outline" label="Near me" onPress={() => void nearMe()} />
        </View>
      </SafeAreaView>
      <Animated.View key={spot ?? 'none'} entering={SlideInDown.springify().damping(20)} style={styles.sheet}>
        <ScrollView contentContainerStyle={{ gap: 14 }}>
          {notice && <Notice {...notice} />}
          {here ? (
            <>
              <Title small>{here.name}</Title>
              {offers.filter((o) => o.spot_id === spot).map((o) => (
                <View key={o.id} style={styles.offer}>
                  <Title small>{o.title}</Title>
                  {!!o.terms && <Body>{o.terms}</Body>}
                  <View style={styles.tags}>
                    <Tag text={o.discount_pct ? `${o.discount_pct}% off` : o.price_minor ? SharedTools.formatMoney(o.price_minor, o.currency) : 'Free'} />
                    {o.left_today !== null && <Tag text={o.left_today ? `${o.left_today} left today` : 'All gone today'} />}
                  </View>
                  <Pill kind="main" disabled={busy || o.left_today === 0} label={o.price_minor && o.kind === 'SKIP_THE_LINE' ? 'Buy this pass' : 'Get this pass'} onPress={() => void take(o)} />
                </View>
              ))}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                {clips.filter((c) => c.spot_id === spot).map((c) => (
                  <View key={c.id} style={{ gap: 8, width: 176 }}>
                    <Clip uri={c.url} style={{ height: 220, width: 176 }} />
                    <Body>{c.is_mine ? 'Yours' : (c.display_name ?? 'Anonymous')}</Body>
                    {!c.is_mine && <Pill label="Report" onPress={() => void report(c, false)} />}
                    {!c.is_mine && <Pill label="Hide this person" onPress={() => void report(c, true)} />}
                  </View>
                ))}
              </ScrollView>
            </>
          ) : (
            <>
              <Title small>{data ? (pins.length ? `${pins.length} ${pins.length === 1 ? 'place' : 'places'} to see` : 'Quiet here right now') : 'Loading the map…'}</Title>
              <Body>{pins.length ? 'Tap a pin for clips and passes. Clips vanish after 12 hours.' : 'Be the first to post, or search somewhere else.'}</Body>
              {pins.slice(0, 8).map((p) => <Row key={p.id} icon={p.strong ? 'pass' : 'film'} name={p.name} about={p.strong ? 'Passes here' : 'New clips'} onPress={() => pick(p.id)} />)}
              {age >= 18 && <Pill kind="main" label="Add a clip" onPress={() => router.push('/camera')} />}
            </>
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { backgroundColor: palette.mist, flex: 1 },
  top: { gap: 10, left: 0, padding: 16, position: 'absolute', right: 0, top: 0 },
  search: { backgroundColor: palette.white, borderColor: palette.outline, borderRadius: 999, borderWidth: 1.5, color: palette.ink, fontFamily: font.regular, fontSize: 17, height: 54, paddingHorizontal: 22 },
  filters: { flexDirection: 'row', gap: 8 },
  filter: { flexGrow: 1 },
  sheet: { backgroundColor: palette.white, borderTopLeftRadius: 32, borderTopRightRadius: 32, bottom: 0, left: 0, maxHeight: '56%', padding: 20, position: 'absolute', right: 0 },
  offer: { ...card, gap: 10, padding: 18 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
