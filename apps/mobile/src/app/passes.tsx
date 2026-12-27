// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { palette } from '@roamcut/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Art } from '@/components/art';
import { Body, font, Notice, Panel, Pill, Rise, Screen, Tag, Title } from '@/components/ui';
import { supabase } from '@/lib/supabase';

type Pass = Tables<'passes'>;
const LABEL: Record<Pass['status'], string> = { ACTIVE: 'Ready', USED: 'Used', PENDING: 'Waiting for payment', CANCELLED: 'Cancelled' };

/** Passes to show at the door. */
export default function Passes() {
  const [passes, setPasses] = useState<Pass[] | null>(null);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);

  useFocusEffect(useCallback(() => {
    /** Reads passes with their offer names. Repeats while one waits for a payment to arrive. */
    async function load() {
      const { data, error } = await supabase.from('passes').select('*').neq('status', 'CANCELLED').order('created_at', { ascending: false }).limit(30);
      if (error) return setFailed(true);
      const { data: offers } = await supabase.from('b2b_campaigns').select('id, title').in('id', data.map((p) => p.campaign_id));
      setTitles(Object.fromEntries((offers ?? []).map((o) => [o.id, o.title])));
      setPasses(data);
    }
    void load();
    const timer = setInterval(() => void load(), 8000);
    return () => clearInterval(timer);
  }, []));

  const today = new Date().toLocaleDateString('en-CA');
  const ready = passes?.filter((p) => p.status === 'ACTIVE' && p.valid_on >= today) ?? [];
  const rest = passes?.filter((p) => !ready.includes(p)) ?? [];
  return (
    <Screen back title="Your passes">
      {failed && <Notice error text="We could not load your passes. Try again." />}
      {passes?.length === 0 && (
        <Rise style={{ gap: 14 }}><Art name="ticket" height={220} /><Title small>No passes yet</Title><Body>Find one on the live map. Many are free.</Body><Pill kind="main" label="Open the map" onPress={() => router.navigate('/map')} /></Rise>
      )}
      {ready.map((p, i) => (
        <Rise key={p.id} order={i}>
          <Panel style={styles.pass}>
            <Title small>{titles[p.campaign_id] ?? 'Your pass'}</Title>
            <View style={styles.code}><QRCode value={p.code} size={190} color={palette.ink} backgroundColor={palette.white} /></View>
            <Text selectable accessibilityLabel={`Code ${p.code.split('').join(' ')}`} style={styles.letters}>{p.code.match(/.{1,4}/g)?.join(' ')}</Text>
            <Body>Show this at the door today. It works once.</Body>
          </Panel>
        </Rise>
      ))}
      {rest.map((p) => (
        <View key={p.id} style={styles.old}><Text style={styles.name}>{titles[p.campaign_id] ?? 'Pass'}</Text><Tag text={p.status === 'ACTIVE' ? 'Expired' : LABEL[p.status]} /></View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pass: { alignItems: 'center', gap: 14 },
  code: { backgroundColor: palette.white, borderRadius: 24, padding: 20 },
  letters: { color: palette.ink, fontFamily: font.semibold, fontSize: 22, letterSpacing: 2 },
  old: { alignItems: 'center', borderBottomColor: palette.line, borderBottomWidth: 1, flexDirection: 'row', gap: 12, justifyContent: 'space-between', paddingVertical: 14 },
  name: { color: palette.ink, flex: 1, fontFamily: font.medium, fontSize: 16 },
});
