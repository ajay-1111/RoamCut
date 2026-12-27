// RoamCut. Author: Ajay Reddy Gopu
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Art } from '@/components/art';
import { Icon } from '@/components/icon';
import { Body, Field, Notice, Panel, Pill, Rise, Screen, Switch, tap, Title } from '@/components/ui';
import { api, webUrl } from '@/lib/api';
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
  const [channel, setChannel] = useState('');
  const [checking, setChecking] = useState(false);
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

  /** Asks the server to read the channel. It must show this kit's link, which proves whose it is. */
  async function link() {
    setChecking(true);
    const result = await api<{ name: string; followers: number }>('POST', '/v1/kit/youtube', { channel: channel.trim() });
    setChecking(false);
    if (!result.ok) return setNotice({ text: `${result.message}.`.replace('..', '.'), error: true });
    await reload();
    tap('done');
    setNotice({ text: `${result.data.name} is linked, with ${result.data.followers.toLocaleString('en-GB')} subscribers.` });
  }

  /** Forgets the channel and its count. */
  async function unlink() {
    const result = await api('DELETE', '/v1/kit/youtube');
    if (!result.ok) return setNotice({ text: result.message, error: true });
    await reload();
    setNotice({ text: 'YouTube is unlinked.' });
  }

  return (
    <Screen back title="Media kit">
      <Rise><Art name="deal" height={150} /></Rise>
      {notice && <Notice {...notice} />}
      <Rise style={{ gap: 14 }}>
        <Field label="Your link name" placeholder="mayafilms" autoCapitalize="none" autoCorrect={false} maxLength={31} value={handle} onChangeText={setHandle} />
        <Field label="About you" placeholder="Food and city walks, filmed on a phone." multiline maxLength={300} value={bio} onChangeText={setBio} />
        {NETWORKS.map(([key, label]) => <Field key={key} label={label} keyboardType="number-pad" value={counts[key] ?? ''} onChangeText={(text) => setCounts({ ...counts, [key]: text })} />)}
        <Body>Your page says these two are your own figures. Deals use them to find what fits you.</Body>
        <Switch name="Show my page to anyone with the link" on={open} onChange={setOpen} />
      </Rise>
      <Rise order={1}>
        <Panel style={{ gap: 12 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}><Icon name="play" size={32} lively /><Title small>YouTube</Title></View>
          {profile?.youtube_id ? (
            <>
              <Body>{`${profile.youtube_name}, ${Number((profile.followers as Record<string, number>).youtube ?? 0).toLocaleString('en-GB')} subscribers. We check it every day, so brands see it as checked.`}</Body>
              <Pill label="Unlink" onPress={() => void unlink()} />
            </>
          ) : (
            <>
              <Body>{profile?.handle ? `Put ${webUrl}/c/${profile.handle} in your channel description. That proves the channel is yours, and we then count your subscribers for you.` : 'Save your link name first. Then we can count your subscribers for you.'}</Body>
              {profile?.handle && <Pill label="Copy that link" onPress={() => { void Clipboard.setStringAsync(`${webUrl}/c/${profile.handle}`); setNotice({ text: 'Link copied.' }); }} />}
              {profile?.handle && <Field label="Your channel" placeholder="@mayafilms" autoCapitalize="none" autoCorrect={false} maxLength={200} value={channel} onChangeText={setChannel} />}
              {profile?.handle && <Pill kind="solid" label={checking ? 'Checking' : 'Link my channel'} disabled={checking || channel.trim().length < 2} onPress={() => void link()} />}
            </>
          )}
        </Panel>
      </Rise>
      <Rise order={2} style={{ gap: 12, marginTop: 'auto' }}>
        <Pill kind="main" label="Save" onPress={() => void save()} />
        {profile?.media_kit_public && <Pill label="Copy my link" onPress={() => { void Clipboard.setStringAsync(`${webUrl}/c/${profile.handle}`); setNotice({ text: 'Link copied.' }); }} />}
        <Pill label="See deals that fit" onPress={() => router.push('/deals')} />
      </Rise>
    </Screen>
  );
}
