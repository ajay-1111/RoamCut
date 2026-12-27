// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { palette } from '@roamcut/shared';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, type IconName } from '@/components/icon';
import { Scene } from '@/components/scene';
import { Body, Panel, Pill, Rise, Screen, Title } from '@/components/ui';
import { useSession } from '@/lib/session';
import { useSettings, type Settings } from '@/lib/settings';
import { supabase } from '@/lib/supabase';

type Card = { name: string; about: string; icon: IconName; to: Href; flag?: keyof Settings['flags']; from?: number };
const CARDS: Record<string, Card> = {
  studio: { name: 'Your studio', about: 'Scripts, clips and earnings', icon: 'film', to: '/studio' },
  script: { name: 'Write a script', about: 'Any topic, checked facts', icon: 'pen', to: '/script' },
  deals: { name: 'Brand deals', about: 'For creators of every size', icon: 'deal', to: '/deals', flag: 'creator_deals', from: 18 },
  map: { name: 'Live map', about: 'Clips and passes near you', icon: 'map', to: '/map', flag: 'vibe_map' },
  split: { name: 'Split a bill', about: 'In any currency', icon: 'split', to: '/split', flag: 'split_wallet', from: 16 },
  outfits: { name: 'Pack outfits', about: 'Matched to the weather', icon: 'shirt', to: '/outfits', flag: 'wardrobe' },
};
// Each person sees what suits them first. Nothing is hidden, only reordered.
const ORDER = {
  CREATOR: ['studio', 'script', 'deals', 'map', 'outfits', 'split'],
  TRAVELLER: ['map', 'split', 'outfits', 'script', 'studio', 'deals'],
  EXPLORER: ['map', 'split', 'studio', 'script', 'outfits', 'deals'],
};

/** Home: one big action, then the tools in the order that suits this person. */
export default function Home() {
  const { profile, age } = useSession();
  const { flags } = useSettings();
  const [news, setNews] = useState<Tables<'notifications'>[]>([]);

  useFocusEffect(useCallback(() => {
    void supabase.from('notifications').select('*').is('read_at', null).order('created_at', { ascending: false }).limit(20)
      .then(({ data }) => setNews(data ?? []));
  }, []));

  const creator = profile?.persona === 'CREATOR';
  const cards = ORDER[profile?.persona ?? 'EXPLORER'].map((key) => CARDS[key]!)
    .filter((card) => (!card.flag || flags[card.flag] !== false) && age >= (card.from ?? 0));
  const name = profile?.display_name?.split(' ')[0];
  return (
    <Screen>
      <Rise>
        <Panel style={{ gap: 14 }}>
          <View style={styles.top}>
            <Title small>RoamCut</Title>
            <Pressable accessibilityRole="button" accessibilityLabel={news.length ? `Inbox, ${news.length} new` : 'Inbox'} onPress={() => router.push('/inbox')} style={styles.bell}>
              <Icon name="inbox" />{news.length > 0 && <View style={styles.dot} />}
            </Pressable>
          </View>
          <Title>{creator ? `What are we making${name ? `, ${name}` : ''}?` : `Where to${name ? `, ${name}` : ' today'}?`}</Title>
          <Scene height={180} />
          {flags.spot_camera !== false && <Pill kind="main" label="Spot and film" onPress={() => router.push('/camera')} />}
        </Panel>
      </Rise>
      {news[0] && (
        <Rise order={1}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/inbox')} style={styles.news}>
            <View style={styles.grow}><Title small>{news[0].title}</Title><Body>{news[0].body}</Body></View>
            <Icon name="next" size={18} />
          </Pressable>
        </Rise>
      )}
      {!profile?.onboarded_at && (
        <Rise order={1} style={styles.quiz}>
          <Title small>Make RoamCut yours</Title>
          <Body>Three quick questions put the right tools first.</Body>
          <Pill kind="solid" label="Take the 30-second quiz" onPress={() => router.push('/quiz')} />
        </Rise>
      )}
      <View style={styles.grid}>
        {cards.map((card, i) => (
          <Rise key={card.name} order={i + 2} style={styles.card}>
            <Pressable accessibilityRole="button" accessibilityLabel={card.name} onPress={() => router.push(card.to)} style={({ pressed }) => [styles.inside, pressed && { opacity: 0.7 }]}>
              <View style={styles.icon}><Icon name={card.icon} /></View>
              <Title small>{card.name}</Title>
              <Body>{card.about}</Body>
            </Pressable>
          </Rise>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  bell: { alignItems: 'center', backgroundColor: palette.white, borderRadius: 24, height: 46, justifyContent: 'center', width: 46 },
  dot: { backgroundColor: palette.mocha, borderColor: palette.white, borderRadius: 8, borderWidth: 2, height: 14, position: 'absolute', right: 9, top: 9, width: 14 },
  news: { alignItems: 'center', borderColor: palette.mocha, borderRadius: 24, borderWidth: 2, flexDirection: 'row', gap: 12, padding: 18 },
  grow: { flex: 1, gap: 2 },
  quiz: { backgroundColor: palette.cream, borderRadius: 24, gap: 10, padding: 20 },
  grid: { flexDirection: 'row', flexGrow: 1, flexWrap: 'wrap', gap: 12 },
  card: { backgroundColor: palette.cream, borderRadius: 24, flexBasis: '45%', flexGrow: 1 },
  inside: { flex: 1, gap: 4, padding: 18 },
  icon: { alignItems: 'center', backgroundColor: palette.biscuit, borderRadius: 18, height: 46, justifyContent: 'center', marginBottom: 8, width: 46 },
});
