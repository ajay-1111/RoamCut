// RoamCut. Author: Ajay Reddy Gopu
import type { FeatureFlags } from '@roamcut/database';
import { palette } from '@roamcut/shared';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Scene } from '@/components/scene';
import { Body, Notice, Panel, Pill, Rise, Screen, Title } from '@/components/ui';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

const COMING: { flag: keyof FeatureFlags; name: string; about: string }[] = [
  { flag: 'spot_camera', name: 'Spot and film', about: 'Framing tips and a sourced script' },
  { flag: 'vibe_map', name: 'Live map', about: 'Clips that vanish after 12 hours' },
  { flag: 'wardrobe', name: 'Pack outfits', about: 'Planned around the weather' },
  { flag: 'creator_deals', name: 'Brand deals', about: 'With contract tips' },
];

/** Home: the main action and what is coming. */
export default function Home() {
  const { profile } = useSession();
  const [flags, setFlags] = useState<Partial<FeatureFlags> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    supabase.from('system_configs').select('value').eq('key', 'features.flags').maybeSingle()
      .then(({ data, error }) => (error || !data ? setFailed(true) : setFlags(data.value as Partial<FeatureFlags>)));
  }, []);

  const isChild = !!profile?.guardian_id;
  const name = profile?.display_name?.split(' ')[0];
  return (
    <Screen>
      <Rise>
        <Panel style={{ gap: 14 }}>
          <Title small>RoamCut</Title>
          <Title>{name ? `Where to, ${name}?` : 'Where to today?'}</Title>
          <Scene height={190} />
        </Panel>
      </Rise>
      <Rise order={1}>{isChild
        ? <Pill kind="main" label="See your family settings" onPress={() => router.navigate('/family')} />
        : <Pill kind="main" label="Split a bill" onPress={() => router.navigate('/split')} />}</Rise>
      {failed && <Notice error text="We could not reach the server. Try again in a moment." />}
      <Rise order={2}><Title small>On the way</Title></Rise>
      <View style={styles.grid}>
        {COMING.map((item, i) => (
          <Rise key={item.flag} order={i + 3} style={styles.card}>
            <Title small>{item.name}</Title>
            <Body>{item.about}</Body>
            <Body style={styles.state}>{flags?.[item.flag] ? 'In testing' : 'Coming soon'}</Body>
          </Rise>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexGrow: 1, flexWrap: 'wrap', gap: 12 },
  card: { backgroundColor: palette.cream, borderRadius: 24, flexBasis: '45%', flexGrow: 1, gap: 4, padding: 18 },
  state: { color: palette.mocha, marginTop: 'auto', paddingTop: 8 },
});
