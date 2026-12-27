// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { palette } from '@roamcut/shared';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Art } from '@/components/art';
import { Body, Notice, Panel, Pill, Rise, Screen, Title } from '@/components/ui';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

/** Messages, and anything that needs a confirmation. */
export default function Inbox() {
  const { session } = useSession();
  const [items, setItems] = useState<Tables<'notifications'>[] | null>(null);
  const [failed, setFailed] = useState(false);
  const userId = session?.user.id;

  /** Reads the latest messages. */
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(50);
    setFailed(!!error);
    if (!data) return;
    setItems(data);
    // Opening the inbox counts as reading. Confirming stays a separate tap.
    await Promise.all(data.filter((n) => !n.read_at && !n.requires_acknowledgement).map((n) => supabase.rpc('mark_notification_read', { notification_id: n.id })));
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
    setFailed(!!error);
    await load();
  }

  return (
    <Screen back title="Inbox">
      {failed && <Notice error text="That did not work. Check your connection and try again." />}
      {items?.length === 0 && (
        <Rise style={{ gap: 14 }}><Art name="letter" height={200} /><Title small>Nothing new</Title><Body>Replies and account messages will appear here.</Body></Rise>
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
            {!!item.incident_id && <Pill style={{ marginTop: 6 }} kind="outline" label="Open the conversation" onPress={() => router.push(`/ticket/${item.incident_id}`)} />}
          </Panel>
        </Rise>
      ))}
      <Pill style={{ marginTop: 'auto' }} label="Report a problem" onPress={() => router.push('/report')} />
    </Screen>
  );
}
