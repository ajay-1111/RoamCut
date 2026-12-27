// RoamCut. Author: Ajay Reddy Gopu
import { palette, tones } from '@roamcut/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Art } from '@/components/art';
import { Body, font, Notice, Pill, Rise, Screen, Tag, Title, Touch } from '@/components/ui';
import { payOf, sizeOf, STAGE, type Deal } from '@/lib/deals';
import { supabase } from '@/lib/supabase';

/** Paid work from brands. What fits this creator comes first. */
export default function Deals() {
  const [deals, setDeals] = useState<Deal[] | null>(null);
  const [failed, setFailed] = useState(false);
  useFocusEffect(useCallback(() => {
    void supabase.rpc('open_deals').then(({ data, error }) => { setDeals(data ?? []); setFailed(!!error); });
  }, []));

  const groups = [
    { title: 'Your deals', list: deals?.filter((d) => d.application_id) ?? [] },
    { title: 'Fits you', list: deals?.filter((d) => !d.application_id && d.fits) ?? [] },
    { title: 'For other audience sizes', list: deals?.filter((d) => !d.application_id && !d.fits) ?? [] },
  ];
  return (
    <Screen back title="Brand deals">
      {failed && <Notice error text="We could not load deals. Try again." />}
      {deals?.length === 0 && !failed && <Rise style={{ gap: 12 }}><Art name="deal" height={210} /><Title small>No deals open right now</Title><Body>New ones arrive often. A media kit helps brands say yes faster.</Body></Rise>}
      {groups.filter((g) => g.list.length).map((group) => (
        <View key={group.title} style={{ gap: 12 }}>
          <Title small>{group.title}</Title>
          {group.list.map((deal, i) => (
            <Rise key={deal.id} order={i}>
              <Touch onPress={() => router.push(`/deal/${deal.id}`)}><LinearGradient colors={tones[deal.fits ? 'honey' : 'caramel'].soft} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.deal}>
                <View style={styles.top}><Text style={styles.name}>{deal.title}</Text><Text style={styles.pay}>{payOf(deal)}</Text></View>
                <Body>{deal.business_name}</Body>
                <View style={styles.tags}><Tag text={sizeOf(deal)} />{deal.application_status && <Tag text={STAGE[deal.application_status] ?? ''} />}</View>
              </LinearGradient></Touch>
            </Rise>
          ))}
        </View>
      ))}
      <Pill style={{ marginTop: 'auto' }} label="Edit my media kit" onPress={() => router.push('/kit')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  deal: { borderRadius: 26, gap: 6, padding: 18 },
  top: { flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  name: { color: palette.ink, flex: 1, fontFamily: font.semibold, fontSize: 18 },
  pay: { color: palette.ink, fontFamily: font.semibold, fontSize: 18, fontVariant: ['tabular-nums'] },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
});
