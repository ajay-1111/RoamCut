// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Art } from '@/components/art';
import { Channel } from '@/components/channel';
import { Body, Field, Notice, Pill, Rise, Screen, Switch, Title } from '@/components/ui';
import { webUrl } from '@/lib/api';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

const NETWORKS = [['instagram', 'Instagram followers'], ['tiktok', 'TikTok followers']] as const;

/** Sets up the public page that brands see. */
export default function Kit() {
  const { profile, reload } = useSession();
  const [handle, setHandle] = useState(profile?.handle ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [counts, setCounts] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries((profile?.followers ?? {}) as Record<string, number>).map(([k, v]) => [k, String(v)])));
  const [open, setOpen] = useState(profile?.media_kit_public ?? false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [linked, setLinked] = useState<Tables<'linked_channels'>[]>([]);

  /** Reads linked channels, and the profile that holds their counts. */
  const refresh = useCallback(async () => {
    const { data } = await supabase.from('linked_channels').select('*');
    setLinked(data ?? []);
    await reload();
  }, [reload]);
  useEffect(() => { void refresh(); }, [refresh]);
  const clean = handle.trim().toLowerCase().replace(/^@/, '');

  /** Saves the page. Handles are unique, so one may be taken. */
  async function save() {
    if (!/^[a-z0-9_]{3,30}$/.test(clean)) return setNotice({ text: 'Use 3 to 30 letters, numbers or underscores for your link.', error: true });
    const followers = Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Number(v.replace(/\D/g, ''))]).filter(([, n]) => n));
    const { error } = await supabase.from('profiles').update({ handle: clean, bio: bio.trim() || null, followers, media_kit_public: open }).eq('id', profile!.id);
    if (error) return setNotice({ text: error.code === '23505' ? 'That link name is taken. Try another.' : 'We could not save that. Try again.', error: true });
    await reload();
    setNotice({ text: open ? 'Saved. Your media kit is live.' : 'Saved. Switch it on when you are ready.' });
  }

  return (
    <Screen back title="Media kit">
      <Rise><Art name="deal" height={150} /></Rise>
      {notice && <Notice {...notice} />}
      <Rise style={{ gap: 14 }}>
        <Field label="Your link name" placeholder="mayafilms" autoCapitalize="none" autoCorrect={false} maxLength={31} value={handle} onChangeText={setHandle} />
        <Field label="About you" placeholder="Food and city walks, filmed on a phone." multiline maxLength={300} value={bio} onChangeText={setBio} />
        {NETWORKS.filter(([key]) => !linked.some((c) => c.network === key)).map(([key, label]) => <Field key={key} label={label} keyboardType="number-pad" value={counts[key] ?? ''} onChangeText={(text) => setCounts({ ...counts, [key]: text })} />)}
        <Body>Your page says the numbers you type are your own figures. Deals use them to find what fits you.</Body>
        <Switch name="Show my page to anyone with the link" on={open} onChange={setOpen} />
      </Rise>
      <Title small>Checked by RoamCut</Title>
      {(['youtube', 'instagram'] as const).map((n) => <Rise key={n} order={1}><Channel network={n} handle={profile?.handle ?? null} linked={linked.find((c) => c.network === n)} onChange={refresh} /></Rise>)}
      <Rise order={2} style={{ gap: 12, marginTop: 'auto' }}>
        <Pill kind="main" label="Save" onPress={() => void save()} />
        {profile?.media_kit_public && <Pill label="Copy my link" onPress={() => { void Clipboard.setStringAsync(`${webUrl}/c/${profile.handle}`); setNotice({ text: 'Link copied.' }); }} />}
        <Pill label="See deals that fit" onPress={() => router.push('/deals')} />
      </Rise>
    </Screen>
  );
}
