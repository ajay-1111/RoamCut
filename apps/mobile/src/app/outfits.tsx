// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { palette } from '@roamcut/shared';
import { Image } from 'react-native';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Art } from '@/components/art';
import { Body, Field, font, Notice, Pill, Rise, Screen, Tag, Title } from '@/components/ui';
import { api, type OutfitDay } from '@/lib/api';
import { choosePhotos, upload } from '@/lib/media';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

type Item = Tables<'wardrobe_items'>;
const KINDS = ['TOP', 'BOTTOM', 'DRESS', 'OUTERWEAR', 'SHOES', 'ACCESSORY', 'OTHER'];
const NAMES: Record<string, string> = { TOP: 'Top', BOTTOM: 'Bottoms', DRESS: 'Dress', OUTERWEAR: 'Coat', SHOES: 'Shoes', ACCESSORY: 'Accessory', OTHER: 'Not sorted' };
const WARMTH = ['', 'Very light', 'Light', 'Medium', 'Warm', 'Very warm'];

/** Reads a typed day such as 14/01 or 14/01/2027. A day that has passed means next year. */
function readDay(text: string): string | null {
  const match = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{4}))?$/.exec(text.trim());
  if (!match) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [day, month] = [Number(match[1]), Number(match[2]) - 1];
  let date = new Date(match[3] ? Number(match[3]) : today.getFullYear(), month, day);
  if (!match[3] && date < today) date = new Date(today.getFullYear() + 1, month, day);
  return date.getMonth() === month && date.getDate() === day ? date.toLocaleDateString('en-CA') : null;
}

/** A wardrobe from photos, and an outfit for each day of a trip. */
export default function Outfits() {
  const { profile } = useSession();
  const [items, setItems] = useState<Item[]>([]);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [city, setCity] = useState('');
  const [start, setStart] = useState('');
  const [days, setDays] = useState(3);
  const [plan, setPlan] = useState<{ city: { name: string; country: string }; days: OutfitDay[] } | null>(null);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const fail = (text: string) => { setNotice({ text, error: true }); setBusy(''); };

  /** Reads the wardrobe and gets a private link for each photo. */
  const load = useCallback(async () => {
    const { data } = await supabase.from('wardrobe_items').select('*').eq('user_id', profile?.id ?? '').order('created_at', { ascending: false });
    setItems(data ?? []);
    const links = await Promise.all((data ?? []).map(async (item) => [item.id, await api<{ url: string }>('GET', `/v1/files?key=${encodeURIComponent(item.image_key)}`)] as const));
    setPhotos(Object.fromEntries(links.flatMap(([id, link]) => (link.ok ? [[id, link.data.url]] : []))));
  }, [profile?.id]);
  useEffect(() => { void load(); }, [load]);

  /** Uploads photos and has them sorted. Without AI, they are added for sorting by hand. */
  async function add() {
    const chosen = await choosePhotos(10);
    if (!chosen.length) return;
    setBusy('add');
    const sent = await Promise.all(chosen.map((photo) => upload(photo.uri, 'wardrobe')));
    const keys = sent.flatMap((s) => (s.ok ? [s.data] : []));
    if (!keys.length) return fail('The photos did not upload. Try again.');
    const sorted = await api('POST', '/v1/wardrobe', { keys });
    if (sorted.ok) setNotice({ text: `${keys.length} added. Tap one if a label is wrong.` });
    else {
      const { error } = await supabase.from('wardrobe_items').insert(keys.map((image_key) => ({ image_key, category: 'OTHER', warmth: 2 })));
      if (error) return fail('We could not add those. Try again.');
      setNotice({ text: 'Added. Tap each one to say what it is.' });
    }
    setBusy('');
    await load();
  }

  /** Corrects a label. */
  async function fix(item: Item, change: Partial<Pick<Item, 'category' | 'warmth' | 'waterproof'>>) {
    setItems(items.map((i) => (i.id === item.id ? { ...i, ...change } : i)));
    const { error } = await supabase.from('wardrobe_items').update(change).eq('id', item.id);
    if (error) fail('We could not save that. Try again.');
  }

  /** Removes an item and its photo. */
  async function remove(item: Item) {
    const answer = await api('DELETE', `/v1/wardrobe/${item.id}`);
    if (!answer.ok) return fail(answer.message);
    setOpen(null);
    await load();
  }

  /** Plans the trip. */
  async function pack() {
    const day = readDay(start);
    if (!day) return fail('Type the first day like 14/01.');
    setBusy('pack');
    const answer = await api<{ city: { name: string; country: string }; days: OutfitDay[] }>('POST', '/v1/outfits', { city: city.trim(), start: day, days });
    if (!answer.ok) return fail(answer.message);
    setBusy('');
    setNotice(null);
    setPlan(answer.data);
  }

  const chosen = items.find((i) => i.id === open);
  const nameOf = (item: Item) => `${item.colours[0] ? `${item.colours[0]} ` : ''}${(NAMES[item.category ?? 'OTHER'] ?? '').toLowerCase()}`;
  return (
    <Screen back title={plan ? `${plan.city.name}, ${plan.days.length} ${plan.days.length === 1 ? 'day' : 'days'}` : 'Pack outfits'}>
      {notice && <Notice {...notice} />}
      {plan ? (
        <>
          <Body>{`${new Set(plan.days.flatMap((d) => d.item_ids)).size} pieces cover the whole trip. Forecasts change, so look again before you leave.`}</Body>
          {plan.days.map((day, i) => (
            <Rise key={day.day} order={i} style={styles.day}>
              <View style={styles.top}>
                <Title small>{new Date(`${day.day}T12:00`).toLocaleDateString('en-GB', { weekday: 'long' })}</Title>
                <Tag text={`${Math.round(day.low_c)} to ${Math.round(day.high_c)}°${day.rain_percent >= 50 ? ', rain' : ''}`} />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {day.item_ids.map((id) => {
                  const item = items.find((x) => x.id === id);
                  return item && <View key={id} style={{ gap: 4, width: 92 }}><Photo uri={photos[id]} size={92} /><Text numberOfLines={2} style={styles.small}>{nameOf(item)}</Text></View>;
                })}
              </ScrollView>
              {day.missing.length > 0 && <Body>{`You may want ${day.missing.join(', ')}.`}</Body>}
            </Rise>
          ))}
          <Pill style={{ marginTop: 'auto' }} label="Plan another trip" onPress={() => setPlan(null)} />
        </>
      ) : (
        <>
          <Rise style={{ gap: 12 }}>
            <Title small>{items.length ? `Your wardrobe, ${items.length}` : 'Start with your clothes'}</Title>
            {items.length === 0 && <Art name="suitcase" height={230} />}
            {items.length === 0 && <Body>Take a photo of each piece, up to ten at a time. RoamCut labels them, then matches them to the weather.</Body>}
            <View style={styles.grid}>{items.map((item) => <Photo key={item.id} uri={photos[item.id]} size={76} label={nameOf(item)} on={open === item.id} onPress={() => setOpen(open === item.id ? null : item.id)} />)}</View>
            {chosen && (
              <View style={styles.day}>
                <View style={styles.wrap}>{KINDS.map((k) => <Pill key={k} kind={chosen.category === k ? 'chosen' : 'outline'} label={NAMES[k]!} onPress={() => void fix(chosen, { category: k })} />)}</View>
                <View style={styles.wrap}>{[1, 2, 3, 4, 5].map((w) => <Pill key={w} kind={chosen.warmth === w ? 'chosen' : 'outline'} label={WARMTH[w]!} onPress={() => void fix(chosen, { warmth: w })} />)}</View>
                <Pill kind={chosen.waterproof ? 'chosen' : 'outline'} label="Waterproof" onPress={() => void fix(chosen, { waterproof: !chosen.waterproof })} />
                <Pill kind="outline" label="Remove" onPress={() => void remove(chosen)} />
              </View>
            )}
            <Pill kind={items.length ? 'quiet' : 'main'} disabled={!!busy} label={busy === 'add' ? 'Adding…' : 'Add clothes from photos'} onPress={() => void add()} />
          </Rise>
          {items.length > 0 && (
            <Rise order={1} style={{ gap: 12, marginTop: 'auto' }}>
              <Title small>Where are you going?</Title>
              <Field label="City" placeholder="Lisbon" maxLength={80} value={city} onChangeText={setCity} />
              <Field label="First day" placeholder="14/01" keyboardType="numbers-and-punctuation" value={start} onChangeText={setStart} />
              <View style={styles.wrap}>{[1, 2, 3, 5, 7].map((d) => <Pill key={d} style={{ flexGrow: 1 }} kind={d === days ? 'chosen' : 'quiet'} label={d === 1 ? '1 day' : `${d}`} onPress={() => setDays(d)} />)}</View>
              <Pill kind="main" disabled={!!busy || city.trim().length < 2} label={busy === 'pack' ? 'Checking the weather…' : 'Pack for me'} onPress={() => void pack()} />
            </Rise>
          )}
        </>
      )}
    </Screen>
  );
}

/** One piece of clothing. */
function Photo({ uri, size, label, on, onPress }: { uri?: string; size: number; label?: string; on?: boolean; onPress?: () => void }) {
  const picture = uri ? <Image source={{ uri }} accessibilityLabel={label} style={{ borderRadius: 20, height: size, width: size }} /> : <View style={{ backgroundColor: palette.biscuit, borderRadius: 20, height: size, width: size }} />;
  if (!onPress) return picture;
  return <Text accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ borderColor: on ? palette.mocha : palette.white, borderRadius: 24, borderWidth: 3, overflow: 'hidden' }}>{picture}</Text>;
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  day: { backgroundColor: palette.cream, borderRadius: 26, gap: 12, padding: 18 },
  top: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  small: { color: palette.muted, fontFamily: font.regular, fontSize: 14 },
});
