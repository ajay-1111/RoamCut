// RoamCut. Author: Ajay Reddy Gopu
import { palette, tones } from '@roamcut/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Body, font, Panel, Pill, Rise, Row, Screen, Tag, Title } from '@/components/ui';
import { planOf } from '@/lib/plan';
import { signOut, turnOnAlerts } from '@/lib/push';
import { useSession } from '@/lib/session';
import { useSettings } from '@/lib/settings';

/** Everything about this person, one tap away. */
export default function Me() {
  const { profile, session, age } = useSession();
  const { flags } = useSettings();
  // Asked here, where alerts make sense, and not when the app first opens.
  useEffect(() => { void turnOnAlerts(); }, []);
  const name = profile?.display_name ?? session?.user.email ?? 'You';
  return (
    <Screen>
      <Rise>
        <Panel style={styles.card}>
          <LinearGradient colors={tones.coral.bold} style={styles.badge}><Text style={styles.initial}>{name[0]?.toUpperCase()}</Text></LinearGradient>
          <View style={styles.words}><Title>{name}</Title>{!!profile?.bio && <Body>{profile.bio}</Body>}</View>
          <Tag text={planOf(profile)} />
        </Panel>
      </Rise>
      <Rise order={1}>
        <Row icon="film" name="Your studio" about="Scripts, clips and earnings" onPress={() => router.push('/studio')} />
        {age >= 18 && flags.creator_deals !== false && <Row icon="deal" name="Brand deals" about="Paid work that fits you" onPress={() => router.push('/deals')} />}
        <Row icon="pass" name="Your passes" onPress={() => router.push('/passes')} />
        {flags.wardrobe !== false && <Row icon="shirt" name="Wardrobe and trips" onPress={() => router.push('/outfits')} />}
        <Row icon="inbox" name="Inbox" onPress={() => router.push('/inbox')} />
        <Row icon="family" name="Family" about="Link a child, or see your settings" onPress={() => router.push('/family')} />
        <Row icon="star" name="Your plan" onPress={() => router.push('/plan')} />
        <Row icon="pen" name="What RoamCut shows first" about="Retake the quiz" onPress={() => router.push('/quiz')} />
        <Row icon="shield" name="Privacy and account" about="Download or delete your data" onPress={() => router.push('/account')} />
      </Rise>
      <Pill style={{ marginTop: 'auto' }} label="Sign out" onPress={() => void signOut()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  badge: { alignItems: 'center', borderRadius: 32, height: 64, justifyContent: 'center', width: 64 },
  initial: { color: palette.ink, fontFamily: font.semibold, fontSize: 26 },
  words: { flex: 1, minWidth: 0 },
});
