// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { palette } from '@roamcut/shared';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Scene } from '@/components/scene';
import { Body, Notice, Panel, Pill, Rise, Screen, Title } from '@/components/ui';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

const REPORTS = [
  { label: 'A payment', category: 'PAYMENT' }, { label: 'A place', category: 'VENUE_DISPUTE' },
  { label: 'My account', category: 'ACCOUNT' }, { label: 'The app', category: 'BUG' },
] as const;

/** Messages, confirmations and problem reports. */
export default function Inbox() {
  const { session } = useSession();
  const [items, setItems] = useState<Tables<'notifications'>[] | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const userId = session?.user.id;

  /** Reads the latest messages. */
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(50);
    if (error) setNotice({ text: 'We could not load your messages.', error: true });
    else setItems(data);
  }, []);

  // New messages appear without a refresh; the database decides who may hear them.
  useEffect(() => {
    void load();
    if (!userId) return;
    const channel = supabase.channel(`inbox-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load, userId]);

  /** Records that the person has seen a message; the server sets the time. */
  async function confirm(id: string) {
    const { error } = await supabase.rpc('acknowledge_notification', { notification_id: id });
    if (error) setNotice({ text: 'We could not save that. Try again.', error: true });
    else await load();
  }

  /** Opens a support incident with one tap. */
  async function report(label: string, category: (typeof REPORTS)[number]['category']) {
    const { error } = await supabase.from('incidents').insert({ category, title: `Problem with ${label.toLowerCase()}` });
    setNotice(error ? { text: 'We could not send that. Try again.', error: true } : { text: 'Sent. We will reply here.' });
  }

  return (
    <Screen title="Inbox">
      {notice && <Notice {...notice} />}
      {items?.length === 0 && (
        <Rise style={{ gap: 14 }}><Scene height={200} /><Title small>Nothing new</Title><Body>Replies and account messages will appear here.</Body></Rise>
      )}
      {items?.map((item, i) => (
        <Rise key={item.id} order={Math.min(i, 6)}>
          <Panel>
            <Title small>{item.title}</Title>
            <Body>{item.body}</Body>
            {item.requires_acknowledgement && (
              item.acknowledged_at
                ? <Body style={{ color: palette.mocha, marginTop: 6 }}>Confirmed</Body>
                : <Pill style={{ marginTop: 8 }} kind="solid" label="Confirm I have seen this" onPress={() => void confirm(item.id)} />
            )}
          </Panel>
        </Rise>
      ))}
      <View style={styles.help}>
        <Title small>Something wrong?</Title>
        <View style={styles.grid}>
          {REPORTS.map((r) => <Pill key={r.category} style={styles.half} label={r.label} onPress={() => void report(r.label, r.category)} />)}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  help: { borderTopColor: palette.line, borderTopWidth: 1, gap: 12, marginTop: 'auto', paddingTop: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  half: { flexBasis: '45%', flexGrow: 1 },
});
