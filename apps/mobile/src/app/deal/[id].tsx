// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text } from 'react-native';
import { Body, Field, font, Notice, Panel, Pill, Rise, Screen, Tag, Title } from '@/components/ui';
import { payOf, sizeOf, STAGE, type Deal } from '@/lib/deals';
import { supabase } from '@/lib/supabase';

/** One deal, from applying to being paid. */
export default function DealScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [deal, setDeal] = useState<Deal | null>(null);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  /** Reads the deal and where this creator stands. */
  const load = useCallback(async () => {
    const { data } = await supabase.rpc('open_deals');
    const found = data?.find((d) => d.id === id) ?? null;
    setDeal(found);
    if (!found) setNotice({ text: 'This deal has closed.', error: true });
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  /** Applies, or sends the finished link, depending on the stage. */
  async function send() {
    if (!deal) return;
    const { error } = deal.application_id
      ? await supabase.rpc('deliver_deal', { application: deal.application_id, url: text.trim() })
      : await supabase.rpc('apply_to_deal', { campaign: deal.id, pitch_text: text });
    if (error) return setNotice({ text: error.code === '23514' ? 'Paste the full link, starting with https://' : `${error.message}.`, error: true });
    setText('');
    setNotice({ text: deal.application_id ? 'Sent. The brand will review it, then pay you.' : 'Applied. We will tell you when they answer.' });
    await load();
  }

  const stage = deal?.application_status;
  return (
    <Screen back title={deal?.title ?? 'Brand deal'}>
      {notice && <Notice {...notice} />}
      {deal && (
        <>
          <Rise>
            <Panel>
              <Body>{deal.business_name}</Body>
              <Text style={{ color: palette.ink, fontFamily: font.medium, fontSize: 36, letterSpacing: -1 }}>{payOf(deal)}</Text>
              <Body>{sizeOf(deal)}</Body>
              {stage && <Tag text={STAGE[stage] ?? ''} />}
            </Panel>
          </Rise>
          {!!deal.brief && <Rise order={1} style={{ gap: 4 }}><Title small>What they want</Title><Body>{deal.brief}</Body></Rise>}
          {!!deal.terms && <Rise order={2} style={{ gap: 4 }}><Title small>Terms</Title><Body>{deal.terms}</Body></Rise>}
          <Rise order={3} style={{ gap: 12, marginTop: 'auto' }}>
            {!stage && <Field label="Why you?" placeholder="What you make, and your idea for this one" multiline maxLength={1000} value={text} onChangeText={setText} />}
            {(stage === 'ACCEPTED' || stage === 'DELIVERED') && <Field label="Link to your finished film" placeholder="https://" autoCapitalize="none" keyboardType="url" value={text} onChangeText={setText} />}
            {(!stage || stage === 'ACCEPTED' || stage === 'DELIVERED') && <Pill kind="main" disabled={!text.trim()} label={!stage ? 'Apply' : stage === 'ACCEPTED' ? 'Send my film' : 'Send a new link'} onPress={() => void send()} />}
            {stage === 'APPLIED' && <Body>The brand has your pitch. Their answer comes to your inbox.</Body>}
            {stage === 'DECLINED' && <Body>They chose someone else this time.</Body>}
            {stage === 'PAID' && <Body>Paid. It reaches your bank on your payout schedule.</Body>}
            <Pill label="Check a contract" onPress={() => router.push('/contract')} />
          </Rise>
        </>
      )}
    </Screen>
  );
}
