// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { palette } from '@roamcut/shared';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Body, Field, font, Notice, Pill, Rise, Screen, Tag, Title } from '@/components/ui';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { say } from '../report';

/** One conversation with support, updated live. */
export default function Ticket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const [ticket, setTicket] = useState<Tables<'incidents'> | null>(null);
  const [updates, setUpdates] = useState<Tables<'incident_updates'>[]>([]);
  const [reply, setReply] = useState('');
  const [failed, setFailed] = useState(false);

  /** Reads the ticket and its messages. */
  const load = useCallback(async () => {
    const [one, many] = await Promise.all([
      supabase.from('incidents').select('*').eq('id', id).maybeSingle(),
      supabase.from('incident_updates').select('*').eq('incident_id', id).order('created_at'),
    ]);
    setTicket(one.data);
    setUpdates(many.data ?? []);
    setFailed(!!one.error || !one.data);
  }, [id]);
  useEffect(() => {
    void load();
    const channel = supabase.channel(`ticket-${id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'incident_updates', filter: `incident_id=eq.${id}` }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [id, load]);

  /** Adds a message. */
  async function send() {
    const { error } = await supabase.from('incident_updates').insert({ incident_id: id, body: reply.trim() });
    setFailed(!!error);
    if (!error) { setReply(''); await load(); }
  }

  const mine = ticket?.reporter_id === profile?.id;
  return (
    <Screen back title={ticket?.title ?? 'Your report'}>
      {failed && <Notice error text="That did not work. Check your connection and try again." />}
      {ticket && <View style={{ flexDirection: 'row' }}><Tag text={say(ticket.status)} /></View>}
      {!!ticket?.description && <Body>{ticket.description}</Body>}
      {updates.map((u, i) => {
        const own = u.author_id === profile?.id;
        return (
          <Rise key={u.id} order={Math.min(i, 5)} style={[styles.note, own ? styles.own : styles.theirs]}>
            <Text style={[styles.who, own && styles.light]}>{own ? 'You' : 'RoamCut support'}</Text>
            <Text style={[styles.words, own && styles.light]}>{u.body}</Text>
            <Text style={[styles.time, own && styles.light]}>{new Date(u.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
          </Rise>
        );
      })}
      {ticket && updates.length === 0 && <><Title small>We have your report</Title><Body>Someone will reply here soon.</Body></>}
      {mine && ticket?.status !== 'CLOSED' && (
        <View style={{ gap: 10, marginTop: 'auto' }}>
          <Field label="Reply" multiline maxLength={4000} value={reply} onChangeText={setReply} />
          <Pill kind="main" label="Send reply" disabled={!reply.trim()} onPress={() => void send()} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { borderRadius: 24, gap: 4, maxWidth: '88%', padding: 16 },
  own: { alignSelf: 'flex-end', backgroundColor: palette.mocha },
  theirs: { alignSelf: 'flex-start', backgroundColor: palette.cream },
  who: { color: palette.ink, fontFamily: font.semibold, fontSize: 15 },
  words: { color: palette.ink, fontFamily: font.regular, fontSize: 16, lineHeight: 23 },
  time: { color: palette.muted, fontFamily: font.regular, fontSize: 13 },
  light: { color: palette.white },
});
