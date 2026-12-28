// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { palette, SharedTools } from '@roamcut/shared';
import { router, useFocusEffect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Art } from '@/components/art';
import { Clip } from '@/components/clip';
import { card, Body, font, Notice, Panel, Pill, Rise, Row, Screen, Switch, Title } from '@/components/ui';
import { api } from '@/lib/api';
import { forgetFilm, keptFilms, onPhone, type KeptFilm } from '@/lib/folder';
import { shareClip } from '@/lib/media';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

type Item = Tables<'content_items'>;
const FILM = { QUEUED: 'waiting', WORKING: 'being made', READY: 'ready', FAILED: 'did not work' };
type Saved = { lines?: { say: string }[] };

/** A creator's desk: tools, earnings and everything they have made. */
export default function Studio() {
  const { profile, age } = useSession();
  const [items, setItems] = useState<Item[] | null>(null);
  const [films, setFilms] = useState<Tables<'films'>[]>([]);
  const [kept, setKept] = useState<KeptFilm[]>([]);
  const [open, setOpen] = useState<{ id: string; url?: string } | null>(null);
  const [earned, setEarned] = useState<Record<string, number>>({});
  const [payouts, setPayouts] = useState<{ started: boolean; ready: boolean } | null>(null);
  const [problem, setProblem] = useState('');

  /** Reads saved work, earnings and whether payouts are set up. */
  const load = useCallback(async () => {
    if (!profile) return;
    const [work, paid, made] = await Promise.all([
      supabase.from('content_items').select('*').eq('author_id', profile.id).order('created_at', { ascending: false }).limit(60),
      supabase.from('payments').select('amount_minor, fee_minor, currency').eq('payee_id', profile.id).eq('status', 'PAID').eq('purpose', 'DEAL'),
      supabase.from('films').select('*').order('created_at', { ascending: false }).limit(30),
    ]);
    if (work.error) setProblem('We could not load your work. Try again.');
    setItems(work.data ?? []);
    setFilms(made.data ?? []);
    setKept(keptFilms().filter((k) => !made.data?.some((f) => f.id === k.id)));
    const totals: Record<string, number> = {};
    for (const p of paid.data ?? []) totals[p.currency] = (totals[p.currency] ?? 0) + p.amount_minor - p.fee_minor;
    setEarned(totals);
    if (age >= 18) {
      const state = await api<{ started: boolean; ready: boolean }>('GET', '/v1/payouts');
      if (state.ok) setPayouts(state.data);
    }
  }, [profile, age]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  /** Opens one piece of work, with a fresh private link for clips. */
  async function show(item: Item) {
    if (open?.id === item.id) return setOpen(null);
    setOpen({ id: item.id });
    if (!item.video_key) return;
    const link = await api<{ url: string }>('GET', `/v1/files?key=${encodeURIComponent(item.video_key)}`);
    if (link.ok) setOpen({ id: item.id, url: link.data.url });
    else setProblem(link.message);
  }

  /** Counts a finished piece on the media kit, or takes it off again. */
  async function publish(item: Item, on: boolean) {
    const { error } = await supabase.from('content_items').update({ visibility: on ? 'PUBLIC' : 'PRIVATE' }).eq('id', item.id);
    setProblem(error ? 'We could not change that. Try again.' : '');
    await load();
  }

  /** Removes a piece of work. */
  async function remove(item: Item) {
    const { error } = await supabase.from('content_items').delete().eq('id', item.id);
    setProblem(error ? 'We could not delete that. Try again.' : '');
    await load();
  }

  /** Opens the payment provider's own form. */
  async function setUp() {
    const answer = await api<{ url: string }>('POST', '/v1/payouts');
    if (!answer.ok) return setProblem(answer.message);
    await WebBrowser.openBrowserAsync(answer.data.url);
    await load();
  }

  const money = Object.entries(earned).map(([currency, minor]) => SharedTools.formatMoney(minor, currency)).join(' and ');
  return (
    <Screen back title="Your studio">
      {problem ? <Notice error text={problem} /> : null}
      {age >= 18 && (
        <Rise>
          <Panel>
            <Body>Earned from brand deals</Body>
            <Text style={styles.big}>{money || SharedTools.formatMoney(0, profile?.home_currency ?? 'GBP')}</Text>
            {payouts && !payouts.ready && <Pill style={{ marginTop: 8 }} kind="solid" label={payouts.started ? 'Finish setting up payouts' : 'Set up getting paid'} onPress={() => void setUp()} />}
          </Panel>
        </Rise>
      )}
      <Rise order={1}>
        <Row icon="play" name="Make a reel or vlog" about="Join clips and photos, and add voices" onPress={() => router.push('/film')} />
        <Row icon="pen" name="Write a script" about="Any topic, with checked facts" onPress={() => router.push('/script')} />
        <Row icon="camera" name="Film or edit a clip" onPress={() => router.push('/camera')} />
        {age >= 18 && <Row icon="deal" name="Brand deals" about="Small, medium and big creators" onPress={() => router.push('/deals')} />}
        {age >= 18 && <Row icon="star" name="Media kit" about="One link that shows brands who you are" onPress={() => router.push('/kit')} />}
        {age >= 18 && <Row icon="shield" name="Check a contract" about="Spot clauses worth a question" onPress={() => router.push('/contract')} />}
      </Rise>
      {films.length > 0 && (
        <Rise order={2} style={{ gap: 4 }}>
          <Title small>Your films</Title>
          {films.map((f) => <Row key={f.id} icon="play" name={f.title} about={`${f.format === 'REEL' ? 'Reel' : 'Vlog'}, ${FILM[f.status]}${f.preview && f.status === 'READY' ? ' to preview' : ''}`} onPress={() => router.push({ pathname: '/film', params: { id: f.id } })} />)}
        </Rise>
      )}
      {kept.length > 0 && (
        <Rise order={2} style={{ gap: 4 }}>
          <Title small>On this phone</Title>
          {kept.map((f) => (
            <View key={f.id}>
              <Row icon="film" name={f.title} about="In your RoamCut folder" onPress={() => setOpen(open?.id === f.id ? null : { id: f.id })} />
              {open?.id === f.id && (
                <View style={styles.open}>
                  <Clip uri={onPhone(f.key)!} muted={false} style={{ alignSelf: 'center', aspectRatio: f.format === 'REEL' ? 9 / 16 : 16 / 9, ...(f.format === 'REEL' ? { height: 420 } : { width: '100%' }) }} />
                  <Pill kind="solid" label="Share it" onPress={() => void shareClip(onPhone(f.key)!)} />
                  <Pill kind="outline" label="Delete it from this phone" onPress={() => { forgetFilm(f); setKept((now) => now.filter((k) => k.id !== f.id)); }} />
                </View>
              )}
            </View>
          ))}
        </Rise>
      )}
      <Rise order={3} style={{ gap: 4 }}>
        <Title small>Your work</Title>
        {items?.length === 0 && <Art name="clapper" height={170} />}
        {items?.length === 0 && <Body>Scripts and clips you save appear here. Only you can see them.</Body>}
        {items?.map((item) => (
          <View key={item.id}>
            <Row icon={item.video_key ? 'film' : 'pen'} name={item.title ?? 'Untitled'} about={new Date(item.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} onPress={() => void show(item)} />
            {open?.id === item.id && (
              <View style={styles.open}>
                {open.url && <Clip uri={open.url} style={{ height: 320, width: '100%' }} />}
                {(item.ai_script as Saved | null)?.lines?.map((line) => <Text key={line.say} style={styles.say}>{line.say}</Text>)}
                {age >= 18 && <Switch name="Count this on my media kit" about="Brands see the number, not the clip" on={item.visibility === 'PUBLIC'} onChange={(on) => void publish(item, on)} />}
                {open.url && <Pill kind="solid" label="Share or save" onPress={() => void shareClip(open.url!)} />}
                <Pill kind="outline" label="Delete" onPress={() => void remove(item)} />
              </View>
            )}
          </View>
        ))}
      </Rise>
    </Screen>
  );
}

const styles = StyleSheet.create({
  big: { color: palette.ink, fontFamily: font.medium, fontSize: 36, letterSpacing: -1 },
  open: { ...card, gap: 12, marginBottom: 10, padding: 16 },
  say: { color: palette.ink, fontFamily: font.medium, fontSize: 17, lineHeight: 25 },
});
