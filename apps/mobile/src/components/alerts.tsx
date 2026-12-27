// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { palette } from '@roamcut/shared';
import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOutUp, SlideInUp, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { Art } from './art';
import { Icon } from './icon';
import { Body, card, font, Notice, Pill, tap, Title, Touch } from './ui';

type Message = Tables<'notifications'>;
const SHOWN_MS = 6000;
const CHECK_MS = 60_000;

/**
 * Shows messages while the app is open: a pop-up for anything that must be confirmed,
 * and a small banner for the rest. It stays quiet while someone is filming.
 */
export function Alerts({ userId }: { userId: string }) {
  const [waiting, setWaiting] = useState<Message[]>([]);
  const [later, setLater] = useState<string[]>([]);
  const [banner, setBanner] = useState<Message | null>(null);
  const [problem, setProblem] = useState(false);
  const newest = useRef<string | null>(null);
  const path = usePathname();
  const quiet = path === '/camera' || path === '/inbox';

  /** Reads what still needs a confirmation, and anything that arrived since last time. */
  const load = useCallback(async () => {
    const { data } = await supabase.from('notifications').select('*').is('acknowledged_at', null).order('created_at', { ascending: false }).limit(20);
    if (!data) return;
    setWaiting(data.filter((n) => n.requires_acknowledgement));
    const [latest] = data;
    if (newest.current !== null && latest && latest.created_at > newest.current && !latest.requires_acknowledgement && !latest.read_at) {
      tap();
      setBanner(latest);
    }
    newest.current = latest?.created_at ?? '';
  }, []);

  // Live updates first. The timer covers a dropped connection.
  useEffect(() => {
    void load();
    const channel = supabase.channel(`alerts-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => void load())
      .subscribe();
    const timer = setInterval(() => void load(), CHECK_MS);
    const state = AppState.addEventListener('change', (now) => { if (now === 'active') void load(); });
    return () => { void supabase.removeChannel(channel); clearInterval(timer); state.remove(); };
  }, [load, userId]);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [banner]);

  /** Records the confirmation; the server sets the time. */
  async function confirm(id: string) {
    const { error } = await supabase.rpc('acknowledge_notification', { notification_id: id });
    setProblem(!!error);
    if (!error) tap('done');
    await load();
  }

  const ask = quiet ? undefined : waiting.find((n) => !later.includes(n.id));
  return (
    <>
      {banner && !quiet && !ask && (
        <SafeAreaView pointerEvents="box-none" style={styles.top}>
          <Animated.View entering={SlideInUp.springify().damping(18)} exiting={FadeOutUp} accessibilityLiveRegion="polite">
            <Touch accessibilityLabel={`${banner.title}. Open inbox`} onPress={() => { setBanner(null); router.push('/inbox'); }}>
              <View style={styles.banner}>
                <Icon name="inbox" size={28} lively />
                <View style={{ flex: 1 }}><Text numberOfLines={1} style={styles.name}>{banner.title}</Text><Text numberOfLines={2} style={styles.words}>{banner.body}</Text></View>
              </View>
            </Touch>
          </Animated.View>
        </SafeAreaView>
      )}
      <Modal visible={!!ask} transparent animationType="fade" onRequestClose={() => ask && setLater([...later, ask.id])}>
        <View style={styles.shade}>
          {ask && (
            <Animated.View key={ask.id} entering={ZoomIn.springify().damping(16)} accessibilityViewIsModal style={styles.box}>
              <Art name="letter" height={140} />
              <Title>{ask.title}</Title>
              <Body>{ask.body}</Body>
              {problem && <Notice error text="That did not save. Check your connection and try again." />}
              <Pill kind="main" label="Confirm I have seen this" onPress={() => void confirm(ask.id)} />
              <Pill label="Later" onPress={() => setLater([...later, ask.id])} />
            </Animated.View>
          )}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  top: { left: 12, position: 'absolute', right: 12, top: 8, zIndex: 20 },
  banner: { ...card, alignItems: 'center', flexDirection: 'row', gap: 12, padding: 16 },
  name: { color: palette.ink, fontFamily: font.semibold, fontSize: 16 },
  words: { color: palette.muted, fontFamily: font.regular, fontSize: 15, lineHeight: 20 },
  shade: { alignItems: 'center', backgroundColor: 'rgba(42, 29, 23, 0.5)', flex: 1, justifyContent: 'center', padding: 20 },
  box: { ...card, gap: 12, maxWidth: 440, padding: 22, width: '100%' },
});
